/*
 * src/services/attempts.js — a limit on wrong passwords and signing PINs
 * that cannot be raced.
 *
 * Each attempt is first reserved in the database, with one atomic update
 * that also checks the limit and any lock, and only then is the password
 * or PIN compared. So guesses sent at the same moment are counted one by
 * one: no more than the limit can be tried before the lock, however many
 * arrive together. A right answer clears the count; the last wrong one
 * locks for a while.
 *
 *   PIN:       pinFailures / pinLockedUntil   (signing)
 *   Password:  failedLogins / lockedUntil     (sign in, and the password asked
 *              for inside the system: change password, signature, PIN, email)
 */
const { User } = require('../models');
const pw = require('./passwords');
const config = require('../config');

const KINDS = {
  pin: { count: 'pinFailures', lock: 'pinLockedUntil', max: () => config.pinMaxAttempts, minutes: () => config.pinLockMinutes },
  password: { count: 'failedLogins', lock: 'lockedUntil', max: () => config.loginMaxAttempts, minutes: () => config.loginLockMinutes }
};

/**
 * Checks a secret against a hash, counting the attempt first.
 * Returns 'ok', 'wrong' or 'locked' ('locked' when the account was already
 * locked, or this was the attempt that locked it is still 'wrong').
 */
async function check(userId, kind, secret, hash) {
  const k = KINDS[kind];
  const max = k.max(), now = new Date();
  const claim = await User.findOneAndUpdate(
    { _id: userId, [k.count]: { $not: { $gte: max } }, $or: [{ [k.lock]: null }, { [k.lock]: { $lte: now } }] },
    { $inc: { [k.count]: 1 } },
    { new: true, projection: { [k.count]: 1 } }
  );
  if (!claim) {
    // Locked; or the count reached the limit without the lock being set (set it now).
    const u = await User.findById(userId, { [k.count]: 1, [k.lock]: 1 }).lean();
    if (u && !(u[k.lock] && u[k.lock] > now)) {
      await User.updateOne({ _id: userId }, { $set: { [k.lock]: new Date(Date.now() + k.minutes() * 60000), [k.count]: 0 } });
    }
    return 'locked';
  }
  if (await pw.compare(secret, hash)) {
    await User.updateOne({ _id: userId }, { $set: { [k.count]: 0, [k.lock]: null } });
    return 'ok';
  }
  if (claim[k.count] >= max) {
    await User.updateOne({ _id: userId }, { $set: { [k.lock]: new Date(Date.now() + k.minutes() * 60000), [k.count]: 0 } });
  }
  return 'wrong';
}

// The account's own password, asked for inside the system (change password,
// signature, PIN, email): wrong guesses count towards the same lock as
// signing in, so they cannot be tried without end at an open computer.
async function ownPassword(user, password, wrongMessage = 'Password is incorrect.') {
  const { HttpError } = require('../middleware/auth');
  const r = await check(user._id, 'password', password, user.passwordHash);
  if (r === 'locked') throw new HttpError(429, `Too many wrong passwords: the account is locked for ${config.loginLockMinutes} minutes. Try again later.`);
  if (r === 'wrong') throw new HttpError(400, wrongMessage);
}

module.exports = { check, ownPassword, KINDS };
