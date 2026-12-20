/*
 * Sample forms for review: every form has a worked example whose boxes are
 * the form's own; only administrators get the sample QR code (which holds
 * words, not an address) and record the printing in the audit log.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
process.env.NODE_ENV = 'test';
process.env.ADMIN_PASSWORD = 'Admin12345';
delete process.env.CLOUDINARY_URL;
delete process.env.BREVO_API_KEY;
const DB = (process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/gshc_registry_test') + '_samples';
const mongoose = require('mongoose');
const { createApp } = require('../src/app');
const { seedAll } = require('../src/services/seed');
const { AuditLog } = require('../src/models');

// The browser's form definitions and samples, run as the server's catalogue runs them.
function loadSamples() {
  const sandbox = { window: { App: {} }, JSON, Date };
  vm.createContext(sandbox);
  for (const f of ['modules/registry.js', 'modules/appeals.js', 'modules/execution.js', 'modules/marriage.js', 'core/samples.js'])
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'js', f), 'utf8'), sandbox, { filename: f });
  return sandbox.window.App;
}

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

test('every form has a sample, numbered in a fixed order, filling only its own boxes', () => {
  const App = loadSamples();
  const items = App.samples.list();
  assert.equal(items.length, 40);
  assert.deepEqual(items.map(x => x.no), items.map((_, i) => i + 1));
  for (const x of items) {
    assert.ok(App.samples.has(x.key), `${x.key} has a written sample`);
    const names = new Set(x.def.schema.filter(f => f.name).map(f => f.name));
    const r = App.samples.record(x, '');
    assert.equal(r.status, 'sample');
    assert.equal(r.sample, true);
    for (const k of Object.keys(r.data)) assert.ok(names.has(k), `${x.key}: "${k}" is a box of the form`);
    for (const f of x.def.schema.filter(f => f.name && f.required && f.type !== 'computed'))
      assert.ok(r.data[f.name] !== undefined && r.data[f.name] !== '' && !(Array.isArray(r.data[f.name]) && !r.data[f.name].length), `${x.key}: required "${f.name}" is filled`);
  }
});

test('the sample QR code and the audit entry are for administrators only', async () => {
  assert.equal((await clerk('GET', '/api/admin/samples/qr')).status, 403);
  assert.equal((await clerk('POST', '/api/admin/samples/printed', { forms: ['hearing-notice'] })).status, 403);
  const qr = await admin('GET', '/api/admin/samples/qr');
  assert.equal(qr.status, 200);
  assert.match(qr.body.qrDataUrl, /^data:image\/png;base64,/);
  assert.equal((await admin('POST', '/api/admin/samples/printed', { forms: ['no-such-form'] })).status, 400);
  const ok = await admin('POST', '/api/admin/samples/printed', { forms: ['hearing-notice', 'civil-summons', 'nope'] });
  assert.equal(ok.status, 200);
  const log = await AuditLog.findOne({ action: 'sample_forms_printed' }).lean();
  assert.deepEqual(log.details.forms, ['hearing-notice', 'civil-summons']);
});

test('every list shows the parties (or a cause list\'s court and day), never the court\'s name', async () => {
  const App = loadSamples();
  const catalogue = require('../src/forms/catalogue');
  for (const x of App.samples.list()) {
    const { ref, summary } = catalogue.describe(x.key, App.samples.record(x, '').data, x.unitName);
    assert.ok(summary, `${x.key} has a summary`);
    assert.doesNotMatch(summary, /High Court of Justice|Judicial Division|Hon\. Justice/i, `${x.key}: "${summary}"`);
    if (x.key === 'cause-list') assert.equal(summary, 'High Court 3, 19 January 2027');
    else if (!['affidavit-of-means', 'public-auction-receipt', 'statutory-notice-auction'].includes(x.key)) assert.match(summary, / v\. | and /, `${x.key}: "${summary}"`);
    if (x.key !== 'cause-list') assert.match(ref, /^(GM|GMA)\//, `${x.key}: the reference is the suit, case, appeal or marriage number ("${ref}")`);
  }
});

test('a cause list saved in a court is listed by its court and day; saved records are brought up to date once', async () => {
  const { Record } = require('../src/models');
  const seed = require('../src/services/seed');
  const r = await admin('POST', '/api/records', { unitKey: 'hc3', formType: 'cause-list', data: { judgeType: 'single', judgeName: 'Hon. Justice A. B. Example', listFor: 'day', sittingDate: '2027-01-19', sittingTime: '9:00', division: 'Gombe Judicial Division', entries: [{ suitNumber: 'GM/1/2026', parties: 'A v. B' }], preparedBy: 'Registrar' } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.record.summary, 'High Court 3, 19 January 2027');
  const h = await admin('POST', '/api/records', { unitKey: 'hc1', formType: 'hearing-notice', data: { suitNumber: 'GM/9/2026', plaintiff: 'Musa Ali', defendant: 'Garba Tela', recipientName: 'Garba Tela', recipientAddress: 'Gombe', stage: 'Mention', hearingDate: '2027-01-12', hearingTime: '9:00', issuePlace: 'Gombe', issueDate: '2026-12-14' } });
  assert.equal(h.body.record.summary, 'Musa Ali v. Garba Tela');
  // A record saved under the old rule shows the court's name until the update runs.
  await Record.collection.updateOne({ _id: new mongoose.Types.ObjectId(h.body.record.id) }, { $set: { summary: 'High Court of Justice, Gombe' } });
  await mongoose.connection.collection('appmeta').deleteOne({ _id: 'recordSummaries' });
  await seed.refreshSummaries(() => {});
  assert.equal((await Record.findById(h.body.record.id).lean()).summary, 'Musa Ali v. Garba Tela');
  // Once only: a second run changes nothing.
  await Record.collection.updateOne({ _id: new mongoose.Types.ObjectId(h.body.record.id) }, { $set: { summary: 'left alone' } });
  await seed.refreshSummaries(() => {});
  assert.equal((await Record.findById(h.body.record.id).lean()).summary, 'left alone');
});
