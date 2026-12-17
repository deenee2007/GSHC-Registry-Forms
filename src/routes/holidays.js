/*
 * src/routes/holidays.js — the public holidays: any signed in user reads
 * them for a period (the diary marks them); the administrator keeps the
 * list (Settings, Public Holidays).
 */
const express = require('express');
const holidays = require('../services/holidays');
const audit = require('../services/audit');
const { HttpError, requireLogin, isAdmin } = require('../middleware/auth');

const router = express.Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
router.use(requireLogin);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// The holidays from one date to another (at most about a year and a half at a time).
router.get('/', wrap(async (req, res) => {
  const from = DAY.test(req.query.from || '') ? req.query.from : null;
  const to = DAY.test(req.query.to || '') ? req.query.to : from;
  if (!from || to < from) throw new HttpError(400, 'Choose the days.');
  if ((new Date(to) - new Date(from)) / 864e5 > 550) throw new HttpError(400, 'Ask for a shorter period.');
  res.json({ holidays: await holidays.between(from, to) });
}));

router.get('/settings', wrap(async (req, res) => {
  if (!isAdmin(req.user)) throw new HttpError(403, 'Only an administrator keeps the list of public holidays.');
  res.json(await holidays.getSettings());
}));
router.put('/settings', wrap(async (req, res) => {
  if (!isAdmin(req.user)) throw new HttpError(403, 'Only an administrator keeps the list of public holidays.');
  let s;
  try { s = await holidays.setSettings(req.body || {}, req.user.fullName); } catch (e) { throw new HttpError(e.status || 500, e.message); }
  await audit.log(req, 'holidays_changed', { details: { fixed: s.fixed.length, declared: s.declared.length, easter: s.easter } });
  res.json(s);
}));

module.exports = router;
