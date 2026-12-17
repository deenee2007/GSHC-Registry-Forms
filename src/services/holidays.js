/*
 * src/services/holidays.js — public holidays, to draw the registry's
 * attention in the Court Diary (and, later, for counting leave days).
 *
 * Three kinds, kept by the administrator in Settings, Public Holidays:
 *   fixed     the same day every year (New Year's Day, Workers' Day,
 *             Democracy Day, Independence Day, Christmas Day, Boxing Day);
 *   Easter    Good Friday and Easter Monday, worked out for each year;
 *   declared  a holiday on a given date, as announced: Eid-el-Fitr,
 *             Eid-el-Kabir and Eid-el-Maulud (which follow the moon), a
 *             Monday given for a holiday that falls on a weekend, or any
 *             other day declared a holiday.
 */
const mongoose = require('mongoose');

const KEY = 'publicHolidays';
const meta = () => mongoose.connection.collection('appmeta');
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MD = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const bad = (message) => Object.assign(new Error(message), { status: 400 });

const DEFAULTS = {
  fixed: [
    { md: '01-01', name: 'New Year\'s Day' }, { md: '05-01', name: 'Workers\' Day' }, { md: '06-12', name: 'Democracy Day' },
    { md: '10-01', name: 'Independence Day' }, { md: '12-25', name: 'Christmas Day' }, { md: '12-26', name: 'Boxing Day' }
  ],
  easter: true,
  declared: []
};

async function getSettings() {
  const doc = await meta().findOne({ _id: KEY });
  return { fixed: doc && Array.isArray(doc.fixed) ? doc.fixed : DEFAULTS.fixed, easter: doc && doc.easter !== undefined ? !!doc.easter : DEFAULTS.easter,
    declared: doc && Array.isArray(doc.declared) ? doc.declared : DEFAULTS.declared };
}

const clean = (v, max = 80) => String(v == null ? '' : v).trim().replace(/\s+/g, ' ').slice(0, max);
async function setSettings(input, byName) {
  const next = await getSettings();
  if (input.fixed !== undefined) {
    if (!Array.isArray(input.fixed)) throw bad('Invalid list of holidays.');
    next.fixed = input.fixed.map(x => ({ md: clean(x && x.md, 5), name: clean(x && x.name) })).filter(x => x.md || x.name);
    for (const x of next.fixed) {
      if (!MD.test(x.md)) throw bad(`Give the day and month of ${x.name || 'each holiday'} (for example 12-25 for 25 December).`);
      if (!x.name) throw bad(`Name the holiday on ${x.md}.`);
    }
  }
  if (input.easter !== undefined) next.easter = !!input.easter;
  if (input.declared !== undefined) {
    if (!Array.isArray(input.declared)) throw bad('Invalid list of holidays.');
    next.declared = input.declared.map(x => ({ date: clean(x && x.date, 10), name: clean(x && x.name) })).filter(x => x.date || x.name);
    for (const x of next.declared) {
      if (!DAY.test(x.date)) throw bad(`Give the date of ${x.name || 'each declared holiday'}.`);
      if (!x.name) throw bad(`Name the holiday on ${x.date}.`);
    }
    next.declared.sort((a, b) => a.date.localeCompare(b.date));
  }
  if (next.fixed.length > 50 || next.declared.length > 500) throw bad('Too many holidays.');
  await meta().updateOne({ _id: KEY }, { $set: { ...next, updatedByName: byName, updatedAt: new Date() } }, { upsert: true });
  return next;
}

// Easter Sunday of a year (the Gregorian calendar, "anonymous" algorithm).
function easterSunday(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
const plus = (iso, n) => { const x = new Date(iso + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

/** The holidays from one date to another (inclusive): [{ date, name }], in order. */
async function between(from, to, settings) {
  if (!DAY.test(from || '') || !DAY.test(to || '') || to < from) return [];
  const s = settings || await getSettings();
  const out = [];
  const y1 = Number(from.slice(0, 4)), y2 = Math.min(Number(to.slice(0, 4)), y1 + 20);
  for (let y = y1; y <= y2; y++) {
    s.fixed.forEach(x => out.push({ date: `${y}-${x.md}`, name: x.name }));
    if (s.easter) { const e = easterSunday(y); out.push({ date: plus(e, -2), name: 'Good Friday' }, { date: plus(e, 1), name: 'Easter Monday' }); }
  }
  s.declared.forEach(x => out.push({ date: x.date, name: x.name }));
  return out.filter(x => x.date >= from && x.date <= to).sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}
// One day's holidays, joined ("Christmas Day"), or ''.
async function on(date, settings) {
  return (await between(date, date, settings)).map(x => x.name).join(' and ');
}

module.exports = { getSettings, setSettings, between, on, easterSunday, DEFAULTS };
