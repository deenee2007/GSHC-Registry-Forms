/*
 * main.js — application bootstrap.
 * Restore the session from the server (or the cached profile when offline),
 * show sign in or the app, and keep offline drafts syncing.
 */
(function () {
  const App = window.App;
  const ui = App.ui;
  const root = document.getElementById('app');

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }

  // Enter in any of these fields presses the button (through its busy guard).
  function enterPresses(btn, ...inputs) {
    inputs.forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); btn.click(); } }));
  }

  function loginScreen(message, isError) {
    ui.clear(root);
    const username = ui.el('input', { type: 'text', placeholder: 'Email, username or PSN', autocomplete: 'username', autocapitalize: 'none', 'aria-label': 'Email, username or PSN' });
    const password = ui.el('input', { type: 'password', placeholder: 'Password', autocomplete: 'current-password' });
    const msg = ui.el('p', { class: 'login__msg' + (isError === false ? ' login__msg--info' : '') }, message || '');
    const btn = ui.el('button', { class: 'btn btn--primary btn--block', onclick: submit }, 'Sign In');

    async function submit() {
      msg.className = 'login__msg';
      msg.textContent = '';
      try {
        const user = await App.auth.login(username.value, password.value);
        if (user.mustChangePassword) return changePasswordScreen(password.value);
        startApp(false);
      } catch (e) {
        msg.textContent = e.message;
      }
    }
    // Enter presses the button, so it shares the button's guard: a second
    // Enter while signing in is ignored (and is not counted as a second try).
    enterPresses(btn, username, password);

    const forgot = ui.el('button', { class: 'login__link', type: 'button', hidden: 'hidden', onclick: () => forgotScreen(username.value) }, 'Forgot password?');
    App.api.get('/auth/options').then(o => { if (o.forgotPassword) forgot.hidden = false; }).catch(() => {});

    root.appendChild(card([
      ui.el('h1', { class: 'login__title' }, 'Sign In'),
      ui.el('p', { class: 'login__sub' }, 'Use the email address (or username) and password given to you by the administrator.'),
      username, password, msg, btn, forgot,
    ]));
    username.focus();
  }

  // Every screen before sign in: a welcome beside the form (above it on a phone).
  function card(children) {
    const el = ui.el;
    const welcome = el('section', { class: 'welcome' }, [
      el('div', { class: 'welcome__emblems' }, [
        el('img', { src: '/assets/highcourt.png', alt: 'Gombe State High Court crest' }),
        el('img', { src: '/assets/coat.png', alt: 'Coat of arms of Nigeria' })
      ]),
      el('p', { class: 'welcome__kicker' }, 'Welcome to the'),
      el('h1', { class: 'welcome__title' }, 'Gombe State High Court of Justice'),
      el('p', { class: 'welcome__system' }, 'Registry & Units Forms Automation System'),
      el('p', { class: 'welcome__text' }, 'The court\'s registries and units at work in one place: from filing and assignment of new cases, to the court forms, signed and checked by QR code, the case registers, the court diary and cause lists.'),
      el('ul', { class: 'welcome__list' }, [
        el('li', null, 'Court forms prepared, signed digitally and printed'),
        el('li', null, 'New cases filed, numbered and assigned to the courts'),
        el('li', null, 'Case registers, the court diary and cause lists'),
        el('li', null, 'Every signed document can be checked by its QR code')
      ]),
      el('p', { class: 'welcome__ask' }, 'Please sign in to continue.'),
      el('div', { class: 'welcome__links' }, [
        el('a', { href: '/verify', target: '_blank', rel: 'noopener' }, '✔ Check a document'),
        el('a', { href: '/guide', target: '_blank', rel: 'noopener' }, '❓ User guide')
      ])
    ]);
    return el('div', { class: 'login' }, [welcome, el('div', { class: 'login__side' }, [el('div', { class: 'login__card' }, children),
      el('p', { class: 'login__foot login__foot--side' }, '© Directorate of ICT, Gombe State High Court of Justice')])]);
  }

  // Ask for a reset link by email.
  function forgotScreen(prefill) {
    ui.clear(root);
    const who = ui.el('input', { type: 'text', placeholder: 'Username or email address', autocomplete: 'username', autocapitalize: 'none' });
    who.value = prefill || '';
    const msg = ui.el('p', { class: 'login__msg' }, '');
    const btn = ui.el('button', { class: 'btn btn--primary btn--block', onclick: submit }, 'Send Reset Link');
    async function submit() {
      msg.className = 'login__msg'; msg.textContent = '';
      try {
        const r = await App.api.post('/auth/forgot', { username: who.value });
        msg.className = 'login__msg login__msg--info';
        msg.textContent = r.message;
        btn.hidden = true;
      } catch (e) { msg.textContent = e.message; }
    }
    enterPresses(btn, who);
    root.appendChild(card([
      ui.el('h1', { class: 'login__title' }, 'Forgot Your Password?'),
      ui.el('p', { class: 'login__sub' }, 'Enter your username or the email address on your account. We will email you a link to choose a new password.'),
      who, msg, btn,
      ui.el('button', { class: 'login__link', type: 'button', onclick: () => loginScreen() }, 'Back to sign in')
    ]));
    who.focus();
  }

  // Opened from an invitation or reset email: /reset-password?token=...
  async function resetScreen(token) {
    ui.clear(root);
    const back = () => { history.replaceState(null, '', '/'); loginScreen(); };
    let info = { valid: false };
    try { info = await App.api.get('/auth/reset/' + encodeURIComponent(token)); } catch (e) { /* treated as invalid */ }
    if (!info.valid) {
      root.appendChild(card([
        ui.el('h1', { class: 'login__title' }, 'Link Expired'),
        ui.el('p', { class: 'login__sub' }, 'This link has expired or has already been used. Ask for a new one, or ask the administrator to reset your password.'),
        ui.el('button', { class: 'btn btn--primary btn--block', onclick: () => { history.replaceState(null, '', '/'); forgotScreen(); } }, 'Request a New Link'),
        ui.el('button', { class: 'login__link', type: 'button', onclick: back }, 'Back to sign in')
      ]));
      return;
    }
    const p1 = ui.el('input', { type: 'password', placeholder: 'New password', autocomplete: 'new-password' });
    const p2 = ui.el('input', { type: 'password', placeholder: 'Confirm new password', autocomplete: 'new-password' });
    const msg = ui.el('p', { class: 'login__msg' }, '');
    async function submit() {
      if (p1.value !== p2.value) { msg.textContent = 'Passwords do not match.'; return; }
      try {
        const r = await App.api.post('/auth/reset', { token, newPassword: p1.value });
        history.replaceState(null, '', '/');
        loginScreen(`Password saved. Sign in as ${r.username} with your new password.`, false);
      } catch (e) { msg.textContent = e.message; }
    }
    const save = ui.el('button', { class: 'btn btn--primary btn--block', onclick: submit }, 'Save Password');
    enterPresses(save, p2);
    const invite = info.kind === 'invite';
    root.appendChild(card([
      ui.el('h1', { class: 'login__title' }, invite ? 'Welcome, ' + info.fullName : 'Choose a New Password'),
      ui.el('p', { class: 'login__sub' }, `${invite ? 'Choose a password for your account' : 'Choose a new password for'} "${info.username}". At least 8 characters, with letters and numbers.`),
      p1, p2, msg, save,
      ui.el('button', { class: 'login__link', type: 'button', onclick: back }, 'Back to sign in')
    ]));
    p1.focus();
  }

  function changePasswordScreen(currentPassword) {
    ui.clear(root);
    const p1 = ui.el('input', { type: 'password', placeholder: 'New password', autocomplete: 'new-password' });
    const p2 = ui.el('input', { type: 'password', placeholder: 'Confirm new password', autocomplete: 'new-password' });
    const msg = ui.el('p', { class: 'login__msg' }, '');
    async function submit() {
      if (p1.value !== p2.value) { msg.textContent = 'Passwords do not match.'; return; }
      try {
        await App.auth.changePassword(currentPassword, p1.value);
        startApp(false);
      } catch (e) { msg.textContent = e.message; }
    }
    const save = ui.el('button', { class: 'btn btn--primary btn--block', onclick: submit }, 'Save Password');
    enterPresses(save, p2);
    root.appendChild(card([
      ui.el('h1', { class: 'login__title' }, 'Set Your Password'),
      ui.el('p', { class: 'login__sub' }, 'Choose a new password of at least 8 characters, with letters and numbers.'),
      p1, p2, msg, save
    ]));
    p1.focus();
  }

  function appShell(offline) {
    ui.clear(root);
    const user = App.auth.current();
    const nav = ui.el('nav', { class: 'sidebar__nav' });
    const content = ui.el('main', { class: 'content' });
    const status = ui.el('div', { class: 'sync-status' });
    const footer = ui.el('footer', { class: 'app-footer' },
      `© ${new Date().getFullYear()} Directorate of ICT · Gombe State High Court of Justice`);

    const roleText = user.kind === 'personal' ? `Personal account · PSN ${user.username}` : user.role === 'admin' ? 'Administrator'
      : (user.signerRoles || []).length ? user.signerRoles.map(r => App.workflow.roleLabel(r)).join(', ') : 'Unit User';

    // The header, on every screen: the notifications bell and the user's
    // menu on the right. On phones it also has the menu button, and the
    // sidebar becomes a drawer opened from it.
    const menuBadge = ui.el('span', { class: 'topbar__badge', id: 'menu-badge', hidden: 'hidden' }, '');
    const menuBtn = ui.el('button', { class: 'topbar__menu', type: 'button', 'aria-label': 'Open menu', 'aria-expanded': 'false', onclick: () => toggleMenu() }, ['☰', menuBadge]);
    const name = [user.title, user.fullName].filter(Boolean).join(' ');
    const initials = String(user.fullName || user.username || '?').split(/\s+/).filter(w => /^[A-Za-z]/.test(w)).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
    const go = (fn) => () => { closeUserMenu(); fn(); };
    const userMenu = ui.el('div', { class: 'user-menu', hidden: 'hidden', onclick: (e) => e.stopPropagation() }, [
      ui.el('div', { class: 'user-menu__who' }, [ui.el('strong', null, name), ui.el('span', null, roleText)]),
      ui.el('button', { class: 'user-menu__item', type: 'button', onclick: go(() => App.router.loadModule('account')) }, '🔑  My Account'),
      App.permissions.isSigner(user) ? ui.el('button', { class: 'user-menu__item', type: 'button', onclick: go(() => App.router.loadModule('signature')) }, '🖊  My Signature') : null,
      ui.el('button', { class: 'user-menu__item', type: 'button', onclick: go(() => window.open('/guide', '_blank', 'noopener')) }, '❓  Help'),
      ui.el('button', { class: 'user-menu__item user-menu__item--out', type: 'button', onclick: go(signOut) }, '⏻  Sign Out')
    ]);
    const userBtn = ui.el('button', { class: 'appbar__user', type: 'button', 'aria-haspopup': 'true', 'aria-expanded': 'false', title: name,
      onclick: (e) => { e.stopPropagation(); App.notices.close(); const opening = userMenu.hidden; userMenu.hidden = !opening; userBtn.setAttribute('aria-expanded', String(opening)); } }, [
      ui.el('span', { class: 'appbar__who' }, [ui.el('span', { class: 'appbar__name' }, name), ui.el('span', { class: 'appbar__role' }, roleText)]),
      ui.el('span', { class: 'appbar__avatar', 'aria-hidden': 'true' }, initials)
    ]);
    function closeUserMenu() { userMenu.hidden = true; userBtn.setAttribute('aria-expanded', 'false'); }
    App.notices.closeMenus = closeUserMenu;
    document.addEventListener('click', closeUserMenu);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeUserMenu(); });
    const topbar = ui.el('header', { class: 'topbar' }, [
      menuBtn,
      ui.el('img', { class: 'sidebar__emblem topbar__emblem', src: '/assets/highcourt.png', alt: '' }),
      ui.el('span', { class: 'topbar__title' }, 'GSHC Registry'),
      ui.el('span', { class: 'appbar__spacer' }),
      App.notices.mount(),
      ui.el('div', { class: 'appbar__usermenu' }, [userBtn, userMenu])
    ]);
    const backdrop = ui.el('div', { class: 'menu-backdrop', onclick: () => toggleMenu(false) });
    function toggleMenu(open) {
      open = open === undefined ? !document.body.classList.contains('menu-open') : open;
      document.body.classList.toggle('menu-open', open);
      menuBtn.setAttribute('aria-expanded', String(open));
      menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    }
    // Choosing a page closes the drawer.
    nav.addEventListener('click', (e) => { if (e.target.closest('.nav-item')) toggleMenu(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') toggleMenu(false); });
    toggleMenu(false);

    root.appendChild(ui.el('div', { class: 'shell' }, [
      topbar,
      backdrop,
      ui.el('aside', { class: 'sidebar' }, [
        ui.el('div', { class: 'sidebar__brand' }, [ui.el('img', { class: 'sidebar__emblem', src: '/assets/highcourt.png', alt: '' }), ui.el('span', null, 'GSHC Registry')]),
        nav,
        status
      ]),
      content,
      footer
    ]));
    App.router.mount(nav, content, { offline });
    watchConnection(status);
  }

  async function signOut() {
    const waiting = (await App.offline.all()).length;
    if (waiting && !confirm(`${waiting} draft(s) saved offline have not reached the server yet. They stay on this computer and will be sent the next time you sign in here. Sign out?`)) return;
    await App.auth.logout();
    loginScreen('Signed out.', false);
  }

  let syncTimer = null;
  function watchConnection(statusEl) {
    async function paint() {
      const waiting = (await App.offline.all()).length;
      const online = navigator.onLine !== false;
      statusEl.className = 'sync-status ' + (online ? 'sync-status--online' : 'sync-status--offline');
      statusEl.textContent = (online ? '● Online' : '● Offline') +
        (waiting ? ` · ${waiting} draft${waiting > 1 ? 's' : ''} waiting to sync` : '');
    }
    async function trySync() {
      if (navigator.onLine === false) return paint();
      const before = (await App.offline.all()).length;
      if (before) {
        const { sent, failed } = await App.offline.sync();
        if (sent) ui.toast(`${sent} offline draft${sent > 1 ? 's' : ''} sent to the server.`, 'success');
        if (failed) ui.toast(`${failed} offline draft${failed > 1 ? 's' : ''} could not be saved. Open the unit to review.`, 'error');
        if (sent) App.router.refresh();
      }
      paint();
    }
    App.offline.onChange(paint);
    window.addEventListener('online', trySync);
    window.addEventListener('offline', paint);
    clearInterval(syncTimer);
    syncTimer = setInterval(trySync, 60000);
    trySync();
  }

  function startApp(offline) {
    appShell(offline);
    if (offline) ui.toast('You are offline. You can open forms and save drafts; they will sync when the connection returns.', 'info', 6000);
  }

  App.api.onUnauthorized(() => {
    App.auth.set(null);
    loginScreen('Your session has ended. Please sign in again.');
  });

  async function boot() {
    if (location.pathname === '/reset-password') {
      const token = new URLSearchParams(location.search).get('token') || '';
      return resetScreen(token);
    }
    const { user, offline } = await App.auth.restore();
    if (!user) return loginScreen(offline ? 'You are offline. Connect to the internet to sign in.' : '');
    if (user.mustChangePassword && !offline) return loginScreen('Please sign in again to set your new password.', false);
    startApp(offline);
  }

  boot();
})();
