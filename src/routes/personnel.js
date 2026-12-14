/*
 * src/routes/personnel.js — the Nominal Roll of the Directorate of
 * Personnel: one record per member of staff (PSN unique), the record of
 * service, the documents folder and photo, the officers due to retire, the
 * import of a roll from Excel, and the settings (stations, ranks, cadres,
 * kinds of documents).
 *
 * personnel_view sees the roll; personnel_edit (Secret Registry staff, and
 * those the administrator gives it) also changes it and opens confidential
 * documents. Every opening of a record is in the audit log.
 */
const express = require('express');
const multer = require('multer');
const mongoose = require('mongoose');
const { Staff, StaffDocument, User, STAFF_STATUSES, addYears, retirement } = require('../models');
const personnel = require('../services/personnel');
const account = require('../services/personalAccount');
const personnelImport = require('../services/personnelImport');
const fileStore = require('../services/fileStore');
const audit = require('../services/audit');
const { HttpError, requireLogin, isAdmin } = require('../middleware/auth');

const { disposition } = require('../services/download');
const router = express.Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
router.use(requireLogin);
const sheetUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1 } }).single('file');
const docMulter = multer({ storage: multer.memoryStorage(), limits: { fileSize: fileStore.DOC_MAX_BYTES, files: 1 } }).single('file');
const docUpload = (req, res, next) => docMulter(req, res, (err) => next(err && err.code === 'LIMIT_FILE_SIZE'
  ? new HttpError(400, 'The file must be under 10 MB. Scan at 200 dpi in greyscale, or upload a long document in parts.') : err));

// In the Directorate of Personnel unit, with the privilege to view or edit the roll.
const inDirectorate = (u) => isAdmin(u) || u.unitKeys.includes('personnel');
const canEdit = (u) => isAdmin(u) || (inDirectorate(u) && u.privileges.includes('personnel_edit'));
const canView = (u) => canEdit(u) || (inDirectorate(u) && u.privileges.includes('personnel_view'));
const mustView = (req) => { if (!canView(req.user)) throw new HttpError(403, 'The Nominal Roll is for the Directorate of Personnel and those the administrator allows.'); };
const mustEdit = (req) => { if (!canEdit(req.user)) throw new HttpError(403, 'Only those allowed to edit the Nominal Roll (Secret Registry staff) can change it.'); };
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const today = () => new Date().toISOString().slice(0, 10);
const long = (d) => d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const IN_SERVICE = ['in_service', 'on_leave', 'suspended'];

// Whole years between two dates.
function years(from, to = today()) {
  if (!DAY.test(from || '')) return null;
  let n = Number(to.slice(0, 4)) - Number(from.slice(0, 4));
  if (to.slice(5) < from.slice(5)) n--;
  return n;
}
const LIST_FIELDS = 'psn name title sex rank cadre portfolio gl step qualification dob dofa dopa confirmedOn lga station contract contractEnds status retiresOn retiresBy checkDates photo.contentType updatedAt';
function brief(s) {
  return {
    id: String(s._id), psn: s.psn, name: s.name, title: s.title || '', sex: s.sex, rank: s.rank, cadre: s.cadre, portfolio: s.portfolio || '', gl: s.gl, step: s.step,
    qualification: s.qualification, dob: s.dob, dofa: s.dofa, dopa: s.dopa, confirmedOn: s.confirmedOn, lga: s.lga, station: s.station,
    contract: !!s.contract, contractEnds: s.contractEnds, status: s.status, statusLabel: personnel.STATUS_LABELS[s.status] || s.status,
    retiresOn: s.retiresOn, retiresBy: s.retiresBy, age: years(s.dob), service: years(s.dofa), checkDates: !!s.checkDates,
    // Both expected dates, for the Staff List: 60 years of age, 35 years of service.
    retiresByAge: addYears(s.dob, 60) || '', retiresByService: addYears(s.dofa, 35) || '',
    hasPhoto: !!(s.photo && s.photo.contentType)
  };
}
function full(s, u) {
  return {
    ...brief(s), qualifications: s.qualifications || [], phone: s.phone, email: s.email, address: s.address,
    nextOfKin: s.nextOfKin || { name: '', relationship: '', phone: '' }, statusDate: s.statusDate,
    user: s.user ? String(s.user) : null, workUser: s.workUser ? String(s.workUser) : null,
    history: [...(s.history || [])].reverse(), createdAt: s.createdAt, createdByName: s.createdByName, updatedByName: s.updatedByName,
    canEdit: canEdit(u), canManageAccount: account.mayManage(u),
    datesLocked: !s.checkDates
  };
}
async function load(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'Staff record not found.');
  const s = await Staff.findById(id);
  if (!s) throw new HttpError(404, 'Staff record not found.');
  return s;
}

// ── Settings ──
router.get('/settings', wrap(async (req, res) => {
  mustView(req);
  res.json({ ...(await personnel.getSettings()), lgas: personnel.LGAS, gls: personnel.GLS, statuses: STAFF_STATUSES.map(k => ({ key: k, label: personnel.STATUS_LABELS[k] })),
    me: { canEdit: canEdit(req.user), admin: isAdmin(req.user) } });
}));
router.put('/settings', wrap(async (req, res) => {
  if (!isAdmin(req.user)) throw new HttpError(403, 'Only an administrator changes the personnel settings.');
  const s = await personnel.setSettings(req.body || {});
  await personnel.rematchStaff(); // the officers follow the ranks and cadres
  await audit.log(req, 'personnel_settings_changed', { details: { stations: s.stations.length, ranks: s.ranks.length } });
  res.json(s);
}));

// ── The roll ──
router.get('/staff', wrap(async (req, res) => {
  mustView(req);
  const q = {};
  for (const k of ['station', 'cadre', 'gl', 'lga', 'rank']) if (req.query[k]) q[k] = String(req.query[k]);
  if (req.query.status === 'serving') q.status = { $in: IN_SERVICE };
  else if (req.query.status) q.status = String(req.query.status);
  if (req.query.sex) q.sex = String(req.query.sex);
  if (req.query.contract === '1') q.contract = true;
  if (req.query.checkDates === '1') q.checkDates = true;
  if (req.query.q) {
    const rx = new RegExp(escapeRegex(String(req.query.q).trim().slice(0, 80)), 'i');
    q.$or = [{ name: rx }, { psn: rx }, { rank: rx }, { station: rx }];
  }
  const list = await Staff.find(q, LIST_FIELDS).sort({ name: 1 }).limit(10000).lean();
  res.json({ staff: list.map(brief), total: await Staff.countDocuments({}) });
}));

// Officers in service who retire within the months asked for (or are past it).
router.get('/due-to-retire', wrap(async (req, res) => {
  mustView(req);
  const months = Math.min(60, Math.max(1, Number(req.query.months) || 12));
  const d = new Date(); d.setMonth(d.getMonth() + months);
  const until = d.toISOString().slice(0, 10);
  const list = await Staff.find({ status: { $in: IN_SERVICE }, retiresOn: { $ne: '', $lte: until } }, LIST_FIELDS).sort({ retiresOn: 1 }).lean();
  res.json({ months, until, staff: list.map(brief) });
}));

router.get('/staff/:id', wrap(async (req, res) => {
  mustView(req);
  const s = await load(req.params.id);
  await audit.log(req, 'staff_record_opened', { details: { staffId: String(s._id), psn: s.psn } });
  res.json({ staff: { ...full(s, req.user), account: await account.describe(s) } });
}));

const TEXT = { name: 200, title: 40, rank: 120, cadre: 60, portfolio: 80, qualification: 200, lga: 40, station: 120, phone: 40, email: 120, address: 300 };
const DATE_FIELDS = ['dob', 'dofa', 'dopa', 'confirmedOn', 'contractEnds'];
const LOCKED_DATES = ['dob', 'dofa']; // retirement is worked from these
const LABEL = { psn: 'PSN', name: 'Name', title: 'Title', sex: 'Sex', rank: 'Rank', cadre: 'Cadre', portfolio: 'Portfolio', gl: 'GL', step: 'Step', qualification: 'Highest qualification',
  dob: 'Date of birth', dofa: 'Date of first appointment', dopa: 'Date of present appointment', confirmedOn: 'Date of confirmation', lga: 'LGA',
  station: 'Station', contract: 'Contract', contractEnds: 'Contract end date', phone: 'Phone', email: 'Email', address: 'Address', nextOfKin: 'Next of kin',
  qualifications: 'Qualifications', workUser: 'Work account' };
async function clean(body, s) {
  const out = {};
  if (body.psn !== undefined) {
    out.psn = String(body.psn || '').trim().slice(0, 40);
    if (!out.psn) throw new HttpError(400, 'Enter the PSN.');
  }
  for (const [k, max] of Object.entries(TEXT)) if (body[k] !== undefined) out[k] = String(body[k] || '').trim().replace(/\s+/g, ' ').slice(0, max);
  if (out.name !== undefined && !out.name) throw new HttpError(400, 'Enter the name.');
  if (out.email !== undefined) out.email = out.email.toLowerCase();
  if (out.lga && !personnel.LGAS.includes(out.lga)) throw new HttpError(400, 'Choose the local government from the list.');
  if (out.rank !== undefined && body.cadre === undefined) {
    // "DCR Litigation": the rank, and the portfolio apart.
    const split = personnel.splitPortfolio(out.rank);
    if (split) { out.rank = split.rank; if (body.portfolio === undefined || !out.portfolio) out.portfolio = split.portfolio; }
    const r = personnel.rankFinder(s.ranks)(out.rank);
    if (r) { out.rank = r.name; out.cadre = r.cadre; }
  }
  if (body.sex !== undefined) { out.sex = ['M', 'F'].includes(body.sex) ? body.sex : ''; }
  if (body.gl !== undefined) {
    out.gl = body.gl ? personnel.readGl(body.gl) : '';
    if (out.gl === null) throw new HttpError(400, 'Choose the grade level (01 to 17, or Cons.; there is no GL 11).');
  }
  if (body.step !== undefined) {
    out.step = body.step === '' || body.step === null ? null : Number(body.step);
    if (out.step !== null && !(Number.isInteger(out.step) && out.step >= 1 && out.step <= 15)) throw new HttpError(400, 'The step is a number from 1 to 15.');
  }
  for (const k of DATE_FIELDS) if (body[k] !== undefined) {
    out[k] = String(body[k] || '');
    if (out[k] && !DAY.test(out[k])) throw new HttpError(400, `Enter the ${LABEL[k].toLowerCase()} as a date.`);
  }
  if (body.contract !== undefined) out.contract = !!body.contract;
  if (body.nextOfKin !== undefined) {
    const n = body.nextOfKin || {};
    out.nextOfKin = { name: String(n.name || '').trim().slice(0, 200), relationship: String(n.relationship || '').trim().slice(0, 60), phone: String(n.phone || '').trim().slice(0, 40) };
  }
  if (body.qualifications !== undefined) {
    out.qualifications = (Array.isArray(body.qualifications) ? body.qualifications : []).slice(0, 20)
      .map(x => ({ name: String(x.name || '').trim().slice(0, 200), institution: String(x.institution || '').trim().slice(0, 200), year: String(x.year || '').trim().slice(0, 10) }))
      .filter(x => x.name);
  }
  return out;
}
const shown = (k, v) => v === true ? 'Yes' : v === false ? 'No' : DATE_FIELDS.includes(k) ? long(v) : k === 'nextOfKin' ? [v.name, v.relationship, v.phone].filter(Boolean).join(', ')
  : k === 'qualifications' ? v.map(x => x.name).join('; ') : v == null || v === '' ? 'blank' : String(v);

router.post('/staff', wrap(async (req, res) => {
  mustEdit(req);
  const fields = await clean({ psn: '', name: '', ...req.body }, await personnel.getSettings());
  if (await Staff.exists({ psn: fields.psn })) throw new HttpError(409, `PSN ${fields.psn} is already on the roll.`);
  const s = new Staff({ ...fields, createdByName: req.user.fullName,
    history: [{ kind: 'entered', date: today(), text: 'Entered on the Nominal Roll', byName: req.user.fullName, at: new Date() }] });
  await s.save();
  await audit.log(req, 'staff_record_added', { details: { staffId: String(s._id), psn: s.psn } });
  res.status(201).json({ staff: full(s, req.user) });
}));

// A correction: the changes are written into the record of service.
router.put('/staff/:id', wrap(async (req, res) => {
  mustEdit(req);
  const s = await load(req.params.id);
  const fields = await clean(req.body || {}, await personnel.getSettings());
  if (fields.psn && fields.psn !== s.psn && await Staff.exists({ psn: fields.psn })) throw new HttpError(409, `PSN ${fields.psn} is already on the roll.`);
  // The officer's work account (for a unit's work), linked by the administrator
  // so they never act on their own leave. (Their personal account is made
  // from the record, under Personal Account.)
  const wu = req.body.workUser !== undefined ? req.body.workUser : req.body.user;
  if (wu !== undefined && isAdmin(req.user)) {
    const id = wu && mongoose.isValidObjectId(wu) ? wu : null;
    if (id && !(await User.exists({ _id: id, kind: { $ne: 'personal' } }))) throw new HttpError(400, 'Choose a work account.');
    if (String(s.workUser || '') !== String(id || '')) { fields.workUser = id; }
  }
  const isLink = (k) => k === 'workUser';
  const changes = Object.keys(fields).filter(k => JSON.stringify(isLink(k) ? String(s.workUser || '') : s.toObject()[k] ?? '') !== JSON.stringify(isLink(k) ? String(fields.workUser || '') : fields[k] ?? ''));
  if (!changes.length) return res.json({ staff: full(s, req.user) });
  // The dates retirement is worked from are locked once filled, so they
  // cannot be changed to move a retirement. The one exception: dates the
  // import was not sure of, until they are checked against the documents.
  const locked = changes.filter(k => LOCKED_DATES.includes(k) && s[k] && !s.checkDates);
  if (locked.length) throw new HttpError(409, `${locked.map(k => LABEL[k]).join(' and ')} cannot be changed once entered: ${locked.length > 1 ? 'they decide' : 'it decides'} the date of retirement.`);
  const text = changes.map(k => isLink(k) ? `${LABEL.workUser} ${fields.workUser ? 'linked' : 'unlinked'}` : `${LABEL[k] || k}: ${shown(k, s.toObject()[k])} to ${shown(k, fields[k])}`).join('; ');
  Object.assign(s, fields, { updatedByName: req.user.fullName });
  if (changes.some(k => DATE_FIELDS.includes(k))) s.checkDates = false;
  s.history.push({ kind: 'correction', date: today(), text: `Corrected: ${text}`.slice(0, 1500), byName: req.user.fullName, at: new Date() });
  await s.save();
  await audit.log(req, 'staff_record_corrected', { details: { staffId: String(s._id), psn: s.psn, fields: changes } });
  res.json({ staff: full(s, req.user) });
}));

// The dates checked and found right, with nothing to change.
router.post('/staff/:id/dates-checked', wrap(async (req, res) => {
  mustEdit(req);
  const s = await load(req.params.id);
  s.checkDates = false;
  s.history.push({ kind: 'correction', date: today(), text: 'Dates checked against the documents and found right', byName: req.user.fullName, at: new Date() });
  await s.save();
  res.json({ staff: full(s, req.user) });
}));

// The record of service: a promotion, a posting, confirmation, a change of status, or a note.
router.post('/staff/:id/events', wrap(async (req, res) => {
  mustEdit(req);
  const s = await load(req.params.id);
  const set = await personnel.getSettings();
  const b = req.body || {};
  const date = DAY.test(b.date || '') ? b.date : null;
  if (!date) throw new HttpError(400, 'Enter the date.');
  const note = String(b.note || '').trim().slice(0, 500);
  let text;
  if (b.kind === 'promotion') {
    const gl = personnel.readGl(b.gl);
    if (!gl) throw new HttpError(400, 'Choose the new grade level.');
    const r = String(b.rank || '').trim().slice(0, 120);
    if (!r) throw new HttpError(400, 'Enter the new rank.');
    const found = personnel.rankFinder(set.ranks)(r);
    const step = b.step === '' || b.step == null ? null : Number(b.step);
    text = `Promoted to ${found ? found.name : r}, GL ${gl}${step ? ` step ${step}` : ''} (from ${s.rank || 'no rank'}, GL ${s.gl || 'blank'})`;
    Object.assign(s, { rank: found ? found.name : r, cadre: found ? found.cadre : s.cadre, gl, step: Number.isInteger(step) ? step : s.step, dopa: date });
  } else if (b.kind === 'posting') {
    const st = String(b.station || '').trim().slice(0, 120);
    if (!st) throw new HttpError(400, 'Choose the station.');
    if (st === s.station) throw new HttpError(400, `The officer is already at ${st}.`);
    text = `Posted to ${st}${s.station ? ` (from ${s.station})` : ''}`;
    s.station = st;
  } else if (b.kind === 'confirmation') {
    text = 'Appointment confirmed';
    s.confirmedOn = date;
  } else if (b.kind === 'status') {
    if (!STAFF_STATUSES.includes(b.status)) throw new HttpError(400, 'Choose the status.');
    if (b.status === s.status) throw new HttpError(400, 'That is the status already.');
    text = `${personnel.STATUS_LABELS[b.status]} (was ${personnel.STATUS_LABELS[s.status]})`;
    Object.assign(s, { status: b.status, statusDate: date });
  } else if (b.kind === 'note') {
    if (!note) throw new HttpError(400, 'Write the note.');
    text = 'Note';
  } else throw new HttpError(400, 'Unknown entry.');
  s.history.push({ kind: b.kind, date, text: note && b.kind !== 'note' ? `${text}. ${note}` : b.kind === 'note' ? note : text, byName: req.user.fullName, at: new Date() });
  s.updatedByName = req.user.fullName;
  await s.save();
  await audit.log(req, `staff_${b.kind}`, { details: { staffId: String(s._id), psn: s.psn, text } });
  res.json({ staff: full(s, req.user) });
}));

// Removed only by an administrator: for a record entered by mistake.
router.delete('/staff/:id', wrap(async (req, res) => {
  if (!isAdmin(req.user)) throw new HttpError(403, 'Only an administrator removes a staff record.');
  const s = await load(req.params.id);
  const docs = await StaffDocument.find({ staff: s._id });
  await Promise.all(docs.map(d => fileStore.remove(d.file)));
  await StaffDocument.deleteMany({ staff: s._id });
  if (s.photo) await fileStore.remove(s.photo);
  await s.deleteOne();
  await audit.log(req, 'staff_record_removed', { details: { psn: s.psn, name: s.name, documents: docs.length } });
  res.json({ ok: true });
}));

// ── Photo (optional) ──
router.post('/staff/:id/photo', docUpload, wrap(async (req, res) => {
  mustEdit(req);
  const s = await load(req.params.id);
  if (!req.file) throw new HttpError(400, 'Choose the photo.');
  if (req.file.size > 2 * 1024 * 1024) throw new HttpError(400, 'The photo must be under 2 MB.');
  let file;
  try { file = await fileStore.save(req.file.buffer, req.file.originalname, 'staff-photos'); }
  catch (e) { throw Object.assign(new HttpError(e.status || 500, e.message), { expose: true }); }
  if (!/^image\//.test(file.contentType)) { await fileStore.remove(file); throw new HttpError(400, 'The photo must be a PNG or JPEG picture.'); }
  if (s.photo) await fileStore.remove(s.photo);
  s.photo = file;
  await s.save();
  res.json({ staff: full(s, req.user) });
}));
router.get('/staff/:id/photo', wrap(async (req, res) => {
  mustView(req);
  const s = await load(req.params.id);
  const f = s.photo && await fileStore.read(s.photo);
  if (!f) throw new HttpError(404, 'No photo.');
  res.set({ 'Content-Type': f.contentType, 'Cache-Control': 'private, no-store' }).send(f.buffer);
}));
router.delete('/staff/:id/photo', wrap(async (req, res) => {
  mustEdit(req);
  const s = await load(req.params.id);
  if (s.photo) await fileStore.remove(s.photo);
  s.photo = null;
  await s.save();
  res.json({ staff: full(s, req.user) });
}));

// ── Documents folder ──
const serializeDoc = (d, u) => {
  const open = !d.confidential || canEdit(u);
  return { id: String(d._id), title: open ? d.title : 'Confidential document', docType: open ? d.docType : '', date: d.date || '', confidential: !!d.confidential,
    name: open ? d.file.name : '', contentType: d.file.contentType, bytes: d.file.bytes, uploadedByName: d.uploadedByName, uploadedAt: d.createdAt,
    url: open ? `/api/personnel/documents/${d._id}/file` : null, canDelete: isAdmin(u) || (String(d.uploadedBy) === String(u._id) && new Date(d.createdAt).toDateString() === new Date().toDateString()) };
};
router.get('/staff/:id/documents', wrap(async (req, res) => {
  mustView(req);
  const s = await load(req.params.id);
  const docs = await StaffDocument.find({ staff: s._id }).sort({ date: 1, createdAt: 1 });
  res.json({ documents: docs.map(d => serializeDoc(d, req.user)), canUpload: canEdit(req.user), docTypes: (await personnel.getSettings()).docTypes });
}));
router.post('/staff/:id/documents', docUpload, wrap(async (req, res) => {
  mustEdit(req);
  const s = await load(req.params.id);
  if (!req.file) throw new HttpError(400, 'Choose the scanned document (PDF or photo).');
  let docType = String(req.body.docType || '').trim().slice(0, 80);
  if (docType === 'Others') docType = String(req.body.other || '').trim().slice(0, 80);
  const title = String(req.body.title || '').trim().slice(0, 200) || docType;
  if (!title) throw new HttpError(400, 'Give the document a title or choose its type.');
  let file;
  try { file = await fileStore.save(req.file.buffer, req.file.originalname, 'documents'); }
  catch (e) { throw Object.assign(new HttpError(e.status || 500, e.message), { expose: true }); }
  const d = await StaffDocument.create({ staff: s._id, title, docType, date: DAY.test(req.body.date || '') ? req.body.date : undefined,
    confidential: req.body.confidential === '1' || req.body.confidential === 'true', file, uploadedBy: req.user._id, uploadedByName: req.user.fullName });
  await audit.log(req, 'staff_document_added', { details: { staffId: String(s._id), psn: s.psn, documentId: String(d._id), title, confidential: d.confidential } });
  res.status(201).json({ document: serializeDoc(d, req.user) });
}));
async function loadDoc(req) {
  mustView(req);
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Document not found.');
  const d = await StaffDocument.findById(req.params.id);
  if (!d) throw new HttpError(404, 'Document not found.');
  return d;
}
router.get('/documents/:id/file', wrap(async (req, res) => {
  const d = await loadDoc(req);
  if (d.confidential && !canEdit(req.user)) throw new HttpError(403, 'This document is confidential.');
  const f = await fileStore.read(d.file);
  if (!f) throw new HttpError(404, 'The document file is missing.');
  await audit.log(req, 'staff_document_opened', { details: { staffId: String(d.staff), documentId: String(d._id), confidential: d.confidential } });
  res.set({ 'Content-Type': f.contentType, 'Content-Disposition': disposition('inline', d.file.name, 'document'), 'Cache-Control': 'private, no-store' }).send(f.buffer);
}));
router.delete('/documents/:id', wrap(async (req, res) => {
  const d = await loadDoc(req);
  if (!serializeDoc(d, req.user).canDelete) throw new HttpError(403, 'The person who added a document can remove it the same day; after that, only an administrator.');
  await fileStore.remove(d.file);
  await d.deleteOne();
  await audit.log(req, 'staff_document_removed', { details: { staffId: String(d.staff), title: d.title } });
  res.json({ ok: true });
}));

// ── Import a roll from Excel or CSV: checked first, then saved ──
router.post('/import', sheetUpload, wrap(async (req, res) => {
  mustEdit(req);
  if (!req.file) throw new HttpError(400, 'Choose the Excel or CSV file of the roll.');
  if (req.body.fill === '1') {
    const r = await personnelImport.fill(req.file.buffer, req.file.originalname, req.user);
    await audit.log(req, 'nominal_roll_filled', { details: { file: req.file.originalname, officers: r.officers, details: r.details } });
    return res.json(r);
  }
  if (req.body.commit === '1') {
    const r = await personnelImport.commit(req.file.buffer, req.file.originalname, req.user);
    await audit.log(req, 'nominal_roll_imported', { details: { file: req.file.originalname, added: r.added, failed: r.failed.length } });
    return res.json(r);
  }
  const a = await personnelImport.analyse(req.file.buffer, req.file.originalname);
  res.json({ ...a, rows: a.rows.map(({ doc, ...x }) => x) });
}));

// The check of a roll file as an Excel report (nothing is saved).
router.post('/import/report', sheetUpload, wrap(async (req, res) => {
  mustEdit(req);
  if (!req.file) throw new HttpError(400, 'Choose the Excel or CSV file of the roll.');
  const r = await personnelImport.report(req.file.buffer, req.file.originalname);
  const name = `roll-check-${new Date().toISOString().slice(0, 10)}.xlsx`;
  res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').set('Content-Disposition', `attachment; filename="${name}"`).send(r.file);
}));

// ── Correcting a locked date (date of birth, date of first appointment) ──
// Only the Director Personnel or the administrator, with the reason and a
// scan of the supporting document (birth certificate, first appointment
// letter). The scan goes into the officer's folder; the old and the new
// date, the reason and who corrected it go into the record of service and
// the audit log. The retirement date is worked out again.
router.post('/staff/:id/date-correction', docUpload, wrap(async (req, res) => {
  if (!account.mayManage(req.user)) throw new HttpError(403, 'Only the Director Personnel or the administrator corrects a locked date.');
  const s = await load(req.params.id);
  const field = String(req.body.field || '');
  if (!LOCKED_DATES.includes(field)) throw new HttpError(400, 'Choose the date to correct: date of birth or date of first appointment.');
  const value = String(req.body.value || '');
  if (!DAY.test(value)) throw new HttpError(400, 'Enter the correct date.');
  if (value > today()) throw new HttpError(400, 'The date cannot be in the future.');
  if (value === s[field]) throw new HttpError(400, `That is already the ${LABEL[field].toLowerCase()} on the record.`);
  const reason = String(req.body.reason || '').trim().slice(0, 500);
  if (!reason) throw new HttpError(400, 'Give the reason for the correction.');
  if (!req.file) throw new HttpError(400, 'Attach a scan of the supporting document (PDF or photo).');
  let file;
  try { file = await fileStore.save(req.file.buffer, req.file.originalname, 'documents'); }
  catch (e) { throw Object.assign(new HttpError(e.status || 500, e.message), { expose: true }); }
  const title = String(req.body.title || '').trim().slice(0, 200) || `Evidence for the correction of the ${LABEL[field].toLowerCase()}`;
  const doc = await StaffDocument.create({ staff: s._id, title, docType: 'Date correction', date: today(), confidential: false, file,
    uploadedBy: req.user._id, uploadedByName: req.user.fullName });
  const before = s[field], wasRetiring = s.retiresOn;
  s[field] = value;
  s.checkDates = false;
  s.updatedByName = req.user.fullName;
  const r = retirement(s); s.retiresOn = r.date; s.retiresBy = r.by; // worked out again
  s.history.push({ kind: 'correction', date: today(), byName: req.user.fullName, at: new Date(),
    text: `${LABEL[field]} corrected from ${shown(field, before) || 'none'} to ${shown(field, value)}. Reason: ${reason}. Supporting document: ${title}.${s.retiresOn !== wasRetiring ? ` Retirement now ${shown('dob', s.retiresOn)} (was ${shown('dob', wasRetiring) || 'not worked out'}).` : ''}`.slice(0, 1500) });
  await s.save();
  await audit.log(req, 'staff_date_corrected', { details: { staffId: String(s._id), psn: s.psn, field, from: before, to: value, reason, documentId: String(doc._id), retiresOn: s.retiresOn } });
  res.json({ staff: { ...full(s, req.user), account: await account.describe(s) } });
}));

// ── The officer's personal staff account (PSN), by the Director Personnel
// or the administrator, only for those who need one ──
function mustManage(req) {
  if (!account.mayManage(req.user)) throw new HttpError(403, 'Only the Director Personnel or the administrator activates personal accounts.');
}
const slip = (s, r) => ({ name: s.name, psn: s.psn, rank: s.rank, station: s.station, username: r.user.username, code: r.code, emailed: r.emailed, email: r.user.email || '' });

router.post('/staff/:id/account', wrap(async (req, res) => {
  mustManage(req);
  const s = await load(req.params.id);
  let r;
  try { r = await account.activate(req, s, { email: req.body.email }); } catch (e) { throw new HttpError(e.status || 500, e.message); }
  s.history.push({ kind: 'account', date: today(), text: `Personal account activated (sign in: PSN ${s.psn})`, byName: req.user.fullName, at: new Date() });
  await s.save();
  await audit.log(req, 'staff_account_activated', { details: { staffId: String(s._id), psn: s.psn, emailed: r.emailed } });
  res.json({ slip: slip(s, r), account: await account.describe(s) });
}));

router.post('/staff/:id/account/code', wrap(async (req, res) => {
  mustManage(req);
  const s = await load(req.params.id);
  let r;
  try { r = await account.newCode(req, s); } catch (e) { throw new HttpError(e.status || 500, e.message); }
  await audit.log(req, 'staff_account_new_code', { details: { staffId: String(s._id), psn: s.psn, emailed: r.emailed } });
  res.json({ slip: slip(s, r), account: await account.describe(s) });
}));

router.post('/staff/:id/account/deactivate', wrap(async (req, res) => {
  mustManage(req);
  const s = await load(req.params.id);
  try { await account.deactivate(s); } catch (e) { throw new HttpError(e.status || 500, e.message); }
  s.history.push({ kind: 'account', date: today(), text: 'Personal account deactivated', byName: req.user.fullName, at: new Date() });
  await s.save();
  await audit.log(req, 'staff_account_deactivated', { details: { staffId: String(s._id), psn: s.psn } });
  res.json({ account: await account.describe(s) });
}));

module.exports = router;
