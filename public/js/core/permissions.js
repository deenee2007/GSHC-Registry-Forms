/*
 * core/permissions.js — decides which buttons to show. The server makes
 * the real decision on every request; these mirror its rules.
 */
(function () {
  window.App = window.App || {};
  const auth = () => window.App.auth;

  const ACTIONS = ['view', 'create', 'edit', 'finalize', 'delete', 'print', 'reports'];

  function isAdmin(user) {
    user = user || auth().current();
    return !!user && user.role === 'admin';
  }

  function canAccessUnit(unitKey, user) {
    user = user || auth().current();
    if (!user) return false;
    if (isAdmin(user)) return true;
    // The Directorate of Personnel: only those given it.
    if (unitKey === 'personnel') return user.unitKeys.includes(unitKey);
    // Without units given: only the Hon. Chief Judge and the Chief Registrar reach every unit.
    if (!user.unitKeys.length) return (user.signerRoles || []).some(r => ['chief_judge', 'chief_registrar'].includes(r));
    return user.unitKeys.includes(unitKey);
  }

  const OFFICE_ROLES = ['cj_aide', 'dcr_admin_finance', 'accountant'];
  const unitRoles = (user) => (user.signerRoles || []).filter(r => !OFFICE_ROLES.includes(r));

  function can(action, user) {
    user = user || auth().current();
    if (!user) return false;
    if (isAdmin(user)) return true;
    return (user.privileges || []).includes(action);
  }

  function isSigner(user) {
    user = user || auth().current();
    return !!user && unitRoles(user).length > 0;
  }

  window.App.permissions = { ACTIONS, isAdmin, canAccessUnit, can, isSigner };
})();
