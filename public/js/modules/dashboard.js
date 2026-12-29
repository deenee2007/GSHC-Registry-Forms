/*
 * modules/dashboard.js — Home.
 * Everyone: greeting and what needs their attention (notifications are
 * under the bell in the header).
 * Unit staff: their unit's numbers and quick links to each form.
 * Administrators: system overview, per unit numbers and the backups.
 */
(function () {
  window.App = window.App || {};

  function card(ui, value, label, mod, onclick) {
    // A nought is shown quietly, so the figures that need attention stand out.
    const zero = Number(value) === 0 ? ' dash-card--zero' : '';
    return ui.el(onclick ? 'button' : 'div', { class: 'dash-card' + (mod ? ' ' + mod : '') + zero, onclick, type: onclick ? 'button' : null }, [
      ui.el('div', { class: 'dash-card__num' }, String(value)),
      ui.el('div', { class: 'dash-card__label' }, label)
    ]);
  }
  function section(ui, title, body) {
    return ui.el('div', { class: 'dash-section' }, [ui.el('h2', null, title), body]);
  }

  const when = (d) => new Date(d).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  const size = (n) => n == null ? '' : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;

  // The automatic daily backup: how it stands, the files kept, Back up now.
  async function renderBackups(box, ctx) {
    const { ui, api } = ctx;
    let info;
    try { info = await api.get('/admin/backups'); }
    catch (e) { box.replaceChildren(ui.el('p', { class: 'muted' }, 'Backup details are not available offline.')); return; }
    const last = info.backups.find(b => b.ok);
    const failed = info.backups[0] && !info.backups[0].ok ? info.backups[0] : null;
    const kids = [];
    if (!info.enabled) {
      kids.push(ui.el('div', { class: 'notice notice--warn' }, 'Automatic backups are OFF because Cloudinary is not set up on the server (CLOUDINARY_URL). Use the download below until it is.'));
    } else {
      kids.push(ui.el('p', null, last
        ? `Last backup: ${when(last.at)} (${last.records} records). A backup is made every day and kept ${info.keepDays} days, in ${info.where}. Signed copies backed up: ${info.copiesSaved} of ${info.copies}.`
        : `No backup has been made yet. One is made every day and kept ${info.keepDays} days, in ${info.where}.`));
      if (failed) kids.push(ui.el('div', { class: 'notice notice--warn' }, `The latest backup, at ${when(failed.at)}, failed: ${failed.error}. The system tries again every hour.`));
    }
    const runBtn = ui.el('button', { class: 'btn btn--primary', disabled: info.enabled ? null : true, onclick: async () => {
      runBtn.disabled = true; runBtn.textContent = 'Backing up…';
      try { await api.post('/admin/backups', {}); ui.toast('Backup saved.', 'success'); }
      catch (e) { ui.toast(e.message, 'error', 8000); }
      renderBackups(box, ctx);
    } }, '⟳ Back up now');
    kids.push(ui.el('div', { class: 'dash-links' }, [
      runBtn,
      ui.el('a', { class: 'btn btn--ghost', href: '/api/admin/export', download: '' }, '⬇ Download all records now (JSON)')
    ]));
    const kept = info.backups.filter(b => b.ok).slice(0, 10);
    if (kept.length) {
      kids.push(ui.table([
        { label: 'Made', value: b => when(b.at) },
        { label: 'How', value: b => b.reason === 'manual' ? `Back up now (${b.by || ''})` : 'Daily' },
        { label: 'Records', value: b => b.records ?? '' },
        { label: 'New signed copies', value: b => b.copiesAdded || 0 },
        { label: 'Size', value: b => size(b.bytes) }
      ], kept, [{ label: '⬇ Download', onClick: b => {
        const a = ui.el('a', { href: `/api/admin/backups/${b.id}/download`, download: '' });
        document.body.appendChild(a); a.click(); a.remove();
      } }]));
    }
    box.replaceChildren(...kids);
  }

  // Before going live: clear the documents made while testing, once. The
  // section disappears for good once it has been used.
  async function renderTestData(dash, ctx) {
    const { ui, api } = ctx;
    let st;
    try { st = await api.get('/admin/test-data'); } catch (e) { return; }
    if (!st.available) return;
    const c = st.counts;
    const open = () => {
      const word = ui.el('input', { type: 'text', autocomplete: 'off', 'aria-label': 'Confirmation' });
      ui.modal('Clear Test Data', ui.el('div', null, [
        ui.el('div', { class: 'notice notice--warn' }, `Everything made during training and testing is removed for good, so the system starts fresh. It can be done once only.`),
        ui.el('ul', null, [
          ui.el('li', null, `${c.records} form(s) (${c.signed} signed), their saved copies and ${c.notifications} notification(s)`),
          ui.el('li', null, `${c.cases} Process Registry case(s), with their documents, processes and Court Diary dates`),
          ui.el('li', null, `${c.users} user account(s): everyone except you and the built-in administrator, with their signatures and PINs`),
          ui.el('li', null, `The nominal roll (${c.staff} staff), staff folders and ${c.leave} leave application(s)`),
          ui.el('li', null, `The cash flow: ${c.cashItems || 0} item(s), ${c.cashSubmissions || 0} submission(s) to the Hon. Chief Judge, ${c.cashMandatories || 0} list(s) of mandatories, the printed sheets and the overhead entered`),
          ui.el('li', null, 'The audit log, pending invitation and reset emails, and all numbering (suits, invoices, leave letters, cash flow items, submissions and mandatories), which start again from 1')
        ]),
        ui.el('p', null, 'Kept: units and their forms, signing rules, Process Registry settings (case types, fees), leave and personnel settings and email switches. A backup of everything is made first; if it fails, nothing is cleared.'),
        ui.el('p', null, 'QR codes on printed training documents will then show "Not found". Afterwards, create the real staff accounts and import the real nominal roll.'),
        ui.field(`Type ${st.confirmWord} to confirm`, word)
      ]), {
        confirmText: 'Clear Test Data', confirmClass: 'btn--danger',
        onConfirm: async () => {
          if (word.value.trim().toUpperCase() !== st.confirmWord) { ui.toast(`Type ${st.confirmWord} to confirm.`, 'error'); return undefined; }
          const r = await api.post('/admin/test-data/clear', { confirm: word.value });
          ui.toast(`Cleared: ${r.counts.records} form(s), ${r.counts.cases} case(s) and ${r.counts.users} account(s) removed. A backup was saved first.`, 'success', 8000);
          window.App.router.loadDashboard();
          return true;
        }
      });
    };
    dash.appendChild(section(ui, 'Before Going Live', ui.el('div', null, [
      ui.el('p', null, `The system holds ${c.records} form(s), ${c.cases} case(s) and ${c.users} other user account(s). When training and testing are over, clear everything once before staff start using the system for real, so it starts fresh and no training document or account carries over.`),
      ui.el('div', { class: 'dash-links' }, [ui.el('button', { class: 'btn btn--danger', onclick: open }, '🗑 Clear Test Data')])
    ])));
  }

  // Today's cases from the Court Diary, court by court, with Record Outcome.
  // A judge always sees the panel; others only on a day with cases.
  async function renderToday(box, ctx, units) {
    const { ui, api, router, user } = ctx;
    const el = ui.el;
    let r;
    try { r = await api.get('/diary/today'); } catch (e) { box.remove(); return; }
    const judge = (user.signerRoles || []).includes('judge');
    const courts = r.courts.filter(c => c.entries.length || judge);
    if (!courts.length) { box.remove(); return; }
    const P = window.App.processUi, D = window.App.diaryUi;
    const openDiary = (c, date) => { const u = units.find(x => x.key === c.key); if (u) router.loadModule('diary', { unit: u, date }); };
    box.replaceChildren(...courts.map(c => {
      const done = c.entries.filter(e => e.status === 'done').length;
      const head = `Today in Court · High Court No. ${c.roman} · ${c.entries.length ? `${c.entries.length} case${c.entries.length > 1 ? 's' : ''}${done ? `, ${done} done` : ''}` : 'no case fixed'}`;
      return section(ui, head, el('div', null, [
        c.entries.length ? ui.table([
          { label: 'Time', value: e => e.time || '' },
          { label: 'Suit number', node: e => P.caseNo(ui, e.suitNumber) },
          { label: 'Name of case', value: e => e.parties || '' },
          { label: 'Coming up for', value: e => e.business },
          { label: 'Outcome', node: e => e.status === 'done' ? el('span', null, [el('span', { class: 'badge badge--final' }, 'Sat'), ' ', e.outcome.text]) : el('span', { class: 'muted' }, 'To sit') }
        ], c.entries, c.canWrite ? [{ label: 'Record Outcome', class: 'btn--ok', show: e => e.status === 'fixed', onClick: async e => {
          if (await D.outcome(ctx, e, r.businessTypes, r.remarks)) renderToday(box, ctx, units);
        } }] : null) : el('p', { class: 'muted' }, 'No case is fixed for today in the Court Diary.'),
        el('div', { class: 'dash-links' }, [
          el('button', { class: 'btn btn--ghost btn--small', onclick: () => openDiary(c, r.date) }, '📅 Open the diary'),
          c.tomorrow ? el('button', { class: 'btn btn--ghost btn--small', onclick: () => openDiary(c, r.tomorrow) }, `Tomorrow: ${c.tomorrow} case${c.tomorrow > 1 ? 's' : ''}`) : null
        ])
      ]));
    }));
  }

  // Court dates in the court diaries and in signed documents, soonest first.
  async function renderHearings(box, ctx, showUnit) {
    const { ui, workflow: wf } = ctx;
    let r;
    try { r = await ctx.api.get('/hearings?days=14'); } catch (e) { box.remove(); return; }
    const all = r.hearings;
    if (!all.length) { box.replaceChildren(ui.el('p', { class: 'muted' }, 'No court dates in the next 14 days.')); return; }
    const dayLabel = (s) => {
      const d = new Date(s + 'T00:00:00');
      const t = new Date(); t.setHours(0, 0, 0, 0);
      const diff = Math.round((d - t) / 86400000);
      const name = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
      return diff === 0 ? `Today, ${name}` : diff === 1 ? `Tomorrow, ${name}` : name;
    };
    const shown = all.slice(0, 50);
    box.replaceChildren(
      ui.table([
        { label: 'Day', value: h => dayLabel(h.date) },
        { label: 'Time', value: h => h.time || '' },
        { label: 'Case No.', value: h => h.caseNo },
        { label: 'Parties', value: h => h.parties },
        { label: 'What', value: h => h.what },
        ...(showUnit ? [{ label: 'Unit', value: h => h.unitName }] : [])
      ], shown, [{ label: 'Open', onClick: async h => {
        if (!h.diaryId) return wf.openDocument(h.id);
        const u = (await ctx.router.units()).find(x => x.key === h.unitKey);
        if (u) ctx.router.loadModule('diary', { unit: u, date: h.date });
      } }]),
      ...(all.length > shown.length ? [ui.el('p', { class: 'muted' }, `Showing the first ${shown.length} of ${all.length}.`)] : [])
    );
  }

  window.App.dashboard = {
    async render(container, ctx) {
      const { ui, api, permissions, router, workflow: wf, user, offline } = ctx;
      const isAdmin = permissions.isAdmin(user);
      const hour = new Date().getHours();
      const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
      const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
      const units = await router.units();
      const dash = ui.el('div', { class: 'dash' });
      container.appendChild(dash);

      const office = (user.signerRoles || []).map(r => window.App.workflow.roleLabel(r)).join(', ');
      const place = units.length === 1 ? units[0].name : isAdmin ? 'System Administrator' : units.length ? `${units.length} units` : office;
      dash.appendChild(ui.el('div', { class: 'dash-welcome' }, [
        ui.el('h1', null, `${greeting}, ${[user.title, user.fullName].filter(Boolean).join(' ')}`),
        ui.el('p', { class: 'dash-sub' }, `${place}  ·  ${today}`)
      ]));

      // An account held only for the cash flow (no unit): the cash flow, nothing else.
      if (!isAdmin && !units.length) {
        const cash = (user.signerRoles || []).some(r => ['cj_aide', 'chief_registrar', 'dcr_admin_finance', 'accountant', 'chief_judge'].includes(r));
        if (cash) {
          let waiting = 0;
          try { waiting = (await api.get('/cashflow/counts')).waiting; } catch (e) { /* offline */ }
          const label = (user.signerRoles || []).includes('accountant') ? 'Waiting for Payment' : 'Cash Flow: Waiting for Me';
          dash.appendChild(ui.el('div', { class: 'dash-stats' }, [card(ui, waiting, label, waiting ? 'dash-card--warn' : '', () => router.loadModule('cashflow'))]));
          dash.appendChild(ui.el('div', { class: 'dash-links' }, [ui.el('button', { class: 'btn btn--primary', onclick: () => router.loadModule('cashflow') }, '💵 Open the Cash Flow')]));
        } else dash.appendChild(ui.el('p', { class: 'muted' }, 'No unit is assigned to your account yet. Ask the administrator.'));
        return;
      }

      if (offline) dash.appendChild(ui.el('div', { class: 'notice notice--warn' }, 'You are offline. You can open your units and save drafts; they will be sent when the connection returns. Submitting and signing need the internet.'));

      // Signer setup reminder
      if (permissions.isSigner(user) && !(user.hasSignature && user.hasSigningPin)) {
        dash.appendChild(ui.el('div', { class: 'notice notice--warn' }, [
          'Your signature or signing PIN is not set up yet, so you cannot sign forms. ',
          ui.el('button', { class: 'btn btn--small btn--primary', onclick: () => router.loadModule('signature') }, 'Set up My Signature')
        ]));
      }

      // ── Today in Court: the day's cases in the person's courts (judges and court staff) ──
      if (units.some(u => u.type === 'registry' && user.unitKeys.includes(u.key))) {
        const box = ui.el('div');
        dash.appendChild(box);
        renderToday(box, ctx, units);
      }

      let stats = null;
      try { stats = await api.get('/records/stats'); } catch (e) { /* offline */ }

      // ── What needs attention ──
      if (stats) {
        const row = ui.el('div', { class: 'dash-stats' });
        if (permissions.isSigner(user)) {
          row.appendChild(card(ui, stats.inbox, 'Awaiting My Signature', stats.inbox ? 'dash-card--warn' : '', () => router.loadModule('inbox')));
          row.appendChild(card(ui, stats.signedThisMonth || 0, 'Signed by Me this month', 'dash-card--ok', () => router.loadModule('inbox', { tab: 'signed' })));
        }
        if (isAdmin || permissions.can('finalize', user)) {
          row.appendChild(card(ui, stats.approvedUnprinted, 'Approved, Ready to Print', stats.approvedUnprinted ? 'dash-card--ok' : '', () => router.loadModule('submissions', { tab: 'final' })));
        }
        if (!isAdmin) {
          const sum = (k) => Object.values(stats.byUnit).reduce((n, u) => n + u[k], 0);
          const docs = (status) => () => router.loadModule('documents', { status });
          row.appendChild(card(ui, sum('draft'), 'Drafts', '', docs('draft')));
          row.appendChild(card(ui, sum('pending'), 'Awaiting Signature', '', docs('pending')));
          row.appendChild(card(ui, sum('returned'), 'Returned', sum('returned') ? 'dash-card--warn' : '', docs('returned')));
          row.appendChild(card(ui, sum('final'), 'Signed', '', docs('final')));
        }
        // The administrator's overview cards join the same row, at the top.
        if (isAdmin) {
          let sys = null;
          try { sys = await api.get('/admin/stats'); } catch (e) { /* ignore */ }
          if (sys) row.append(
            card(ui, sys.activeUsers, 'Active Users', '', () => router.loadModule('settings', { tab: 'Users', show: 'active' })),
            card(ui, sys.signers, 'Signers', '', () => router.loadModule('settings', { tab: 'Users', show: 'signers' })),
            card(ui, sys.units, 'Units', '', () => router.loadModule('settings', { tab: 'Units' })),
            card(ui, (sys.records.pending || 0), 'Awaiting Signature', sys.records.pending ? 'dash-card--warn' : '', () => router.loadModule('documents', { status: 'pending' })),
            card(ui, (sys.records.final || 0), 'Signed Documents', 'dash-card--ok', () => router.loadModule('documents', { status: 'final' }))
          );
        }
        if (row.children.length) dash.appendChild(row);
      }

      // ── New cases assigned to the person's court, the file still to come ──
      const myCourts = units.filter(u => u.type === 'registry' && user.unitKeys.includes(u.key));
      if (myCourts.length) {
        let nc = null;
        try { nc = await api.get('/process/new-cases'); } catch (e) { /* offline */ }
        if (nc && nc.cases.length) {
          const P = window.App.processUi;
          const open = (c) => { const u = units.find(x => x.key === c.assigned.key); if (u) router.loadModule('caseRegister', { unit: u }); };
          dash.appendChild(section(ui, `New Cases Assigned · ${nc.cases.length}`, ui.table([
            { label: 'Suit number', node: c => P.caseNo(ui, c.suitNumber) },
            { label: 'Name of case', value: c => P.parties(c) },
            { label: 'Type of case', value: c => c.nature || '' },
            ...(myCourts.length > 1 ? [{ label: 'Court', value: c => c.assigned ? c.assigned.name : '' }] : []),
            { label: 'Date of assignment', value: c => P.day(c.assignedAt) },
            { label: 'File', node: c => c.status === 'dispatched' ? ui.el('span', { class: 'badge badge--final' }, `Dispatched ${P.day(c.dispatchedAt)}: mark it received`) : ui.el('span', { class: 'badge badge--pending' }, 'Still at the Process Registry') }
          ], nc.cases, [{ label: 'Open Register', onClick: open }])));
        }
      }

      // ── Upcoming court dates (the user's courts; every unit for admins) ──
      if (stats && (isAdmin || user.unitKeys.length)) {
        const box = ui.el('div');
        dash.appendChild(section(ui, 'Upcoming Court Dates · next 14 days', box));
        renderHearings(box, ctx, isAdmin || user.unitKeys.length > 1);
      }

      // ── Quick actions (unit staff) ──
      if (!isAdmin && permissions.can('create', user)) {
        const all = window.App.allForms || {};
        const withForms = units.filter(u => (u.forms || []).some(k => all[k]));
        const buttons = (u) => {
          const btns = ui.el('div', { class: 'dash-forms' });
          (u.forms || []).forEach(key => {
            if (!all[key]) return;
            btns.appendChild(ui.el('button', { class: 'dash-form-btn', onclick: () => router.loadUnitWithForm(u, key) }, all[key].label));
          });
          return btns;
        };
        if (withForms.length === 1) dash.appendChild(section(ui, `New Form · ${withForms[0].name}`, buttons(withForms[0])));
        else if (withForms.length > 1) {
          // One row of forms with a choice of unit, not the same forms again
          // for every unit. The last unit chosen is remembered on this computer.
          const KEY = 'gshc.newFormUnit';
          let saved = null; try { saved = localStorage.getItem(KEY); } catch (e) { /* private mode */ }
          const pick = ui.el('select', { class: 'sort-select dash-unit-pick', 'aria-label': 'Unit for the new form' },
            withForms.map(u => ui.el('option', { value: u.key }, u.name)));
          if (withForms.some(u => u.key === saved)) pick.value = saved;
          const holder = ui.el('div');
          const draw = () => { holder.replaceChildren(buttons(withForms.find(u => u.key === pick.value))); };
          pick.addEventListener('change', () => { try { localStorage.setItem(KEY, pick.value); } catch (e) { /* ignore */ } draw(); });
          draw();
          dash.appendChild(ui.el('div', { class: 'dash-section' }, [
            ui.el('div', { class: 'dash-section__head' }, [ui.el('h2', null, 'New Form'), ui.el('label', { class: 'dash-unit-label' }, ['for ', pick])]),
            holder
          ]));
        }
      }

      // ── Administrator: the units and the backups (the overview cards are at the top) ──
      if (isAdmin && stats) {
        const unitRows = units.map(u => ({ unit: u, ...(stats.byUnit[u.key] || {}) }));
        dash.appendChild(section(ui, 'Units', ui.table(
          [
            { label: 'Unit', value: r => r.unit.name },
            { label: 'Drafts', value: r => r.draft || 0, num: true },
            { label: 'Awaiting Signature', value: r => r.pending || 0, num: true },
            { label: 'Returned', value: r => r.returned || 0, num: true },
            { label: 'Signed', value: r => r.final || 0, num: true },
            { label: 'Revoked', value: r => r.revoked || 0, num: true }
          ],
          unitRows,
          [{ label: 'Open', onClick: r => router.loadUnit(r.unit) }]
        )));
        const backups = ui.el('div');
        dash.appendChild(section(ui, 'Backups', backups));
        renderBackups(backups, ctx);
        renderTestData(dash, ctx);
      }

      // Notifications are under the bell in the header (core/notices.js).
    }
  };
})();
