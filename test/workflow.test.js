/*
 * End to end tests of the API against a real MongoDB.
 * Run with: npm test   (uses TEST_MONGODB_URI, default a local mongod)
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.ADMIN_PASSWORD = 'Admin12345';
delete process.env.CLOUDINARY_URL;
const DB = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/gshc_registry_test';

const mongoose = require('mongoose');
const { createApp } = require('../src/app');
const { seedAll } = require('../src/services/seed');
const { Record } = require('../src/models');

// 1x1 transparent PNG
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

let server, base;

// A tiny client that keeps its own session cookie, like one browser.
function client() {
  let cookie = '';
  async function call(method, path, body, headers = {}) {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'GSHC', ...(cookie ? { Cookie: cookie } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const type = res.headers.get('content-type') || '';
    return { status: res.status, body: type.includes('json') ? await res.json() : await res.arrayBuffer(), type };
  }
  return {
    get: (p) => call('GET', p), post: (p, b) => call('POST', p, b || {}), put: (p, b) => call('PUT', p, b),
    del: (p) => call('DELETE', p), raw: call,
    async login(username, password) { const r = await call('POST', '/api/auth/login', { username, password }); assert.equal(r.status, 200, JSON.stringify(r.body)); return r; }
  };
}

const admin = client();
const users = {};

async function makeUser(spec) {
  const r = await admin.post('/api/admin/users', spec);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const c = client();
  await c.login(spec.username, r.body.tempPassword);
  const ch = await c.post('/api/auth/change-password', { currentPassword: r.body.tempPassword, newPassword: 'Passw0rd123' });
  assert.equal(ch.status, 200, JSON.stringify(ch.body));
  c.id = r.body.user.id;
  return c;
}

async function makeSigner(c) {
  let r = await c.post('/api/me/signature', { password: 'Passw0rd123', dataUrl: PNG });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  r = await c.post('/api/me/signing-pin', { password: 'Passw0rd123', pin: '2468' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
}

const summons = {
  suitNumber: 'GM/12/2026', plaintiff: 'Musa Bello', plaintiffAddress: 'Gombe', defendant: 'Ali Sani',
  recipientName: 'Ali Sani', recipientAddress: 'Tudun Wada, Gombe', appearanceDate: '2026-11-02',
  appearanceTime: '9:00', timePeriod: 'morning', issueDate: '2026-10-16'
};

async function fillRequired(formType, extra) {
  const { get } = require('../src/forms/catalogue');
  const data = {};
  get(formType).schema.filter(s => s.name && s.required).forEach(s => {
    data[s.name] = s.type === 'table' ? [{ suitNumber: 'GM/1/2026', parties: 'A v. B' }] : (s.options ? (s.options[0].value || s.options[0]) : 'x');
  });
  return { ...data, ...extra };
}

before(async () => {
  await mongoose.connect(DB);
  await mongoose.connection.dropDatabase();
  await seedAll(() => {});
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.close();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('sign in: generic errors, forced password change, header check', async () => {
  const anon = client();
  let r = await anon.post('/api/auth/login', { username: 'nobody', password: 'x' });
  assert.equal(r.status, 401);
  const r2 = await anon.post('/api/auth/login', { username: 'admin', password: 'wrong' });
  assert.equal(r2.body.error, r.body.error, 'same message for unknown user and wrong password');

  r = await admin.login('admin', 'Admin12345');
  assert.equal(r.body.user.mustChangePassword, true);
  r = await admin.get('/api/admin/users');
  assert.equal(r.status, 403, 'blocked until password changed');
  r = await admin.post('/api/auth/change-password', { currentPassword: 'Admin12345', newPassword: 'short' });
  assert.equal(r.status, 400);
  r = await admin.post('/api/auth/change-password', { currentPassword: 'Admin12345', newPassword: 'NewAdmin123' });
  assert.equal(r.status, 200);

  r = await admin.raw('POST', '/api/admin/units', { name: 'X' }, { 'X-Requested-With': '' });
  assert.equal(r.status, 403, 'state changing call without app header is rejected');
});

test('set up users', async () => {
  users.judge1 = await makeUser({ username: 'judge1', fullName: 'A. B. Musa', title: 'Hon. Justice', unitKeys: ['hc1'], signerRoles: ['judge'] });
  users.judge2 = await makeUser({ username: 'judge2', fullName: 'C. D. Yusuf', title: 'Hon. Justice', unitKeys: ['hc2'], signerRoles: ['judge'] });
  users.registrar = await makeUser({ username: 'reg1', fullName: 'Registrar One', unitKeys: ['hc1'], signerRoles: ['registrar'], privileges: ['view', 'create', 'edit', 'finalize', 'print'] });
  users.clerk = await makeUser({ username: 'clerk1', fullName: 'Clerk One', unitKeys: ['hc1'], privileges: ['view', 'create', 'edit', 'finalize', 'delete', 'print'] });
  users.outsider = await makeUser({ username: 'clerk2', fullName: 'Clerk Two', unitKeys: ['hc3'], privileges: ['view', 'create'] });
  for (const k of ['judge1', 'judge2', 'registrar']) await makeSigner(users[k]);

  const r = await users.clerk.get('/api/catalogue/signers?role=judge&unitKey=hc1');
  assert.deepEqual(r.body.signers.map(s => s.fullName), ['A. B. Musa']);
});

test('judge form: submit, approve with PIN, returns to submitter as approved', async () => {
  const { clerk, judge1, outsider } = users;
  let r = await clerk.post('/api/records', { unitKey: 'hc1', formType: 'civil-summons', data: { suitNumber: 'GM/1/2026' } });
  assert.equal(r.status, 400, 'required fields enforced on the server');

  r = await clerk.post('/api/records', { unitKey: 'hc1', formType: 'civil-summons', data: summons });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const id = r.body.record.id;
  assert.equal(r.body.record.ref, 'GM/12/2026');

  r = await outsider.get(`/api/records/${id}`);
  assert.equal(r.status, 403, 'other units cannot see the record');

  r = await clerk.post(`/api/records/${id}/submit`, {});
  assert.equal(r.status, 400, 'must choose the judge');
  r = await clerk.post(`/api/records/${id}/submit`, { approvers: [[judge1.id]] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.record.status, 'pending');

  r = await clerk.put(`/api/records/${id}`, { data: summons });
  assert.equal(r.status, 409, 'locked while waiting for the judge');

  r = await judge1.get('/api/records/inbox');
  assert.equal(r.body.records.length, 1);
  r = await judge1.get('/api/notifications?unread=1');
  assert.equal(r.body.unread, 1);

  r = await judge1.post(`/api/records/${id}/approve`, { pin: '0000' });
  assert.equal(r.status, 400, 'wrong PIN rejected');
  r = await judge1.post(`/api/records/${id}/approve`, { pin: '2468' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.record.status, 'final');
  assert.match(r.body.record.verifyCode, /^GSHC-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.ok(r.body.record.verifyUrl.endsWith('/verify/' + r.body.record.verifyCode));

  r = await clerk.get('/api/records/submitted?status=final');
  assert.deepEqual(r.body.records.map(x => x.id), [id], 'appears under Approved for the submitter');
  r = await clerk.get('/api/notifications');
  assert.equal(r.body.notifications[0].kind, 'approved');

  r = await clerk.get(`/api/records/${id}/document`);
  assert.equal(r.status, 200);
  assert.ok(r.body.document.qrDataUrl.startsWith('data:image/png'));
  assert.equal(r.body.document.signatures[0].name, 'A. B. Musa');
  const img = await clerk.get(r.body.document.signatures[0].imageUrl);
  assert.equal(img.status, 200);
  assert.equal(img.type, 'image/png');

  r = await clerk.put(`/api/records/${id}`, { data: summons });
  assert.equal(r.status, 409, 'final records cannot be edited');
  r = await clerk.del(`/api/records/${id}`);
  assert.equal(r.status, 409, 'final records cannot be deleted');
  r = await clerk.post(`/api/records/${id}/printed`);
  assert.equal(r.body.record.printCount, 1);

  // Public verification, then tampering is detected.
  const code = (await clerk.get(`/api/records/${id}`)).body.record.verifyCode;
  r = await client().get('/api/verify/' + code.toLowerCase().replace(/-/g, ' '));
  assert.equal(r.body.status, 'valid');
  assert.equal(r.body.reference, 'GM/12/2026');
  assert.equal(r.body.data, undefined, 'contents are not exposed');
  await Record.updateOne({ _id: id }, { $set: { 'data.defendant': 'Someone Else' } });
  r = await client().get('/api/verify/' + code);
  assert.equal(r.body.status, 'tampered');
  await Record.updateOne({ _id: id }, { $set: { 'data.defendant': summons.defendant } });

  r = await judge1.post(`/api/records/${id}/revoke`, { reason: 'Issued in error' });
  assert.equal(r.status, 200);
  r = await client().get('/api/verify/' + code);
  assert.equal(r.body.status, 'revoked');
  r = await client().get('/api/verify/GSHC-AAAA-BBBB-CCCC');
  assert.equal(r.body.status, 'not_found');
});

test('registrar form: signed and final on finalise', async () => {
  const { registrar } = users;
  const data = await fillRequired('hearing-notice');
  let r = await registrar.post('/api/records', { unitKey: 'hc1', formType: 'hearing-notice', data });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const id = r.body.record.id;
  r = await registrar.post(`/api/records/${id}/submit`, {});
  assert.equal(r.status, 400, 'PIN required to sign');
  r = await registrar.post(`/api/records/${id}/submit`, { pin: '2468' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.record.status, 'final');
  assert.equal(r.body.record.slots[0].signatures[0].name, 'Registrar One');
});

test('external form: finalises without a digital signature', async () => {
  const { clerk } = users;
  let r = await clerk.post('/api/records', { unitKey: 'hc1', formType: 'bail-bond', data: await fillRequired('bail-bond') });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  r = await clerk.post(`/api/records/${r.body.record.id}/submit`, {});
  assert.equal(r.body.record.status, 'final');
  assert.equal(r.body.record.slots.length, 0);
});

test('return with comments, correct and resubmit', async () => {
  const { clerk, judge1 } = users;
  let r = await clerk.post('/api/records', { unitKey: 'hc1', formType: 'civil-summons', data: summons });
  const id = r.body.record.id;
  await clerk.post(`/api/records/${id}/submit`, { approvers: [[judge1.id]] });
  r = await judge1.post(`/api/records/${id}/return`, {});
  assert.equal(r.status, 400, 'comment required');
  r = await judge1.post(`/api/records/${id}/return`, { comment: 'Correct the defendant address' });
  assert.equal(r.body.record.status, 'returned');
  r = await clerk.get('/api/records/submitted?status=returned');
  assert.equal(r.body.records[0].returnComment, 'Correct the defendant address');
  r = await clerk.put(`/api/records/${id}`, { data: { ...summons, recipientAddress: 'New address' } });
  assert.equal(r.status, 200);
  r = await clerk.post(`/api/records/${id}/submit`, { approvers: [[judge1.id]] });
  assert.equal(r.body.record.status, 'pending');
  r = await judge1.post(`/api/records/${id}/approve`, { pin: '2468' });
  assert.equal(r.body.record.status, 'final');
});

test('panel order: "all" needs every judge, "any" needs one', async () => {
  const { clerk, judge1, judge2, registrar } = users;
  const data = await fillRequired('court-order', { judgeType: 'panel' });

  let r = await clerk.post('/api/records', { unitKey: 'hc1', formType: 'court-order', data });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  let id = r.body.record.id;
  r = await clerk.post(`/api/records/${id}/submit`, { approvers: [[judge1.id, judge2.id], [registrar.id]], rules: ['all'] });
  assert.equal(r.body.record.status, 'pending');
  r = await judge1.post(`/api/records/${id}/approve`, { pin: '2468' });
  assert.equal(r.body.record.status, 'pending', 'still waiting for the second judge');
  r = await judge1.post(`/api/records/${id}/approve`, { pin: '2468' });
  assert.equal(r.status, 403, 'cannot sign twice');
  r = await judge2.post(`/api/records/${id}/approve`, { pin: '2468' });
  assert.equal(r.body.record.slots[0].signatures.length, 2);
  assert.equal(r.body.record.status, 'pending', 'then the Registrar');
  r = await registrar.post(`/api/records/${id}/approve`, { pin: '2468' });
  assert.equal(r.body.record.status, 'final');

  r = await clerk.post('/api/records', { unitKey: 'hc1', formType: 'court-order', data });
  id = r.body.record.id;
  await clerk.post(`/api/records/${id}/submit`, { approvers: [[judge1.id, judge2.id], [registrar.id]], rules: ['any'] });
  r = await judge2.post(`/api/records/${id}/approve`, { pin: '2468' });
  assert.equal(r.body.record.slots[0].signatures.length, 1);
  r = await registrar.post(`/api/records/${id}/approve`, { pin: '2468' });
  assert.equal(r.body.record.status, 'final');
  r = await judge1.get('/api/records/inbox');
  assert.ok(!r.body.records.some(x => x.id === id), 'leaves the other judge\'s inbox');
});

test('signing PIN locks after repeated failures', async () => {
  const { clerk, judge2 } = users;
  const r0 = await clerk.post('/api/records', { unitKey: 'hc1', formType: 'civil-summons', data: summons });
  const id = r0.body.record.id;
  await clerk.post(`/api/records/${id}/submit`, { approvers: [[judge2.id]] });
  for (let i = 0; i < 5; i++) await judge2.post(`/api/records/${id}/approve`, { pin: '1111' });
  const r = await judge2.post(`/api/records/${id}/approve`, { pin: '2468' });
  assert.equal(r.status, 429);
});

test('admin can change who signs a form', async () => {
  let r = await admin.put('/api/admin/forms/bail-bond/signers', { signers: [{ role: 'registrar', label: 'Registrar' }] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  r = await users.registrar.post('/api/records', { unitKey: 'hc1', formType: 'bail-bond', data: await fillRequired('bail-bond') });
  r = await users.registrar.post(`/api/records/${r.body.record.id}/submit`, { pin: '2468' });
  assert.equal(r.body.record.status, 'final');
  assert.equal(r.body.record.slots[0].label, 'Registrar');
  r = await admin.get('/api/admin/audit?action=record_finalized');
  assert.ok(r.body.entries.length >= 1, 'actions are audited');
});

test('a signer sees the forms they signed and returned', async () => {
  const { clerk, judge1 } = users;
  const r = await clerk.post('/api/records', { unitKey: 'hc1', formType: 'civil-summons', data: { ...summons, suitNumber: 'GM/909/2026' } });
  const id = r.body.record.id;
  await clerk.post(`/api/records/${id}/submit`, { approvers: [[judge1.id]] });
  await judge1.post(`/api/records/${id}/return`, { comment: 'Fix the address' });
  let mine = await judge1.get('/api/records/by-me?kind=returned');
  assert.ok(mine.body.records.some(x => x.id === id && x.myComment === 'Fix the address'), 'returned by me, with my comment');
  await clerk.post(`/api/records/${id}/submit`, { approvers: [[judge1.id]] });
  const ok = await judge1.post(`/api/records/${id}/approve`, { pin: '2468' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  mine = await judge1.get('/api/records/by-me?kind=signed');
  assert.equal(mine.body.records[0].id, id, 'newest first');
  assert.ok(mine.body.records[0].myAt);
  assert.equal((await judge1.get('/api/records/by-me?kind=signed&q=GM/909')).body.records.length, 1, 'searched by suit number');
  assert.equal((await clerk.get('/api/records/by-me?kind=signed')).body.records.length, 0, 'only what this person signed');
  assert.ok((await judge1.get('/api/records/stats')).body.signedThisMonth >= 1);
});

test('a judge sees all of the court\'s forms once the administrator ticks View in Settings, Users', async () => {
  const { judge1 } = users;
  assert.equal((await judge1.get('/api/records?unitKey=hc1')).status, 403, 'without View: only the forms sent to them');
  const u = await admin.raw('PATCH', `/api/admin/users/${judge1.id}`, { privileges: ['view'] });
  assert.equal(u.status, 200, JSON.stringify(u.body));
  const list = await judge1.get('/api/records?unitKey=hc1');
  assert.equal(list.status, 200);
  assert.ok(list.body.records.length >= 1, 'every form of High Court 1');
  assert.equal((await judge1.get('/api/records?unitKey=hc3')).status, 403, 'not other courts');
  assert.equal((await judge1.post('/api/records', { unitKey: 'hc1', formType: 'civil-summons', data: summons })).status, 403, 'View alone does not let them make forms');
  await admin.raw('PATCH', `/api/admin/users/${judge1.id}`, { privileges: [] });
});

test('Marriage Registry: the unit and its six forms; signed by hand, finalised with a QR code', async () => {
  const { Unit } = require('../src/models');
  const catalogue = require('../src/forms/catalogue');
  assert.ok(await Unit.exists({ key: 'marriage', type: 'marriage', name: 'Marriage Registry' }));
  assert.deepEqual(catalogue.byUnitType.marriage, ['notice-of-marriage', 'marriage-particulars', 'marriage-witnesses', 'marriage-oath-taking', 'marriage-oath-affirmation', 'marriage-registrar-certificate', 'prohibited-degrees']);
  const witnesses = catalogue.get('marriage-witnesses').schema.filter(s => s.section).map(s => s.section);
  assert.deepEqual(witnesses, ['Marriage File', 'The Marriage', 'Husband Witness', 'Wife Witness'], 'husband witness and wife witness, not "witness" only');
  const clerk = await makeUser({ fullName: 'Marriage Clerk', username: 'marriageclerk', unitKeys: ['marriage'], privileges: ['view', 'create', 'edit', 'finalize', 'print'] });
  let r = await clerk.post('/api/records', { unitKey: 'marriage', formType: 'marriage-particulars',
    data: { marriageNo: 'GMR/1/2026', husbandName: 'Musa Bello', husbandCondition: 'Bachelor', wifeName: 'Aisha Ahmed', wifeCondition: 'Spinster', husbandDate: '2026-11-10' } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.record.summary, 'Musa Bello and Aisha Ahmed');
  r = await clerk.post(`/api/records/${r.body.record.id}/submit`, {});
  assert.equal(r.body.record.status, 'final', 'no digital signature line: finalised');
  assert.ok(r.body.record.verifyCode);
  await clerk.post('/api/records', { unitKey: 'marriage', formType: 'prohibited-degrees', data: { marriageNo: 'gmr/1/2026', husbandName: 'Musa Bello', wifeName: 'Aisha Ahmed' } });
  // The notice: its expiry, three months on, is worked out by the server whatever is sent.
  const n = await clerk.post('/api/records', { unitKey: 'marriage', formType: 'notice-of-marriage',
    data: { marriageNo: 'GMR/1/2026', registrarDistrict: 'Gombe', marriagePlace: 'Marriage Registry, High Court of Justice, Gombe', noticeDate: '2026-11-30', expiryDate: '2030-01-01', husbandName: 'Musa Bello', wifeName: 'Aisha Ahmed' } });
  assert.equal(n.status, 201, JSON.stringify(n.body));
  assert.equal(n.body.record.data.expiryDate, '2027-02-28', '30 November + three months: the last day of February');
  assert.equal(n.body.record.data.caveatEnds, '2026-12-21', 'the caveat period: 21 days from the notice');
  assert.equal(n.body.record.data.marriageFrom, '2026-12-22', 'the marriage may hold from the day after');
  const listed = (await clerk.get('/api/records?unitKey=marriage')).body.records.find(x => x.formType === 'notice-of-marriage');
  assert.ok(listed && listed.note && listed.note.text, 'the list shows where the notice stands');
  // Fill once: a later form of the same Marriage File No. takes the names (the groom is the husband).
  const pre = await clerk.get('/api/cases/prefill?caseNo=GMR/1/2026&formType=marriage-oath-taking');
  assert.equal(pre.body.values.groomName, 'Musa Bello');
  assert.equal(pre.body.values.brideName, 'Aisha Ahmed');
  const pre2 = await clerk.get('/api/cases/prefill?caseNo=GMR/1/2026&formType=marriage-witnesses');
  assert.equal(pre2.body.values.husbandName, 'Musa Bello');
  assert.equal(pre2.body.values.marriageNo, undefined, 'the number itself is not filled');
  const file = await clerk.get('/api/cases?q=GMR/1/2026&exact=1');
  assert.equal(file.body.cases[0].documents.length, 3, 'the Case File shows the couple\'s forms together');
  assert.equal((await clerk.post('/api/records', { unitKey: 'hc1', formType: 'marriage-particulars', data: {} })).status, 403, 'only the Marriage Registry\'s staff');
});

test('Marriage Registry: a caveat entered on a notice holds the marriage until the Marriage Registrar resolves it', async () => {
  const clerk = await makeUser({ fullName: 'Caveat Clerk', username: 'caveatclerk', unitKeys: ['marriage'], privileges: ['view', 'create', 'edit', 'finalize', 'print'] });
  const reg = await makeUser({ fullName: 'Marriage Registrar', username: 'marriagereg', unitKeys: ['marriage'], privileges: ['view'], signerRoles: ['marriage_registrar'] });
  await makeSigner(reg);
  const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const n = await clerk.post('/api/records', { unitKey: 'marriage', formType: 'notice-of-marriage',
    data: { marriageNo: 'GMR/9/2026', registrarDistrict: 'Gombe', marriagePlace: 'Marriage Registry', noticeDate: day(-5), husbandName: 'Sani Umar', wifeName: 'Hauwa Ali' } });
  const id = n.body.record.id;
  assert.equal((await clerk.post(`/api/records/${id}/caveats`, { caveator: 'Zainab Umar', grounds: '' })).status, 400, 'grounds are needed');
  assert.equal((await clerk.post(`/api/records/${id}/caveats`, { caveator: 'Zainab Umar', grounds: 'x', lodgedOn: day(-6) })).status, 400, 'not before the notice');
  assert.equal((await clerk.post(`/api/records/${id}/caveats`, { caveator: 'Zainab Umar', grounds: 'x', lodgedOn: day(1) })).status, 400, 'not in the future');
  let r = await clerk.post(`/api/records/${id}/caveats`, { caveator: 'Zainab Umar', phone: '08030000000', grounds: 'He is already married to me under the Act' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const cav = r.body.record.caveats[0];
  assert.equal(cav.status, 'open');
  assert.match(r.body.record.note.text, /Caveat entered: marriage on hold/);
  const listed = (await clerk.get('/api/records?unitKey=marriage')).body.records.find(x => x.id === id);
  assert.match(listed.note.text, /on hold/, 'the list shows it');
  // Only the Registrar resolves it, with the signing PIN and reasons after inquiry.
  assert.equal((await clerk.post(`/api/records/${id}/caveats/${cav.id}/resolve`, { outcome: 'withdrawn', pin: '2468' })).status, 403);
  assert.equal((await reg.post(`/api/records/${id}/caveats/${cav.id}/resolve`, { outcome: 'upheld', pin: '2468' })).status, 400, 'reasons needed');
  assert.notEqual((await reg.post(`/api/records/${id}/caveats/${cav.id}/resolve`, { outcome: 'removed', decision: 'Not proved', pin: '0000' })).status, 200, 'wrong PIN');
  r = await reg.post(`/api/records/${id}/caveats/${cav.id}/resolve`, { outcome: 'removed', decision: 'No record of an earlier marriage under the Act was produced', pin: '2468' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.record.caveats[0].status, 'removed');
  assert.equal(r.body.record.caveats[0].resolvedBy, 'Marriage Registrar');
  assert.doesNotMatch(r.body.record.note.text, /hold until|upheld/);
  assert.equal((await reg.post(`/api/records/${id}/caveats/${cav.id}/resolve`, { outcome: 'upheld', decision: 'x', pin: '2468' })).status, 409, 'once only');
  // A second caveat, upheld: the marriage cannot hold on this notice, and no more caveats are taken.
  r = await clerk.post(`/api/records/${id}/caveats`, { caveator: 'Ali Musa', grounds: 'The intended wife is under age and no consent was given' });
  r = await reg.post(`/api/records/${id}/caveats/${r.body.record.caveats[1].id}/resolve`, { outcome: 'upheld', decision: 'Birth certificate shows she is 16; no consent', pin: '2468' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(r.body.record.note.text, /Caveat upheld/);
  assert.equal((await clerk.post(`/api/records/${id}/caveats`, { caveator: 'X', grounds: 'y' })).status, 409);
  const hist = (await clerk.get(`/api/records/${id}/history`)).body.entries.map(e => e.action);
  assert.ok(hist.includes('caveat_entered') && hist.includes('caveat_resolved'), 'kept in the history');
  const other = await clerk.post('/api/records', { unitKey: 'marriage', formType: 'marriage-particulars', data: { husbandName: 'A', wifeName: 'B' } });
  assert.equal((await clerk.post(`/api/records/${other.body.record.id}/caveats`, { caveator: 'X', grounds: 'y' })).status, 400, 'only on a notice');
});


test('court order: the Judge signs, then the Registrar, who can then only sign', async () => {
  const { clerk, judge1, registrar } = users;
  const rules = (await clerk.get('/api/catalogue/forms')).body.forms.find(f => f.formType === 'court-order').signers;
  assert.deepEqual(rules.map(l => [l.role, !!l.after]), [['judge', false], ['registrar', true]], 'Judge, then Registrar');
  const data = await fillRequired('court-order', { judgeType: 'single', judgeName: 'Hon. Justice A. B. Musa', registrarName: 'Registrar One', registrarDesignation: 'REGISTRAR' });
  // The Registrar prepares and submits it: their own line is not signed yet.
  let r = await registrar.post('/api/records', { unitKey: 'hc1', formType: 'court-order', data });
  const id = r.body.record.id;
  r = await registrar.post(`/api/records/${id}/submit`, { approvers: [[judge1.id]] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.record.status, 'pending');
  assert.equal(r.body.record.slots[1].signatures.length, 0, 'the Registrar does not sign before the Judge');
  assert.equal(r.body.record.slots[1].open, false);
  r = await registrar.post(`/api/records/${id}/approve`, { pin: '2468' });
  assert.equal(r.status, 409);
  assert.match(r.body.error, /signed by the Judge first/);
  assert.equal((await registrar.post(`/api/records/${id}/return`, { comment: 'x' })).status, 403, 'the Registrar does not return it');
  // The Judge signs; the Registrar is told, and can now only sign.
  const before = (await registrar.get('/api/notifications')).body.notifications.length;
  r = await judge1.post(`/api/records/${id}/approve`, { pin: '2468' });
  assert.equal(r.body.record.status, 'pending');
  assert.equal(r.body.record.lockedForSigning, true);
  const after = (await registrar.get('/api/notifications')).body.notifications;
  assert.ok(after.length > before && /now waiting for your signature/.test(after[0].message), 'the Registrar is told it is their turn');
  r = await registrar.post(`/api/records/${id}/withdraw`);
  assert.equal(r.status, 409, 'no withdrawing once the Judge has signed');
  assert.equal((await registrar.post(`/api/records/${id}/return`, { comment: 'x' })).status, 403);
  assert.equal((await clerk.put(`/api/records/${id}`, { data, version: 0 })).status, 409, 'no editing');
  r = await registrar.post(`/api/records/${id}/approve`, { pin: '2468' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.record.status, 'final');
  const doc = (await registrar.get(`/api/records/${id}/document`)).body.document;
  assert.deepEqual(doc.signatures.map(g => g.role), ['judge', 'registrar']);
});

test('notice of marriage: signed by the Marriage Registrar, a new signing role', async () => {
  const { SIGNER_ROLES } = require('../src/forms/signers');
  assert.equal(SIGNER_ROLES.marriage_registrar, 'Marriage Registrar');
  const rules = (await users.clerk.get('/api/catalogue/forms')).body.forms.find(f => f.formType === 'notice-of-marriage').signers;
  assert.deepEqual(rules.map(l => l.role), ['marriage_registrar']);
  const mr = await makeUser({ fullName: 'Hauwa Registrar', username: 'mreg2', unitKeys: ['marriage'], signerRoles: ['marriage_registrar'], privileges: ['view', 'create', 'edit', 'finalize', 'print'] });
  await makeSigner(mr);
  const clerk = await makeUser({ fullName: 'Notice Clerk', username: 'mclerk2', unitKeys: ['marriage'], privileges: ['view', 'create', 'edit', 'finalize', 'print'] });
  const data = { marriageNo: 'GMR/30/2026', registrarDistrict: 'Gombe', marriagePlace: 'Marriage Registry', noticeDate: '2026-11-10', husbandName: 'Bala Umar', wifeName: 'Zainab Ali' };
  // A clerk submits it to the Marriage Registrar.
  let r = await clerk.post('/api/records', { unitKey: 'marriage', formType: 'notice-of-marriage', data });
  let id = r.body.record.id;
  r = await clerk.post(`/api/records/${id}/submit`, { approvers: [[mr.id]] });
  assert.equal(r.body.record.status, 'pending');
  r = await mr.post(`/api/records/${id}/approve`, { pin: '2468' });
  assert.equal(r.body.record.status, 'final');
  // The Marriage Registrar's own notice is signed as they finalise it.
  r = await mr.post('/api/records', { unitKey: 'marriage', formType: 'notice-of-marriage', data: { ...data, marriageNo: 'GMR/31/2026' } });
  id = r.body.record.id;
  r = await mr.post(`/api/records/${id}/submit`, { pin: '2468' });
  assert.equal(r.body.record.status, 'final');
  assert.equal(r.body.record.slots[0].signatures[0].name, 'Hauwa Registrar');
});

test('a database made before: the court order gains the Registrar after the Judge, the notice the Marriage Registrar; a rule changed in Settings is left alone', async () => {
  const { FormConfig } = require('../src/models');
  const { updateFormConfigs } = require('../src/services/seed');
  const meta = mongoose.connection.collection('appmeta');
  await FormConfig.updateOne({ formType: 'court-order' }, { signers: [{ role: 'judge', label: 'Judge' }] });
  await FormConfig.updateOne({ formType: 'notice-of-marriage' }, { signers: [{ role: 'registrar', label: 'Registrar' }] }); // changed by the admin
  await meta.deleteMany({ _id: { $in: ['rule:court-order-registrar-2026-11', 'rule:notice-of-marriage-registrar-2026-11'] } });
  await updateFormConfigs(() => {});
  const co = await FormConfig.findOne({ formType: 'court-order' });
  assert.deepEqual(co.signers.map(s => [s.role, s.after]), [['judge', false], ['registrar', true]]);
  assert.deepEqual((await FormConfig.findOne({ formType: 'notice-of-marriage' })).signers.map(s => s.role), ['registrar'], 'the admin\'s own rule stays');
  await FormConfig.updateOne({ formType: 'notice-of-marriage' }, { signers: [] });
  await meta.deleteOne({ _id: 'rule:notice-of-marriage-registrar-2026-11' });
  await updateFormConfigs(() => {});
  assert.deepEqual((await FormConfig.findOne({ formType: 'notice-of-marriage' })).signers.map(s => s.role), ['marriage_registrar'], 'signed by hand before: now the Marriage Registrar');
});


test("Registrar's Certificate: made only from a signed notice, after the 21 days and before it expires, with no caveat open or upheld; once", async () => {
  const mr = await makeUser({ fullName: 'Cert Registrar', username: 'certreg', unitKeys: ['marriage'], signerRoles: ['marriage_registrar'], privileges: ['view', 'create', 'edit', 'finalize', 'print'] });
  await makeSigner(mr);
  const clerk = await makeUser({ fullName: 'Cert Clerk', username: 'certclerk', unitKeys: ['marriage'], privileges: ['view', 'create', 'edit', 'finalize', 'print'] });
  const ago = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const notice = async (no, date) => {
    const r = await mr.post('/api/records', { unitKey: 'marriage', formType: 'notice-of-marriage', data: { marriageNo: `GMR/${no}/2026`, noticeNo: `${no}/2026`, registrarDistrict: 'Gombe', marriagePlace: 'Marriage Registry', noticeDate: date,
      husbandName: 'Idris Musa', husbandCondition: 'Bachelor', husbandOccupation: 'Teacher', husbandAge: '31', husbandAddress: 'Pantami, Gombe', wifeName: 'Fatima Sani', wifeCondition: 'Spinster', wifeOccupation: 'Nurse', wifeAge: '26', wifeAddress: 'Tumfure, Gombe' } });
    return r.body.record.id;
  };
  const sign = async (id) => (await mr.post(`/api/records/${id}/submit`, { pin: '2468' })).body.record;
  assert.equal((await clerk.post('/api/records', { unitKey: 'marriage', formType: 'marriage-registrar-certificate', data: {} })).status, 400, 'not from New Entry');
  // Due: 30 days after the notice, signed, no caveat.
  const due = await notice(60, ago(30));
  assert.equal((await clerk.post(`/api/records/${due}/certificate`)).status, 409, 'the notice must be signed first');
  await sign(due);
  let r = await clerk.post(`/api/records/${due}/certificate`);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const cert = r.body.record;
  assert.equal(cert.formType, 'marriage-registrar-certificate');
  assert.equal(cert.data.husbandName, 'Idris Musa');
  assert.equal(cert.data.wifeAddress, 'Tumfure, Gombe');
  assert.equal(cert.data.registrationNo, '60/2026');
  assert.equal(cert.data.validUntil, require('../src/forms/catalogue').addMonths(ago(30), 3), 'valid to the notice expiry');
  assert.equal(cert.data.caveatNote, '');
  assert.equal((await clerk.post(`/api/records/${due}/certificate`)).status, 409, 'one certificate for a notice');
  // Its notice link cannot be changed; the length of residence is added; the Marriage Registrar signs.
  r = await clerk.put(`/api/records/${cert.id}`, { data: { noticeId: due.replace(/.$/, '0'), husbandResidence: '6 years', wifeResidence: '3 years' } });
  assert.equal(r.body.record.data.noticeId, due);
  assert.equal(r.body.record.data.husbandResidence, '6 years');
  r = await clerk.post(`/api/records/${cert.id}/submit`, { approvers: [[mr.id]] });
  assert.equal(r.body.record.status, 'pending');
  r = await mr.post(`/api/records/${cert.id}/approve`, { pin: '2468' });
  assert.equal(r.body.record.status, 'final');
  // Too early, expired, and caveats.
  const early = await notice(61, ago(10)); await sign(early);
  r = await clerk.post(`/api/records/${early}/certificate`);
  assert.equal(r.status, 409); assert.match(r.body.error, /can be given from/);
  const old = await notice(62, ago(100)); await sign(old);
  r = await clerk.post(`/api/records/${old}/certificate`);
  assert.equal(r.status, 409); assert.match(r.body.error, /expired/);
  const held = await notice(63, ago(25)); await sign(held);
  const cav = await clerk.post(`/api/records/${held}/caveats`, { caveator: 'Objector', grounds: 'Already married', lodgedOn: ago(20) });
  r = await clerk.post(`/api/records/${held}/certificate`);
  assert.equal(r.status, 409); assert.match(r.body.error, /caveat .* is open/);
  await mr.post(`/api/records/${held}/caveats/${cav.body.record.caveats[0].id}/resolve`, { outcome: 'withdrawn', decidedOn: ago(15), pin: '2468' });
  r = await clerk.post(`/api/records/${held}/certificate`);
  assert.equal(r.status, 201, 'once the caveat is withdrawn');
  assert.equal(r.body.record.data.caveatNote, `${ago(20)}|${ago(15)}|withdrawn`, 'the certificate records the caveat and its withdrawal');
});
