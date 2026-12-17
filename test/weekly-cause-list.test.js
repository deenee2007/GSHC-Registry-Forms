/*
 * The weekly cause list: one Cause List for Monday to Friday, each case
 * with its day; saved as drawn, and giving the court a date for each day
 * that has cases (for Upcoming Court Dates and the hearing reminders).
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
process.env.NODE_ENV = 'test';
process.env.ADMIN_PASSWORD = 'Admin12345';
delete process.env.CLOUDINARY_URL;
delete process.env.BREVO_API_KEY;
const DB = (process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/gshc_registry_test') + '_weekly';
const mongoose = require('mongoose');
const { createApp } = require('../src/app');
const { seedAll } = require('../src/services/seed');
const catalogue = require('../src/forms/catalogue');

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

const entry = (day, n) => ({ day, suitNumber: `GM/${n}/2026`, parties: `A ${n} vs B ${n}`, nature: 'Land', stage: 'Mention', counselFirst: '', counselSecond: '', remarks: '' });

test('a weekly cause list keeps each case\'s day, and gives the court a date for each day with cases', async () => {
  const data = { judgeType: 'single', judgeName: 'Hon. Justice A. B. Musa', listFor: 'week', sittingDate: '2026-12-21', sittingTime: '9:00', division: 'Gombe Judicial Division',
    entries: [entry('2026-12-21', 11), entry('2026-12-21', 13), entry('2026-12-22', 22), entry('2026-12-24', 41)], preparedBy: 'Court Clerk' };
  const r = await clerk('POST', '/api/records', { unitKey: 'hc1', formType: 'cause-list', data });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const saved = r.body.record.data;
  assert.equal(saved.listFor, 'week');
  assert.deepEqual(saved.entries.map(e => e.day), ['2026-12-21', '2026-12-21', '2026-12-22', '2026-12-24'], 'each case keeps its day');
  const { Record } = require('../src/models');
  const rec = await Record.findById(r.body.record.id).lean();
  assert.deepEqual(rec.events.map(e => [e.date, e.what]), [
    ['2026-12-21', 'Court sitting: cause list of 2 case(s)'], ['2026-12-22', 'Court sitting: cause list of 1 case(s)'], ['2026-12-24', 'Court sitting: cause list of 1 case(s)']]);
});

test('a one day cause list is as before: its date of sitting', () => {
  const ev = catalogue.courtDates('cause-list', { listFor: 'day', sittingDate: '2026-12-21', sittingTime: '9:00', entries: [entry('', 1), entry('', 2)] });
  assert.deepEqual(ev.map(e => [e.date, e.what]), [['2026-12-21', 'Court sitting: cause list of 2 case(s)']]);
  // Saved before the week option: no listFor, read as one day.
  assert.equal(catalogue.courtDates('cause-list', { sittingDate: '2026-12-21', entries: [entry('', 1)] })[0].date, '2026-12-21');
});
