/*
 * core/router.js — the sidebar and which screen is showing.
 * The menu shows only what the signed in user can use: their units, the
 * signing inbox for signers, My Submissions, My Signature, and Settings
 * for administrators. Badges show what is waiting.
 */
(function () {
  window.App = window.App || {};
  window.App.modules = window.App.modules || {};

  let _nav, _content, _opts = {}, _current = null, _units = null, _badgeTimer = null;
  const badges = {};

  function deps(extra) {
    const A = window.App;
    return { ui: A.ui, api: A.api, auth: A.auth, permissions: A.permissions, workflow: A.workflow, router: A.router, user: A.auth.current(), offline: _opts.offline, ...extra };
  }

  async function units(force) {
    if (_units && !force) return _units;
    try { _units = (await window.App.api.get('/catalogue/units')).units; }
    catch (e) { _units = _units || []; }
    return _units;
  }
  function unitName(key) { const u = (_units || []).find(x => x.key === key); return u ? u.name : key; }

  function navItem(label, onclick, attrs, badgeKey) {
    const { ui } = deps();
    const badge = badgeKey ? ui.el('span', { class: 'nav-badge', hidden: 'hidden' }, '') : null;
    if (badgeKey) badges[badgeKey] = badge;
    const { icon, text } = window.App.icons.split(label);
    return ui.el('button', { class: 'nav-item', onclick, ...attrs }, [window.App.icons.svg(icon), ui.el('span', { class: 'nav-item__text' }, text), badge]);
  }

  async function buildNav() {
    const { ui, permissions, user } = deps();
    ui.clear(_nav);
    // A personal staff account: the officer's own matters only.
    if (user.kind === 'personal') {
      _nav.appendChild(navItem('🏠  Home', loadDashboard, { 'data-nav': 'home' }));
      _nav.appendChild(navItem('🌴  My Leave', () => loadModule('leave'), { 'data-nav': 'leave' }));
      _nav.appendChild(ui.el('div', { class: 'nav-group' }, 'Account'));
      _nav.appendChild(navItem('🔑  My Account', () => loadModule('account'), { 'data-nav': 'account' }));
      _nav.appendChild(navItem('❓  Help', () => window.open('/guide#mystaff', '_blank', 'noopener'), { 'data-nav': 'help' }));
      refreshBadges();
      return;
    }
    const list = await units(true);
    const group = (title) => _nav.appendChild(ui.el('div', { class: 'nav-group' }, title));

    _nav.appendChild(navItem('🏠  Home', loadDashboard, { 'data-nav': 'home' }));
    if ((user.signerRoles || []).includes('chief_judge')) _nav.appendChild(navItem('⚖  Awaiting Assignment', () => loadModule('assign'), { 'data-nav': 'assign' }, 'assign'));
    if (permissions.isSigner(user)) _nav.appendChild(navItem('✍  Awaiting My Signature', () => loadModule('inbox'), { 'data-nav': 'inbox' }, 'inbox'));
    if (permissions.isAdmin(user) || permissions.can('finalize', user)) {
      _nav.appendChild(navItem('📤  My Submissions', () => loadModule('submissions'), { 'data-nav': 'submissions' }, 'approved'));
    }

    // No unit (an account held only for the cash flow): no case work.
    if (list.length || permissions.isAdmin(user)) _nav.appendChild(navItem('📁  Case File', () => loadModule('cases'), { 'data-nav': 'cases' }));
    // The court's register books; with more than one court, a choice of court first.
    const courts = list.filter(u => u.type === 'registry');
    if (courts.length) _nav.appendChild(navItem('📒  Case Register', () => loadModule('caseRegister', courts.length === 1 ? { unit: courts[0] } : {}), { 'data-nav': 'caseRegister' }, 'newcases'));
    if (courts.length) _nav.appendChild(navItem('📅  Court Diary', () => loadModule('diary', courts.length === 1 ? { unit: courts[0] } : {}), { 'data-nav': 'diary' }));

    if (permissions.isAdmin(user) || (permissions.can('reports', user) && user.unitKeys.length)) {
      _nav.appendChild(navItem('📊  Reports', () => loadModule('reports'), { 'data-nav': 'reports' }));
    }
    if (permissions.isAdmin(user) || (user.signerRoles || []).includes('chief_judge')) {
      _nav.appendChild(navItem('📈  Court Statistics', () => loadModule('statistics'), { 'data-nav': 'statistics' }));
      _nav.appendChild(navItem('💰  Fees List', () => loadModule('fees'), { 'data-nav': 'fees' }));
    }

    // Leave in a work account: for the officers who act on applications and
    // for the Directorate of Personnel. An officer's own leave is in their
    // personal staff account (signed in with their PSN).
    const approves = (user.signerRoles || []).some(r => ['staff_officer', 'director_personnel', 'chief_registrar', 'chief_judge'].includes(r));
    // Not the administrator as such: Leave is personnel work, not system administration.
    const directorate = (user.unitKeys || []).includes('personnel') && (user.privileges || []).some(p => p === 'personnel_view' || p === 'personnel_edit');
    if (approves || directorate) _nav.appendChild(navItem('🌴  Leave', () => loadModule('leave'), { 'data-nav': 'leave' }, 'leave'));
    // The monthly cash flow: the Hon. Chief Judge, those who request items, and the Accountant.
    if (permissions.isAdmin(user) || (user.signerRoles || []).some(r => ['chief_judge', 'cj_aide', 'chief_registrar', 'dcr_admin_finance', 'accountant'].includes(r))) {
      _nav.appendChild(navItem('💵  Cash Flow', () => loadModule('cashflow'), { 'data-nav': 'cashflow' }, 'cashflow'));
    }

    if (list.length) unitsGroup(list);

    group('Account');
    _nav.appendChild(navItem('🔑  My Account', () => loadModule('account'), { 'data-nav': 'account' }));
    _nav.appendChild(navItem('❓  Help', () => window.open('/guide', '_blank', 'noopener'), { 'data-nav': 'help' }));
    if (permissions.isSigner(user)) _nav.appendChild(navItem('🖊  My Signature', () => loadModule('signature'), { 'data-nav': 'signature' }));
    if (permissions.isAdmin(user)) _nav.appendChild(navItem('⚙  Settings', () => loadModule('settings'), { 'data-nav': 'settings' }));

    refreshBadges();
    clearInterval(_badgeTimer);
    _badgeTimer = setInterval(refreshBadges, 60000);
  }

  // The units: a list that folds away, so a long one (the administrator's
  // fourteen) does not push the rest of the menu down. Folded or open is
  // remembered on this computer; with more than six, a box to find one.
  function unitsGroup(list) {
    const { ui } = deps();
    const KEY = 'gshc.unitsFolded';
    let folded; try { folded = localStorage.getItem(KEY); } catch (e) { folded = null; }
    folded = folded === null ? list.length > 6 : folded === '1';
    const body = ui.el('div', { class: 'nav-units', id: 'nav-units' });
    const dot = ui.el('span', { class: 'nav-badge nav-badge--dot', hidden: 'hidden', title: 'Something is waiting in a unit' }, '');
    const head = ui.el('button', { class: 'nav-group nav-group--fold', type: 'button', 'aria-controls': 'nav-units', onclick: () => set(!folded) },
      [window.App.icons.svg('chevron'), ui.el('span', null, `Units (${list.length})`), dot]);
    function set(f) {
      folded = f; body.hidden = f; head.setAttribute('aria-expanded', String(!f)); head.classList.toggle('is-folded', f); unitsDot();
      try { localStorage.setItem(KEY, f ? '1' : '0'); } catch (e) { /* ignore */ }
    }
    if (list.length > 6) {
      const find = ui.el('input', { type: 'search', class: 'nav-find', placeholder: 'Find a unit', 'aria-label': 'Find a unit' });
      find.addEventListener('input', () => {
        const q = find.value.trim().toLowerCase();
        body.querySelectorAll('[data-unit]').forEach(b => { b.hidden = !!q && !b.textContent.toLowerCase().includes(q); });
      });
      body.appendChild(find);
    }
    list.forEach(u => body.appendChild(navItem(u.name, () => loadUnit(u), { 'data-unit': u.key }, u.type === 'process' ? 'process' : null)));
    unitsDot = () => { dot.hidden = !folded || !body.querySelector('.nav-badge:not([hidden])'); };
    _nav.append(head, body);
    set(folded);
    // Opening a unit from elsewhere (Home's Open buttons) unfolds the list.
    openUnits = () => { if (folded) set(false); };
  }
  let unitsDot = () => {}, openUnits = () => {};

  function setBadge(key, n) {
    const b = badges[key];
    if (!b) return;
    if (n > 0) { b.textContent = n > 99 ? '99+' : String(n); b.removeAttribute('hidden'); }
    else b.setAttribute('hidden', 'hidden');
    unitsDot();
  }

  async function refreshBadges() {
    const { api, user } = deps();
    if (user && user.kind === 'personal') {
      try { const notes = await api.get('/notifications?unread=1'); if (window.App.notices) window.App.notices.setCount(notes.unread); } catch (e) { /* offline */ }
      return;
    }
    try {
      const [stats, notes] = await Promise.all([api.get('/records/stats'), api.get('/notifications?unread=1')]);
      setBadge('inbox', stats.inbox);
      setBadge('approved', stats.approvedUnprinted);
      if (window.App.notices) window.App.notices.setCount(notes.unread); // the bell in the header
      // Cases for the Chief Judge to assign, and filings for the Process Registrar to register.
      let cases = { awaitingAssignment: 0, toRegister: 0, newCases: 0 };
      if (badges.assign || badges.process || badges.newcases) { try { cases = await api.get('/process/counts'); } catch (e) { /* keep zero */ } }
      setBadge('assign', cases.awaitingAssignment);
      setBadge('process', cases.toRegister);
      setBadge('newcases', cases.newCases);
      // Leave applications waiting for this person's step.
      let leave = 0;
      if (badges.leave) { try { leave = (await api.get('/leave/counts')).waiting; } catch (e) { /* keep zero */ } }
      setBadge('leave', leave);
      // Cash flow items waiting for this person (the CJ's decisions, payments, queries).
      let cash = 0;
      if (badges.cashflow) { try { cash = (await api.get('/cashflow/counts')).waiting; } catch (e) { /* keep zero */ } }
      setBadge('cashflow', cash);
      // Phones: the menu button shows whether anything waits inside the menu.
      const menu = document.getElementById('menu-badge');
      const waiting = stats.inbox + stats.approvedUnprinted + cases.awaitingAssignment + cases.toRegister + (cases.newCases || 0) + leave + cash;
      if (menu) { menu.textContent = waiting > 99 ? '99+' : String(waiting); menu.hidden = !waiting; }
    } catch (e) { /* offline: keep the last numbers */ }
  }

  function setActive(sel) {
    _nav.querySelectorAll('.nav-item').forEach(n => n.classList.remove('is-active'));
    const node = sel && _nav.querySelector(sel);
    if (node) node.classList.add('is-active');
  }

  async function show(fn) {
    _current = fn;
    window.App.ui.clear(_content);
    _content.scrollTop = 0;
    try { await fn(); }
    catch (e) {
      console.error(e);
      _content.appendChild(window.App.ui.empty(e.offline ? 'This page is not available offline yet.' : 'Could not load this page: ' + e.message));
    }
  }

  function loadDashboard() {
    setActive('[data-nav="home"]');
    if (deps().user.kind === 'personal') return show(() => window.App.modules.myRecord.render(_content, deps()));
    return show(() => window.App.dashboard.render(_content, deps()));
  }

  function loadUnit(unit, initialFormKey) {
    const mod = window.App.modules[unit.type];
    if (!mod) { window.App.ui.toast('Module not found: ' + unit.type, 'error'); return; }
    if (_nav.querySelector(`[data-unit="${unit.key}"]`)) openUnits();
    setActive(`[data-unit="${unit.key}"]`);
    return show(() => mod.render(_content, deps({ unit, initialFormKey })));
  }

  function loadUnitWithForm(unit, formKey) { return loadUnit(unit, formKey); }

  function loadModule(name, extra) {
    const mod = window.App.modules[name];
    if (!mod) { window.App.ui.toast('Module not found: ' + name, 'error'); return; }
    setActive(`[data-nav="${name}"]`);
    return show(() => mod.render(_content, deps(extra)));
  }

  function refresh() { refreshBadges(); if (_current) show(_current); }

  function mount(navEl, contentEl, opts) {
    _nav = navEl; _content = contentEl; _opts = opts || {};
    window.App.workflow.meta().catch(() => {});
    window.App.workflow.onChange(refreshBadges);
    buildNav().then(loadDashboard);
  }

  window.App.router = { mount, buildNav, loadUnit, loadUnitWithForm, loadModule, loadDashboard, refresh, refreshBadges, units, unitName };
})();
