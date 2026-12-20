/*
 * modules/documents.js — the documents behind the Home figures: Drafts,
 * Awaiting Signature, Returned, Signed (and Revoked), across every unit the
 * person works in (every unit for an administrator), with the unit, a
 * search, and Open on each.
 */
(function () {
  window.App = window.App || {};
  window.App.modules = window.App.modules || {};

  const TABS = [['draft', 'Drafts'], ['pending', 'Awaiting Signature'], ['returned', 'Returned'], ['final', 'Signed'], ['revoked', 'Revoked']];
  const LIMIT = 500;

  window.App.modules.documents = {
    async render(container, ctx) {
      const { ui, api, router, workflow: wf, permissions } = ctx;
      const el = ui.el;
      let status = TABS.some(([k]) => k === ctx.status) ? ctx.status : 'pending';
      const units = await router.units();

      container.appendChild(el('div', { class: 'page-head' }, [
        el('h1', null, '📄 Documents'),
        el('p', { class: 'muted' }, permissions.isAdmin() ? 'Every unit\'s forms, by where they stand.' : 'The forms of your units, by where they stand.')
      ]));
      const tabsBar = el('div', { class: 'tabs', role: 'tablist' });
      const unitPick = el('select', { class: 'sort-select', 'aria-label': 'Unit' }, [el('option', { value: '' }, 'All units'),
        ...units.filter(u => u.type !== 'process').map(u => el('option', { value: u.key }, u.name))]);
      const search = el('input', { type: 'search', class: 'search-input', placeholder: '🔍  Search the form, reference, party or name' });
      const count = el('span', { class: 'muted' });
      const list = el('div');
      container.append(tabsBar, el('div', { class: 'toolbar' }, [unitPick, search, count]), list);

      TABS.forEach(([key, label]) => {
        const b = el('button', { class: 'tab' + (key === status ? ' is-active' : ''), role: 'tab', onclick: () => {
          status = key;
          tabsBar.querySelectorAll('.tab').forEach(t => t.classList.remove('is-active'));
          b.classList.add('is-active');
          load();
        } }, label);
        tabsBar.appendChild(b);
      });

      let timer = null;
      search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(load, 300); });
      unitPick.addEventListener('change', load);

      async function load() {
        ui.clear(list);
        list.appendChild(el('p', { class: 'muted' }, 'Loading…'));
        let records;
        try {
          records = (await api.get('/records' + api.qs({ status, unitKey: unitPick.value || undefined, q: search.value.trim() || undefined, limit: LIMIT }))).records;
        } catch (e) { ui.clear(list); list.appendChild(ui.empty(e.offline ? 'The documents need the internet.' : e.message)); return; }
        ui.clear(list);
        count.textContent = records.length >= LIMIT ? `The latest ${LIMIT} shown; search or choose a unit to find others.` : `${records.length} document${records.length === 1 ? '' : 's'}`;
        if (!records.length) {
          list.appendChild(ui.empty(search.value.trim() || unitPick.value ? 'No documents match your search.' : {
            draft: 'No drafts.', pending: 'Nothing is awaiting signature.', returned: 'No forms have been returned.', final: 'No signed documents yet.', revoked: 'No revoked documents.'
          }[status]));
          return;
        }
        const time = (r) => r[{ final: 'finalizedAt', pending: 'submittedAt', returned: 'returnedAt', revoked: 'revokedAt' }[status]] || r.updatedAt || r.createdAt;
        list.appendChild(ui.table([
          { label: 'Form', value: r => r.formLabel },
          { label: 'Unit', value: r => router.unitName(r.unitKey) },
          { label: 'Reference', value: r => r.ref || '' },
          { label: 'Party / Title', value: r => r.summary || '' },
          { label: 'By', value: r => r.submittedByName || r.createdByName || '' },
          { label: { draft: 'Started', pending: 'Submitted', returned: 'Returned', final: 'Signed', revoked: 'Revoked' }[status], value: r => ui.fmtDate(time(r)) },
          { label: 'Status', node: r => ui.statusBadge(r.status) }
        ], records, [{ label: 'Open', onClick: r => wf.openDocument(r.id) }]));
      }

      // Keep the list current after a document is signed, returned or edited.
      const stop = wf.onChange(() => (document.body.contains(container) ? load() : stop()));
      load();
    }
  };
})();
