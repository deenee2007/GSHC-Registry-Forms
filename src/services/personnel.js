/*
 * src/services/personnel.js — settings of the Directorate of Personnel:
 * the stations staff are posted to, the ranks (each in a cadre, with the
 * other ways a rank is written, so an imported roll is tidied), and the
 * kinds of documents in a staff folder. Kept in appmeta, set by an
 * administrator. Also the local governments of Gombe State.
 */
const mongoose = require('mongoose');

const KEY = 'personnelSettings';
const meta = () => mongoose.connection.collection('appmeta');
const bad = (message) => Object.assign(new Error(message), { status: 400 });

// The 11 local government areas of Gombe State, with the ways they are written.
const LGAS = [
  ['Akko'], ['Balanga'], ['Billiri'], ['Dukku'], ['Funakaye', 'F/Kaye', 'Funa kaye'], ['Gombe'], ['Kaltungo'], ['Kwami'],
  ['Nafada'], ['Shongom', 'Shongum'], ['Yamaltu/Deba', 'Y/Deba', 'Yamaltu Deba', 'Yamaltu']
];
// The grade levels in use: there is no GL 11 (GL 10 is followed by GL 12).
const GLS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '12', '13', '14', '15', '16', '17', 'Cons.'];
const STATUS_LABELS = { in_service: 'In service', on_leave: 'On leave', suspended: 'Suspended', retired: 'Retired', resigned: 'Resigned',
  deceased: 'Deceased', transferred_out: 'Transferred out', dismissed: 'Dismissed' };

// The cadres, in their order within a grade level on the Seniority List
// (the Directorate rearranges them in Settings).
const CADRES = ['Magistracy', 'Area Courts', 'Management', 'Registry', 'Executive', 'Administrative', 'Data Processing', 'Secretarial and Typing',
  'Stores', 'Library', 'Plant and Works', 'Drivers', 'Bailiffs', 'Clerical', 'Messengers', 'Security', 'Cleaning'];
// A first list from the ranks in use; the administrator corrects it in Settings.
const r = (name, cadre, ...aliases) => ({ name, cadre, aliases });
const RANKS = [
  r('Chief Registrar', 'Management'), r('Deputy Chief Registrar', 'Management', 'DCR'), r('Director', 'Management', 'Dir.'),
  r('Deputy Director', 'Management'), r('Assistant Director', 'Management', 'Asst. Director'),
  r('Chief Magistrate I', 'Magistracy', 'Chief Mag I', 'Chief Mag. I'), r('Chief Magistrate II', 'Magistracy', 'Chief Mag II', 'Chief Mag. II'),
  r('Principal Magistrate I', 'Magistracy'), r('Principal Magistrate II', 'Magistracy'),
  r('Senior Magistrate I', 'Magistracy', 'Snr. Magistrate I', 'Snr. Mag. I'), r('Senior Magistrate II', 'Magistracy', 'Snr. Magistrate II', 'Snr. Mag. II'),
  r('Magistrate Grade I', 'Magistracy', 'Magistrate Grd I', 'Magistrate I'), r('Magistrate Grade II', 'Magistracy', 'Magistrate Grd II', 'Magistrate II'),
  r('Principal Judge I', 'Area Courts', 'Prin. Judge I', 'Prin. Judge. I'), r('Principal Judge II', 'Area Courts', 'Prin. Judge II', 'Prin. Judge. II'),
  r('Upper Area Court Judge I', 'Area Courts', 'UACJ I'), r('Upper Area Court Judge II', 'Area Courts', 'UACJ II'),
  r('Principal Area Court Judge I', 'Area Courts', 'PACJ I'), r('Principal Area Court Judge II', 'Area Courts', 'PACJ II'),
  r('Senior Area Court Judge I', 'Area Courts', 'SACJ I', 'Snr. A. Court Judge I', 'Snr. A.Court. Judge I'), r('Senior Area Court Judge II', 'Area Courts', 'SACJ II', 'Snr. A. Court Judge II', 'Snr. A.Court. Judge II'),
  r('Senior Area Court Judge', 'Area Courts', 'Snr. Area Court Judge'), r('Higher Area Court Judge', 'Area Courts', 'HACJ', 'Higher Court Judge'),
  r('Area Court Judge', 'Area Courts'),
  r('Principal Court Member', 'Area Courts', 'Prin. Court Member'),
  r('Higher Court Member', 'Area Courts'), r('Senior Court Member', 'Area Courts', 'Snr. Court Member'), r('Court Member', 'Area Courts'),
  r('Assistant Chief Registrar I', 'Registry', 'Asst. Chief Reg. I', 'ACR I'), r('Assistant Chief Registrar II', 'Registry', 'Asst. Chief Reg. II', 'ACR II'),
  r('Principal Registrar I', 'Registry', 'Prin. Reg. I'), r('Principal Registrar II', 'Registry', 'Prin. Reg. II'),
  r('Senior Registrar I', 'Registry', 'Snr. Reg. I', 'Snr. Registrar I'), r('Senior Registrar II', 'Registry', 'Snr. Reg. II', 'Snr. Registrar II'),
  r('Higher Registrar', 'Registry'), r('Registrar', 'Registry'), r('Assistant Registrar', 'Registry', 'Asst. Registrar'),
  r('Chief Administrative Officer', 'Administrative', 'Chief Admin Officer', 'Chief Admin. Officer'),
  r('Principal Administrative Officer', 'Administrative', 'Prin. Admin. Officer', 'Prin. Admin Officer'),
  r('Senior Administrative Officer', 'Administrative', 'Snr. Admin Officer', 'Snr. Admin. Officer'),
  r('Administrative Officer', 'Administrative', 'Admin. Officer', 'Admin Officer'),
  r('Chief Executive Officer', 'Executive', 'C.E.O'), r('Principal Executive Officer', 'Executive', 'Prin. Exe. Officer', 'P.E.O'),
  r('Principal Executive Officer I', 'Executive', 'P.E.O I'), r('Principal Executive Officer II', 'Executive', 'P.E.O II'),
  r('Senior Executive Officer', 'Executive', 'Snr. Exe. Officer', 'S.E.O', 'Snr. Executive Officer'), r('Senior Executive Officer II', 'Executive', 'S.E.O II'),
  r('Higher Executive Officer', 'Executive', 'H.E.O', 'Higher Exe. Officer', 'Higher Exec. Officer'), r('Executive Officer', 'Executive', 'Exe. Officer'),
  r('Assistant Executive Officer', 'Executive', 'A.E.O'),
  r('Chief Data Processing Officer', 'Data Processing', 'Chief Data Process. Officer', 'Chief D.P. Officer', 'C.D.P.O'),
  r('Assistant Chief Data Processing Officer', 'Data Processing', 'A.C.D.P Officer', 'A.C.D.P.O', 'ACDPO'),
  r('Principal Data Processing Officer', 'Data Processing', 'Prin. D.P. Officer', 'P.D.P.O', 'PDPO'),
  r('Senior Data Processing Officer', 'Data Processing', 'S.D.P. Officer', 'S.D.P.O', 'SDPO'),
  r('Data Processing Officer', 'Data Processing', 'D.P.O', 'DPO', 'D.P. Officer'),
  r('Chief Clerical Officer', 'Clerical', 'C.C.O'), r('Assistant Chief Clerical Officer', 'Clerical', 'A.C.C.O'),
  r('Senior Clerical Officer', 'Clerical', 'S.C.O', 'Snr. Clerical Officer'), r('Clerical Officer', 'Clerical', 'C.O', 'C/O'), r('Clerical Assistant', 'Clerical'),
  r('Chief Court Clerk', 'Clerical'), r('Senior Court Clerk', 'Clerical', 'Snr. Court Clerk'), r('Court Clerk', 'Clerical'),
  r('Principal Confidential Secretary', 'Secretarial and Typing', 'Prin. Consec', 'Prin. Con. Sec.'),
  r('Chief Typist', 'Secretarial and Typing'), r('Assistant Chief Typist', 'Secretarial and Typing'), r('Senior Typist', 'Secretarial and Typing', 'Snr. Typist'),
  r('Typist Grade I', 'Secretarial and Typing', 'Typist grd I'), r('Typist Grade II', 'Secretarial and Typing', 'Typist grd II'), r('Typist Grade III', 'Secretarial and Typing', 'Typist grd III'),
  r('Computer Operator', 'Secretarial and Typing', 'Comp. Operator'),
  r('Principal Librarian', 'Library', 'Prin. Librarian'),
  r('Chief Plant Operator', 'Plant and Works'),
  r('Chief Bailiff', 'Bailiffs'), r('Assistant Chief Bailiff', 'Bailiffs', 'Asst. Chief Bailiff'), r('Senior Bailiff', 'Bailiffs', 'Snr. Bailiff'), r('Bailiff', 'Bailiffs'),
  r('Chief Store Officer', 'Stores'), r('Senior Store Officer', 'Stores', 'Snr. Store officer'), r('Store Officer', 'Stores'),
  r('Chief Driver', 'Drivers'), r('Senior Driver', 'Drivers', 'Snr. Driver'), r('Driver', 'Drivers'),
  r('Head Messenger', 'Messengers', 'H/Messenger'), r('Senior Messenger', 'Messengers', 'Snr. Messenger', 'S/Messenger'), r('Messenger', 'Messengers'),
  r('Head Watchman', 'Security', 'H/Watchman', 'Head N Watchman', 'Head Night Watchman'), r('Senior Watchman', 'Security', 'Snr. Watchman'), r('Watchman', 'Security'),
  r('Head Cleaner', 'Cleaning', 'H/Cleaner'), r('Senior Cleaner', 'Cleaning', 'Snr. Cleaner'), r('Cleaner', 'Cleaning')
];
const DOC_TYPES = ['Appointment letter', 'Acceptance of offer', 'Assumption of duty', 'Confirmation letter', 'Promotion letter', 'Posting letter',
  'Certificate', 'Birth certificate or age declaration', 'Local government identification', 'Medical fitness', 'Query and reply', 'Others'];
const DEFAULTS = { stations: [], cadres: CADRES, ranks: RANKS, docTypes: DOC_TYPES };

async function getSettings() {
  const doc = await meta().findOne({ _id: KEY });
  const out = { ...DEFAULTS };
  if (doc) for (const k of Object.keys(DEFAULTS)) if (doc[k] !== undefined) out[k] = doc[k];
  return out;
}

const clean = (v, max = 120) => String(v == null ? '' : v).trim().replace(/\s+/g, ' ').slice(0, max);
const list = (v, what) => { if (!Array.isArray(v)) throw bad(`Invalid list of ${what}.`); return v; };
const unique = (items, what) => {
  const seen = new Set();
  items.forEach(x => { const k = x.toLowerCase(); if (seen.has(k)) throw bad(`${x} is listed twice in the ${what}.`); seen.add(k); });
  return items;
};

async function setSettings(input) {
  const next = await getSettings();
  if (input.stations !== undefined) next.stations = unique(list(input.stations, 'stations').map(x => clean(x)).filter(Boolean), 'stations');
  if (input.cadres !== undefined) next.cadres = unique(list(input.cadres, 'cadres').map(x => clean(x, 60)).filter(Boolean), 'cadres');
  if (input.docTypes !== undefined) next.docTypes = unique(list(input.docTypes, 'document types').map(x => clean(x, 80)).filter(Boolean), 'document types');
  if (input.ranks !== undefined) {
    next.ranks = list(input.ranks, 'ranks').map(x => ({
      name: clean(x.name), cadre: clean(x.cadre, 60),
      aliases: (Array.isArray(x.aliases) ? x.aliases : String(x.aliases || '').split(',')).map(a => clean(a)).filter(Boolean)
    })).filter(x => x.name);
    unique(next.ranks.map(x => x.name), 'ranks');
  }
  await meta().updateOne({ _id: KEY }, { $set: next }, { upsert: true });
  return next;
}

// "S.C.O", "SCO" and "s c o" are written alike.
const key = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
function rankFinder(ranks) {
  const map = new Map();
  ranks.forEach(x => [x.name, ...(x.aliases || [])].forEach(a => { if (!map.has(key(a))) map.set(key(a), x); }));
  return (s) => map.get(key(s)) || null;
}
// A Deputy Chief Registrar's portfolio, written with the rank ("DCR Magistracy",
// "Deputy Chief Registrar (Litigation)"): the rank, and the portfolio apart, as it
// changes with transfers.
function splitPortfolio(s) {
  const m = /^\s*(dcr|d\.c\.r\.?|deputy chief registrar)\b[\s,:(\-]*([a-z][a-z .&/]*?)\)?\s*$/i.exec(String(s || ''));
  if (!m || !m[2].trim()) return null;
  const portfolio = m[2].trim().replace(/\s+/g, ' ').split(' ').map(w => w.length <= 3 && /^[a-z]+$/i.test(w) && w === w.toUpperCase() ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
  return { rank: 'Deputy Chief Registrar', portfolio };
}
const lgaMap = new Map(LGAS.flatMap(([name, ...aliases]) => [name, ...aliases].map(a => [key(a), name])));
const findLga = (s) => lgaMap.get(key(s)) || '';
function readGl(v) {
  const s = String(v == null ? '' : v).trim();
  if (/^cons/i.test(s)) return 'Cons.';
  const n = Number(s.replace(/^gl\s*/i, ''));
  return Number.isInteger(n) && n >= 1 && n <= 17 && n !== 11 ? String(n).padStart(2, '0') : null; // no GL 11
}

// Settings saved before the Seniority List: the new ranks and spellings, the
// new cadres in their order, added once (what the Directorate added is kept).
const UPGRADE = 'personnelUpgrade:seniority';
async function upgradeSettings(log = () => {}) {
  if (await meta().findOne({ _id: UPGRADE })) return;
  const doc = await meta().findOne({ _id: KEY });
  if (doc) {
    const rename = (c) => c === 'Typing and Computer' ? 'Secretarial and Typing' : c;
    const stored = (doc.cadres || []).map(rename);
    const cadres = [...CADRES, ...stored.filter(c => !CADRES.some(d => d.toLowerCase() === c.toLowerCase()))];
    const ranks = (doc.ranks || []).map(x => ({ ...x, cadre: rename(x.cadre) }));
    for (const d of RANKS) {
      const same = ranks.find(x => x.name.toLowerCase() === d.name.toLowerCase());
      if (same) same.aliases = [...new Set([...(same.aliases || []), ...d.aliases])];
      else ranks.push(d);
    }
    await meta().updateOne({ _id: KEY }, { $set: { cadres, ranks } });
  }
  await meta().insertOne({ _id: UPGRADE, at: new Date() }).catch(() => {});
  const n = await rematchStaff();
  log(`Personnel: ranks and cadres brought up to date for the Seniority List${n ? `; ${n} officer(s) matched to their rank` : ''}.`);
}
// Each officer's rank matched to the list in Settings: its proper name and
// its cadre (and a DCR's portfolio apart). After the import, and whenever
// the ranks change in Settings.
async function rematchStaff() {
  const { Staff } = require('../models');
  const find = rankFinder((await getSettings()).ranks);
  let n = 0;
  for (const st of await Staff.find({ rank: { $nin: ['', null] } }, 'rank cadre portfolio')) {
    const split = splitPortfolio(st.rank);
    const r = find(split ? split.rank : st.rank);
    if (!r) continue;
    const set = {};
    if (st.rank !== r.name) set.rank = r.name;
    if (st.cadre !== r.cadre) set.cadre = r.cadre;
    if (split && !st.portfolio) set.portfolio = split.portfolio;
    if (Object.keys(set).length) { await Staff.updateOne({ _id: st._id }, { $set: set }); n++; }
  }
  return n;
}

module.exports = { upgradeSettings, rematchStaff, splitPortfolio, CADRES, getSettings, setSettings, rankFinder, findLga, readGl, key, LGAS: LGAS.map(x => x[0]), GLS, STATUS_LABELS, DEFAULTS };
