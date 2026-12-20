/*
 * Home's figures open the documents behind them: a user's list covers every
 * unit they work in (and no other), by status; the administrator's figures
 * count the work accounts Settings, Users lists.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
process.env.NODE_ENV = 'test';
process.env.ADMIN_PASSWORD = 'Admin12345';
delete process.env.CLOUDINARY_URL;
delete process.env.BREVO_API_KEY;
const DB = (process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/gshc_registry_test') + '_dashboard';
const mongoose = require('mongoose');
const { createApp } = require('../src/app');
const { seedAll } = require('../src/services/seed');
const { User } = require('../src/models');

let server, base;
function client() {
  let cookie = '';
  return async (method, p, body) => {
    const res = await fetch(base + p, { method, headers: { 'X-Requested-With': 'GSHC', 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };
}
const admin = client();
async function makeUser(spec) {
  const r = await admin('POST', '/api/admin/users', spec);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const c = client();
  await c('POST', '/api/auth/login', { username: spec.email, password: r.body.tempPassword });
  await c('POST', '/api/auth/change-password', { currentPassword: r.body.tempPassword, newPassword: 'Passw0rd123' });
  return c;
}
const notice = (n) => ({ suitNumber: `GM/${n}/2026`, plaintiff: 'A', defendant: 'B', recipientName: 'C', recipientAddress: 'D', stage: 'Mention', hearingDate: '2027-01-12', hearingTime: '9:00', issuePlace: 'Gombe', issueDate: '2026-12-14' });

before(async () => {
  await mongoose.connect(DB); await mongoose.connection.dropDatabase();
  await seedAll(() => {});
  server = createApp().listen(0); base = `http://127.0.0.1:${server.address().port}`;
  await admin('POST', '/api/auth/login', { username: 'admin', password: 'Admin12345' });
  await admin('POST', '/api/auth/change-password', { currentPassword: 'Admin12345', newPassword: 'NewAdmin123' });
});
after(async () => { server.close(); await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

test('a user\'s documents, by status, across their units and no others', async () => {
  const both = await makeUser({ fullName: 'Two Courts', email: 'two@example.com', unitKeys: ['hc1', 'hc2'], privileges: ['view', 'create', 'edit'] });
  const other = await makeUser({ fullName: 'Court Three', email: 'three@example.com', unitKeys: ['hc3'], privileges: ['view', 'create', 'edit'] });
  const none = await makeUser({ fullName: 'No View', email: 'noview@example.com', unitKeys: ['hc1'], privileges: ['create'] });
  for (const [c, unitKey, n] of [[both, 'hc1', 1], [both, 'hc2', 2], [other, 'hc3', 3]])
    assert.equal((await c('POST', '/api/records', { unitKey, formType: 'hearing-notice', data: notice(n) })).status, 201);

  const mine = await both('GET', '/api/records?status=draft');
  assert.equal(mine.status, 200);
  assert.deepEqual(mine.body.records.map(r => r.unitKey).sort(), ['hc1', 'hc2']);
  const stats = await both('GET', '/api/records/stats');
  assert.equal(Object.values(stats.body.byUnit).reduce((n, u) => n + u.draft, 0), mine.body.records.length, 'the list matches the Home figure');
  assert.equal((await both('GET', '/api/records?status=pending')).body.records.length, 0);
  assert.deepEqual((await both('GET', '/api/records?status=draft&unitKey=hc2')).body.records.map(r => r.suitNumber || r.ref), ['GM/2/2026']);
  assert.equal((await both('GET', '/api/records?unitKey=hc3')).status, 403, 'not another court\'s');
  assert.deepEqual((await other('GET', '/api/records?status=draft')).body.records.map(r => r.unitKey), ['hc3']);
  assert.equal((await none('GET', '/api/records?status=draft')).status, 403, 'the view privilege is needed');
  assert.equal((await admin('GET', '/api/records?status=draft')).body.records.length, 3, 'the administrator sees every unit');
});

test('the administrator\'s figures count the work accounts listed in Settings, Users', async () => {
  await User.create({ username: 'personal-psn', fullName: 'Staff Personal', kind: 'personal', active: true, passwordHash: 'x' });
  assert.equal(await User.countDocuments({ kind: 'personal' }), 1);
  const stats = (await admin('GET', '/api/admin/stats')).body;
  const users = (await admin('GET', '/api/admin/users')).body.users;
  assert.equal(stats.users, users.length);
  assert.equal(stats.activeUsers, users.filter(u => u.active).length);
  assert.equal(stats.signers, users.filter(u => u.active && u.signerRoles.length).length);
});
