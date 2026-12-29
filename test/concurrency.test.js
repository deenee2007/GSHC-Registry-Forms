/*
 * Two saves of the same document at once (a double click, two officers):
 * the second is refused, never applied on top of the first.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
process.env.NODE_ENV = 'test';
const DB = (process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/gshc_registry_test') + '_concurrency';
const mongoose = require('mongoose');
const models = require('../src/models');

before(async () => { await mongoose.connect(DB); await mongoose.connection.dropDatabase(); });
after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

test('every document people change through the app checks its version on save', () => {
  ['Record', 'Case', 'CaseProcess', 'DiaryEntry', 'CashItem', 'CashSubmission', 'CashMandatory', 'CashSheet', 'Staff', 'Leave']
    .forEach(n => assert.equal(models[n].schema.options.optimisticConcurrency, true, n));
});

test('a second save from a stale copy is refused', async () => {
  const e = await models.DiaryEntry.create({ unitKey: 'hc1', date: '2027-01-19', suitNumber: 'GM/1/2027', business: 'Hearing' });
  const a = await models.DiaryEntry.findById(e._id);
  const b = await models.DiaryEntry.findById(e._id);
  a.status = 'done'; await a.save();
  b.notes = 'again';
  await assert.rejects(() => b.save(), (err) => err.name === 'VersionError');
  const now = await models.DiaryEntry.findById(e._id);
  assert.equal(now.status, 'done'); assert.equal(now.notes, '');
});
