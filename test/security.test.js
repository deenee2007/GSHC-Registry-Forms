/*
 * Security: limits on wrong PINs and passwords that guesses sent together
 * cannot get past; who reaches every unit; one time passwords that expire;
 * a sign in that lasts at most 12 hours; clean download names.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.ADMIN_PASSWORD = 'Admin12345';
delete process.env.CLOUDINARY_URL;
delete process.env.BREVO_API_KEY;
const DB = (process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/gshc_registry_test') + '_security';

const mongoose = require('mongoose');
const { createApp } = require('../src/app');
const { seedAll } = require('../src/services/seed');
const cf = require('../src/services/cashflow');

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
let server, base;
// A simple item: one line, quantity × unit price.
const one = (description, quantity, unitPrice) => [{ title: '', lines: [{ description, quantity, unitPrice }] }];
function client() {
  let cookie = '';
  async function call(method, p, body) {
    const headers = { 'X-Requested-With': 'GSHC', 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) };
    const res = await fetch(base + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const type = res.headers.get('content-type') || '';
    return { status: res.status, body: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
  }
  async function upload(p, form) {
    const res = await fetch(base + p, { method: 'POST', headers: { 'X-Requested-With': 'GSHC', ...(cookie ? { Cookie: cookie } : {}) }, body: form });
    return { status: res.status, body: await res.json() };
  }
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b || {}), put: (p, b) => call('PUT', p, b), upload };
}
const admin = client();
const u = {};
async function makeUser(spec, pin) {
  const r = await admin.post('/api/admin/users', spec);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const c = client();
  await c.post('/api/auth/login', { username: spec.email, password: r.body.tempPassword });
  await c.post('/api/auth/change-password', { currentPassword: r.body.tempPassword, newPassword: 'Passw0rd123' });
  if (pin) {
    await c.post('/api/me/signature', { password: 'Passw0rd123', dataUrl: PNG });
    await c.post('/api/me/signing-pin', { password: 'Passw0rd123', pin });
  }
  c.id = r.body.user.id;
  return c;
}

before(async () => {
  await mongoose.connect(DB);
  await mongoose.connection.dropDatabase();
  await seedAll(() => {});
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  await admin.post('/api/auth/login', { username: 'admin', password: 'Admin12345' });
  await admin.post('/api/auth/change-password', { currentPassword: 'Admin12345', newPassword: 'NewAdmin123' });
  u.cj = await makeUser({ fullName: 'Chief Judge', title: 'Hon. Justice', email: 'cj@example.com', signerRoles: ['chief_judge'] }, '1357');
  u.cr = await makeUser({ fullName: 'Chief Registrar', email: 'cr@example.com', signerRoles: ['chief_registrar'] });
  u.dcr = await makeUser({ fullName: 'DCR Admin', email: 'dcr@example.com', signerRoles: ['dcr_admin_finance'] });
});
after(async () => { server.close(); await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });
const { User } = require('../src/models');
const config = require('../src/config');

test('wrong signing PINs sent together cannot get past the limit', async () => {
  const one = [{ title: '', lines: [{ description: 'x', quantity: 1, unitPrice: 100 }] }];
  const it = (await u.cr.post('/api/cashflow', { item: 'Test', sections: one })).body.item;
  await u.dcr.put(`/api/cashflow/${it.id}/prepare`, { payees: [{ name: 'A', bank: 'B', accountNo: '1234567890', amount: 100 }] });
  await u.dcr.post('/api/cashflow/submit', { ids: [it.id] });
  const replies = await Promise.all(Array.from({ length: 30 }, (_, i) => u.cj.post('/api/cashflow/decide-many', { ids: [it.id], pin: String(2000 + i) })));
  const wrong = replies.filter(r => r.status === 400).length, locked = replies.filter(r => r.status === 429).length;
  assert.ok(wrong <= config.pinMaxAttempts, `no more than ${config.pinMaxAttempts} PINs tried (${wrong})`);
  assert.equal(wrong + locked, 30);
  const cj = await User.findOne({ email: 'cj@example.com' }).lean();
  assert.ok(cj.pinLockedUntil > new Date(), 'signing locked');
  // Even the right PIN waits for the lock to pass.
  assert.equal((await u.cj.post('/api/cashflow/decide-many', { ids: [it.id], pin: '1357' })).status, 429);
  await User.updateOne({ _id: cj._id }, { $set: { pinLockedUntil: null, pinFailures: 0 } });
  assert.equal((await u.cj.post('/api/cashflow/decide-many', { ids: [it.id], pin: '1357' })).status, 200, 'then it works');
});

test('wrong passwords inside the system (and at sign in) count to the same lock, even sent together', async () => {
  const c = await makeUser({ fullName: 'Signer', email: 'signer@example.com', signerRoles: ['chief_judge'] });
  const replies = await Promise.all(Array.from({ length: 20 }, (_, i) => c.post('/api/me/signing-pin', { password: `Wrong${i}pass`, pin: '2468' })));
  assert.ok(replies.filter(r => r.status === 400).length <= config.loginMaxAttempts, 'no more than the limit tried');
  assert.ok(replies.some(r => r.status === 429), 'then locked');
  // The right password waits for the lock too, here and at the sign in screen.
  assert.equal((await c.post('/api/me/signing-pin', { password: 'Passw0rd123', pin: '2468' })).status, 429);
  const fresh = client();
  assert.equal((await fresh.post('/api/auth/login', { username: 'signer@example.com', password: 'Passw0rd123' })).status, 429);
  await User.updateOne({ email: 'signer@example.com' }, { $set: { lockedUntil: null, failedLogins: 0 } });
  assert.equal((await c.post('/api/me/signing-pin', { password: 'Passw0rd123', pin: '2468' })).status, 200);
});

test('without units given, only the Hon. Chief Judge, the Chief Registrar and administrators reach every unit', async () => {
  const units = async (c) => (await c.get('/api/catalogue/units')).body.units.map(x => x.key);
  assert.ok((await units(u.cj)).includes('hc1'));
  assert.ok((await units(u.cr)).includes('hc9'));
  for (const role of ['judge', 'registrar', 'staff_officer', 'marriage_registrar', 'commissioner_for_oaths', 'process_registrar']) {
    const c = await makeUser({ fullName: `No Unit ${role}`, email: `${role}@example.com`, signerRoles: [role] });
    assert.deepEqual((await units(c)).filter(k => k !== 'process'), [], `${role} with no unit given reaches no court`);
  }
  const given = await makeUser({ fullName: 'Judge of Court 3', email: 'judge3@example.com', signerRoles: ['judge'], unitKeys: ['hc3'] });
  assert.deepEqual(await units(given), ['hc3']);
});

test('a one time password expires after 7 days; a sign in lasts at most 12 hours', async () => {
  const r = await admin.post('/api/admin/users', { fullName: 'New Clerk', email: 'newclerk@example.com', unitKeys: ['hc1'], privileges: ['view'] });
  const temp = r.body.tempPassword;
  await User.updateOne({ email: 'newclerk@example.com' }, { $set: { tempPasswordAt: new Date(Date.now() - 8 * 864e5) } });
  const old = await client().post('/api/auth/login', { username: 'newclerk@example.com', password: temp });
  assert.equal(old.status, 403);
  assert.match(old.body.error, /expired/);
  // A new one from the administrator works.
  const reset = await admin.post(`/api/admin/users/${r.body.user.id}/reset-password`);
  assert.equal(reset.status, 200, JSON.stringify(reset.body));
  const c = client();
  assert.equal((await c.post('/api/auth/login', { username: 'newclerk@example.com', password: reset.body.tempPassword })).status, 200);
  assert.equal((await c.post('/api/auth/change-password', { currentPassword: reset.body.tempPassword, newPassword: 'Passw0rd123' })).status, 200);
  assert.equal((await User.findOne({ email: 'newclerk@example.com' }).lean()).tempPasswordAt, null, 'cleared once changed');
  // 12 hours after signing in, signed out however active.
  assert.equal((await c.get('/api/auth/me')).status, 200);
  await mongoose.connection.collection('sessions').updateMany({}, [{ $set: { session: { $replaceAll: { input: '$session', find: '"startedAt":', replacement: '"startedAt":-1,"x":' } } } }]);
  assert.equal((await c.get('/api/auth/me')).status, 401, 'signed out');
});

test('download names are cleaned', () => {
  const { disposition } = require('../src/services/download');
  const h = disposition('inline', 'receipt "x"\r\n.pdf');
  assert.ok(!/[\r\n]/.test(h));
  assert.match(h, /^inline; filename="receipt _x_.pdf"; filename\*=UTF-8''receipt%20%22x%22.pdf$/);
  assert.match(disposition('inline', ''), /filename="file"/);
});

// Last: it uses up this computer's sign in attempts (20 every 15 minutes).
test('sign in: guesses sent together lock the account after the limit', async () => {
  const many = await Promise.all(Array.from({ length: 12 }, (_, i) => client().post('/api/auth/login', { username: 'signer@example.com', password: `Nope${i}x1` })));
  assert.ok(many.filter(r => r.status === 401).length <= config.loginMaxAttempts, 'no more than the limit tried');
  assert.ok((await User.findOne({ email: 'signer@example.com' }).lean()).lockedUntil > new Date(), 'locked');
});
