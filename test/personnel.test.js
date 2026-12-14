/*
 * The Nominal Roll of the Directorate of Personnel: who may see and change
 * it, the staff record (PSN unique), retirement at 60 years of age or 35
 * years of service (whichever comes first, or a contract's end), the record
 * of service, the documents folder (confidential documents), the photo,
 * the officers due to retire, the settings, and the import of a roll.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.ADMIN_PASSWORD = 'Admin12345';
delete process.env.CLOUDINARY_URL;
delete process.env.BREVO_API_KEY;
const DB = (process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/gshc_registry_test') + '_personnel';

const mongoose = require('mongoose');
const { createApp } = require('../src/app');
const { seedAll } = require('../src/services/seed');
const { retirement } = require('../src/models');
const personnelImport = require('../src/services/personnelImport');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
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

test('retirement: 60 years of age or 35 years of service, whichever comes first; a contract, its end', () => {
  assert.deepEqual(retirement({ dob: '1966-01-05', dofa: '2000-05-18' }), { date: '2026-01-05', by: 'age' });
  assert.deepEqual(retirement({ dob: '1970-03-01', dofa: '1991-11-07' }), { date: '2026-11-07', by: 'service' });
  assert.deepEqual(retirement({ dob: '1972-02-29', dofa: '' }), { date: '2032-02-29', by: 'age' });
  assert.deepEqual(retirement({ dob: '', dofa: '2000-02-29' }), { date: '2035-02-28', by: 'service' }, 'no 29 February: the 28th');
  assert.deepEqual(retirement({ dob: '1980-01-01', dofa: '2010-01-01', contract: true, contractEnds: '2027-06-30' }), { date: '2027-06-30', by: 'contract' });
});

test('who may see and change the roll; settings by the administrator', async () => {
  assert.equal((await u.other.get('/api/personnel/staff')).status, 403, 'not every user');
  assert.equal((await u.viewer.get('/api/personnel/staff')).status, 200, 'view only');
  assert.equal((await u.viewer.post('/api/personnel/staff', { psn: '1', name: 'X' })).status, 403, 'view only cannot add');
  const s = await u.secret.get('/api/personnel/settings');
  assert.ok(s.body.ranks.length > 50 && s.body.lgas.length === 11 && s.body.gls.includes('Cons.'));
  assert.equal((await u.secret.put('/api/personnel/settings', { stations: ['A'] })).status, 403);
  const put = await admin.put('/api/personnel/settings', { stations: ['High Court No. I', 'Chief Magistrate Court, Gombe', 'Directorate of Personnel'] });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  assert.equal((await admin.put('/api/personnel/settings', { stations: ['A', 'a'] })).status, 400, 'no station twice');
});

test('a staff record: PSN unique, rank tidied, retirement worked out, corrections and the record of service', async () => {
  const add = await u.secret.post('/api/personnel/staff', { psn: '24376', name: 'Musa Bello', sex: 'M', rank: 'S.C.O', gl: '7', dob: '1970-03-01', dofa: '1991-11-07', lga: 'Akko', station: 'High Court No. I' });
  assert.equal(add.status, 201, JSON.stringify(add.body));
  const s = add.body.staff;
  assert.equal(s.rank, 'Senior Clerical Officer'); assert.equal(s.cadre, 'Clerical'); assert.equal(s.gl, '07');
  assert.equal(s.retiresOn, '2026-11-07'); assert.equal(s.retiresBy, 'service');
  assert.equal((await u.secret.post('/api/personnel/staff', { psn: '24376', name: 'Another' })).status, 409, 'PSN unique');
  assert.equal((await u.secret.post('/api/personnel/staff', { psn: '9', name: 'Bad', lga: 'Lagos' })).status, 400, 'a Gombe LGA');
  assert.equal((await u.secret.post('/api/personnel/staff', { psn: '10', name: 'CR', gl: 'Cons.', rank: 'Chief Registrar' })).body.staff.gl, 'Cons.');

  // The dates retirement is worked from are locked once entered; other details are corrected.
  const locked = await u.secret.put(`/api/personnel/staff/${s.id}`, { dob: '1969-03-01', phone: '08030000000' });
  assert.equal(locked.status, 409);
  assert.match(locked.body.error, /Date of birth cannot be changed once entered/);
  assert.equal((await u.secret.put(`/api/personnel/staff/${s.id}`, { dofa: '1995-01-01' })).status, 409, 'nor the date of first appointment');
  assert.equal((await admin.put(`/api/personnel/staff/${s.id}`, { dob: '1975-01-01' })).status, 409, 'not even by the administrator');
  const fix = await u.secret.put(`/api/personnel/staff/${s.id}`, { phone: '08030000000', dopa: '2020-01-01' });
  assert.equal(fix.status, 200);
  assert.equal(fix.body.staff.retiresOn, '2026-11-07', 'unchanged');
  assert.match(fix.body.staff.history[0].text, /Phone/);
  // A date left empty can still be entered once; then it locks too.
  const late = (await u.secret.post('/api/personnel/staff', { psn: '24399', name: 'No Dates Yet', gl: '06' })).body.staff;
  assert.equal((await u.secret.put(`/api/personnel/staff/${late.id}`, { dob: '1980-05-05', dofa: '2005-01-01' })).status, 200, 'entered once');
  assert.equal((await u.secret.put(`/api/personnel/staff/${late.id}`, { dob: '1982-05-05' })).status, 409, 'then locked');
  // An imported date the import was unsure of can be corrected until it is checked.
  const { Staff } = require('../src/models');
  await Staff.updateOne({ _id: late.id }, { checkDates: true });
  assert.equal((await u.secret.put(`/api/personnel/staff/${late.id}`, { dob: '1981-05-05' })).status, 200, 'flagged by the import: still correctable');
  await u.secret.post(`/api/personnel/staff/${late.id}/dates-checked`);
  assert.equal((await u.secret.put(`/api/personnel/staff/${late.id}`, { dob: '1983-05-05' })).status, 409, 'locked once checked');
  const promo = await u.secret.post(`/api/personnel/staff/${s.id}/events`, { kind: 'promotion', date: '2026-01-01', rank: 'C.C.O', gl: '08', step: 2 });
  assert.equal(promo.status, 200, JSON.stringify(promo.body));
  assert.equal(promo.body.staff.rank, 'Chief Clerical Officer'); assert.equal(promo.body.staff.gl, '08'); assert.equal(promo.body.staff.dopa, '2026-01-01');
  assert.match(promo.body.staff.history[0].text, /Promoted to Chief Clerical Officer, GL 08 step 2 \(from Senior Clerical Officer, GL 07\)/);
  const post = await u.secret.post(`/api/personnel/staff/${s.id}/events`, { kind: 'posting', date: '2026-02-01', station: 'Directorate of Personnel' });
  assert.match(post.body.staff.history[0].text, /Posted to Directorate of Personnel \(from High Court No. I\)/);
  assert.equal((await u.secret.post(`/api/personnel/staff/${s.id}/events`, { kind: 'status', date: '2026-03-01', status: 'nonsense' })).status, 400);
  await u.secret.post(`/api/personnel/staff/${s.id}/events`, { kind: 'confirmation', date: '1993-11-07' });
  assert.equal((await u.viewer.post(`/api/personnel/staff/${s.id}/events`, { kind: 'note', date: '2026-03-01', note: 'x' })).status, 403);

  const list = await u.viewer.get('/api/personnel/staff?station=Directorate%20of%20Personnel');
  assert.deepEqual(list.body.staff.map(x => x.psn), ['24376']);
  assert.equal((await u.viewer.get('/api/personnel/staff?q=bello')).body.staff.length, 1);
  const due = await u.viewer.get('/api/personnel/due-to-retire?months=12');
  assert.ok(due.body.staff.some(x => x.psn === '24376'), 'retires within 12 months');
  await u.secret.post(`/api/personnel/staff/${s.id}/events`, { kind: 'status', date: '2026-11-07', status: 'retired' });
  assert.ok(!(await u.viewer.get('/api/personnel/due-to-retire?months=12')).body.staff.some(x => x.psn === '24376'), 'not once retired');
  const opened = await u.viewer.get(`/api/personnel/staff/${s.id}`);
  assert.equal(opened.body.staff.canEdit, false);
  const log = await admin.get('/api/admin/audit?limit=200');
  assert.ok(JSON.stringify(log.body).includes('staff_record_opened'), 'opening a record is in the audit log');
});

test('documents folder (confidential ones only for editors) and the photo', async () => {
  const s = (await u.secret.post('/api/personnel/staff', { psn: '30001', name: 'Aisha Ahmed', sex: 'F', dob: '1980-05-05', dofa: '2005-05-05' })).body.staff;
  const open = await u.secret.upload(`/api/personnel/staff/${s.id}/documents`, form({ docType: 'Appointment letter', date: '2005-05-05' }, PDF));
  assert.equal(open.status, 201, JSON.stringify(open.body));
  const conf = await u.secret.upload(`/api/personnel/staff/${s.id}/documents`, form({ docType: 'Query and reply', confidential: '1' }, PDF));
  assert.equal(conf.body.document.confidential, true);
  assert.equal((await u.viewer.upload(`/api/personnel/staff/${s.id}/documents`, form({ docType: 'Certificate' }, PDF))).status, 403);
  const seen = (await u.viewer.get(`/api/personnel/staff/${s.id}/documents`)).body.documents;
  assert.equal(seen.length, 2);
  const c = seen.find(d => d.confidential);
  assert.equal(c.title, 'Confidential document'); assert.equal(c.url, null);
  assert.equal((await u.viewer.get(`/api/personnel/documents/${conf.body.document.id}/file`)).status, 403);
  assert.equal((await u.secret.get(`/api/personnel/documents/${conf.body.document.id}/file`)).status, 200);
  assert.equal((await u.viewer.get(`/api/personnel/documents/${open.body.document.id}/file`)).status, 200);
  assert.equal((await u.secret.upload(`/api/personnel/staff/${s.id}/photo`, form({}, PDF))).status, 400, 'a photo is a picture');
  const ph = await u.secret.upload(`/api/personnel/staff/${s.id}/photo`, form({}, PNG, 'me.png'));
  assert.equal(ph.body.staff.hasPhoto, true);
  assert.equal((await u.viewer.get(`/api/personnel/staff/${s.id}/photo`)).status, 200);
  assert.equal((await u.secret.del(`/api/personnel/staff/${s.id}`)).status, 403, 'only an administrator removes a record');
  assert.equal((await admin.del(`/api/personnel/staff/${s.id}`)).status, 200);
});

test('import: dates day first, Excel swaps settled from the sheet, ranks and LGAs tidied, checked first then saved', async () => {
  assert.equal(personnelImport.dateCell(46143).value, '2026-05-01');
  assert.equal(personnelImport.dateCell(46143).excel, true, 'an Excel date that may be swapped');
  assert.equal(personnelImport.dateCell('13/12/90').value, '1990-12-13');
  assert.equal(personnelImport.dateCell('1965').yearOnly, true);
  const csv = [
    'HIGH COURT OF JUSTICE STAFF NOMINAL ROLL',
    'S/NO,NAME,SEX,RANK,HIG. QUALIFICATION,GL,PSN,DOB,DOFA,LGA, CONTRACT,DOPA,EXP.DATE OF RET. BY AGE,EXP.DATE OF RET. BY SERVICE,STATION',
    '1,Bala Usman,M,Snr. Reg. I,Diploma in Law,12,40001,5/1/1966,18/5/2000,Y/Deba,,1/1/2020,5/1/2026,,High Court No. I',
    '2,Hauwa Ali,F,Watchman,SSCE,3,40002,4/4/1990,13/12/10,SHONGUM,,,,,Somewhere New',
    '3,Bad Dates,F,Mystery Rank,,5,40003,1975,1/1/2000,Gombe,Contract,,,,',
    '4,No Psn,M,Driver,,4,,1/1/1980,1/1/2005,Gombe,,,,,',
    '5,Twice,M,Driver,,4,40001,1/1/1980,1/1/2005,Gombe,,,,,',
    '6,Wrong Sheet,M,Driver,,4,40004,1/1/1980,1/1/2005,Kwami,,,1/1/2031,,',
    '7,Already,M,Driver,,4,24376,1/1/1980,1/1/2005,Kwami,,,,,'
  ].join('\n');
  const check = await u.secret.upload('/api/personnel/import', form({ commit: '0' }, Buffer.from(csv), 'roll.csv'));
  assert.equal(check.status, 200, JSON.stringify(check.body));
  const row = (psn) => check.body.rows.find(x => x.psn === psn);
  assert.equal(check.body.toAdd, 4);
  assert.equal(check.body.skipped, 3);
  assert.equal(row('40001').rank, 'Senior Registrar I');
  assert.equal(row('40001').retiresOn, '2026-01-05');
  assert.equal(row('40001').check, false, 'agrees with the sheet');
  assert.ok(row('40002').notes.some(n => /Station "Somewhere New" is not in the list/.test(n)));
  assert.equal(row('40002').retiresOn, '2045-12-13', '35 years from 13 December 2010');
  assert.ok(row('40003').notes.some(n => /only the year/.test(n)) && row('40003').check);
  assert.ok(row('40003').notes.some(n => /Rank "Mystery Rank" is not in the list/.test(n)));
  assert.ok(row('40003').notes.some(n => /Contract officer with no contract end date/.test(n)));
  assert.ok(row('40004').notes.some(n => /does not agree/.test(n)) && row('40004').check, 'the sheet\'s retirement date disagrees');
  assert.ok(check.body.rows.some(x => !x.ok && x.problems.some(p => /No PSN/.test(p))));
  assert.ok(check.body.rows.some(x => !x.ok && x.problems.some(p => /given twice/.test(p))));
  assert.ok(row('24376').problems.some(p => /already on the roll/.test(p)));
  assert.equal((await u.viewer.upload('/api/personnel/import', form({ commit: '0' }, Buffer.from(csv), 'roll.csv'))).status, 403);
  const done = await u.secret.upload('/api/personnel/import', form({ commit: '1' }, Buffer.from(csv), 'roll.csv'));
  assert.equal(done.body.added, 4, JSON.stringify(done.body));
  const saved = (await u.viewer.get('/api/personnel/staff?q=Hauwa')).body.staff[0];
  assert.equal(saved.lga, 'Shongom'); assert.equal(saved.sex, 'F'); assert.equal(saved.gl, '03');
  assert.equal((await u.viewer.get('/api/personnel/staff?checkDates=1')).body.staff.length, 2);
  const yr = (await u.viewer.get('/api/personnel/staff?q=Bad%20Dates')).body.staff[0];
  assert.match((await u.viewer.get(`/api/personnel/staff/${yr.id}`)).body.staff.history[0].text, /Found on import: .*only the year/, 'why, in the record of service');
  assert.equal((await u.secret.post(`/api/personnel/staff/${yr.id}/dates-checked`)).body.staff.checkDates, false);
});


test('the Directorate of Personnel is a unit: only those given it open it, with the roll privileges inside it', async () => {
  const { Unit, User } = require('../src/models');
  assert.ok(await Unit.exists({ key: 'personnel', type: 'personnel', name: 'Directorate of Personnel' }));
  const units = async (c) => (await c.get('/api/catalogue/units')).body.units.map(x => x.key);
  assert.ok((await units(u.viewer)).includes('personnel'), 'in the menu for those given it');
  // A privilege without the unit opens nothing.
  const loose = await makeUser({ fullName: 'Loose Privilege', email: 'loose@example.com', unitKeys: ['hc1'], privileges: ['personnel_view'] });
  assert.equal((await loose.get('/api/personnel/staff')).status, 403);
  assert.ok(!(await units(loose)).includes('personnel'));
  // Without units given, only the Hon. Chief Judge and the Chief Registrar reach every
  // court (not the Directorate); any other signer whose units were left blank reaches none.
  const judge = await makeUser({ fullName: 'No Unit Judge', email: 'allcourts@example.com', signerRoles: ['judge'] });
  assert.deepEqual(await units(judge), [], 'a judge with no unit given: no court');
  const cr = await makeUser({ fullName: 'The Chief Registrar', email: 'cr-all@example.com', signerRoles: ['chief_registrar'] });
  const seen = await units(cr);
  assert.ok(seen.includes('hc1') && seen.includes('hc9'), 'the Chief Registrar: every court');
  assert.ok(!seen.includes('personnel'), 'not the staff records');
  // Leave is for everyone who signs in: no unit or privilege needed.
  assert.equal((await loose.get('/api/leave/settings')).status, 200);
  assert.equal((await judge.get('/api/leave/counts')).status, 200);
  // Settings, Units: built in, never deleted.
  const row = (await admin.get('/api/admin/units')).body.units.find(x => x.key === 'personnel');
  assert.equal(row.canDelete, false);
  // Those who had the roll before the unit existed get it once.
  const { personnelUnitOnce } = require('../src/services/seed');
  const before = await User.create({ username: 'oldroll', fullName: 'Old Roll Viewer', passwordHash: 'x', unitKeys: ['hc2'], privileges: ['personnel_view'] });
  const everywhere = await User.create({ username: 'oldroll2', fullName: 'Old Roll Signer', passwordHash: 'x', unitKeys: [], signerRoles: ['chief_registrar'], privileges: ['personnel_view'] });
  await mongoose.connection.collection('appmeta').deleteOne({ _id: 'personnelUnit-2026-11' });
  await personnelUnitOnce(() => {});
  assert.deepEqual((await User.findById(before._id)).unitKeys, ['hc2', 'personnel']);
  const all = (await User.findById(everywhere._id)).unitKeys;
  assert.ok(all.includes('personnel') && all.includes('hc1') && all.includes('marriage'), 'one who reached every unit keeps every unit, with the Directorate');
});

test('personal staff accounts: activated from the record by the Director Personnel, PSN sign in, own matters only', async () => {
  const add = async (x) => (await u.secret.post('/api/personnel/staff', x)).body.staff;
  const s = await add({ psn: '7701', name: 'Hauwa Personal', gl: '08', rank: 'Executive Officer', station: 'High Court No. II', dob: '1985-05-05', dofa: '2010-02-01' });
  const dp = await makeUser({ fullName: 'Director Personnel', email: 'dirp@example.com', signerRoles: ['director_personnel'], unitKeys: ['personnel'], privileges: ['personnel_view'] });
  // Only the Director Personnel or the administrator activates.
  assert.equal((await u.secret.post(`/api/personnel/staff/${s.id}/account`, {})).status, 403, 'not the Secret Registry');
  let r = await dp.post(`/api/personnel/staff/${s.id}/account`, {});
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.slip.username, '7701', 'the PSN is the sign in name');
  assert.match(r.body.slip.code, /^[A-Z]{4}-[A-Z0-9]{6}$/);
  assert.equal(r.body.account.status, 'active');
  assert.equal((await dp.post(`/api/personnel/staff/${s.id}/account`, {})).status, 409, 'once');
  const rec = (await dp.get(`/api/personnel/staff/${s.id}`)).body.staff;
  assert.equal(rec.account.status, 'active');
  assert.ok(rec.history.some(h => /Personal account activated/.test(h.text)), 'in the record of service');
  // First sign in with the PSN and the code, then their own password.
  const me = client();
  r = await me.post('/api/auth/login', { username: '7701', password: r.body.slip.code });
  assert.equal(r.status, 200);
  assert.equal(r.body.user.kind, 'personal');
  assert.equal(r.body.user.mustChangePassword, true);
  const code = (await dp.post(`/api/personnel/staff/${s.id}/account/code`, {})).body.slip.code;
  const me2 = client();
  await me2.post('/api/auth/login', { username: '7701', password: code });
  assert.equal((await me2.post('/api/auth/change-password', { currentPassword: code, newPassword: 'MyOwnPass123' })).status, 200);
  // Their own matters, and nothing else.
  const mine = await me2.get('/api/mystaff');
  assert.equal(mine.status, 200);
  assert.equal(mine.body.staff.psn, '7701');
  assert.ok(!mine.body.staff.history.some(h => h.kind === 'account'));
  assert.equal((await me2.get('/api/leave/settings')).body.me.hasRecord, true);
  assert.equal((await me2.get('/api/notifications')).status, 200);
  for (const path of ['/api/records', '/api/cases?q=GM/1/2026', '/api/personnel/staff', '/api/catalogue/units', '/api/process/settings', '/api/diary?unitKey=hc1', '/api/admin/users']) {
    assert.equal((await me2.get(path)).status, 403, `${path} is not for a personal account`);
  }
  // They add their own email (with the password).
  assert.equal((await me2.patch('/api/me/email', { email: 'hauwa@example.com', password: 'wrong' })).status, 400);
  assert.equal((await me2.patch('/api/me/email', { email: 'hauwa@example.com', password: 'MyOwnPass123' })).body.user.email, 'hauwa@example.com');
  assert.equal((await u.viewer.patch('/api/me/email', { email: 'x@example.com', password: 'Passw0rd123' })).status, 403, 'a work account email is set by the administrator');
  // Not in Settings, Users; not changed there.
  const users = (await admin.get('/api/admin/users')).body.users;
  assert.ok(!users.some(x => x.username === '7701'), 'managed from the Nominal Roll');
  // Deactivated: signed out and cannot sign in; activated again with a new code.
  assert.equal((await dp.post(`/api/personnel/staff/${s.id}/account/deactivate`, {})).body.account.status, 'inactive');
  assert.equal((await me2.get('/api/mystaff')).status, 401, 'signed out');
  assert.equal((await client().post('/api/auth/login', { username: '7701', password: 'MyOwnPass123' })).status, 401);
  r = await dp.post(`/api/personnel/staff/${s.id}/account`, {});
  assert.equal(r.body.account.status, 'active');
  assert.equal((await client().post('/api/auth/login', { username: '7701', password: r.body.slip.code })).status, 200);
  // Not for an officer out of service.
  const gone = await add({ psn: '7702', name: 'Retired Officer', gl: '07' });
  await u.secret.post(`/api/personnel/staff/${gone.id}/events`, { kind: 'status', date: '2026-01-01', status: 'retired' });
  assert.equal((await admin.post(`/api/personnel/staff/${gone.id}/account`, {})).status, 409);
});

test('records linked to a work account before personal accounts: the link is kept as the work account', async () => {
  const { Staff } = require('../src/models');
  const { workLinksOnce } = require('../src/services/seed');
  const s = await Staff.create({ psn: '7703', name: 'Old Link' });
  await Staff.updateOne({ _id: s._id }, { user: u.viewer.id });
  await mongoose.connection.collection('appmeta').deleteOne({ _id: 'staffWorkLinks-2026-11' });
  await workLinksOnce(() => {});
  const after = await Staff.findById(s._id);
  assert.equal(String(after.workUser), u.viewer.id);
  assert.equal(after.user, null);
});


test('grade levels: there is no GL 11 (GL 10 is followed by GL 12)', async () => {
  const personnel = require('../src/services/personnel');
  assert.ok(!personnel.GLS.includes('11') && personnel.GLS.includes('10') && personnel.GLS.includes('12'));
  assert.equal(personnel.readGl('GL 11'), null);
  assert.equal(personnel.readGl('11'), null);
  assert.equal(personnel.readGl('12'), '12');
  const r = await u.secret.post('/api/personnel/staff', { psn: '7790', name: 'No Such Grade', gl: '11' });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /no GL 11/);
  assert.equal((await u.secret.post('/api/personnel/staff', { psn: '7791', name: 'Grade Twelve', gl: '12' })).status, 201);
  const leaveSvc = require('../src/services/leave');
  await assert.rejects(leaveSvc.setSettings({ seniorFromGl: '11' }), /no GL 11/);
});

test('the Staff List: both expected dates of retirement, by age (60) and by service (35)', async () => {
  const s = (await u.secret.post('/api/personnel/staff', { psn: '7801', name: 'Both Dates', gl: '14', rank: 'Chief Executive Officer', dob: '1970-03-10', dofa: '1993-06-01', dopa: '2015-01-01' })).body.staff;
  const r = (await u.viewer.get('/api/personnel/staff?status=serving')).body.staff.find(x => x.id === s.id);
  assert.equal(r.retiresByAge, '2030-03-10', '60 years of age');
  assert.equal(r.retiresByService, '2028-06-01', '35 years of service');
  assert.equal(r.retiresOn, '2028-06-01', 'the earlier applies');
  assert.equal(r.retiresBy, 'service');
});

test('a locked date is corrected only by the Director Personnel or the administrator, with the reason and the supporting document', async () => {
  const s = (await u.secret.post('/api/personnel/staff', { psn: '7811', name: 'Wrong Birthday', gl: '09', dob: '1970-01-01', dofa: '2000-01-01' })).body.staff;
  assert.equal(s.retiresOn, '2030-01-01');
  const dp = await makeUser({ fullName: 'Director Personnel Two', email: 'dp2@example.com', signerRoles: ['director_personnel'], unitKeys: ['personnel'], privileges: ['personnel_view'] });
  const form = (fields, withFile = true) => {
    const f = new FormData();
    Object.entries(fields).forEach(([k, v]) => f.append(k, v));
    if (withFile) f.append('file', new Blob([PDF]), 'birth-certificate.pdf');
    return f;
  };
  const go = (c, fields, withFile) => c.upload(`/api/personnel/staff/${s.id}/date-correction`, form(fields, withFile));
  assert.equal((await go(u.secret, { field: 'dob', value: '1972-01-01', reason: 'x' })).status, 403, 'not the Secret Registry');
  assert.equal((await go(dp, { field: 'dob', value: '1972-01-01', reason: '' })).status, 400, 'the reason is needed');
  assert.equal((await go(dp, { field: 'dob', value: '1972-01-01', reason: 'Birth certificate' }, false)).status, 400, 'the document is needed');
  assert.equal((await go(dp, { field: 'gl', value: '1972-01-01', reason: 'x' })).status, 400, 'only the locked dates');
  const r = await go(dp, { field: 'dob', value: '1972-01-01', reason: 'Entered as 1970 in error; the birth certificate shows 1972', title: 'Birth certificate' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.staff.dob, '1972-01-01');
  assert.equal(r.body.staff.retiresOn, '2032-01-01', 'retirement worked out again');
  assert.match(r.body.staff.history[0].text, /Date of birth corrected from 1 January 1970 to 1 January 1972\. Reason: Entered as 1970 in error.*Supporting document: Birth certificate\. Retirement now 1 January 2032 \(was 1 January 2030\)/);
  const docs = (await dp.get(`/api/personnel/staff/${s.id}/documents`)).body.documents;
  assert.ok(docs.some(d => d.title === 'Birth certificate' && d.docType === 'Date correction'), 'the evidence is in the folder');
  const { AuditLog } = require('../src/models');
  assert.ok(await AuditLog.exists({ action: 'staff_date_corrected', 'details.from': '1970-01-01', 'details.to': '1972-01-01' }));
  assert.equal((await u.secret.put(`/api/personnel/staff/${s.id}`, { dob: '1975-01-01' })).status, 409, 'still locked for ordinary edits');
});
