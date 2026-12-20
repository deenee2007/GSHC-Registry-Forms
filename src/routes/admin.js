/*
 * src/routes/admin.js — Settings: users, units, form access and signing
 * rules, backups and the audit log. Administrators only.
 */
const express = require('express');
const mongoose = require('mongoose');
const { User, Unit, FormConfig, AuditLog, PRIVILEGES } = require('../models');
const { SIGNER_ROLES } = require('../forms/signers');
const catalogue = require('../forms/catalogue');
const pw = require('../services/passwords');
const mail = require('../services/mail');
const links = require('../services/passwordLinks');
const settings = require('../services/settings');
const audit = require('../services/audit');
const config = require('../config');
const backup = require('../services/backup');
const verification = require('../services/verification');
const { HttpError, requireLogin, requireAdmin } = require('../middleware/auth');

const router = express.Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
router.use(requireLogin, requireAdmin);

const oid = (id) => {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'Not found.');
  return id;
};

// A username is either an email address or a short name (letters, numbers,
// dots, dashes, underscores) for staff who have no email.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const validUsername = (u) => /^[a-z0-9._-]{3,40}$/.test(u) || (EMAIL.test(u) && u.length <= 120);

async function cleanUserInput(body, units) {
  const out = {};
  if (body.fullName !== undefined) {
    out.fullName = String(body.fullName).trim();
    if (!out.fullName) throw new HttpError(400, 'Full name is required.');
  }
  if (body.title !== undefined) out.title = String(body.title).trim().slice(0, 80);
  if (body.email !== undefined) {
    const email = String(body.email || '').trim().toLowerCase();
    if (email && !EMAIL.test(email)) throw new HttpError(400, 'Enter a valid email address.');
    out.email = email || undefined;
  }
  if (body.role !== undefined) {
    if (!['admin', 'user'].includes(body.role)) throw new HttpError(400, 'Invalid role.');
    out.role = body.role;
  }
  if (body.unitKeys !== undefined) {
    const keys = new Set(units.map(u => u.key));
    out.unitKeys = [...new Set((body.unitKeys || []).map(String))];
    if (out.unitKeys.some(k => !keys.has(k))) throw new HttpError(400, 'Unknown unit.');
  }
  if (body.privileges !== undefined) {
    out.privileges = [...new Set((body.privileges || []).map(String))];
    if (out.privileges.some(p => !PRIVILEGES.includes(p))) throw new HttpError(400, 'Invalid privilege.');
  }
  if (body.signerRoles !== undefined) {
    out.signerRoles = [...new Set((body.signerRoles || []).map(String))];
    if (out.signerRoles.some(r => !SIGNER_ROLES[r])) throw new HttpError(400, 'Invalid signing role.');
  }
  if (body.active !== undefined) out.active = !!body.active;
  if (body.emailAlertsBlocked !== undefined) out.emailAlertsBlocked = !!body.emailAlertsBlocked;
  return out;
}

// ── Reference data for the Settings screens ──
// Sample forms for review: the QR code printed on them holds only words,
// so scanning it leads to no record and no address.
const SAMPLE_QR_TEXT = 'SAMPLE FORM FOR REVIEW. NOT A COURT DOCUMENT. THIS CODE LEADS TO NO RECORD.';
router.get('/samples/qr', wrap(async (req, res) => {
  res.json({ qrDataUrl: await verification.qrDataUrl(SAMPLE_QR_TEXT) });
}));
router.post('/samples/printed', wrap(async (req, res) => {
  const forms = Array.isArray(req.body && req.body.forms) ? req.body.forms.map(String).filter(k => catalogue.get(k)).slice(0, 100) : [];
  if (!forms.length) throw new HttpError(400, 'Choose at least one form.');
  await audit.log(req, 'sample_forms_printed', { details: { count: forms.length, forms } });
  res.json({ ok: true });
}));

router.get('/meta', wrap(async (req, res) => {
  res.json({ privileges: PRIVILEGES, signerRoles: SIGNER_ROLES, mailEnabled: mail.enabled(), settings: await settings.get() });
}));

// A test email, to the administrator's own address (or another), to check
// the email settings; on failure, why, in plain words.
router.post('/test-email', wrap(async (req, res) => {
  if (!mail.enabled()) throw new HttpError(503, 'Email is not set up on this server: BREVO_API_KEY and MAIL_FROM are needed in the environment settings.');
  const to = String(req.body.to || req.user.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new HttpError(400, 'Enter the email address to send the test to.');
  try {
    await mail.send({ to, name: req.user.fullName, ...mail.alertMessage(req.user, 'GSHC Registry: test email', 'This is a test email from the GSHC Registry. If you can read it, email is working.', '') });
  } catch (e) { throw Object.assign(new HttpError(e.status || 502, e.message), { expose: true }); }
  await audit.log(req, 'test_email_sent', { details: { to } });
  res.json({ ok: true, to });
}));

// System wide switches, e.g. { emailAlerts: false } stops alert emails for everyone.
router.put('/settings', wrap(async (req, res) => {
  const out = await settings.set(req.body || {});
  await audit.log(req, 'settings_updated', { details: req.body });
  res.json({ settings: out });
}));

// ── Users ──
router.get('/users', wrap(async (req, res) => {
  // Work accounts; personal staff accounts are managed from the Nominal Roll.
  const users = await User.find({ kind: { $ne: 'personal' } }).sort({ fullName: 1 });
  res.json({ users: users.map(u => u.toSafeJSON()) });
}));

router.post('/users', wrap(async (req, res) => {
  const units = await Unit.find();
  const fields = await cleanUserInput(req.body, units);
  // With an email address, the email is the username unless one is given.
  const username = (String(req.body.username || '').trim() || fields.email || '').toLowerCase();
  if (!username) throw new HttpError(400, 'Enter the email address, or a username for staff without email.');
  if (!validUsername(username)) throw new HttpError(400, 'Username must be an email address, or 3 to 40 letters, numbers, dots or underscores.');
  if (!fields.fullName) throw new HttpError(400, 'Full name is required.');
  const keys = [username, fields.email].filter(Boolean);
  const taken = await User.findOne({ $or: [{ username: { $in: keys } }, { email: { $in: keys } }] });
  if (taken) {
    // A deactivated account holding the email: say so, and let the admin
    // switch it back on (or delete it, if it was never used) instead.
    if (!taken.active) {
      return res.status(409).json({ error: `This email or username belongs to ${taken.fullName}'s deactivated account.`,
        inactiveUser: taken.toSafeJSON() });
    }
    throw new HttpError(409, 'That username or email is already taken by another account.');
  }
  const invite = !!req.body.sendInvite && !!fields.email && mail.enabled();
  // An invited user chooses their own password from the email link, so the
  // stored one is random and never shown to anyone.
  const tempPassword = invite ? null : pw.temporaryPassword();
  const user = await User.create({
    ...fields, username,
    passwordHash: await pw.hash(tempPassword || require('crypto').randomBytes(24).toString('base64url')),
    mustChangePassword: true, tempPasswordAt: tempPassword ? new Date() : null
  });
  await audit.log(req, 'user_created', { details: { username, invited: invite } });
  if (invite) {
    try {
      await links.sendLink(req, user, 'invite');
      await audit.log(req, 'invite_sent', { details: { username } });
    } catch (e) {
      // Account exists; fall back to a one time password the admin can hand over.
      const fallback = pw.temporaryPassword();
      user.passwordHash = await pw.hash(fallback);
      await user.save();
      return res.status(201).json({ user: user.toSafeJSON(), tempPassword: fallback, emailError: e.message });
    }
    return res.status(201).json({ user: user.toSafeJSON(), invited: true });
  }
  res.status(201).json({ user: user.toSafeJSON(), tempPassword });
}));

// Email a link to choose a new password (an invitation if they never signed in).
router.post('/users/:id/send-link', wrap(async (req, res) => {
  const user = await User.findOne({ _id: oid(req.params.id), kind: { $ne: 'personal' } }); // personal accounts: from the Nominal Roll
  if (!user) throw new HttpError(404, 'User not found.');
  if (!user.active) throw new HttpError(400, 'Activate the account first.');
  if (!mail.enabled()) throw new HttpError(503, 'Email is not set up on this server.');
  const kind = user.lastLoginAt ? 'reset' : 'invite';
  await links.sendLink(req, user, kind);
  await audit.log(req, kind === 'invite' ? 'invite_sent' : 'password_reset_link_sent', { details: { username: user.username } });
  res.json({ ok: true, email: user.email, kind });
}));

router.patch('/users/:id', wrap(async (req, res) => {
  const user = await User.findOne({ _id: oid(req.params.id), kind: { $ne: 'personal' } }); // personal accounts: from the Nominal Roll
  if (!user) throw new HttpError(404, 'User not found.');
  const fields = await cleanUserInput(req.body, await Unit.find());
  if (fields.email && await User.exists({ $or: [{ email: fields.email }, { username: fields.email }], _id: { $ne: user._id } })) {
    throw new HttpError(409, 'Another account already uses that email address.');
  }
  // Signing in by email: when the email changes, or is added for a user
  // who had none, the username follows it (not the built in admin account,
  // which the Render recovery looks for by name).
  if (fields.email && fields.email !== user.email && user.username !== config.adminUsername &&
      (!user.email || user.username === user.email)) {
    fields.username = fields.email;
  }
  if (String(user._id) === String(req.user._id) && (fields.role === 'user' || fields.active === false)) {
    throw new HttpError(400, 'You cannot remove your own administrator access.');
  }
  Object.assign(user, fields);
  await user.save();
  await audit.log(req, 'user_updated', { details: { username: user.username, fields: Object.keys(fields) } });
  res.json({ user: user.toSafeJSON() });
}));

router.post('/users/:id/reset-password', wrap(async (req, res) => {
  const user = await User.findOne({ _id: oid(req.params.id), kind: { $ne: 'personal' } }); // personal accounts: from the Nominal Roll
  if (!user) throw new HttpError(404, 'User not found.');
  const tempPassword = pw.temporaryPassword();
  user.passwordHash = await pw.hash(tempPassword);
  user.mustChangePassword = true; user.failedLogins = 0; user.lockedUntil = null; user.tempPasswordAt = new Date();
  await user.save();
  await links.endSessions(user._id);
  await audit.log(req, 'password_reset', { details: { username: user.username } });
  res.json({ user: user.toSafeJSON(), tempPassword });
}));

router.post('/users/:id/reset-pin', wrap(async (req, res) => {
  const user = await User.findOne({ _id: oid(req.params.id), kind: { $ne: 'personal' } }); // personal accounts: from the Nominal Roll
  if (!user) throw new HttpError(404, 'User not found.');
  user.signingPinHash = null; user.pinFailures = 0; user.pinLockedUntil = null;
  await user.save();
  await audit.log(req, 'signing_pin_reset', { details: { username: user.username } });
  res.json({ user: user.toSafeJSON() });
}));

// Accounts are deactivated, never deleted: signed documents and the audit
// log still point at them.
// What an account is part of: forms waiting for its signature now, and
// every document it ever created, submitted, was asked to sign or signed.
async function userWork(id) {
  const { Record } = require('../models');
  const [waiting, documents] = await Promise.all([
    Record.countDocuments({ status: 'pending', 'slots.approvers': id }),
    Record.countDocuments({ $or: [{ createdBy: id }, { submittedBy: id }, { updatedBy: id }, { 'slots.approvers': id }, { 'slots.signatures.user': id }] })
  ]);
  return { waiting, documents };
}

router.get('/users/:id/work', wrap(async (req, res) => {
  const user = await User.findOne({ _id: oid(req.params.id), kind: { $ne: 'personal' } }); // personal accounts: from the Nominal Roll
  if (!user) throw new HttpError(404, 'User not found.');
  res.json(await userWork(user._id));
}));

// Remove an account for good, so its email can be used again. Only for a
// deactivated account that is in no document at all (a test account, or one
// made by mistake); an account with documents can only be deactivated, so no
// court record ever loses the name of who made or signed it.
router.delete('/users/:id/permanent', wrap(async (req, res) => {
  const { Notification, PasswordToken } = require('../models');
  const user = await User.findOne({ _id: oid(req.params.id), kind: { $ne: 'personal' } }); // personal accounts: from the Nominal Roll
  if (!user) throw new HttpError(404, 'User not found.');
  if (String(user._id) === String(req.user._id)) throw new HttpError(400, 'You cannot delete your own account.');
  if (user.username === config.adminUsername) throw new HttpError(400, 'The built in admin account cannot be deleted.');
  if (user.active) throw new HttpError(409, 'Deactivate the account first.');
  const work = await userWork(user._id);
  if (work.documents) {
    throw new HttpError(409, `${user.fullName} is named in ${work.documents} document(s), so the account can only stay deactivated. Its records must keep the name of who made or signed them.`);
  }
  await links.endSessions(user._id);
  await Promise.all([Notification.deleteMany({ user: user._id }), PasswordToken.deleteMany({ user: user._id })]);
  await User.deleteOne({ _id: user._id });
  await audit.log(req, 'user_deleted', { details: { username: user.username, fullName: user.fullName, email: user.email } });
  res.json({ deleted: true });
}));

router.delete('/users/:id', wrap(async (req, res) => {
  const user = await User.findOne({ _id: oid(req.params.id), kind: { $ne: 'personal' } }); // personal accounts: from the Nominal Roll
  if (!user) throw new HttpError(404, 'User not found.');
  if (String(user._id) === String(req.user._id)) throw new HttpError(400, 'You cannot deactivate your own account.');
  user.active = false;
  await user.save();
  await audit.log(req, 'user_deactivated', { details: { username: user.username } });
  res.json({ user: user.toSafeJSON() });
}));

// ── Units ──
// New units are either another Court Registry (numbered automatically,
// with the registry forms) or an "Other Unit" (Probate, Accounts, Open
// Registry, ...) whose forms the admin picks under Form Access. Appeals and
// Execution exist once each and are not added here.
router.post('/units', wrap(async (req, res) => {
  const type = req.body.type || 'registry';
  if (!['registry', 'general'].includes(type)) throw new HttpError(400, 'Choose Court Registry or Other Unit.');
  const name = String(req.body.name || '').trim().slice(0, 80);
  if (!name) throw new HttpError(400, 'Unit name is required.');
  let key, courtNo;
  if (type === 'registry') {
    const nums = (await Unit.find({ type: 'registry' })).map(u => u.courtNo || 0);
    courtNo = Math.max(0, ...nums) + 1;
    key = 'hc' + courtNo;
  } else {
    const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'unit';
    key = base;
    for (let i = 2; await Unit.exists({ key }); i++) key = `${base}_${i}`;
  }
  if (await Unit.exists({ key })) throw new HttpError(409, 'A unit with that key already exists.');
  let allowedForms = null;
  if (Array.isArray(req.body.allowedForms) && req.body.allowedForms.length) {
    allowedForms = [...new Set(req.body.allowedForms.map(String))];
    if (allowedForms.some(f => !catalogue.forms[f])) throw new HttpError(400, 'Unknown form.');
  }
  const unit = await Unit.create({ key, type, name, courtNo, allowedForms });
  await audit.log(req, 'unit_created', { unitKey: key, details: { type, name } });
  res.status(201).json({ unit });
}));

// What a unit holds: its forms, the cases of a court (now or before a
// reassignment), its diary dates, and the users in it.
async function unitUse(key) {
  const { Record, Case, DiaryEntry, CaseProcess, CaseDocument } = require('../models');
  const [records, awaiting, cases, pending, dates, processes, documents, users] = await Promise.all([
    Record.countDocuments({ unitKey: key }),
    Record.countDocuments({ unitKey: key, status: 'pending' }),
    Case.countDocuments({ $or: [{ assignedUnit: key }, { proposedUnit: key }, { 'formerUnits.unitKey': key }] }),
    Case.countDocuments({ assignedUnit: key, status: { $in: ['assigned', 'dispatched', 'received'] } }),
    DiaryEntry.countDocuments({ unitKey: key }),
    CaseProcess.countDocuments({ unitKey: key }),
    CaseDocument.countDocuments({ unitKey: key }),
    User.countDocuments({ unitKeys: key })
  ]);
  return { records, awaiting, cases, pending, dates, processes, documents, users, used: records + cases + dates + processes + documents > 0 };
}
// Units the system makes itself; they may be switched off but not deleted.
const BUILT_IN = ['process', 'appeals', 'execution', 'marriage', 'personnel'];

// Every unit, active or not, with what it holds (Settings, Units).
router.get('/units', wrap(async (req, res) => {
  const ORDER = { process: -1, registry: 0, appeals: 1, execution: 2, marriage: 3, personnel: 4, general: 5 };
  const units = (await Unit.find().lean()).sort((a, b) => (b.active - a.active) || ((ORDER[a.type] ?? 9) - (ORDER[b.type] ?? 9)) || ((a.courtNo || 0) - (b.courtNo || 0)) || a.name.localeCompare(b.name));
  const out = [];
  for (const u of units) {
    const use = await unitUse(u.key);
    out.push({ key: u.key, type: u.type, name: u.name, courtNo: u.courtNo, active: u.active !== false, use,
      canDeactivate: u.type !== 'process', canDelete: !BUILT_IN.includes(u.type) && !use.used });
  }
  res.json({ units: out });
}));

router.patch('/units/:key', wrap(async (req, res) => {
  const unit = await Unit.findOne({ key: req.params.key });
  if (!unit) throw new HttpError(404, 'Unit not found.');
  if (req.body.name !== undefined) unit.name = String(req.body.name).trim() || unit.name;
  let switched = null;
  if (req.body.active !== undefined && !!req.body.active !== (unit.active !== false)) {
    if (!req.body.active) {
      // Switched off: gone from the menus and from new work; what it holds stays.
      if (unit.type === 'process') throw new HttpError(409, 'The Process Registry cannot be deactivated: every new case is filed through it.');
      const use = await unitUse(unit.key);
      if (use.pending) throw new HttpError(409, `${unit.name} still has ${use.pending} case(s) pending. Have the Hon. Chief Judge reassign them to another court first, or record their disposal.`);
      if (use.awaiting) throw new HttpError(409, `${unit.name} has ${use.awaiting} form(s) awaiting signature. Have them signed, returned or withdrawn first.`);
    }
    unit.active = !!req.body.active;
    switched = unit.active ? 'unit_activated' : 'unit_deactivated';
  }
  if (req.body.allowedForms !== undefined) {
    if (req.body.allowedForms === null) unit.allowedForms = null;
    else {
      const forms = [...new Set((req.body.allowedForms || []).map(String))];
      if (!forms.length) throw new HttpError(400, 'Select at least one form.');
      if (forms.some(f => !catalogue.forms[f])) throw new HttpError(400, 'Unknown form.');
      unit.allowedForms = forms;
    }
  }
  await unit.save();
  await audit.log(req, switched || 'unit_updated', { unitKey: unit.key, details: { name: unit.name } });
  res.json({ unit });
}));

// Deleted for good: only a unit never used (a test, or one added by
// mistake), and not one the system makes itself. A unit that holds anything
// is deactivated instead, so its records stay readable.
router.delete('/units/:key', wrap(async (req, res) => {
  const unit = await Unit.findOne({ key: req.params.key });
  if (!unit) throw new HttpError(404, 'Unit not found.');
  if (BUILT_IN.includes(unit.type)) throw new HttpError(409, `${unit.name} is part of the system and cannot be deleted. Deactivate it instead.`);
  const use = await unitUse(unit.key);
  if (use.used) throw new HttpError(409, `${unit.name} has been used (forms, cases, diary dates or documents), so it cannot be deleted. Deactivate it instead; its records stay readable.`);
  await User.updateMany({ unitKeys: unit.key }, { $pull: { unitKeys: unit.key } });
  await Unit.deleteOne({ _id: unit._id });
  await audit.log(req, 'unit_deleted', { unitKey: unit.key, details: { name: unit.name, type: unit.type, usersRemoved: use.users } });
  res.json({ deleted: true });
}));

// ── Signing rules per form ──
router.put('/forms/:formType/signers', wrap(async (req, res) => {
  const { formType } = req.params;
  if (!catalogue.forms[formType]) throw new HttpError(404, 'Unknown form.');
  const signers = (req.body.signers || []).map((s, i) => ({
    role: String(s.role || ''),
    label: String(s.label || SIGNER_ROLES[s.role] || '').trim().slice(0, 80),
    after: i > 0 && !!s.after // the first line has nothing above it to wait for
  }));
  if (signers.length > 4) throw new HttpError(400, 'A form can have at most 4 signature lines.');
  if (signers.some(s => !SIGNER_ROLES[s.role] || !s.label)) throw new HttpError(400, 'Each signature line needs a valid role and label.');
  const cfg = await FormConfig.findOneAndUpdate({ formType }, { signers }, { new: true, upsert: true });
  await audit.log(req, 'form_signers_updated', { details: { formType, signers } });
  res.json({ formType, signers: cfg.signers });
}));

// ── Overview and backup ──
router.get('/stats', wrap(async (req, res) => {
  const { Record } = require('../models');
  const [users, activeUsers, signers, units, byStatus] = await Promise.all([
    // Work accounts, as Settings, Users lists them (personal staff accounts are on the Nominal Roll).
    User.countDocuments({ kind: { $ne: 'personal' } }), User.countDocuments({ kind: { $ne: 'personal' }, active: true }),
    User.countDocuments({ kind: { $ne: 'personal' }, active: true, 'signerRoles.0': { $exists: true } }),
    Unit.countDocuments({ active: true }),
    Record.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }])
  ]);
  res.json({ users, activeUsers, signers, units, records: Object.fromEntries(byStatus.map(r => [r._id, r.n])) });
}));

// Full JSON backup of records (signature images are not included; they
// stay in Cloudinary). Atlas also keeps its own automatic backups.
router.get('/export', wrap(async (req, res) => {
  const { Record } = require('../models');
  await audit.log(req, 'backup_exported');
  res.set('Content-Type', 'application/json');
  res.set('Content-Disposition', `attachment; filename="gshc_records_${new Date().toISOString().slice(0, 10)}.json"`);
  res.write('[');
  let first = true;
  for await (const r of Record.find().sort({ createdAt: 1 }).select('-slots.signatures.image').lean().cursor()) {
    res.write((first ? '' : ',') + JSON.stringify(r));
    first = false;
  }
  res.end(']');
}));

// ── Automatic backups ──
router.get('/backups', wrap(async (req, res) => {
  const { Backup, DocumentCopy } = require('../models');
  const [backups, copies, copiesSaved] = await Promise.all([
    Backup.find({ deleted: false }).sort({ at: -1 }).limit(40).lean(),
    DocumentCopy.countDocuments(), DocumentCopy.countDocuments({ backedUpAt: { $exists: true } })
  ]);
  res.json({ ...backup.status(), copies, copiesSaved,
    backups: backups.map(b => ({ id: b._id, at: b.at, ok: b.ok, reason: b.reason, by: b.by, bytes: b.bytes,
      records: b.counts ? b.counts.records : undefined, copiesAdded: b.copiesAdded, error: b.error })) });
}));

router.post('/backups', wrap(async (req, res) => {
  let entry;
  try { entry = await backup.run({ reason: 'manual', by: req.user.username }); }
  catch (e) { throw Object.assign(new HttpError(e.status || 500, e.message), { expose: true }); }
  await audit.log(req, 'backup_run', { details: { file: entry.file } });
  res.status(201).json({ backup: { id: entry._id, at: entry.at, ok: entry.ok, bytes: entry.bytes, copiesAdded: entry.copiesAdded } });
}));

router.get('/backups/:id/download', wrap(async (req, res) => {
  const { Backup } = require('../models');
  const entry = await Backup.findOne({ _id: oid(req.params.id), ok: true, deleted: false });
  if (!entry) throw new HttpError(404, 'That backup is no longer kept.');
  let buffer;
  try { buffer = await backup.read(entry); }
  catch (e) { throw Object.assign(new HttpError(e.status || 502, e.message), { expose: true }); }
  await audit.log(req, 'backup_downloaded', { details: { file: entry.file } });
  res.set('Content-Type', 'application/gzip');
  res.set('Content-Disposition', `attachment; filename="${entry.file.split('/').pop()}"`);
  res.set('Cache-Control', 'private, no-store');
  res.send(buffer);
}));

// ── Clearing everything made in training before full use (once only) ──
router.get('/test-data', wrap(async (req, res) => {
  const testData = require('../services/testData');
  res.json({ ...(await testData.status(req.user._id)), confirmWord: testData.CONFIRM });
}));

router.post('/test-data/clear', wrap(async (req, res) => {
  const testData = require('../services/testData');
  let r;
  try { r = await testData.clear({ confirm: req.body.confirm, by: req.user.username, keepUserId: req.user._id }); }
  catch (e) { throw Object.assign(new HttpError(e.status || 500, e.message), { expose: true }); }
  await audit.log(req, 'test_data_cleared', { details: { ...r.counts, backupFile: r.backupFile } });
  res.json(r);
}));

// ── Audit log ──
router.get('/audit', wrap(async (req, res) => {
  const q = {};
  if (req.query.action) q.action = String(req.query.action);
  if (req.query.username) q.username = String(req.query.username).toLowerCase();
  if (req.query.record && mongoose.isValidObjectId(req.query.record)) q.record = req.query.record;
  const limit = Math.min(parseInt(req.query.limit, 10) || 100, 500);
  const entries = await AuditLog.find(q).sort({ at: -1 }).limit(limit);
  res.json({ entries });
}));

module.exports = router;
