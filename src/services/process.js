/*
 * src/services/process.js — Process Registry settings, suit numbers and
 * the court rotation.
 *
 * Settings (kept in MongoDB, changed by an administrator): the number
 * prefix (GM), the case types with their letter (Civil none, Criminal c,
 * Petition p, ...), the schedule of filing fees, and which courts hear
 * EFCC matters; whether the receipt must be uploaded, and the payment
 * details printed on the invoice.
 *
 * Suit numbers: each case type counts on its own and starts again at 1
 * each year (GM/1/2026, GM/1c/2026, GM/1p/2026). The count is kept in
 * appmeta and taken with one atomic update, so two registrations can
 * never get the same number.
 *
 * Rotation: a new case is proposed for the court after the one proposed
 * last (after the last court, back to the first). EFCC matters go round
 * the EFCC courts only. The Chief Judge may assign another court; the
 * rotation still continues from the court proposed.
 */
const mongoose = require('mongoose');
const { Unit } = require('../models');

const KEY = 'processSettings';
const DEFAULTS = {
  prefix: 'GM',
  // book: which of the court's register books the case goes in (BOOKS).
  // A motion here is one filed on its own for a particular prayer (civil or
  // criminal, bail among them), not one in an existing case or with a writ,
  // which is a process filed in that case.
  caseTypes: [
    { key: 'civil', label: 'Civil', suffix: '', book: 'civil' },
    { key: 'criminal', label: 'Criminal', suffix: 'c', book: 'criminal' },
    { key: 'petition', label: 'Petition', suffix: 'p', book: 'civil' },
    { key: 'motion', label: 'Motion', suffix: 'm', book: 'motions' },
    { key: 'fundamental_rights', label: 'Fundamental Human Rights', suffix: 'fr', book: 'fhr' }
  ],
  fees: [],          // [{ item: 'Writ of summons', amount: 2000 }]
  efccCourts: [],    // unit keys of the courts that hear EFCC matters
  receiptRequired: true, // the receipt file must be uploaded before registration
  paymentNote: '',   // printed on the invoice: where and how to pay
  partyEmails: true, // email the parties and counsel at each stage (where addresses were given)
  // The business of a sitting, for the court diary (Others is always offered too).
  businessTypes: ['Mention', 'Hearing', 'Continuation of hearing', 'Ruling', 'Judgment', 'Report of service'],
  dailyLimit: 0,     // most cases in a court's diary on one day; 0: no limit
  // Processes filed later in a case, at the court's own registry (Others,
  // typed in, is always offered too). The originating process (writ of
  // summons with the statement of claim, originating summons, petition,
  // charge) is filed at the Process Registry instead. Subpoenas and hearing
  // notices are not here: the court issues them, as registry forms.
  filedProcesses: [
    'Memorandum of appearance', 'Statement of defence', 'Statement of defence and counterclaim',
    'Reply to statement of defence', 'Defence to counterclaim', 'Amended pleading',
    'Witness statement on oath', 'List of witnesses', 'List of documents',
    'Motion on notice', 'Motion ex parte', 'Counter affidavit', 'Further affidavit',
    'Notice of preliminary objection', 'Written address', 'Reply on points of law',
    'Additional proof of evidence', 'Notice to produce', 'Notice of change of counsel',
    'Notice of discontinuance', 'Terms of settlement'
  ]
};
const REMARKS = ['Judgment entered', 'Struck out', 'Withdrawn', 'Dismissed', 'Transferred'];
// Why the Hon. Chief Judge moves a case to another court.
const REASSIGN_REASONS = ['Request by a party', 'Case file returned by the Judge', 'Elevation of the Judge', 'Retirement of the Judge',
  'Death of the Judge', 'Judge away for a long period', 'Judge assigned to a tribunal', 'Other'];

const meta = () => mongoose.connection.collection('appmeta');

// A court's register books, as kept on paper.
const BOOKS = [
  { key: 'civil', label: 'Civil Register' },
  { key: 'criminal', label: 'Criminal Register' },
  { key: 'motions', label: 'Motions Register' },
  { key: 'fhr', label: 'Fundamental Human Rights Register' }
];
// A type saved before books existed: criminal ones (letter c) go in the
// Criminal book, the rest in the Civil book.
const bookOf = (t) => BOOKS.some(b => b.key === t.book) ? t.book : (t.suffix === 'c' || t.key === 'criminal' ? 'criminal' : 'civil');

// Settings saved before the Motions and Fundamental Human Rights registers
// get their case types once (unless a type already uses the letter); the
// administrator may remove or rename them afterwards.
async function addRegisterTypesOnce(log = console.log) {
  const FLAG = 'caseTypes:motions-fhr-2026-11';
  if (await meta().findOne({ _id: FLAG })) return;
  const doc = await meta().findOne({ _id: KEY });
  if (doc && Array.isArray(doc.caseTypes)) {
    const add = DEFAULTS.caseTypes.filter(t => ['motions', 'fhr'].includes(t.book) &&
      !doc.caseTypes.some(x => x.suffix === t.suffix || x.key === t.key));
    if (add.length) {
      await meta().updateOne({ _id: KEY }, { $push: { caseTypes: { $each: add } } });
      log(`  Case types added: ${add.map(t => t.label).join(', ')}.`);
    }
  }
  await meta().updateOne({ _id: FLAG }, { $set: { at: new Date() } }, { upsert: true });
}

async function getSettings() {
  const doc = await meta().findOne({ _id: KEY });
  const out = { ...DEFAULTS };
  if (doc) for (const k of Object.keys(DEFAULTS)) if (doc[k] !== undefined) out[k] = doc[k];
  out.caseTypes = out.caseTypes.map(t => ({ ...t, book: bookOf(t) }));
  return out;
}

const bad = (message) => Object.assign(new Error(message), { status: 400 });

// Checked and tidied before saving; a case type in use keeps its key.
async function setSettings(input) {
  const cur = await getSettings();
  const next = { ...cur };
  if (input.prefix !== undefined) {
    next.prefix = String(input.prefix).trim().toUpperCase();
    if (!/^[A-Z]{1,6}$/.test(next.prefix)) throw bad('The number prefix must be 1 to 6 letters, for example GM.');
  }
  if (input.caseTypes !== undefined) {
    if (!Array.isArray(input.caseTypes) || !input.caseTypes.length) throw bad('Keep at least one case type.');
    const seen = new Set();
    next.caseTypes = input.caseTypes.map(t => {
      const label = String(t.label || '').trim().slice(0, 40);
      const suffix = String(t.suffix || '').trim().toLowerCase();
      if (!label) throw bad('Every case type needs a name.');
      if (!/^[a-z]{0,3}$/.test(suffix)) throw bad(`The letter for ${label} must be up to 3 letters (or none).`);
      // Types may share a letter (Criminal and EFCC both "c"): they then share
      // one count, so their numbers never clash.
      const key = String(t.key || label).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30);
      if (seen.has(key)) throw bad(`${label} is listed twice.`);
      seen.add(key);
      return { key, label, suffix, book: bookOf({ key, suffix, book: t.book }) };
    });
  }
  if (input.fees !== undefined) {
    if (!Array.isArray(input.fees)) throw bad('Invalid fee schedule.');
    next.fees = input.fees.map(f => {
      const item = String(f.item || '').trim().slice(0, 80);
      const amount = Number(f.amount);
      if (!item) throw bad('Every fee needs a name.');
      if (!(amount >= 0) || amount > 1e9) throw bad(`Enter a valid amount for ${item}.`);
      return { item, amount: Math.round(amount * 100) / 100 };
    });
  }
  if (input.efccCourts !== undefined) {
    const courts = new Set((await courts_()).map(c => c.key));
    next.efccCourts = [...new Set((input.efccCourts || []).map(String))].filter(k => courts.has(k));
  }
  if (input.receiptRequired !== undefined) next.receiptRequired = !!input.receiptRequired;
  if (input.partyEmails !== undefined) next.partyEmails = !!input.partyEmails;
  if (input.businessTypes !== undefined) {
    if (!Array.isArray(input.businessTypes)) throw bad('Invalid list of business.');
    next.businessTypes = [...new Set(input.businessTypes.map(b => String(b || '').trim().slice(0, 60)).filter(b => b && b.toLowerCase() !== 'others'))];
    if (!next.businessTypes.length) throw bad('Keep at least one kind of business for the diary.');
  }
  if (input.filedProcesses !== undefined) {
    if (!Array.isArray(input.filedProcesses)) throw bad('Invalid list of processes.');
    next.filedProcesses = [...new Set(input.filedProcesses.map(b => String(b || '').trim().slice(0, 120)).filter(b => b && b.toLowerCase() !== 'others'))].slice(0, 100);
    if (!next.filedProcesses.length) throw bad('Keep at least one process the court registries can file.');
  }
  if (input.dailyLimit !== undefined) {
    const n = parseInt(input.dailyLimit, 10) || 0;
    if (n < 0 || n > 500) throw bad('The daily limit must be between 0 (no limit) and 500.');
    next.dailyLimit = n;
  }
  if (input.paymentNote !== undefined) next.paymentNote = String(input.paymentNote || '').trim().slice(0, 1000);
  await meta().updateOne({ _id: KEY }, { $set: next }, { upsert: true });
  return next;
}

// The official schedule of court fees (Legal Notice No. 1 of 2023) was put
// into the fee list by itself once, then withdrawn: the fees are set by hand.
// If the list is still exactly that schedule, the list it replaced comes
// back; if it was edited since, it is left as it is. Runs once.
const OFFICIAL_2023 = '5f234527da69ab2bc045769c150fc5349ef7e9a9674cdb195d984c14eb34c167';
const fingerprint = (fees) => require('crypto').createHash('sha256')
  .update(JSON.stringify((fees || []).map(f => [f.group || '', f.item, f.amount ?? null, f.percent ?? null]))).digest('hex');
async function undoOfficialFeesOnce(log = console.log) {
  try { await meta().insertOne({ _id: 'officialFeesUndone:gombe-2023', at: new Date() }); }
  catch (e) { if (e.code === 11000) return null; throw e; }
  if (!(await meta().findOne({ _id: 'officialFeesLoaded:gombe-2023' }))) return null; // never loaded here
  const doc = await meta().findOne({ _id: KEY });
  const before = await meta().findOne({ _id: 'feesBefore:gombe-2023' });
  if (!doc || !before || fingerprint(doc.fees) !== OFFICIAL_2023) {
    await meta().updateOne({ _id: KEY }, { $unset: { feeSource: '' } });
    log('Court fees: the fee list was changed after the official schedule was loaded, so it is kept as it is.');
    return 'kept';
  }
  await meta().updateOne({ _id: KEY }, { $set: { fees: before.fees || [] }, $unset: { feeSource: '' } });
  log(`Court fees: the official schedule was withdrawn; the ${(before.fees || []).length} fee(s) from before it are back.`);
  return 'restored';
}

// The courts that take new cases, in order: active court registries by number.
async function courts_() {
  return (await Unit.find({ type: 'registry', active: true }).lean()).sort((a, b) => (a.courtNo || 0) - (b.courtNo || 0));
}

// "GM/45c/2026" for display with the letter raised: "GM/45<sup>c</sup>/2026".
function formatHtml(suitNumber, esc = (s) => s) {
  const m = /^(.*\/\d+)([a-z]+)(\/\d{4})$/i.exec(String(suitNumber || ''));
  return m ? `${esc(m[1])}<sup>${esc(m[2].toLowerCase())}</sup>${esc(m[3])}` : esc(String(suitNumber || ''));
}

// One count for each letter, shared by the types that use it. It starts
// from the highest count the types with that letter reached on their own
// (as numbers were counted before), so no number is given twice.
async function letterCount(s, suffix, year) {
  const id = `caseSeq:letter:${suffix || '-'}:${year}`;
  if (!(await meta().findOne({ _id: id }))) {
    const same = s.caseTypes.filter(t => t.suffix === suffix).map(t => `caseSeq:${t.key}:${year}`);
    const old = await meta().find({ _id: { $in: same } }).toArray();
    await meta().updateOne({ _id: id }, { $max: { seq: Math.max(0, ...old.map(x => x.seq || 0)) } }, { upsert: true });
  }
  return id;
}

// The next suit number for a case type this year.
async function nextNumber(caseType, now = new Date()) {
  const s = await getSettings();
  const type = s.caseTypes.find(t => t.key === caseType);
  if (!type) throw bad('Unknown case type.');
  const year = now.getFullYear();
  const id = await letterCount(s, type.suffix, year);
  const Case = mongoose.model('Case');
  for (let i = 0; i < 100; i++) {
    const r = await meta().findOneAndUpdate({ _id: id }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' });
    const seq = (r && r.value ? r.value : r).seq;
    const suitNumber = `${s.prefix}/${seq}${type.suffix}/${year}`;
    // A number already used (a case entered earlier by hand) is passed over.
    if (!(await Case.exists({ suitNumber }))) return { seq, year, suitNumber };
  }
  throw bad('Could not find a free suit number. Please try again.');
}

// The highest number of a letter this year registered through the system
// (not entered by hand as an earlier case).
async function highestGiven(s, suffix, year) {
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  const rx = new RegExp(`^${esc(s.prefix)}/(\\d+)${esc(suffix)}/${year}$`, 'i');
  const list = await mongoose.model('Case').find({ suitNumber: rx, earlier: { $ne: true } }, 'suitNumber').lean();
  return Math.max(0, ...list.map(c => Number(rx.exec(c.suitNumber)[1])));
}

// This year's numbers, one line per letter: the last number given, and the
// lowest it may be set to.
async function numbering(now = new Date()) {
  const s = await getSettings();
  const year = now.getFullYear();
  const letters = [...new Set(s.caseTypes.map(t => t.suffix))];
  return Promise.all(letters.map(async (suffix) => {
    const doc = await meta().findOne({ _id: await letterCount(s, suffix, year) });
    return { suffix, types: s.caseTypes.filter(t => t.suffix === suffix).map(t => t.label), year, last: doc.seq || 0,
      lowest: await highestGiven(s, suffix, year), example: `${s.prefix}/${(doc.seq || 0) + 1}${suffix}/${year}` };
  }));
}

// Set the last number used this year for a letter (for cases numbered by
// hand before the system), so the next case takes the number after it.
async function setLastNumber(suffix, last, now = new Date()) {
  const s = await getSettings();
  suffix = String(suffix || '').toLowerCase();
  if (!s.caseTypes.some(t => t.suffix === suffix)) throw bad('No case type uses that letter.');
  const n = Number(last);
  if (!(Number.isInteger(n) && n >= 0 && n <= 999999)) throw bad('The last number used must be a whole number.');
  const year = now.getFullYear();
  const lowest = await highestGiven(s, suffix, year);
  if (n < lowest) throw bad(`The system has already given ${s.prefix}/${lowest}${suffix}/${year}; the last number used cannot be lower than ${lowest}.`);
  const id = await letterCount(s, suffix, year);
  const before = (await meta().findOne({ _id: id })).seq || 0;
  await meta().updateOne({ _id: id }, { $set: { seq: n } });
  return { suffix, year, before, last: n, next: `${s.prefix}/${n + 1}${suffix}/${year}` };
}

// The next invoice reference: INV/2026/0001, from 1 again each year.
async function nextInvoice(now = new Date()) {
  const year = now.getFullYear();
  const r = await meta().findOneAndUpdate({ _id: `invoiceSeq:${year}` }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' });
  const seq = (r && r.value ? r.value : r).seq;
  return `INV/${year}/${String(seq).padStart(4, '0')}`;
}

// Propose the next court in turn, and move the rotation on to it.
async function proposeCourt(efcc) {
  const all = await courts_();
  const s = await getSettings();
  const ring = efcc ? all.filter(c => s.efccCourts.includes(c.key)) : all;
  if (!ring.length) throw bad(efcc ? 'No court is set to hear EFCC matters. An administrator sets them in Settings, Process Registry.' : 'There is no active court registry to assign cases to.');
  const id = efcc ? 'rotation:efcc' : 'rotation:ordinary';
  for (let tries = 0; tries < 10; tries++) {
    const cur = await meta().findOne({ _id: id });
    const last = cur ? cur.unitKey : null;
    const i = ring.findIndex(c => c.key === last);
    const next = ring[(i + 1) % ring.length]; // after the last one (or the first if none yet)
    const filter = cur ? { _id: id, unitKey: last } : { _id: id, unitKey: { $exists: false } };
    try {
      const r = await meta().updateOne(filter, { $set: { unitKey: next.key, at: new Date() } }, { upsert: !cur });
      if (r.modifiedCount || r.upsertedCount) return next;
    } catch (e) { if (e.code !== 11000) throw e; }
    // another registration moved the rotation at the same moment: try again
  }
  throw new Error('The court rotation is busy. Please try again.');
}

async function rotationState() {
  const [o, e] = await Promise.all([meta().findOne({ _id: 'rotation:ordinary' }), meta().findOne({ _id: 'rotation:efcc' })]);
  return { ordinaryLast: o ? o.unitKey : null, efccLast: e ? e.unitKey : null };
}

// "IX" for 9: courts are named in Roman figures on the slip.
function roman(n) {
  const v = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let s = '', x = parseInt(n, 10) || 0;
  for (const [k, r] of v) while (x >= k) { s += r; x -= k; }
  return s;
}

module.exports = { BOOKS, addRegisterTypesOnce, getSettings, setSettings, undoOfficialFeesOnce, nextNumber, numbering, setLastNumber, nextInvoice, proposeCourt, rotationState, courts: courts_, formatHtml, roman, REMARKS, REASSIGN_REASONS, DEFAULTS };
