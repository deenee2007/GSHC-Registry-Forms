/*
 * The Seniority List: ranks as the Directorate writes them recognised (and a
 * DCR's portfolio kept apart), the cadres in their order of seniority, the
 * settings saved before brought up to date once, and the import's check as
 * an Excel report.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.ADMIN_PASSWORD = 'Admin12345';
delete process.env.CLOUDINARY_URL;
delete process.env.BREVO_API_KEY;
const DB = (process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/gshc_registry_test') + '_seniority';

const mongoose = require('mongoose');
const { createApp } = require('../src/app');
const { seedAll } = require('../src/services/seed');
const { retirement } = require('../src/models');
const personnelImport = require('../src/services/personnelImport');

let server, base;
function client() {
  let cookie = '';
  async function call(method, p, body, raw) {
    const headers = { 'X-Requested-With': 'GSHC', ...(cookie ? { Cookie: cookie } : {}) };
    if (!raw) headers['Content-Type'] = 'application/json';
    const res = await fetch(base + p, { method, headers, body: raw || (body === undefined ? undefined : JSON.stringify(body)) });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const type = res.headers.get('content-type') || '';
    return { status: res.status, body: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
  }
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b || {}), put: (p, b) => call('PUT', p, b), patch: (p, b) => call('PATCH', p, b), del: (p) => call('DELETE', p), upload: (p, form) => call('POST', p, null, form) };
}
const admin = client();
const u = {};
async function makeUser(spec) {
  const r = await admin.post('/api/admin/users', spec);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const c = client();
  await c.post('/api/auth/login', { username: spec.email, password: r.body.tempPassword });
  await c.post('/api/auth/change-password', { currentPassword: r.body.tempPassword, newPassword: 'Passw0rd123' });
  c.id = r.body.user.id;
  return c;
}
const form = (fields, file, name = 'file.pdf') => { const f = new FormData(); Object.entries(fields).forEach(([k, v]) => f.append(k, v)); if (file) f.append('file', new Blob([file]), name); return f; };

before(async () => {
  await mongoose.connect(DB);
  await mongoose.connection.dropDatabase();
  await seedAll(() => {});
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  await admin.post('/api/auth/login', { username: 'admin', password: 'Admin12345' });
  await admin.post('/api/auth/change-password', { currentPassword: 'Admin12345', newPassword: 'NewAdmin123' });
  u.secret = await makeUser({ fullName: 'Secret Registry Clerk', email: 'secret@example.com', unitKeys: ['personnel'], privileges: ['personnel_edit'] });
  u.viewer = await makeUser({ fullName: 'Staff Officer', email: 'so@example.com', unitKeys: ['personnel'], privileges: ['personnel_view'] });
  u.other = await makeUser({ fullName: 'Court Clerk', email: 'cc@example.com', unitKeys: ['hc3'], privileges: ['view', 'create', 'edit'] });
});
after(async () => { server.close(); await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

const { xlsx } = require('./helpers/xlsx');
const personnel = require('../src/services/personnel');
const sheetReader = require('../src/services/sheetReader');
const { Staff } = require('../src/models');

// Rows as on the Directorate's Seniority List of December 2026.
const ROLL = [
  ['HIGH COURT OF JUSTICE GOMBE STATE'], ['', 'STAFF SENIORITY LIST AS AT DECEMBER 2026'],
  ['S/NO', 'NAME', 'SEX', 'RANK', 'HIG. QUAL', 'GL', 'PSN', 'DOB', 'DOFA', 'LGA', 'DOPA', 'EXP.DATE OF RET. BY AGE', 'EXP.DATE OF RET. BY SERVICE'],
  [1, 'MUSA SALE KILAWA', 'M', 'DCR MAGISTRACY', 'LLB, BL', 17, 28680, '16/1/1967', '7/1/2005', 'Gombe', '21/9/2023', '16/1/2027', ''],
  [2, 'AMINA BELLO', 'F', 'SNR. REGISTRAR II', 'HND Public Admin', '09', 40001, '1/2/1985', '1/3/2010', 'Akko', '1/1/2020', '', ''],
  [3, 'GARBA ISA', 'M', 'SNR. A.COURT. JUDGE II', 'Diploma in Law', '09', 40002, '1/2/1984', '1/3/2009', 'Dukku', '1/1/2021', '', ''],
  [4, 'HAUWA ALI', 'F', 'SNR. REGISTRAR II', 'HND', '09', 40003, '1/2/1986', '1/3/2008', 'Billiri', '1/1/2019', '', ''],
  [5, 'YUSUF DANLADI', 'M', 'SNR. REGISTRAR II', 'HND', '09', 40004, '1/2/1975', '1/3/2008', 'Kwami', '1/1/2019', '', ''],
  [6, 'NO NUMBER', 'F', 'CLERICAL ASSISTANT', 'SSCE', '03', '', '1/2/1990', '1/3/2015', 'Funakaye', '1/3/2015', '', ''],
  [7, 'TWICE OVER', 'M', 'HEAD N WATCHMAN', 'SSCE', '04', 40004, '1/2/1970', '1/3/2000', 'Kaltungo', '1/3/2010', '', '']
];

test('the ranks as written on the Seniority List are recognised; a DCR\'s portfolio is kept apart', async () => {
  const find = personnel.rankFinder(personnel.DEFAULTS.ranks);
  for (const [written, name, cadre] of [['SNR. REGISTRAR II', 'Senior Registrar II', 'Registry'], ['SNR. EXECUTIVE OFFICER', 'Senior Executive Officer', 'Executive'],
    ['HEAD N WATCHMAN', 'Head Watchman', 'Security'], ['PRIN. EXE. OFFICER', 'Principal Executive Officer', 'Executive'], ['SNR. A.COURT. JUDGE I', 'Senior Area Court Judge I', 'Area Courts'],
    ['PRIN. JUDGE. II', 'Principal Judge II', 'Area Courts'], ['A.C.D.P OFFICER', 'Assistant Chief Data Processing Officer', 'Data Processing'], ['PRIN. CONSEC', 'Principal Confidential Secretary', 'Secretarial and Typing'],
    ['CHIEF PLANT OPERATOR', 'Chief Plant Operator', 'Plant and Works'], ['ACR I', 'Assistant Chief Registrar I', 'Registry'], ['CLERICAL ASSISTANT', 'Clerical Assistant', 'Clerical']]) {
    const r = find(written);
    assert.ok(r, `${written} is recognised`);
    assert.deepEqual([r.name, r.cadre], [name, cadre], written);
  }
  assert.deepEqual(personnel.splitPortfolio('DCR MAGISTRACY'), { rank: 'Deputy Chief Registrar', portfolio: 'Magistracy' });
  assert.deepEqual(personnel.splitPortfolio('DCR ICT'), { rank: 'Deputy Chief Registrar', portfolio: 'ICT' });
  assert.equal(personnel.splitPortfolio('Deputy Director'), null);
  assert.deepEqual(personnel.CADRES.slice(0, 4), ['Magistracy', 'Area Courts', 'Management', 'Registry'], 'judicial officers first');
});

test('the import: ranks tidied, the DCR\'s portfolio apart; the check as an Excel report', async () => {
  const file = xlsx(ROLL);
  const r = await u.secret.upload('/api/personnel/import/report', form({}, file, 'seniority.xlsx'));
  assert.equal(r.status, 200, String(r.body));
  const rows = sheetReader.read(r.body, 'report.xlsx');
  assert.match(String(rows[2][0]), /7 officers read: 5 can be added, 2 left out/);
  const head = rows.findIndex(x => x[0] === 'Row in the sheet');
  const out = rows.slice(head + 1);
  assert.deepEqual(out.filter(x => x[6] === 'No, left out').map(x => [x[2], x[7]]), [['NO NUMBER', 'No PSN.'], ['TWICE OVER', 'PSN 40004 is given twice in the sheet.']]);
  assert.equal((await u.viewer.upload('/api/personnel/import/report', form({}, file, 'seniority.xlsx'))).status, 403, 'those who may import');
  const done = await u.secret.upload('/api/personnel/import', form({ commit: '1' }, file, 'seniority.xlsx'));
  assert.equal(done.body.added, 5, JSON.stringify(done.body));
  const dcr = await Staff.findOne({ psn: '28680' }).lean();
  assert.deepEqual([dcr.rank, dcr.portfolio, dcr.cadre, dcr.qualification], ['Deputy Chief Registrar', 'Magistracy', 'Management', 'LLB, BL']);
  const reg = await Staff.findOne({ psn: '40001' }).lean();
  assert.deepEqual([reg.rank, reg.cadre], ['Senior Registrar II', 'Registry']);
  // On the list: the portfolio with the rank, the qualification and the LGA.
  const list = (await u.viewer.get('/api/personnel/staff?status=serving')).body.staff;
  const m = list.find(s => s.psn === '28680');
  assert.deepEqual([m.portfolio, m.qualification, m.lga], ['Magistracy', 'LLB, BL', 'Gombe']);
  // A transfer: the portfolio changes, and the record of service says so.
  const t = await u.secret.put(`/api/personnel/staff/${m.id}`, { portfolio: 'Litigation' });
  assert.equal(t.status, 200, JSON.stringify(t.body));
  const after = (await u.viewer.get(`/api/personnel/staff/${m.id}`)).body.staff;
  assert.equal(after.portfolio, 'Litigation');
  assert.ok(after.history.some(h => /Portfolio/.test(h.text) && /Litigation/.test(h.text)), 'in the record of service');
});

test('settings saved before: brought up to date once; officers follow their ranks and cadres', async () => {
  const meta = mongoose.connection.collection('appmeta');
  // Settings as saved before, with an officer whose rank was not recognised.
  await meta.deleteOne({ _id: 'personnelUpgrade:seniority' });
  await meta.updateOne({ _id: 'personnelSettings' }, { $set: { cadres: ['Management', 'Magistracy', 'Registry', 'Typing and Computer', 'Protocol'],
    ranks: [{ name: 'Senior Registrar II', cadre: 'Registry', aliases: ['Snr. Reg. II'] }, { name: 'Chief Typist', cadre: 'Typing and Computer', aliases: [] }, { name: 'Protocol Officer', cadre: 'Protocol', aliases: [] }] } }, { upsert: true });
  await Staff.create({ psn: '50001', name: 'OLD IMPORT', rank: 'SNR. REGISTRAR II', cadre: '', gl: '09', dob: '1980-01-01', dofa: '2005-01-01' });
  await personnel.upgradeSettings();
  const s = await personnel.getSettings();
  assert.deepEqual(s.cadres.slice(0, 3), ['Magistracy', 'Area Courts', 'Management'], 'the new order');
  assert.ok(s.cadres.includes('Protocol'), 'a cadre the Directorate added is kept');
  assert.ok(!s.cadres.includes('Typing and Computer'));
  assert.equal(s.ranks.find(r => r.name === 'Chief Typist').cadre, 'Secretarial and Typing');
  assert.ok(s.ranks.find(r => r.name === 'Senior Registrar II').aliases.includes('Snr. Registrar II'), 'the new spellings added');
  assert.ok(s.ranks.some(r => r.name === 'Protocol Officer'), 'a rank the Directorate added is kept');
  const old = await Staff.findOne({ psn: '50001' }).lean();
  assert.deepEqual([old.rank, old.cadre], ['Senior Registrar II', 'Registry'], 'matched to its rank');
  // Once only: a later change by the Directorate stays.
  await personnel.setSettings({ cadres: ['Registry', ...s.cadres.filter(c => c !== 'Registry')] });
  await personnel.upgradeSettings();
  assert.equal((await personnel.getSettings()).cadres[0], 'Registry');
  // Moving a rank to another cadre in Settings: its officers follow.
  const ranks = (await personnel.getSettings()).ranks.map(r => r.name === 'Senior Registrar II' ? { ...r, cadre: 'Protocol' } : r);
  assert.equal((await admin.put('/api/personnel/settings', { ranks })).status, 200);
  assert.equal((await Staff.findOne({ psn: '50001' }).lean()).cadre, 'Protocol');
});

test('officers already on the roll: missing details filled in from the roll, nothing entered changed', async () => {
  await Staff.create({ psn: '60001', name: 'ALREADY ON THE ROLL', sex: 'F', rank: 'Senior Registrar II', gl: '09', dob: '1982-01-01', dofa: '2006-01-01' });
  const file = xlsx([ROLL[2], [1, 'ALREADY ON THE ROLL', 'M', 'SNR. REGISTRAR II', 'HND Accounting', '09', 60001, '1/1/1982', '1/1/2006', 'Nafada', '1/1/2018', '', '']]);
  const check = await u.secret.upload('/api/personnel/import', form({ commit: '0' }, file, 'again.xlsx'));
  assert.equal(check.body.fillable, 1);
  assert.deepEqual(check.body.rows[0].fill, ['qualification', 'lga'], 'what the record lacks (its sex is already entered)');
  const r = await u.secret.upload('/api/personnel/import', form({ commit: '0', fill: '1' }, file, 'again.xlsx'));
  assert.deepEqual(r.body, { officers: 1, details: 2 });
  const st = await Staff.findOne({ psn: '60001' }).lean();
  assert.deepEqual([st.qualification, st.lga, st.sex], ['HND Accounting', 'Nafada', 'F'], 'the sex already entered is kept');
  assert.ok(st.history.some(h => /Filled in from the roll/.test(h.text) && /Highest qualification HND Accounting/.test(h.text)));
  assert.equal((await u.secret.upload('/api/personnel/import', form({ commit: '0' }, file, 'again.xlsx'))).body.fillable, 0, 'nothing more to fill');
  assert.equal((await u.viewer.upload('/api/personnel/import', form({ commit: '0', fill: '1' }, file, 'again.xlsx'))).status, 403);
});
