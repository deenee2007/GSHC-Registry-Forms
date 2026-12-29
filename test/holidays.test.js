/*
 * Public holidays: kept by the administrator (yearly ones, Easter worked
 * out, declared ones); marked in the Court Diary; fixing a case on one
 * warns, and the registry may fix it anyway.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
process.env.NODE_ENV = 'test';
process.env.ADMIN_PASSWORD = 'Admin12345';
delete process.env.CLOUDINARY_URL;
delete process.env.BREVO_API_KEY;
const DB = (process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/gshc_registry_test') + '_holidays';
const mongoose = require('mongoose');
const { createApp } = require('../src/app');
const { seedAll } = require('../src/services/seed');
const holidays = require('../src/services/holidays');

let server, base;
function client() {
  let cookie = '';
  return async (method, p, body) => {
    const res = await fetch(base + p, { method, headers: { 'X-Requested-With': 'GSHC', 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };
}
const admin = client(), clerk = client();
before(async () => {
  await mongoose.connect(DB); await mongoose.connection.dropDatabase();
  await seedAll(() => {});
  server = createApp().listen(0); base = `http://127.0.0.1:${server.address().port}`;
  await admin('POST', '/api/auth/login', { username: 'admin', password: 'Admin12345' });
  await admin('POST', '/api/auth/change-password', { currentPassword: 'Admin12345', newPassword: 'NewAdmin123' });
  const r = await admin('POST', '/api/admin/users', { fullName: 'Court Clerk', email: 'clerk@example.com', unitKeys: ['hc1'], privileges: ['view', 'create', 'edit'] });
  await clerk('POST', '/api/auth/login', { username: 'clerk@example.com', password: r.body.tempPassword });
  await clerk('POST', '/api/auth/change-password', { currentPassword: r.body.tempPassword, newPassword: 'Passw0rd123' });
});
after(async () => { server.close(); await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

test('the holidays of a year: yearly ones, Easter worked out, and those declared', async () => {
  assert.equal(holidays.easterSunday(2025), '2025-04-20');
  assert.equal(holidays.easterSunday(2026), '2026-04-05');
  assert.equal(holidays.easterSunday(2027), '2027-03-28');
  let r = await clerk('GET', '/api/holidays?from=2026-01-01&to=2026-12-31');
  assert.deepEqual(r.body.holidays.map(h => [h.date, h.name]), [
    ['2026-01-01', 'New Year\'s Day'], ['2026-04-03', 'Good Friday'], ['2026-04-06', 'Easter Monday'], ['2026-05-01', 'Workers\' Day'],
    ['2026-06-12', 'Democracy Day'], ['2026-10-01', 'Independence Day'], ['2026-12-25', 'Christmas Day'], ['2026-12-26', 'Boxing Day']]);
  // Only the administrator keeps the list.
  assert.equal((await clerk('PUT', '/api/holidays/settings', { declared: [] })).status, 403);
  assert.equal((await admin('PUT', '/api/holidays/settings', { declared: [{ date: '2026-03-20', name: '' }] })).status, 400, 'a name');
  r = await admin('PUT', '/api/holidays/settings', { declared: [{ date: '2026-03-20', name: 'Eid-el-Fitr' }, { date: '2026-12-28', name: 'Public holiday in place of Boxing Day' }] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  r = await clerk('GET', '/api/holidays?from=2026-03-01&to=2026-03-31');
  assert.deepEqual(r.body.holidays, [{ date: '2026-03-20', name: 'Eid-el-Fitr' }]);
});

test('the diary marks holidays, and fixing a case on one warns; the registry may fix it anyway', async () => {
  const r = await clerk('GET', '/api/diary?unitKey=hc1&from=2026-12-21&to=2026-12-27');
  assert.deepEqual(r.body.holidays.map(h => h.name), ['Christmas Day', 'Boxing Day']);
  const entry = { unitKey: 'hc1', date: '2026-12-25', time: '09:00', business: 'Mention', suitNumber: 'GM/5/2026', parties: 'A vs B' };
  const warned = await clerk('POST', '/api/diary', entry);
  assert.equal(warned.status, 409);
  assert.equal(warned.body.holiday, 'Christmas Day');
  assert.match(warned.body.error, /public holiday \(Christmas Day\)/);
  const anyway = await clerk('POST', '/api/diary', { ...entry, force: true });
  assert.equal(anyway.status, 201, JSON.stringify(anyway.body));
  // Moving a date onto a holiday warns too.
  const ok = await clerk('POST', '/api/diary', { ...entry, date: '2026-12-22' });
  assert.equal((await clerk('PUT', `/api/diary/${ok.body.entry.id}`, { date: '2026-12-28' })).body.holiday, 'Public holiday in place of Boxing Day');
});

test('the choice of court shows each court\'s sittings today and this week', async () => {
  const pad = (n) => String(n).padStart(2, '0');
  const d = new Date(), today = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const before = (await clerk('GET', '/api/diary/summary')).body.courts.find(c => c.key === 'hc1');
  const made = await clerk('POST', '/api/diary', { unitKey: 'hc1', date: today, time: '09:00', business: 'Mention', suitNumber: 'GM/9/2026', parties: 'C vs D', force: true });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const r = await clerk('GET', '/api/diary/summary');
  assert.equal(r.status, 200);
  const hc1 = r.body.courts.find(c => c.key === 'hc1');
  assert.equal(hc1.today, before.today + 1);
  assert.equal(hc1.week, before.week + 1);
  // Only the courts the person may open.
  const mine = (await clerk('GET', '/api/auth/me')).body.user.unitKeys;
  assert.ok(r.body.courts.every(c => mine.includes(c.key)));
  assert.ok((await admin('GET', '/api/diary/summary')).body.courts.length >= 9, 'the administrator sees every court');
});
