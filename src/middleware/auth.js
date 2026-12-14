/*
 * src/middleware/auth.js — every permission is checked here, on the server.
 * The session holds only the user id; the user is reloaded on each request
 * so a changed privilege or a deactivated account takes effect at once.
 */
const { User } = require('../models');
const config = require('../config');

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function loadUser(req, res, next) {
  try {
    req.user = null;
    if (req.session && req.session.userId) {
      // However active, a sign in lasts at most config.sessionMaxHours.
      if (!req.session.startedAt) req.session.startedAt = Date.now();
      if (Date.now() - req.session.startedAt > config.sessionMaxHours * 3600000) {
        req.session.userId = null;
        return next();
      }
      const user = await User.findById(req.session.userId);
      if (user && user.active) req.user = user;
      else req.session.userId = null;
    }
    next();
  } catch (e) { next(e); }
}

function requireLogin(req, res, next) {
  if (!req.user) return next(new HttpError(401, 'Please sign in.'));
  // Until the first password change, only the password and session routes work.
  if (req.user.mustChangePassword && !req.allowWithTempPassword) {
    return next(new HttpError(403, 'You must change your password before continuing.'));
  }
  next();
}

function allowTempPassword(req, res, next) { req.allowWithTempPassword = true; next(); }

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') return next(new HttpError(403, 'Administrator access required.'));
  next();
}

const isAdmin = (user) => !!user && user.role === 'admin';

// Unit access: a user reaches the units given to them in Settings, Users.
// Only administrators, the Hon. Chief Judge and the Chief Registrar reach
// every unit without units given, except the Directorate of Personnel (staff
// records), which only those given it can open. Any other account with no
// unit (a Judge or Registrar whose units were left blank, a role held only
// for the cash flow) reaches none.
const CLOSED_UNITS = ['personnel'];
const OFFICE_ROLES = ['cj_aide', 'dcr_admin_finance', 'accountant'];
const ALL_UNIT_ROLES = ['chief_judge', 'chief_registrar'];
const unitRoles = (user) => (user.signerRoles || []).filter(r => !OFFICE_ROLES.includes(r));
const reachesAll = (user) => (user.signerRoles || []).some(r => ALL_UNIT_ROLES.includes(r));
function canAccessUnit(user, unitKey) {
  if (!user) return false;
  if (isAdmin(user)) return true;
  if (CLOSED_UNITS.includes(unitKey)) return user.unitKeys.includes(unitKey);
  return !user.unitKeys.length ? reachesAll(user) : user.unitKeys.includes(unitKey);
}

function can(user, action) {
  if (!user) return false;
  if (isAdmin(user)) return true;
  return user.privileges.includes(action);
}

// Browsers will not send a custom header on a cross site request without a
// CORS preflight, which this server never approves. Requiring it on every
// state changing call blocks cross site request forgery.
function requireAppHeader(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('X-Requested-With') !== 'GSHC') return next(new HttpError(403, 'Request rejected.'));
  next();
}

module.exports = { OFFICE_ROLES, ALL_UNIT_ROLES, reachesAll, unitRoles, HttpError, loadUser, requireLogin, allowTempPassword, requireAdmin, isAdmin, canAccessUnit, can, requireAppHeader };
