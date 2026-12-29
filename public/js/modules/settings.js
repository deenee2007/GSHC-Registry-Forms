/*
 * modules/settings.js — administration.
 * Users (units, privileges, signing roles), units, which forms each unit
 * may use, who signs each form, and the audit log.
 */
(function () {
  window.App = window.App || {};
  window.App.modules = window.App.modules || {};

  const TYPE_LABELS = { registry: 'Court Registry', appeals: 'Appeals', execution: 'Execution / Bailiffs', marriage: 'Marriage Registry', process: 'Process Registry', personnel: 'Directorate of Personnel', general: 'Other Unit' };
  const MODULE_OF = { registry: 'Registry', appeals: 'Appeals', execution: 'Execution' };

  window.App.modules.settings = {
    async render(container, ctx) {
      const { ui, api, router } = ctx;
      const el = ui.el;

      container.appendChild(el('div', { class: 'page-head' }, [
        el('h1', null, 'Settings & Administration'),
        el('p', { class: 'muted' }, 'Users, units, form access, signing rules and the audit log')
      ]));
      const tabsBar = el('div', { class: 'tabs', role: 'tablist' });
      const panel = el('div', { class: 'tab-panel' });
      container.append(tabsBar, panel);

      const meta = await api.get('/admin/meta');
      const allUnits = async () => (await api.get('/catalogue/units')).units;
      const checkboxes = (items, selected) => {
        const map = {};
        const wrap = el('div', { class: 'checks' }, items.map(([value, label]) => {
          const cb = el('input', { type: 'checkbox' });
          cb.checked = selected.includes(value);
          map[value] = cb;
          return el('label', { class: 'check check--plain' }, [cb, ' ' + label]);
        }));
        return { node: wrap, values: () => Object.entries(map).filter(([, cb]) => cb.checked).map(([v]) => v) };
      };

      function showTempPassword(u, pw, note) {
        const copyBtn = el('button', { class: 'btn btn--primary', type: 'button', onclick: async () => {
          const ok = await ui.copyText(pw);
          copyBtn.textContent = ok ? '✔ Copied' : 'Select and copy';
          ui.toast(ok ? 'Password copied. Paste it into your message to the user.' : 'Could not copy automatically; select the password and copy it.', ok ? 'success' : 'error');
        } }, '📋 Copy');
        ui.modal('Temporary Password', el('div', null, [
          note ? el('div', { class: 'notice notice--warn' }, note) : null,
          el('p', null, `Give this one time password to ${u.fullName}. They sign in with ${u.username} and must change the password the first time. It will not be shown again.`),
          el('div', { class: 'temp-pw-row' }, [el('div', { class: 'temp-pw' }, pw), copyBtn])
        ]), { confirmText: 'Done', cancelText: 'Close' });
      }

      async function emailLink(u) {
        if (!confirm(`Email a link to ${u.email} so ${u.fullName} can choose a new password?`)) return;
        try {
          const r = await api.post(`/admin/users/${u.id}/send-link`);
          ui.toast(r.kind === 'invite' ? `Invitation sent to ${r.email}.` : `Reset link sent to ${r.email}.`, 'success', 5000);
        } catch (e) { ui.toast(e.message, 'error'); }
      }

      // A test email: shows Brevo's reason, in plain words, if it fails.
      function testEmail() {
        const to = el('input', { type: 'email', value: (window.App.auth.current() || {}).email || '', placeholder: 'name@example.com' });
        const result = el('div', { class: 'notice notice--warn', hidden: 'hidden', role: 'alert' });
        ui.modal('Send a Test Email', el('div', null, [
          el('p', { class: 'muted' }, 'Checks that the server can send email. If it cannot, the reason is shown here, with what to put right.'),
          ui.field('Send it to', to), result
        ]), { confirmText: 'Send', onConfirm: async () => {
          result.hidden = true;
          try {
            const r = await api.post('/admin/test-email', { to: to.value.trim() });
            ui.toast(`Test email sent to ${r.to}. Check the inbox (and the spam folder).`, 'success', 8000); return true;
          } catch (e) { result.textContent = e.message; result.hidden = false; return false; }
        } });
      }

      // ── USERS ──
      let usersShow = ctx.show || 'all';
      async function renderUsers() {
        ui.clear(panel);
        const [{ users }, units] = await Promise.all([api.get('/admin/users'), allUnits()]);
        const unitName = (k) => (units.find(u => u.key === k) || {}).name || k;
        const globalAlerts = el('input', { type: 'checkbox' });
        globalAlerts.checked = meta.settings.emailAlerts;
        globalAlerts.disabled = !meta.mailEnabled;
        globalAlerts.addEventListener('change', async () => {
          try {
            const r = await api.put('/admin/settings', { emailAlerts: globalAlerts.checked });
            meta.settings = r.settings;
            ui.toast(r.settings.emailAlerts ? 'Email alerts switched on for everyone (except users switched off below).' : 'Email alerts switched off for everyone.', 'success', 5000);
            renderUsers();
          } catch (e) { globalAlerts.checked = !globalAlerts.checked; ui.toast(e.message, 'error'); }
        });
        // Which users to list: all, active, signers (active, with a signing role) or deactivated.
        const SHOW = { all: 'All users', active: 'Active users', signers: 'Signers', inactive: 'Deactivated' };
        const showPick = el('select', { class: 'sort-select', 'aria-label': 'Show' }, Object.entries(SHOW).map(([k, v]) => el('option', { value: k }, v)));
        showPick.value = SHOW[usersShow] ? usersShow : 'all';
        showPick.addEventListener('change', () => { usersShow = showPick.value; renderUsers(); });
        const shown = users.filter(u => ({ all: true, active: u.active, signers: u.active && u.signerRoles.length > 0, inactive: !u.active })[showPick.value]);
        panel.appendChild(el('div', { class: 'toolbar' }, [
          el('button', { class: 'btn btn--primary', onclick: () => userForm(null, units) }, '+ Add User'),
          el('label', { class: 'users-show' }, ['Show ', showPick, el('span', { class: 'muted' }, ` ${shown.length} of ${users.length}`)]),
          el('label', { class: 'check check--plain alert-switch' }, [globalAlerts,
            meta.mailEnabled ? ' Send email alerts to all users' : ' Email alerts (email is not set up on the server)']),
          meta.mailEnabled ? el('button', { class: 'btn btn--ghost', title: 'Check that the server can send email', onclick: testEmail }, '✉ Send a Test Email') : null
        ]));
        // Five tidy columns; the less used actions sit behind More.
        const small = (text, cls) => el('div', { class: 'cell-sub' + (cls ? ' ' + cls : '') }, text);
        const accessOf = (u) => u.role === 'admin' ? 'Administrator · all units'
          : (u.unitKeys.length ? u.unitKeys.map(unitName).join(', ') : (u.signerRoles.some(r => ['chief_judge', 'chief_registrar'].includes(r)) ? 'All units' : u.signerRoles.some(r => ['cj_aide', 'dcr_admin_finance', 'accountant'].includes(r)) && !u.signerRoles.some(r => !['cj_aide', 'dcr_admin_finance', 'accountant'].includes(r)) ? 'Cash Flow only' : 'No unit'));
        const alertsOf = (u) => !u.email ? 'No email' : !meta.settings.emailAlerts ? 'Off for everyone'
          : u.emailAlertsBlocked ? 'Off (by admin)' : u.emailAlerts ? 'On' : 'Off (by user)';
        if (!shown.length) { panel.appendChild(ui.empty({ active: 'No active users.', signers: 'No signers yet. Give a user a signing role with Edit.', inactive: 'No deactivated accounts.' }[showPick.value] || 'No users yet.')); return; }
        panel.appendChild(ui.table(
          [
            { label: 'User', node: u => el('div', null, [
              el('div', { class: 'cell-main' }, [u.title, u.fullName].filter(Boolean).join(' ')),
              small([u.email, u.username !== u.email ? `username: ${u.username}` : ''].filter(Boolean).join(' · '))]) },
            { label: 'Access', node: u => el('div', null, [
              el('div', null, accessOf(u)),
              small(u.role === 'admin' ? 'Full access' : (u.privileges.join(', ') || 'No privileges'))]) },
            { label: 'Signs As', node: u => u.signerRoles.length ? el('div', null, [
              el('div', null, u.signerRoles.map(r => meta.signerRoles[r] || r).join(', ')),
              small(u.hasSignature && u.hasSigningPin ? 'Signature ready' : 'Signature not set up', u.hasSignature && u.hasSigningPin ? '' : 'cell-sub--warn')]) : el('span', { class: 'muted' }, '—') },
            { label: 'Email Alerts', value: alertsOf },
            { label: 'Status', node: u => el('span', { class: 'badge ' + (u.active ? 'badge--final' : 'badge--revoked') }, u.active ? 'Active' : 'Inactive') }
          ],
          shown,
          [
            { label: 'Edit', onClick: u => userForm(u, units) },
            { label: 'More ▾', onClick: u => userActions(u) }
          ]
        ));
      }

      // The other actions for one user, each with what it does.
      function userActions(u) {
        let dialog;
        const close = () => dialog && dialog.close();
        const run = (fn) => async () => { close(); await fn(); };
        const item = (label, help, onClick, cls) => el('div', { class: 'action-item' }, [
          el('button', { class: 'btn btn--small ' + (cls || 'btn--ghost'), onclick: run(onClick) }, label),
          el('span', { class: 'muted' }, help)]);
        const items = [
          meta.mailEnabled && u.email && u.active ? item('Email Reset Link', `Emails ${u.email} a link to choose a new password.`, () => emailLink(u)) : null,
          item(meta.mailEnabled && u.email ? 'One Time Password' : 'Reset Password', 'Shows a new password here for you to give them privately.', async () => {
            if (!confirm(`Give ${u.username} a new one time password?`)) return;
            try { const r = await api.post(`/admin/users/${u.id}/reset-password`); showTempPassword(u, r.tempPassword); }
            catch (e) { ui.toast(e.message, 'error'); }
          }),
          u.hasSigningPin ? item('Reset PIN', 'Clears their signing PIN; they set a new one under My Signature.', async () => {
            if (!confirm(`Clear ${u.username}'s signing PIN? They will set a new one under My Signature.`)) return;
            try { await api.post(`/admin/users/${u.id}/reset-pin`); ui.toast('Signing PIN cleared.', 'success'); renderUsers(); }
            catch (e) { ui.toast(e.message, 'error'); }
          }) : null,
          item(u.active ? 'Deactivate' : 'Activate', u.active ? 'Stops them signing in. Documents they signed stay valid.' : 'Lets them sign in again.', async () => {
            if (u.active) {
              let waitingNote = '';
              try {
                const w = await api.get(`/admin/users/${u.id}/work`);
                if (w.waiting) waitingNote = `\n\n${w.waiting} form(s) are waiting for ${u.fullName}'s signature. They will not move by themselves: ask the units to Withdraw them and submit them to another signer.`;
              } catch (e) { /* the warning is extra; deactivating still works */ }
              if (!confirm(`Deactivate ${u.fullName} (${u.username})? They will no longer be able to sign in. Documents they signed stay valid.${waitingNote}`)) return;
            }
            try {
              if (u.active) await api.del('/admin/users/' + u.id); else await api.patch('/admin/users/' + u.id, { active: true });
              renderUsers();
            } catch (e) { ui.toast(e.message, 'error'); }
          }, u.active ? 'btn--danger' : 'btn--ok'),
          !u.active && u.username !== 'admin' ? item('Delete permanently', 'Removes the account for good, so its email can be used for a new account. Only for an account in no document (a test account).', async () => {
            if (!confirm(`Delete ${u.fullName}'s account permanently? This cannot be undone.`)) return;
            try { await api.del(`/admin/users/${u.id}/permanent`); ui.toast('Account deleted. Its email can now be used for a new account.', 'success', 6000); renderUsers(); }
            catch (e) { ui.toast(e.message, 'error', 9000); }
          }, 'btn--danger') : null
        ].filter(Boolean);
        items.push(el('div', { class: 'action-close' }, [el('button', { class: 'btn btn--ghost', onclick: close }, 'Close')]));
        ui.modal([u.title, u.fullName].filter(Boolean).join(' ') + ` (${u.username})`, el('div', { class: 'action-list' }, items), {
          noFooter: true, onOpen: (o) => { dialog = o; }
        });
      }

      async function userForm(existing, units) {
        const v = existing || { role: 'user', unitKeys: [], privileges: ['view', 'create', 'edit', 'finalize', 'print'], signerRoles: [] };
        const username = el('input', { type: 'text', value: v.username || '', autocapitalize: 'none', placeholder: existing ? '' : 'Leave empty to use the email' });
        if (existing) username.disabled = true;
        const fullName = el('input', { type: 'text', value: v.fullName || '' });
        const title = el('input', { type: 'text', value: v.title || '', placeholder: 'e.g. Hon. Justice' });
        const email = el('input', { type: 'email', value: v.email || '', placeholder: 'name@example.com', autocomplete: 'off' });
        const invite = el('input', { type: 'checkbox' });
        invite.checked = true;
        const inviteRow = el('label', { class: 'check check--plain form-field--full' }, [invite,
          ' Email an invitation link so they choose their own password (instead of showing a one time password here)']);
        const alertsAllowed = el('input', { type: 'checkbox' });
        alertsAllowed.checked = !v.emailAlertsBlocked;
        const alertsRow = el('label', { class: 'check check--plain form-field--full' }, [alertsAllowed,
          ' Allow email alerts for this user (forms waiting for them; their forms approved, returned or revoked)']);
        const syncInvite = () => { inviteRow.hidden = !(meta.mailEnabled && !existing && email.value.trim()); };
        email.addEventListener('input', syncInvite);
        syncInvite();
        const role = el('select', null, [el('option', { value: 'user' }, 'Unit User'), el('option', { value: 'admin' }, 'Administrator')]);
        role.value = v.role;
        const unitBox = checkboxes(units.map(u => [u.key, u.name]), v.unitKeys);
        const PRIV = { personnel_view: 'Nominal Roll: view', personnel_edit: 'Nominal Roll: edit' };
        const privBox = checkboxes(meta.privileges.map(p => [p, PRIV[p] || p]), v.privileges);
        const signBox = checkboxes(Object.entries(meta.signerRoles), v.signerRoles);

        const unitRow = ui.field('Units', unitBox.node, 'Leave all unticked for a signer who serves every unit (for example the Chief Registrar). The Directorate of Personnel is never included that way: tick it for those who work on the staff records.');
        const privRow = ui.field('Privileges', privBox.node, '"finalize" lets the user submit forms for signature or finalise them. "reports" shows the Reports page for their own unit. "Nominal Roll: view" and "Nominal Roll: edit" work with the Directorate of Personnel unit ticked above: view shows the staff records; edit (Secret Registry staff) also changes them and opens confidential documents. Leave is for everyone and needs neither.');
        const signRow = ui.field('Signs as', signBox.node, 'The signing roles this person holds. Each judge should be ticked to their own court.');
        const sync = () => { const user = role.value === 'user'; unitRow.hidden = !user; privRow.hidden = !user; };
        role.addEventListener('change', sync);
        sync();

        const body = el('div', { class: 'form-grid' }, [
          el('label', { class: 'form-field' }, [el('span', { class: 'form-field__label' }, 'Full Name'), fullName]),
          el('label', { class: 'form-field' }, [el('span', { class: 'form-field__label' }, 'Title (printed with signature)'), title]),
          el('label', { class: 'form-field form-field--full' }, [el('span', { class: 'form-field__label' }, 'Email (they sign in with it; also for invitations and password reset)'), email]),
          el('label', { class: 'form-field' }, [el('span', { class: 'form-field__label' }, existing ? 'Signs in as' : 'Username (only for staff without email)'), username]),
          el('label', { class: 'form-field' }, [el('span', { class: 'form-field__label' }, 'Role'), role]),
          inviteRow,
          meta.mailEnabled ? alertsRow : null,
          unitRow, privRow, signRow
        ]);

        await ui.modal(existing ? 'Edit User' : 'Add User', body, {
          confirmText: existing ? 'Save' : 'Create User',
          onConfirm: async () => {
            const payload = { fullName: fullName.value, title: title.value, email: email.value, role: role.value, unitKeys: unitBox.values(), privileges: privBox.values(), signerRoles: signBox.values(), emailAlertsBlocked: !alertsAllowed.checked };
            if (existing) {
              await api.patch('/admin/users/' + existing.id, payload);
              ui.toast('User updated.', 'success');
            } else {
              let r;
              try { r = await api.post('/admin/users', { ...payload, username: username.value, sendInvite: !inviteRow.hidden && invite.checked }); }
              catch (e) {
                const old = e.body && e.body.inactiveUser;
                if (!old) throw e;
                // The email belongs to a deactivated account: bring it back instead.
                if (confirm(`${e.message}\n\nActivate ${old.fullName}'s account again? They keep their history, signature and PIN; you can then change their court and roles with Edit.\n\n(If it was only a test account, cancel, open it under More and choose Delete permanently.)`)) {
                  await api.patch('/admin/users/' + old.id, { active: true });
                  ui.toast(`${old.fullName}'s account is active again.`, 'success', 5000);
                  renderUsers();
                  return true;
                }
                return undefined;
              }
              if (r.invited) ui.toast(`Invitation sent to ${r.user.email}. The link expires in 24 hours.`, 'success', 6000);
              else showTempPassword(r.user, r.tempPassword, r.emailError ? `The invitation email could not be sent (${r.emailError}). Give this password to the user instead.` : null);
            }
            renderUsers();
            return true;
          }
        });
      }

      // ── UNITS ──
      async function renderUnits() {
        ui.clear(panel);
        let units;
        try { units = (await api.get('/admin/units')).units; } catch (e) { ui.toast(e.message, 'error'); return; }
        const holds = (u) => {
          const x = u.use, parts = [];
          if (x.records) parts.push(`${x.records} form(s)`);
          if (x.cases) parts.push(`${x.cases} case(s)${x.pending ? `, ${x.pending} pending` : ''}`);
          if (x.dates) parts.push(`${x.dates} diary date(s)`);
          if (x.users) parts.push(`${x.users} user(s)`);
          return parts.join(' · ') || 'Nothing yet';
        };
        const refresh = async () => { await router.buildNav(); renderUnits(); };
        panel.appendChild(el('div', { class: 'toolbar' }, [
          el('button', { class: 'btn btn--primary', onclick: addUnit }, '+ Add Unit')
        ]));
        panel.appendChild(el('p', { class: 'muted' }, 'Deactivate takes a unit off the menus and stops new work in it; everything it holds stays, readable in the Case File and Reports, and Activate brings it back. Delete permanently is only for a unit never used (one added by mistake).'));
        panel.appendChild(ui.table(
          [
            { label: 'Unit', key: 'name', primary: true },
            { label: 'Type', value: u => TYPE_LABELS[u.type] || (u.type === 'process' ? 'Process Registry' : u.type === 'marriage' ? 'Marriage Registry' : u.type) },
            { label: 'Status', node: u => el('span', { class: 'badge ' + (u.active ? 'badge--final' : 'badge--revoked') }, u.active ? 'Active' : 'Inactive') },
            { label: 'Holds', value: holds }
          ],
          units,
          [{ label: 'Rename', onClick: async u => {
            const name = prompt('New name for ' + u.name, u.name);
            if (!name || name === u.name) return;
            try { await api.patch('/admin/units/' + u.key, { name }); ui.toast('Renamed.', 'success'); await refresh(); }
            catch (e) { ui.toast(e.message, 'error'); }
          } },
          { label: 'Deactivate', class: 'btn--danger', show: u => u.active && u.canDeactivate, onClick: async u => {
            const users = u.use.users ? `\n\n${u.use.users} user(s) are in this unit; they keep their accounts but will no longer see it.` : '';
            if (!confirm(`Deactivate ${u.name}? It leaves the menus and takes no new forms or cases. Everything it holds stays and can be read in the Case File and Reports.${users}`)) return;
            try { await api.patch('/admin/units/' + u.key, { active: false }); ui.toast(`${u.name} deactivated.`, 'info'); await refresh(); }
            catch (e) { ui.toast(e.message, 'error', 8000); }
          } },
          { label: 'Activate', class: 'btn--ok', show: u => !u.active, onClick: async u => {
            try { await api.patch('/admin/units/' + u.key, { active: true }); ui.toast(`${u.name} is active again.`, 'success'); await refresh(); }
            catch (e) { ui.toast(e.message, 'error'); }
          } },
          { label: 'Delete permanently', class: 'btn--danger', show: u => u.canDelete, onClick: async u => {
            const typed = prompt(`Delete ${u.name} for good? It has never been used. This cannot be undone.${u.use.users ? ` It will be taken off ${u.use.users} user(s).` : ''}\n\nType DELETE to confirm.`);
            if (typed !== 'DELETE') return;
            try { await api.del('/admin/units/' + u.key); ui.toast(`${u.name} deleted.`, 'info'); await refresh(); }
            catch (e) { ui.toast(e.message, 'error', 8000); }
          } }]
        ));
      }

      async function addUnit() {
        const units = await allUnits();
        const nextCourt = Math.max(0, ...units.filter(u => u.type === 'registry').map(u => u.courtNo || 0)) + 1;
        const type = el('select', null, [
          el('option', { value: 'registry' }, 'Court Registry'),
          el('option', { value: 'general' }, 'Other Unit (Probate, Accounts, Open Registry and so on)')
        ]);
        const name = el('input', { type: 'text' });
        const help = el('p', { class: 'muted form-field--full' });
        const sync = () => {
          if (type.value === 'registry') {
            name.value = `High Court ${nextCourt} Registry`;
            help.textContent = `Numbered automatically as High Court ${nextCourt}. It gets the court registry forms; you can change them later under Form Access.`;
          } else {
            if (/^High Court \d+ Registry$/.test(name.value)) name.value = '';
            name.placeholder = 'e.g. Probate Registry';
            help.textContent = 'It starts with no forms. Next you choose its forms from any module; its own forms and workflow can be added to the system later.';
          }
        };
        type.addEventListener('change', sync);
        sync();
        await ui.modal('Add Unit', el('div', { class: 'form-grid' }, [ui.field('Type', type), ui.field('Unit Name', name), help]), {
          confirmText: 'Add',
          onConfirm: async () => {
            if (!name.value.trim()) { ui.toast('Enter a name.', 'error'); return undefined; }
            const { unit } = await api.post('/admin/units', { type: type.value, name: name.value.trim() });
            ui.toast(`${unit.name} added.`, 'success');
            await router.buildNav();
            renderUnits();
            if (unit.type === 'general') setTimeout(() => configureFormAccess(unit, renderUnits), 50);
            return true;
          }
        });
      }

      // ── FORM ACCESS ──
      async function renderFormAccess() {
        ui.clear(panel);
        const units = await allUnits();
        panel.appendChild(el('p', { class: 'muted' }, 'By default each unit uses its own module\'s forms. You can also give a unit forms from other modules, for example a Hearing Notice for the Appeals Registry.'));
        panel.appendChild(ui.table(
          [
            { label: 'Unit', key: 'name' },
            { label: 'Type', value: u => TYPE_LABELS[u.type] || u.type },
            { label: 'Form Access', value: u => u.allowedForms ? `${u.allowedForms.length} form(s) chosen` : (u.type === 'general' ? 'None yet: choose its forms' : 'Default (own module)') }
          ],
          units,
          [
            { label: 'Configure', onClick: u => configureFormAccess(u) },
            { label: 'Reset', class: 'btn--ghost', show: u => !!u.allowedForms && u.type !== 'general', onClick: async u => {
              if (!confirm(`Reset ${u.name} to its default forms?`)) return;
              await api.patch('/admin/units/' + u.key, { allowedForms: null });
              ui.toast('Reset to defaults.', 'success'); renderFormAccess();
            } }
          ]
        ));
      }
      async function configureFormAccess(unit, after) {
        const byModule = window.App.allFormsByModule || {};
        const boxes = {};
        const body = el('div', { class: 'form-grid' });
        Object.entries(byModule).forEach(([moduleName, forms]) => {
          body.appendChild(el('div', { class: 'form-section' }, moduleName + ' Forms'));
          body.appendChild(el('div', { class: 'checks form-field--full' }, Object.entries(forms).map(([key, def]) => {
            const cb = el('input', { type: 'checkbox' });
            cb.checked = unit.allowedForms ? unit.allowedForms.includes(key) : moduleName === MODULE_OF[unit.type];
            boxes[key] = cb;
            return el('label', { class: 'check check--plain' }, [cb, ' ' + def.label]);
          })));
        });
        await ui.modal('Form Access: ' + unit.name, body, {
          confirmText: 'Save', wide: true,
          onConfirm: async () => {
            const selected = Object.entries(boxes).filter(([, cb]) => cb.checked).map(([k]) => k);
            if (!selected.length) { ui.toast('Select at least one form.', 'error'); return undefined; }
            await api.patch('/admin/units/' + unit.key, { allowedForms: selected });
            ui.toast(`Saved: ${selected.length} form(s) for ${unit.name}.`, 'success');
            await router.buildNav();
            (after || renderFormAccess)();
            return true;
          }
        });
      }

      // ── SIGNING RULES ──
      async function renderSigning() {
        ui.clear(panel);
        const { forms } = await api.get('/catalogue/forms');
        panel.appendChild(el('p', { class: 'muted' }, 'Who signs each form. A form with no signature line is signed by hand outside the system (deponent, surety, counsel); finalising it still locks it and issues a QR code. If the person submitting holds the signing role, they sign it themselves when they finalise.'));
        ['registry', 'appeals', 'execution', 'marriage'].forEach(type => {
          const list = forms.filter(f => f.unitType === type);
          panel.appendChild(el('h3', { class: 'settings-group' }, TYPE_LABELS[type]));
          panel.appendChild(ui.table(
            [
              { label: 'Form', key: 'label' },
              { label: 'Signed By', value: f => f.signers.length
                ? f.signers.map((s, i) => (i ? (s.after ? ', then ' : ' + ') : '') + `${s.label} (${meta.signerRoles[s.role]})`).join('')
                : 'By hand (outside the system)' }
            ],
            list,
            [{ label: 'Change', onClick: f => editSigners(f) }]
          ));
        });
      }
      async function editSigners(form) {
        const rows = el('div', { class: 'signer-rows' });
        function addRow(line) {
          const role = el('select', null, Object.entries(meta.signerRoles).map(([k, v]) => el('option', { value: k }, v)));
          const label = el('input', { type: 'text', placeholder: 'Printed label, e.g. Judge' });
          role.value = line ? line.role : 'judge';
          label.value = line ? line.label : meta.signerRoles[role.value];
          role.addEventListener('change', () => { if (!label.value || Object.values(meta.signerRoles).includes(label.value)) label.value = meta.signerRoles[role.value]; });
          const after = el('input', { type: 'checkbox' }); after.checked = !!(line && line.after);
          const afterBox = el('label', { class: 'check signer-row__after', title: 'This line can be signed only once every line above it is signed; its signer then can only sign, not return or withdraw the form.' }, [after, ' Signs after the lines above']);
          const row = el('div', { class: 'signer-row' }, [role, label, afterBox, el('button', { class: 'btn btn--ghost btn--small', type: 'button', onclick: () => { row.remove(); syncAfter(); } }, '✕')]);
          row.get = () => ({ role: role.value, label: label.value.trim(), after: after.checked });
          row.afterBox = afterBox;
          rows.appendChild(row);
        }
        // The first line has nothing above it to wait for.
        function syncAfter() { Array.from(rows.children).forEach((r, i) => { r.afterBox.style.visibility = i ? '' : 'hidden'; }); }
        form.signers.forEach(addRow);
        syncAfter();
        const body = el('div', null, [
          el('p', { class: 'muted' }, 'Add one line per signature on the printed form. Remove every line if the form is signed by hand.'),
          rows,
          el('button', { class: 'btn btn--ghost btn--small', type: 'button', onclick: () => { if (rows.children.length < 4) { addRow(); syncAfter(); } else ui.toast('At most 4 signature lines.', 'error'); } }, '+ Add signature line')
        ]);
        await ui.modal('Signing Rule: ' + form.label, body, {
          confirmText: 'Save',
          onConfirm: async () => {
            const signers = Array.from(rows.children).map(r => r.get());
            if (signers.some(s => !s.label)) { ui.toast('Every line needs a label.', 'error'); return undefined; }
            await api.put(`/admin/forms/${form.formType}/signers`, { signers });
            await window.App.workflow.meta(true);
            ui.toast('Signing rule saved.', 'success');
            renderSigning();
            return true;
          }
        });
      }

      // ── AUDIT LOG ──
      async function renderAudit() {
        ui.clear(panel);
        const username = el('input', { type: 'search', class: 'search-input', placeholder: 'Filter by username' });
        const action = el('select', { class: 'sort-select' }, ['', 'login', 'login_failed', 'record_created', 'record_submitted', 'record_approved', 'record_finalized', 'record_returned', 'record_revoked', 'record_printed', 'record_deleted', 'user_created', 'user_updated', 'password_reset', 'signature_registered', 'form_signers_updated', 'backup_exported']
          .map(a => el('option', { value: a }, a ? a.replace(/_/g, ' ') : 'All actions')));
        const out = el('div');
        async function load() {
          const { entries } = await api.get('/admin/audit' + api.qs({ username: username.value.trim(), action: action.value, limit: 300 }));
          ui.clear(out);
          if (!entries.length) { out.appendChild(ui.empty('No entries.')); return; }
          out.appendChild(ui.table([
            { label: 'When', value: e => ui.fmtDate(e.at) },
            { label: 'User', value: e => e.username || '—' },
            { label: 'Action', value: e => e.action.replace(/_/g, ' ') },
            { label: 'Unit', value: e => e.unitKey || '' },
            { label: 'Details', value: e => e.details ? Object.entries(e.details).filter(([k]) => !['slots', 'signers'].includes(k)).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · ') : '' },
            { label: 'IP', value: e => e.ip || '' }
          ], entries, null));
        }
        username.addEventListener('change', load);
        action.addEventListener('change', load);
        panel.append(el('div', { class: 'filter-bar' }, [username, action]), out);
        load();
      }

      // ── PROCESS REGISTRY: number prefix, case types, fee schedule, EFCC courts ──
      async function renderProcess() {
        // The last number used this year for each letter, set once where cases were numbered by hand.
        const numbering = el('div', { class: 'settings-list' }, ui.loading());
        async function loadNumbering() {
          let r;
          try { r = await api.get('/process/numbering'); } catch (e) { numbering.replaceChildren(el('p', { class: 'muted' }, e.message)); return; }
          numbering.replaceChildren(...r.letters.map(x => {
            const last = el('input', { type: 'number', min: String(x.lowest), value: String(x.last), class: 'narrow', 'aria-label': `Last number used, ${x.types.join(', ')}` });
            return el('div', { class: 'settings-row' }, [
              el('strong', null, `${x.types.join(' and ')} (${x.suffix ? `letter ${x.suffix}` : 'no letter'})`),
              el('span', null, 'Last number used:'), last,
              el('span', { class: 'muted' }, `next: ${x.example}`),
              el('button', { class: 'btn btn--small btn--primary', type: 'button', onclick: async () => {
                if (Number(last.value) === x.last) { ui.toast('No change.', 'info'); return; }
                if (!confirm(`The next ${x.types.join(' or ')} case will be number ${Number(last.value) + 1} for ${x.year}. Continue?`)) return;
                try { const r2 = await api.put('/process/numbering', { suffix: x.suffix, last: last.value }); ui.toast(`Saved. The next number is ${r2.next}.`, 'success', 6000); loadNumbering(); }
                catch (e) { ui.toast(e.message, 'error', 7000); }
              } }, 'Set')
            ]);
          }));
        }
        loadNumbering();
        ui.clear(panel);
        const s = await api.get('/process/settings');
        const prefix = el('input', { type: 'text', value: s.prefix, maxlength: '6', class: 'narrow', 'aria-label': 'Number prefix' });
        const rowsOf = (items, make) => { const box = el('div', { class: 'settings-rows' }); items.forEach(x => box.appendChild(make(x))); return box; };
        const removable = (cells) => { const row = el('div', { class: 'settings-row' }, cells); row.appendChild(el('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: () => row.remove() }, '✕')); return row; };
        const BOOKS = s.books || [{ key: 'civil', label: 'Civil Register' }, { key: 'criminal', label: 'Criminal Register' }];
        const bookPick = (b) => { const sel = el('select', { 'data-f': 'book', 'aria-label': 'Register book' }, BOOKS.map(x => el('option', { value: x.key }, x.label))); sel.value = BOOKS.some(x => x.key === b) ? b : 'civil'; return sel; };
        const typeRow = (t) => { const r = removable([el('input', { type: 'text', value: t.label, placeholder: 'Case type, e.g. Motion', 'data-f': 'label' }),
          el('input', { type: 'text', value: t.suffix, placeholder: 'Letter', maxlength: '3', class: 'narrow', 'data-f': 'suffix' }),
          bookPick(t.book)]); r.dataset.key = t.key || ''; return r; };
        const feeRow = (f) => removable([el('input', { type: 'text', value: f.item, placeholder: 'Fee, e.g. Writ of summons', 'data-f': 'item' }),
          el('input', { type: 'number', min: '0', step: '0.01', value: f.amount === undefined ? '' : String(f.amount), placeholder: 'Amount (₦)', class: 'narrow', 'data-f': 'amount' })]);
        const types = rowsOf(s.caseTypes, typeRow), fees = rowsOf(s.fees, feeRow);
        const efcc = el('div', { class: 'checks' }, s.courts.map(c => {
          const box = el('input', { type: 'checkbox', value: c.key }); box.checked = s.efccCourts.includes(c.key);
          return el('label', { class: 'check' }, [box, ` High Court No. ${c.roman}`]);
        }));
        const bizRow = (b) => removable([el('input', { type: 'text', value: b, placeholder: 'e.g. Adoption of written addresses', 'data-f': 'name' })]);
        const business = rowsOf(s.businessTypes || [], bizRow);
        const procRow = (b) => removable([el('input', { type: 'text', value: b, placeholder: 'e.g. Notice of withdrawal of counsel', 'data-f': 'name' })]);
        const procs = rowsOf(s.filedProcesses || [], procRow);
        const dailyLimit = el('input', { type: 'number', min: '0', max: '500', value: String(s.dailyLimit || 0), class: 'narrow', 'aria-label': 'Daily limit' });
        const partyEmails = el('input', { type: 'checkbox' }); partyEmails.checked = s.partyEmails !== false;
        const receiptRequired = el('input', { type: 'checkbox' }); receiptRequired.checked = s.receiptRequired !== false;
        const paymentNote = el('textarea', { rows: 3, maxlength: '1000', placeholder: 'e.g. Pay at the cash office, Gombe State High Court, or into account number ..., account name ..., bank ...' }, s.paymentNote || '');
        const name = (k) => (s.courts.find(c => c.key === k) || { name: 'none yet' }).name;
        const read = (box, fields) => [...box.querySelectorAll('.settings-row')].map(r => Object.assign({ key: r.dataset.key }, ...fields.map(f => ({ [f]: r.querySelector(`[data-f="${f}"]`).value }))));
        panel.append(
          el('p', { class: 'muted' }, 'How new cases are numbered, the filing fees staff choose from, the invoice and receipt, and which courts hear EFCC matters.'),
          el('h3', null, 'Suit numbers'),
          el('div', { class: 'settings-row' }, [el('span', null, 'Prefix'), prefix, el('span', { class: 'muted' }, `Numbers read ${s.prefix}/1/${new Date().getFullYear()}; each letter counts on its own and starts again at 1 each year.`)]),
          el('h3', null, 'Case types and their letter'), el('p', { class: 'muted' }, 'The letter is printed raised after the number (Criminal: GM/45c/2026). Leave it empty for Civil. Types may share a letter (Criminal and EFCC matters both c): they then share one count, so a number is never given twice. Each type goes in the Civil or the Criminal register book of the court.'),
          types, el('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: () => types.appendChild(typeRow({ label: '', suffix: '', book: 'civil' })) }, '+ Add case type'),
          el('h3', null, `Suit numbers this year (${new Date().getFullYear()})`),
          el('p', { class: 'muted' }, 'Where cases were already numbered by hand this year, enter the last number used for each letter: the next case takes the number after it. Set it once, when the system starts; the next year starts again at 1 by itself. It cannot be set below a number the system has already given.'),
          numbering,
          el('h3', null, 'Fee schedule'), el('p', { class: 'muted' }, 'Staff pick fees from this list when filing; the total is worked out for them. Official cases have no fee.'),
          fees, el('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: () => fees.appendChild(feeRow({ item: '' })) }, '+ Add fee'),
          el('h3', null, 'Invoice and receipt'),
          el('label', { class: 'form-field form-field--full' }, [el('span', { class: 'form-field__label' }, 'Payment details printed on the invoice'), paymentNote]),
          el('label', { class: 'check check--plain' }, [receiptRequired, ' The receipt file must be uploaded before a case is registered (untick to make the upload optional; the receipt number is still needed)']),
          el('h3', null, 'Email updates to parties and counsel'),
          el('label', { class: 'check check--plain' }, [partyEmails, ' Email the parties and counsel (where addresses are given at filing) when the invoice is issued, the case is registered, assigned and the file received']),
          el('h3', null, 'Processes filed at the court registries'), el('p', { class: 'muted' }, 'Offered in 📎 File a Process, for processes filed in a case after it is assigned to a court. The originating process (writ of summons and statement of claim, originating summons, petition, charge) is filed here at the Process Registry. Others (typed in) is always there too.'),
          procs, el('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: () => procs.appendChild(procRow('')) }, '+ Add process'),
          el('h3', null, 'Court diary: what a case can come up for'), el('p', { class: 'muted' }, 'Offered when fixing a date; Others (typed in) is always there too.'),
          business, el('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: () => business.appendChild(bizRow('')) }, '+ Add business'),
          el('div', { class: 'settings-row' }, [el('span', null, 'Cases a day in each court'), dailyLimit, el('span', { class: 'muted' }, 'Staff are warned when a day is full. 0: no limit.')]),
          el('h3', null, 'Courts that hear EFCC matters'), efcc,
          el('p', { class: 'muted' }, `Rotation: the last ordinary case was proposed for ${name(s.rotation.ordinaryLast)}; the last EFCC matter for ${name(s.rotation.efccLast)}.`),
          el('div', { class: 'card__actions' }, [el('button', { class: 'btn btn--primary', onclick: async () => {
            try {
              await api.put('/process/settings', {
                prefix: prefix.value, caseTypes: read(types, ['label', 'suffix', 'book']).filter(t => t.label.trim()),
                fees: read(fees, ['item', 'amount']).filter(f => f.item.trim()).map(f => ({ item: f.item, amount: Number(f.amount) })),
                efccCourts: [...efcc.querySelectorAll('input:checked')].map(b => b.value),
                receiptRequired: receiptRequired.checked, partyEmails: partyEmails.checked,
                businessTypes: read(business, ['name']).map(b => b.name.trim()).filter(Boolean), filedProcesses: read(procs, ['name']).map(b => b.name.trim()).filter(Boolean), dailyLimit: Number(dailyLimit.value) || 0, paymentNote: paymentNote.value
              });
              ui.toast('Process Registry settings saved.', 'success');
              renderProcess();
            } catch (e) { ui.toast(e.message, 'error', 7000); }
          } }, 'Save')])
        );
      }

      // The Directorate of Personnel: stations, ranks (with their cadre and
      // the other ways they are written, for the import), cadres, documents.
      // ── CASH FLOW: the overhead received each month (also entered by the Chief Registrar) ──
      async function renderCashflow() {
        ui.clear(panel);
        let r;
        try { r = await api.get('/cashflow/admin/releases'); } catch (e) { panel.appendChild(ui.empty(e.message)); return; }
        const month = el('input', { type: 'month', value: r.thisMonth });
        const amount = el('input', { type: 'number', min: '0', step: '0.01', placeholder: 'Amount received, ₦' });
        const naira = (n) => `₦${Number(n || 0).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        panel.append(
          el('p', { class: 'muted' }, 'The overhead received from the government for each month. The Chief Registrar can also enter it, from the Cash Flow. The Hon. Chief Judge sees it on the cash flow, with the balance brought forward and the payments made. To correct a month, enter it again.'),
          el('div', { class: 'toolbar' }, [ui.field('Month', month), ui.field('Overhead received, ₦', amount),
            el('button', { class: 'btn btn--primary', onclick: async () => {
              try { await api.put('/cashflow/admin/releases', { month: month.value, amount: amount.value }); ui.toast('Saved.', 'success'); renderCashflow(); } catch (e) { ui.toast(e.message, 'error'); }
            } }, 'Save')]),
          r.releases.length ? ui.table([{ label: 'Month', key: 'name' }, { label: 'Overhead received', value: x => naira(x.amount) }, { label: 'Entered by', value: x => x.byName || '' }], r.releases) : ui.empty('Nothing entered yet.')
        );
      }

      async function renderPersonnel() {
        const s = await api.get('/personnel/settings');
        ui.clear(panel);
        const lines = (items) => el('textarea', { rows: String(Math.min(14, Math.max(4, items.length + 1))), class: 'settings-lines' }, items.join('\n'));
        const stations = lines(s.stations), docTypes = lines(s.docTypes);
        // The cadres, in their order on the Seniority List (within a grade level).
        const cadres = el('ol', { class: 'settings-order' });
        const cadreRow = (c) => el('li', { class: 'settings-order__row' }, [
          el('input', { type: 'text', value: c, 'aria-label': 'Cadre', maxlength: '60' }),
          el('button', { class: 'btn btn--small btn--ghost', type: 'button', title: 'Move up', 'aria-label': 'Move up', onclick: (e) => { const li = e.target.closest('li'); if (li.previousElementSibling) li.parentNode.insertBefore(li, li.previousElementSibling); } }, '↑'),
          el('button', { class: 'btn btn--small btn--ghost', type: 'button', title: 'Move down', 'aria-label': 'Move down', onclick: (e) => { const li = e.target.closest('li'); if (li.nextElementSibling) li.parentNode.insertBefore(li.nextElementSibling, li); } }, '↓'),
          el('button', { class: 'btn btn--small btn--ghost', type: 'button', title: 'Remove', 'aria-label': 'Remove', onclick: (e) => e.target.closest('li').remove() }, '✕')]);
        s.cadres.forEach(c => cadres.appendChild(cadreRow(c)));
        const ranks = el('div', { class: 'settings-list' });
        const rankRow = (r) => el('div', { class: 'settings-row' }, [
          el('input', { type: 'text', value: r.name || '', placeholder: 'Rank', 'data-k': 'name' }),
          el('input', { type: 'text', value: r.cadre || '', placeholder: 'Cadre', 'data-k': 'cadre', list: 'cadre-list' }),
          el('input', { type: 'text', value: (r.aliases || []).join(', '), placeholder: 'Also written as (commas between)', 'data-k': 'aliases', class: 'input--wide' }),
          el('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: (e) => e.target.closest('.settings-row').remove() }, '✕')]);
        s.ranks.forEach(r => ranks.appendChild(rankRow(r)));
        const split = (t) => t.value.split('\n').map(x => x.trim()).filter(Boolean);
        panel.append(
          el('h3', null, 'Stations'), el('p', { class: 'muted' }, 'Every place staff are posted to: each High Court, Magistrate Court, Area Court, directorate and unit. One per line.'), stations,
          el('h3', null, 'Ranks'), el('p', { class: 'muted' }, 'Each rank in its cadre. "Also written as" lists the other spellings found on rolls (S.C.O, SCO), so an imported roll is tidied to the one name.'),
          ranks, el('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: () => ranks.appendChild(rankRow({})) }, '+ Add rank'),
          el('datalist', { id: 'cadre-list' }, s.cadres.map(c => el('option', { value: c }))),
          el('h3', null, 'Cadres, in order of seniority'), el('p', { class: 'muted' }, 'Within a grade level, the Seniority List follows this order of cadres (then the earlier date of present appointment, the earlier first appointment, the older officer). Move a cadre with ↑ and ↓.'),
          cadres, el('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: () => { const r = cadreRow(''); cadres.appendChild(r); r.querySelector('input').focus(); } }, '+ Add cadre'),
          el('h3', null, 'Kinds of documents in a staff folder'), el('p', { class: 'muted' }, 'One per line. Keep Others last, for documents typed in.'), docTypes,
          el('div', { class: 'card__actions' }, [el('button', { class: 'btn btn--primary', onclick: async () => {
            try {
              await api.put('/personnel/settings', { stations: split(stations), cadres: [...cadres.querySelectorAll('input')].map(i => i.value.trim()).filter(Boolean), docTypes: split(docTypes),
                ranks: [...ranks.children].map(r => Object.fromEntries([...r.querySelectorAll('input')].map(i => [i.dataset.k, i.value]))).filter(r => r.name.trim()) });
              ui.toast('Personnel settings saved.', 'success');
              renderPersonnel();
            } catch (e) { ui.toast(e.message, 'error', 7000); }
          } }, 'Save')])
        );
        await renderLeaveSettings();
      }

      // Leave: the kinds of leave and days, annual leave by grade level, who
      // approves senior officers, relief officer, public holidays.
      async function renderLeaveSettings() {
        const s = await api.get('/leave/settings');
        const GLS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '12', '13', '14', '15', '16', '17']; // no GL 11
        const glSel = (v) => { const x = el('select', null, GLS.map(g => el('option', { value: g }, `GL ${g}`))); x.value = v; return x; };
        const num = (v) => el('input', { type: 'number', min: '1', max: '90', value: String(v), class: 'narrow' });
        const junior = num(s.annualJunior), senior = num(s.annualSenior), seniorFrom = glSel(s.annualSeniorFromGl), crFrom = glSel(s.seniorFromGl);
        const relief = el('input', { type: 'checkbox' }); relief.checked = !!s.reliefRequired;
        const holidays = el('textarea', { rows: '4', class: 'settings-lines', placeholder: 'One date per line, for example 2026-12-25' }, (s.holidays || []).join('\n'));
        const types = el('div', { class: 'settings-list' });
        const typeRow = (t) => {
          const working = el('input', { type: 'checkbox', 'data-k': 'working' }); working.checked = t.working !== false;
          return el('div', { class: 'settings-row', 'data-key': t.key || '', 'data-sex': t.sex || '' }, [
            el('input', { type: 'text', value: t.name || '', placeholder: 'Kind of leave', 'data-k': 'name' }),
            t.days === 'gl' ? el('span', { class: 'muted', 'data-k': 'gl' }, 'Days by grade level (below)')
              : el('input', { type: 'number', min: '0', max: '400', value: String(t.days || 0), class: 'narrow', 'data-k': 'days', title: 'Days a year; 0 for no fixed number' }),
            el('label', { class: 'check check--plain' }, [working, ' working days']),
            t.days === 'gl' ? el('span') : el('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: (e) => e.target.closest('.settings-row').remove() }, '✕')]);
        };
        s.types.forEach(t => types.appendChild(typeRow(t)));
        panel.append(
          el('h3', null, 'Leave'),
          el('p', { class: 'muted' }, 'These are first figures, to be confirmed by the Directorate of Personnel. Days are a year; 0 means no fixed number (as approved). Working days leave out Saturdays, Sundays and the public holidays below.'),
          types, el('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: () => types.appendChild(typeRow({ name: '', days: 0, working: true })) }, '+ Add kind of leave'),
          el('div', { class: 'settings-row' }, [el('span', null, 'Annual leave:'), junior, el('span', null, 'days below'), seniorFrom, el('span', null, ';'), senior, el('span', null, 'days from that grade level up.')]),
          el('div', { class: 'settings-row' }, [el('span', null, 'Route: through the Staff Officer to the Director Personnel; from'), crFrom, el('span', null, 'up, the Director recommends and the Chief Registrar approves. The Chief Registrar\'s own leave goes to the Hon. Chief Judge.')]),
          el('label', { class: 'check check--plain' }, [relief, ' The relief officer must be named on the application']),
          el('h3', null, 'Public holidays'), holidays,
          el('div', { class: 'card__actions' }, [el('button', { class: 'btn btn--primary', onclick: async () => {
            try {
              await api.put('/leave/settings', {
                types: [...types.children].map(r => ({ key: r.dataset.key, name: r.querySelector('[data-k=name]').value, days: r.querySelector('[data-k=gl]') ? 'gl' : r.querySelector('[data-k=days]').value, working: r.querySelector('[data-k=working]').checked, sex: r.dataset.sex })).filter(t => t.name.trim()),
                annualJunior: junior.value, annualSenior: senior.value, annualSeniorFromGl: seniorFrom.value, seniorFromGl: crFrom.value,
                reliefRequired: relief.checked, holidays: holidays.value.split('\n').map(x => x.trim()).filter(Boolean)
              });
              ui.toast('Leave settings saved.', 'success');
            } catch (e) { ui.toast(e.message, 'error', 7000); }
          } }, 'Save Leave Settings')])
        );
      }

      // ── SAMPLE FORMS: every form filled with a worked example, to print for
      // review. Nothing is saved; the QR code on them leads to no record. ──
      async function renderSamples() {
        ui.clear(panel);
        const S = window.App.samples, out = window.App.output;
        const items = S.list();
        let qr = '';
        try { qr = (await api.get('/admin/samples/qr')).qrDataUrl; } catch (e) { /* printed without the QR image */ }
        const boxes = {};
        const docOf = (x) => out.render(S.record(x, qr), x.unitName, x.def);
        async function printSet(set) {
          if (!set.length) { ui.toast('Tick at least one form.', 'error'); return; }
          try { await api.post('/admin/samples/printed', { forms: set.map(x => x.key) }); } catch (e) { ui.toast(e.message, 'error'); return; }
          const docs = set.map(docOf);
          await out.printMany(set.length > 1 ? [out.sampleCover(set), ...docs] : docs);
        }
        function preview(x) {
          const box = el('div', { class: 'sample-preview' });
          box.innerHTML = docOf(x);
          ui.modal(`Sample ${x.no}: ${x.def.label}`, box, { wide: true, confirmText: '🖨 Print', cancelText: 'Close', onConfirm: async () => { await printSet([x]); return true; } });
        }
        const ticked = () => items.filter(x => boxes[x.key].checked);
        const tickAll = (on, module) => items.forEach(x => { if (!module || x.module === module) boxes[x.key].checked = on; });
        panel.append(
          el('p', { class: 'muted' }, `Every form filled with a worked example (${items.length} forms), to print for the Honourable Judges and the registry to read and suggest corrections. The samples are drawn exactly as the real forms print, with SAMPLE across each page, the sample's number at the top right, and a QR code that leads to no record. Nothing is saved, no form number is used and no email is sent; the audit log notes who printed them. All names, numbers and addresses are fictitious.`),
          el('p', { class: 'muted' }, 'To keep a copy or send it, choose Save as PDF in the print window. When a form is corrected, its sample prints the new version.'),
          el('div', { class: 'samples-actions' }, [
            el('button', { class: 'btn btn--primary', type: 'button', onclick: () => printSet(items) }, `🖨 Print All (${items.length})`),
            el('button', { class: 'btn', type: 'button', onclick: () => printSet(ticked()) }, '🖨 Print Ticked'),
            el('button', { class: 'btn btn--ghost', type: 'button', onclick: () => tickAll(true) }, 'Tick all'),
            el('button', { class: 'btn btn--ghost', type: 'button', onclick: () => tickAll(false) }, 'Untick all')
          ])
        );
        S.MODULES.forEach(m => {
          const mine = items.filter(x => x.module === m);
          if (!mine.length) return;
          panel.append(
            el('div', { class: 'case-docs__head' }, [el('h3', null, `${m} (${mine.length})`),
              el('div', { class: 'samples-actions' }, [
                el('button', { class: 'btn btn--small', type: 'button', onclick: () => printSet(mine) }, `🖨 Print ${m}`),
                el('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: () => tickAll(true, m) }, 'Tick these')])]),
            ui.table([
              { label: '', node: x => { boxes[x.key] = boxes[x.key] || el('input', { type: 'checkbox', 'aria-label': `Tick ${x.def.label}` }); return boxes[x.key]; } },
              { label: 'Sample', value: x => String(x.no) },
              { label: 'Form', value: x => x.def.label }
            ], mine, [
              { label: 'Preview', onClick: x => preview(x) },
              { label: '🖨 Print', onClick: x => printSet([x]) }
            ])
          );
        });
      }

      // ── PUBLIC HOLIDAYS: marked in the Court Diary, with a warning when a date is fixed on one ──
      async function renderHolidays() {
        const s = await api.get('/holidays/settings');
        ui.clear(panel);
        const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
        const pad = (n) => String(n).padStart(2, '0');
        // Every year: day and month, and the name.
        const fixed = el('div', { class: 'settings-list' });
        const fixedRow = (x) => {
          const [mm, dd] = (x.md || '01-01').split('-').map(Number);
          const month = el('select', { 'aria-label': 'Month', 'data-k': 'month' }, MONTHS.map((m, i) => el('option', { value: pad(i + 1) }, m)));
          month.value = pad(mm || 1);
          const dayN = el('input', { type: 'number', min: '1', max: '31', value: String(dd || 1), 'aria-label': 'Day', 'data-k': 'day', class: 'input--narrow' });
          return el('div', { class: 'settings-row' }, [dayN, month,
            el('input', { type: 'text', value: x.name || '', placeholder: 'Name, e.g. Christmas Day', 'data-k': 'name', class: 'input--wide' }),
            el('button', { class: 'btn btn--small btn--ghost', type: 'button', title: 'Remove', onclick: (e) => e.target.closest('.settings-row').remove() }, '✕')]);
        };
        s.fixed.forEach(x => fixed.appendChild(fixedRow(x)));
        const easter = el('input', { type: 'checkbox' }); easter.checked = s.easter;
        // On a given date, as declared.
        const declared = el('div', { class: 'settings-list' });
        const declaredRow = (x) => el('div', { class: 'settings-row' }, [
          el('input', { type: 'date', value: x.date || '', 'aria-label': 'Date', 'data-k': 'date' }),
          el('input', { type: 'text', value: x.name || '', placeholder: 'Name, e.g. Eid-el-Fitr', 'data-k': 'name', class: 'input--wide' }),
          el('button', { class: 'btn btn--small btn--ghost', type: 'button', title: 'Remove', onclick: (e) => e.target.closest('.settings-row').remove() }, '✕')]);
        const thisYear = new Date().getFullYear();
        s.declared.filter(x => Number(x.date.slice(0, 4)) >= thisYear - 1).forEach(x => declared.appendChild(declaredRow(x)));
        const older = s.declared.filter(x => Number(x.date.slice(0, 4)) < thisYear - 1);
        // The year's holidays, as the diary will show them.
        const year = el('select', { 'aria-label': 'Year' }, [thisYear - 1, thisYear, thisYear + 1, thisYear + 2].map(y => el('option', { value: String(y) }, String(y))));
        year.value = String(thisYear);
        const yearBox = el('div');
        const showYear = async () => {
          try {
            const r = await api.get(`/holidays?from=${year.value}-01-01&to=${year.value}-12-31`);
            yearBox.replaceChildren(r.holidays.length ? ui.table([
              { label: 'Date', value: h => new Date(h.date + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) },
              { label: 'Holiday', value: h => h.name }], r.holidays) : ui.empty('No holiday in this year.'));
          } catch (e) { yearBox.replaceChildren(ui.empty(e.message)); }
        };
        year.addEventListener('change', showYear);
        panel.append(
          el('p', { class: 'muted' }, 'Public holidays are marked in every court\'s diary (day, week and month, the cause list and the printed diary), and fixing a case on one gives a warning, which the registry can pass. Check the list each year, and add the holidays declared by the government as they are announced.'),
          el('h3', null, 'Every year, on the same day'), fixed,
          el('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: () => fixed.appendChild(fixedRow({ md: '01-01', name: '' })) }, '+ Add a yearly holiday'),
          el('h3', null, 'Easter'),
          el('label', { class: 'check check--plain' }, [easter, ' Good Friday and Easter Monday, worked out for each year']),
          el('h3', null, 'Declared holidays, on a given date'),
          el('p', { class: 'muted' }, 'Eid-el-Fitr, Eid-el-Kabir and Eid-el-Maulud, which follow the moon; a Monday given for a holiday that falls on a weekend; any other day declared a holiday. Enter each when it is announced.'),
          declared,
          el('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: () => { const r = declaredRow({}); declared.appendChild(r); r.querySelector('input').focus(); } }, '+ Add a declared holiday'),
          el('div', { class: 'card__actions' }, [el('button', { class: 'btn btn--primary', onclick: async () => {
            try {
              const val = (row, k) => row.querySelector(`[data-k="${k}"]`).value.trim();
              await api.put('/holidays/settings', {
                fixed: [...fixed.children].map(r => ({ md: `${val(r, 'month')}-${pad(Number(val(r, 'day')) || 0)}`, name: val(r, 'name') })).filter(x => x.name),
                easter: easter.checked,
                declared: [...older, ...[...declared.children].map(r => ({ date: val(r, 'date'), name: val(r, 'name') })).filter(x => x.date || x.name)]
              });
              ui.toast('Public holidays saved.', 'success');
              renderHolidays();
            } catch (e) { ui.toast(e.message, 'error', 7000); }
          } }, 'Save')]),
          el('h3', null, 'The year\'s holidays'), el('div', { class: 'toolbar' }, [ui.field('Year', year)]), yearBox
        );
        showYear();
      }

      const tabDefs = [
        ['Users', renderUsers], ['Units', renderUnits], ['Form Access', renderFormAccess],
        ['Signing Rules', renderSigning], ['Process Registry', renderProcess], ['Personnel', renderPersonnel], ['Public Holidays', renderHolidays], ['Cash Flow', renderCashflow], ['Sample Forms', renderSamples], ['Audit Log', renderAudit]
      ];
      // Ten pages in five groups, so the bar stays on one line: the group
      // across the top, its pages beneath when it has more than one.
      const groups = [
        ['People', ['Users', 'Personnel']],
        ['Courts', ['Units', 'Public Holidays', 'Process Registry']],
        ['Forms', ['Form Access', 'Signing Rules', 'Sample Forms']],
        ['Cash Flow', ['Cash Flow']],
        ['Audit Log', ['Audit Log']]
      ];
      const fnOf = (name) => tabDefs.find(([n]) => n === name)[1];
      const subBar = el('div', { class: 'subtabs', role: 'tablist' });
      tabsBar.after(subBar);
      const openPage = (name) => {
        const g = groups.find(([, pages]) => pages.includes(name));
        tabsBar.querySelectorAll('.tab').forEach(t => t.classList.toggle('is-active', t.dataset.group === g[0]));
        ui.clear(subBar);
        subBar.hidden = g[1].length < 2;
        g[1].forEach(page => subBar.appendChild(el('button', { class: 'subtab' + (page === name ? ' is-active' : ''), role: 'tab', onclick: () => openPage(page) }, page)));
        return fnOf(name)().catch(e => ui.toast(e.message, 'error'));
      };
      groups.forEach(([gname, pages]) => {
        tabsBar.appendChild(el('button', { class: 'tab', role: 'tab', 'data-group': gname, onclick: () => openPage(pages[0]) }, gname));
      });
      // Home's figures open a given page (Users, Units).
      await openPage(tabDefs.some(([n]) => n === ctx.tab) ? ctx.tab : 'Users');
    }
  };
})();
