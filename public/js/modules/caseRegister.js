/*
 * modules/caseRegister.js — a court's register books, kept as on paper:
 * Civil, Criminal, Motions and Fundamental Human Rights books, each numbered
 * from 1 (S/No) in order of assignment, with the name of the case, suit
 * number, date of filing, date of assignment, type of case, date
 * received, date of disposal and remarks. File received when the file
 * arrives; the remark when the case is disposed of; earlier cases added
 * by hand. Which book a case goes in is set per case type (Settings,
 * Process Registry). A case reassigned to another court stays in the
 * book, marked in its remarks, with nothing more to do. Only the Hon.
 * Chief Judge reassigns a case.
 */
(function () {
  window.App = window.App || {};
  window.App.modules = window.App.modules || {};
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const DEFAULT_BOOKS = [['civil', 'Civil Register'], ['criminal', 'Criminal Register']];

  // From the menu, for someone in more than one court: which court's register.
  async function chooseCourt(container, ctx) {
    const { ui, api, router } = ctx;
    const el = ui.el;
    const courts = (await router.units()).filter(u => u.type === 'registry');
    let fresh = [];
    try { fresh = (await api.get('/process/new-cases')).cases; } catch (e) { /* offline */ }
    container.append(
      el('div', { class: 'page-head' }, [el('h1', null, 'Case Register'), el('p', { class: 'muted' }, 'Choose the court whose register books to open.')]),
      el('div', { class: 'court-tiles' }, courts.map(u => {
        const n = fresh.filter(c => c.assigned && c.assigned.key === u.key).length;
        return el('button', { class: 'court-tile' + (n ? ' court-tile--today' : ''), type: 'button', onclick: () => router.loadModule('caseRegister', { unit: u }) }, [
          el('span', { class: 'court-tile__name' }, u.name),
          el('span', { class: 'court-tile__counts' }, n ? el('strong', null, `${n} new case${n > 1 ? 's' : ''} assigned`) : 'Open the register books')
        ]);
      }))
    );
  }

  window.App.modules.caseRegister = {
    async render(container, ctx) {
      const { ui, api, router, unit, permissions } = ctx;
      const el = ui.el;
      if (!unit) return chooseCourt(container, ctx);
      const P = window.App.processUi;
      const canWork = permissions.can('edit') || permissions.can('create');
      const settings = await api.get('/process/settings');
      // The court's register books: Civil, Criminal, Motions and Fundamental Human Rights.
      const BOOKS = settings.books ? settings.books.map(b => [b.key, b.label]) : DEFAULT_BOOKS;
      const bookOf = (c) => (settings.caseTypes.find(t => t.key === c.caseType) || { book: 'civil' }).book;
      let book = 'civil';

      container.appendChild(el('div', { class: 'page-head' }, [
        el('h1', null, `Case Register · ${unit.name}`),
        el('p', { class: 'muted' }, 'The register books of this court: Civil, Criminal, Motions and Fundamental Human Rights. New cases assigned by the Hon. Chief Judge appear by themselves.')
      ]));
      const tabsBar = el('div', { class: 'tabs', role: 'tablist' });
      const search = el('input', { type: 'search', class: 'search-input', placeholder: '🔍  Search name of case, suit number, type of case' });
      const list = el('div');
      let data = { cases: [], remarks: [] };
      container.append(
        el('div', { class: 'toolbar' }, [
          el('button', { class: 'btn btn--ghost', onclick: () => router.loadUnit(unit) }, '← Back to forms'),
          canWork ? el('button', { class: 'btn btn--primary', onclick: addEarlier }, '+ Add Earlier Case') : null,
          canWork ? el('button', { class: 'btn btn--ghost', onclick: importRegister }, '⬆ Import Register') : null,
          el('button', { class: 'btn btn--ghost', onclick: () => router.loadModule('fees', { unitKey: unit.key }) }, '💰 Fees List'),
          el('button', { class: 'btn btn--ghost', onclick: () => printRegister() }, '🖨 Print Register')
        ]),
        tabsBar,
        el('div', { class: 'filter-bar' }, [search]),
        list
      );
      BOOKS.forEach(([key, name], i) => {
        const btn = el('button', { class: 'tab' + (i === 0 ? ' is-active' : ''), role: 'tab', onclick: () => {
          tabsBar.querySelectorAll('.tab').forEach(t => t.classList.remove('is-active'));
          btn.classList.add('is-active');
          book = key;
          show();
        } }, name);
        tabsBar.appendChild(btn);
      });
      search.addEventListener('input', show);

      async function load() {
        try { data = await api.get(`/process/register?unitKey=${encodeURIComponent(unit.key)}`); }
        catch (e) { list.replaceChildren(ui.empty(e.offline ? 'The register needs the internet.' : e.message)); return; }
        show();
      }
      // The book's entries in order of assignment, numbered from 1 as on paper.
      function entries() {
        const time = (c) => new Date((c.reassignedAway && c.reassignedAway.assignedAt) || c.assignedAt || c.filedOn || (c.earlier && c.receivedAt) || c.createdAt || 0).getTime();
        return data.cases.filter(c => bookOf(c) === book).sort((a, b) => time(a) - time(b) || String(a.suitNumber).localeCompare(String(b.suitNumber), undefined, { numeric: true }))
          .map((c, i) => ({ ...c, sn: i + 1 }));
      }
      function shown() {
        const t = search.value.trim().toLowerCase();
        return entries().filter(c => !t || [c.suitNumber, c.firstParty, c.secondParty, c.nature].join(' ').toLowerCase().includes(t));
      }
      function show() {
        const rows = shown();
        const bookName = BOOKS.find(b => b[0] === book)[1];
        if (!rows.length) { list.replaceChildren(ui.empty(entries().length ? 'No case matches.' : `No case in the ${bookName} yet.`)); return; }
        // As in the book: the action sits in its own column (File received under
        // Date received, Record Remark under Remarks), so there is no Actions column.
        const btn = (label, cls, fn) => el('button', { class: 'btn btn--small ' + cls, type: 'button', onclick: fn }, label);
        // File received only once the Process Registry has dispatched the file.
        const received = (c) => {
          if (c.reassignedAway) return P.day(c.reassignedAway.receivedAt);
          if (c.receivedAt) return P.day(c.receivedAt);
          const note = el('span', { class: 'reg-pending' }, c.status === 'dispatched' ? `Dispatched ${P.day(c.dispatchedAt)}` : 'File still at the Process Registry');
          if (!canWork || !['assigned', 'dispatched'].includes(c.status)) return note;
          const b = btn('File received', 'btn--ok', async () => {
            try { await api.post(`/process/cases/${c.id}/received`); ui.toast(`File ${c.suitNumber} received.`, 'success'); load(); router.refreshBadges(); } catch (e) { ui.toast(e.message, 'error'); return; }
            if (window.App.diaryUi && confirm(`File ${c.suitNumber} received. Fix its first date in the Court Diary now?`)) window.App.diaryUi.fix(ctx, unit, { caseId: c.id });
          });
          if (c.status !== 'dispatched') { b.disabled = true; b.title = 'Waiting for the Process Registry to dispatch the file'; }
          return el('div', { class: 'reg-remark' }, [b, note]);
        };
        // A disposed case is locked: its remark only, with Undo for the person
        // who recorded it (the same day) and Reopen for an administrator.
        const remarks = (c) => c.reassignedAway ? el('span', null, remarkText(c)) : el('div', { class: 'reg-remark' }, [
          c.disposal ? el('span', null, [c.disposal.remark, ' ', el('span', { class: 'reg-lock', title: 'Disposed of: the case is locked' }, '🔒')]) : null,
          !c.disposal && c.reassignedFrom ? el('span', { class: 'muted' }, `Reassigned from High Court No. ${c.reassignedFrom.roman}`) : null,
          canWork && fileHere(c) ? btn('Record Remark', 'btn--ghost', () => remark(c)) : null,
          c.disposal && c.canUndo ? btn('Undo', 'btn--ghost', () => undo(c)) : null,
          c.disposal && isAdmin ? btn('Reopen', 'btn--ghost', () => reopen(c)) : null
        ]);
        const COLS = [
          ['S/No', 'c-sn', c => String(c.sn)], ['Name of case', 'c-name', c => P.parties(c)], ['Suit number', 'c-suit', c => P.caseNo(ui, c.suitNumber)],
          ['Date of filing', 'c-date', c => P.day(c.filedOn)], ['Date of assignment', 'c-date', c => P.day(assignedOn(c))], ['Type of case', 'c-type', c => c.nature || ''],
          ['Date received', 'c-date', received], ['Date of disposal', 'c-date', c => c.disposal ? P.day(c.disposal.date) : ''],
          ['View', 'c-view', c => btn('View', 'btn--ghost', () => view(c))], ['Remarks', 'c-remark', remarks]
        ];
        list.replaceChildren(el('div', { class: 'table-scroll' }, [el('table', { class: 'data-table register-table' }, [
          el('thead', null, el('tr', null, COLS.map(([label, cls]) => el('th', { class: cls }, label)))),
          el('tbody', null, rows.map(c => el('tr', c.reassignedAway ? { class: 'row--away' } : null, COLS.map(([label, cls, value]) => {
            const v = value(c);
            return el('td', { class: cls, 'data-label': label }, typeof v === 'string' ? v : [v]);
          }))))
        ])]));
      }

      // A case is worked on here only while pending before this court: from
      // the receipt of its file until it is disposed of (then it is locked).
      const fileHere = (c) => !c.reassignedAway && c.status === 'received';
      const isAdmin = window.App.permissions.isAdmin();

      // A case reassigned away: its first assignment here, and the remark.
      const assignedOn = (c) => c.reassignedAway ? c.reassignedAway.assignedAt : c.assignedAt;
      const remarkText = (c) => c.reassignedAway ? `Reassigned to ${c.reassignedAway.to} on ${P.day(c.reassignedAway.at)} (${c.reassignedAway.reason})` : c.disposal ? c.disposal.remark : '';

      // The whole case: its filing, assignment, dispatch, receipt and remark.
      async function view(c) {
        let full;
        try { full = (await api.get(`/process/cases/${c.id}`)).case; } catch (e) { ui.toast(e.message, 'error'); return; }
        let dialog;
        const close = el('button', { class: 'btn btn--ghost', onclick: () => dialog.close() }, '✕  Close');
        if (c.reassignedAway) full.reassignedAway = c.reassignedAway;
        const here = fileHere(full);
        const reopened = (full.reopenLog || []).length ? el('div', { class: 'doc-status__note' }, [el('strong', null, 'Disposal history: '),
          ...full.reopenLog.map(l => el('div', null, `${l.remark} (${P.day(l.date)}, by ${l.disposedBy}): ${l.kind === 'undone' ? 'undone the same day' : 'reopened'} by ${l.byName}, ${P.day(l.at)}${l.kind === 'reopened' ? `. Reason: ${l.reason}` : ''}`))]) : null;
        const waiting = c.reassignedAway ? null
          : full.status === 'disposed' ? el('div', { class: 'doc-status__note doc-status__note--bad' }, [el('strong', null, `Disposed of: ${full.disposal ? full.disposal.remark : ''}${full.disposal ? `, ${P.day(full.disposal.date)}` : ''}. `),
            'The case is locked: it can be viewed and appears in reports, but nothing more can be done on it. ',
            c.canUndo ? 'You recorded the remark today, so you can still Undo it in the register. ' : '',
            isAdmin ? 'As an administrator you can Reopen it from the register, giving the reason.' : 'If the remark was entered in error, ask an administrator to reopen it.'])
          : !here ? el('div', { class: 'doc-status__note doc-status__note--warn' }, [el('strong', null, 'File not yet received in this court. '),
            full.status === 'dispatched' ? 'Mark it received in the Case Register (File received) to work on the case: remarks, processes, parties, documents and court dates.'
              : 'The file is still at the Process Registry. Once it is dispatched and marked received here, the case can be worked on.']) : null;
        const formBtn = canWork && here ? el('button', { class: 'btn btn--ghost', onclick: () => { dialog.close(); ctx.workflow.fillFromCase({ caseId: full.id, unitKey: unit.key }); } }, '📝 Fill a Form') : null;
        const fixBtn = canWork && here && window.App.diaryUi ? el('button', { class: 'btn btn--primary', onclick: async () => { dialog.close(); await window.App.diaryUi.fix(ctx, unit, { caseId: full.id }); } }, '📅 Fix a Date') : null;
        const dates = el('div', { class: 'case-docs' });
        api.get(`/diary?unitKey=${encodeURIComponent(unit.key)}&caseId=${full.id}`).then(r => {
          const D = window.App.diaryUi;
          dates.replaceChildren(el('h3', null, `Court dates (${r.entries.length})`), r.entries.length ? ui.table([
            { label: 'Date', value: e => D.longDay(e.date) + (e.time ? `, ${e.time}` : '') },
            { label: 'Coming up for', value: e => e.business },
            { label: 'Outcome', value: e => e.status === 'done' ? e.outcome.text : 'To come' }
          ], r.entries) : el('p', { class: 'muted' }, 'No date in the Court Diary yet.'));
        }).catch(() => dates.remove());
        ui.modal(`Case ${full.suitNumber}`, el('div', null, [el('div', { class: 'doc-preview__actions' }, [close, formBtn, fixBtn]), waiting, reopened, P.details(ui, full, settings), dates, partiesPanel(full, () => { dialog.close(); view(c); load(); }), P.processesPanel(ctx, full, settings, unit), P.documentsPanel(ui, api, full.id)]),
          { noFooter: true, wide: true, onOpen: (o) => { dialog = o; } });
      }

      // Parties and counsel, changed on the order of the court: join a party,
      // strike one out, substitute counsel. Each change is kept, dated.
      const SIDE = { first: 'First party', second: 'Second party', third: 'Third party' };
      const COUNSEL = { first: 'counsel', second: 'counselSecond', third: 'counselThird' };
      const EMAILS = { first: 'firstParty', second: 'secondParty', third: 'thirdParty' };
      const COUNSEL_EMAILS = { first: 'counsel', second: 'counselSecond', third: 'counselThird' };
      const PARTY = { first: 'firstParty', second: 'secondParty', third: 'thirdParty' };
      const sideLines = (c, side) => String(c[PARTY[side]] || '').split(/\n+/).map(x => x.trim()).filter(Boolean);
      const STRUCK = ' (struck out)';
      // Every party still in the case, with its side, for choosing one.
      const liveParties = (c) => Object.keys(SIDE).flatMap(side => sideLines(c, side).filter(l => !l.endsWith(STRUCK)).map(name => ({ side, name })));
      // A party's counsel: its own, where substituted; else the side's counsel.
      function counselOf(c, side, party) {
        const o = (c.partyCounsel || []).find(x => x.side === side && x.party === party);
        return o ? { name: o.name, emails: o.emails, own: true } : { name: c[COUNSEL[side]] || '', emails: c.emails[COUNSEL_EMAILS[side]] || [], own: false };
      }
      const partySelect = (c) => el('select', null, liveParties(c).map(p => el('option', { value: `${p.side}|${p.name}` }, `${p.name} (${SIDE[p.side].toLowerCase()})`)));
      function partiesPanel(c, changed) {
        const open = canWork && !c.reassignedAway && c.status === 'received';
        const btn = (label, fn) => el('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: fn }, label);
        const KIND = { join: 'Joined', strike: 'Struck out', counsel: 'Counsel substituted' };
        const rows = Object.keys(SIDE).flatMap(side => sideLines(c, side).map(name => ({ side, name, struck: name.endsWith(STRUCK) })));
        return el('div', { class: 'case-docs' }, [
          el('div', { class: 'case-docs__head' }, [el('h3', null, 'Parties and Counsel'), open ? el('div', { class: 'reassign-tool' }, [
            btn('+ Join a Party', () => changeDialog('join', c, changed)), btn('Strike Out a Party', () => changeDialog('strike', c, changed)), btn('Substitute Counsel', () => changeDialog('counsel', c, changed))
          ]) : null]),
          ui.table([
            { label: 'Party', value: r => r.name },
            { label: 'Side', value: r => SIDE[r.side] },
            { label: 'Counsel', value: r => r.struck ? '' : counselOf(c, r.side, r.name).name }
          ], rows),
          c.partyLog.length ? ui.table([
            { label: 'Order of', value: l => P.day(l.orderDate) },
            { label: 'Change', value: l => `${KIND[l.kind]}: ${l.name}${l.kind === 'counsel' && l.party ? ` for ${l.party}` : ''}${l.previous ? ` in place of ${l.previous}` : ''} (${SIDE[l.side].toLowerCase()})${l.kind === 'strike' && !l.keepInTitle ? ', removed from the title' : ''}` },
            { label: 'Note', value: l => [l.note, l.stoppedEmails.length ? `Email updates stopped: ${l.stoppedEmails.join(', ')}` : ''].filter(Boolean).join('. ') },
            { label: 'Recorded by', value: l => `${l.byName}, ${P.day(l.at)}` }
          ], [...c.partyLog].reverse()) : el('p', { class: 'muted' }, 'No change since filing. Joinder, striking out and change of counsel ordered by the court are recorded here.')
        ]);
      }
      function changeDialog(kind, c, changed) {
        const side = el('select', null, Object.entries(SIDE).map(([k, v]) => el('option', { value: k }, v)));
        const date = el('input', { type: 'date', value: new Date().toISOString().slice(0, 10) });
        const name = el('input', { type: 'text', maxlength: '200' }), address = el('input', { type: 'text', maxlength: '300' }), email = el('input', { type: 'text', placeholder: 'Optional; several separated by commas' });
        const note = el('input', { type: 'text', maxlength: '500', placeholder: kind === 'strike' ? 'Optional: the reason, as in the order' : 'Optional: for example, motion for joinder granted' });
        const who = partySelect(c), keep = el('select', null, [el('option', { value: '1' }, 'Stays in the title, marked "(struck out)"'), el('option', { value: '0' }, 'Leaves the title (kept in the history)')]);
        const stopBox = el('div', { class: 'settings-list' });
        const stopCounsel = el('input', { type: 'checkbox' }); stopCounsel.checked = true;
        const stopCounselRow = el('label', { class: 'check check--plain' }, [stopCounsel, el('span')]);
        const current = el('p', { class: 'muted' });
        const picked = () => { const [sd, ...rest] = who.value.split('|'); return { side: sd, name: rest.join('|') }; };
        function sync() {
          if (kind === 'strike') syncStop();
          if (kind === 'counsel') {
            const p = picked(), old = counselOf(c, p.side, p.name);
            current.textContent = old.name ? `Present counsel for ${p.name}: ${old.name}.` : `No counsel recorded for ${p.name}.`;
            // Still counsel for another party: their updates continue whatever is ticked.
            const others = liveParties(c).filter(x => !(x.side === p.side && x.name === p.name) && old.name && counselOf(c, x.side, x.name).name === old.name).map(x => x.name);
            stopCounselRow.hidden = !old.emails.length;
            stopCounsel.disabled = !!others.length; if (others.length) stopCounsel.checked = false; else stopCounsel.checked = true;
            stopCounselRow.lastChild.textContent = others.length ? ` ${old.name} still acts for ${others.join(', ')}, so their email updates continue (${old.emails.join(', ')}).`
              : ` Stop email updates to the former counsel${old.name ? ` (${old.name})` : ''}: ${old.emails.join(', ')}`;
          }
        }
        // The side's addresses, ticked where they are known to be this party's:
        // a party joined, by its own; a party from the filing, by the side's
        // filing addresses when it was the only party filed on that side.
        function syncStop() {
          const p = picked();
          const joins = c.partyLog.filter(l => l.kind === 'join' && l.side === p.side);
          const joinedNames = joins.map(l => l.name), joinedMails = joins.flatMap(l => l.emails);
          const ownCounsel = ((c.partyCounsel || []).find(x => x.side === p.side && x.party === p.name) || { emails: [] }).emails;
          const all = [...new Set([...(c.emails[EMAILS[p.side]] || []), ...ownCounsel])];
          const filed = sideLines(c, p.side).map(l => l.replace(/ \(struck out\)$/, '')).filter(l => !joinedNames.includes(l));
          const mine = [...ownCounsel, ...(joinedNames.includes(p.name) ? joins.filter(l => l.name === p.name).flatMap(l => l.emails)
            : filed.length === 1 ? (c.emails[EMAILS[p.side]] || []).filter(m => !joinedMails.includes(m)) : [])];
          stopBox.replaceChildren(...(all.length ? [el('span', { class: 'muted' }, 'Stop email updates to (the filing does not say whose each address is; tick this party\'s):'), ...all.map(m => {
            const b = el('input', { type: 'checkbox', value: m }); b.checked = mine.includes(m);
            return el('label', { class: 'check check--plain' }, [b, ' ' + m]);
          })] : [el('span', { class: 'muted' }, 'No email address for this party.')]));
        }
        side.addEventListener('change', sync); who.addEventListener('change', sync);
        const titles = { join: 'Join a Party', strike: 'Strike Out a Party', counsel: 'Substitute Counsel' };
        const fields = kind === 'join' ? [ui.field('Joined as', side), ui.field('Name of the party *', name), ui.field('Address', address), ui.field('Email for updates', email), ui.field('Date of the order', date), ui.field('Note', note)]
          : kind === 'strike' ? [ui.field('Party struck out', who), ui.field('In the case title', keep), ui.field('Date of the order', date), ui.field('Reason', note), stopBox]
          : [ui.field('Counsel for the party', who), current, ui.field('Name of the new counsel *', name), ui.field('Address', address), ui.field('Email for updates', email), ui.field('Date', date), ui.field('Note', note), stopCounselRow];
        sync();
        ui.modal(`${titles[kind]} · ${c.suitNumber}`, el('div', null, [
          el('p', { class: 'muted' }, 'Record the change as ordered by the court. Attach the order under Documents if you have it. The original filing is not changed.'), ...fields]), {
          confirmText: 'Record',
          onConfirm: async () => {
            const p = kind === 'join' ? { side: side.value, name: name.value } : picked();
            const body = { side: p.side, party: p.name, orderDate: date.value, date: date.value, name: kind === 'strike' ? p.name : name.value, address: address.value, email: email.value, note: note.value, reason: note.value,
              keepInTitle: keep.value === '1', stopEmails: kind === 'strike' ? [...stopBox.querySelectorAll('input:checked')].map(b => b.value) : (stopCounselRow.hidden ? true : stopCounsel.checked) };
            const r = await api.post(`/process/cases/${c.id}/parties/${kind}`, body);
            ui.toast(`Recorded: ${r.change}.`, 'success', 6000);
            changed(); return true;
          }
        });
      }

      function remark(c) {
        const pick = el('select', null, [...data.remarks, 'Other'].map(r => el('option', { value: r }, r === 'Other' ? 'Other (type it)' : r)));
        const other = el('input', { type: 'text', placeholder: 'Type the remark' });
        const date = el('input', { type: 'date', value: new Date().toISOString().slice(0, 10), max: new Date().toISOString().slice(0, 10) });
        const otherRow = ui.field('Other remark', other);
        const sync = () => { otherRow.hidden = pick.value !== 'Other'; };
        pick.addEventListener('change', sync); sync();
        ui.modal(`Disposal · ${c.suitNumber}`, el('div', null, [
          el('div', { class: 'notice notice--warn' }, 'Recording the remark disposes of the case and locks it: no more remarks, processes, parties, documents or court dates. Its dates still fixed in the Court Diary are taken out. If it is entered in error, you can Undo it today; after today only an administrator can reopen the case.'),
          ui.field('Remarks', pick), otherRow, ui.field('Date of disposal', date)]), {
          confirmText: 'Dispose of the Case', confirmClass: 'btn--danger',
          onConfirm: async () => {
            const r = await api.post(`/process/cases/${c.id}/disposal`, { remark: pick.value, other: other.value, date: date.value });
            ui.toast(`${c.suitNumber} disposed of and locked.${r.datesRemoved ? ` ${r.datesRemoved} court date(s) taken out of the diary.` : ''}`, 'success', 6000); load(); return true;
          }
        });
      }

      // A remark entered in error, undone the same day by the person who recorded it.
      async function undo(c) {
        if (!confirm(`Undo the remark "${c.disposal.remark}" on ${c.suitNumber}? The case becomes pending again. Court dates taken out when it was disposed of, and still to come, return to the diary.`)) return;
        try {
          const r = await api.post(`/process/cases/${c.id}/disposal/undo`);
          ui.toast(`${c.suitNumber} is pending again.${r.datesReturned ? ` ${r.datesReturned} court date(s) back in the diary.` : ''}`, 'success', 6000); load();
        } catch (e) { ui.toast(e.message, 'error', 8000); }
      }

      // An administrator reopens a disposed case, giving the reason.
      function reopen(c) {
        const reason = el('textarea', { rows: 3, maxlength: '500', placeholder: 'e.g. Remark entered in error; the case was adjourned, not struck out' });
        ui.modal(`Reopen · ${c.suitNumber}`, el('div', null, [
          el('p', null, `Disposed of: ${c.disposal.remark}, ${P.day(c.disposal.date)}, recorded by ${c.disposal.byName}. Reopening makes the case pending again in this court; the disposal is kept in its history with your reason.`),
          ui.field('Reason for reopening', reason)]), {
          confirmText: 'Reopen the Case',
          onConfirm: async () => {
            if (!reason.value.trim()) { ui.toast('Give the reason for reopening.', 'error'); return undefined; }
            const r = await api.post(`/process/cases/${c.id}/reopen`, { reason: reason.value.trim() });
            ui.toast(`${c.suitNumber} reopened.${r.datesReturned ? ` ${r.datesReturned} court date(s) back in the diary.` : ''}`, 'success', 6000); load(); return true;
          }
        });
      }

      // The court's existing book from Excel or CSV: the template, a check of
      // every row (nothing saved), then the import of the rows that passed.
      const TEMPLATE = ['S/No', 'Register (Civil, Criminal, Motions or Fundamental Human Rights)', 'Name of case', 'Suit number', 'Date of filing', 'Date of assignment', 'Type of case', 'Date received', 'Date of disposal', 'Remarks', 'Next date', 'Coming up for'];
      function downloadTemplate() {
        const blob = new Blob(['\ufeff' + TEMPLATE.join(',') + '\r\n'], { type: 'text/csv;charset=utf-8' });
        const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `register-template-${unit.key}.csv` });
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      }
      function importRegister() {
        let dialog;
        const file = el('input', { type: 'file', accept: '.xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv' });
        const result = el('div');
        const send = async (commit) => {
          if (!file.files[0]) { ui.toast('Choose the Excel or CSV file first.', 'error'); return null; }
          const form = new FormData();
          form.append('unitKey', unit.key); form.append('commit', commit ? '1' : '0'); form.append('file', file.files[0]);
          return api.post('/process/register/import', form);
        };
        const check = el('button', { class: 'btn btn--primary', onclick: async () => {
          check.disabled = true; check.textContent = 'Checking…';
          try { const r = await send(false); if (r) show(r); } catch (e) { ui.toast(e.message, 'error', 9000); }
          check.disabled = false; check.textContent = '🔎 Check the File';
        } }, '🔎 Check the File');
        file.addEventListener('change', () => result.replaceChildren());
        function show(r) {
          const civil = r.rows.filter(x => x.ok && x.book === 'civil').length, criminal = r.rows.filter(x => x.ok && x.book === 'criminal').length;
          const withDate = r.rows.filter(x => x.ok && x.next).length;
          const go = el('button', { class: 'btn btn--ok', disabled: r.toAdd ? null : true, onclick: async () => {
            if (!confirm(`Add ${r.toAdd} case${r.toAdd === 1 ? '' : 's'} to the register of ${unit.name}?`)) return;
            go.disabled = true; go.textContent = 'Importing…';
            try {
              const done = await send(true);
              ui.toast(`${done.added} case${done.added === 1 ? '' : 's'} added to the register${done.dates ? `, ${done.dates} next date${done.dates === 1 ? '' : 's'} put in the Court Diary` : ''}.${done.failed.length ? ` ${done.failed.length} could not be added.` : ''}`, 'success', 9000);
              dialog.close(); load();
            } catch (e) { ui.toast(e.message, 'error', 9000); go.disabled = false; go.textContent = `⬆ Import ${r.toAdd} Cases`; }
          } }, `⬆ Import ${r.toAdd} Case${r.toAdd === 1 ? '' : 's'}`);
          const ordered = [...r.rows.filter(x => !x.ok), ...r.rows.filter(x => x.ok)];
          result.replaceChildren(
            el('div', { class: 'notice' + (r.skipped ? ' notice--warn' : '') }, `${r.toAdd} case${r.toAdd === 1 ? '' : 's'} can be added (${civil} Civil, ${criminal} Criminal${withDate ? `; ${withDate} with a next date for the Court Diary` : ''}).` +
              (r.skipped ? ` ${r.skipped} row${r.skipped === 1 ? ' has a problem' : 's have problems'} and will be left out: they are listed first. Correct them in the sheet and import them again later if you wish.` : ' No row has a problem.')),
            ui.table([
              { label: 'Row', value: x => String(x.line) },
              { label: 'Suit number', value: x => x.suitNumber },
              { label: 'Name of case', value: x => x.parties },
              { label: 'Register', value: x => x.book === 'criminal' ? 'Criminal' : 'Civil' },
              { label: 'Status', value: x => x.status + (x.next ? `; next ${P.day(x.next.date)} (${x.next.business})` : '') },
              { label: 'Check', node: x => el('div', null, [
                ...x.problems.map(p => el('div', { class: 'import-problem' }, '✕ ' + p)),
                ...x.notes.map(n => el('div', { class: 'muted' }, n)),
                x.ok && !x.notes.length ? el('span', { class: 'badge badge--final' }, 'OK') : null
              ]) }
            ], ordered.slice(0, 500)),
            ordered.length > 500 ? el('p', { class: 'muted' }, `Showing the first 500 of ${ordered.length} rows.`) : el('span'),
            el('div', { class: 'card__actions' }, [go])
          );
        }
        ui.modal(`Import Register · ${unit.name}`, el('div', null, [
          el('div', { class: 'doc-preview__actions' }, [el('button', { class: 'btn btn--ghost', onclick: () => dialog.close() }, '✕  Close')]),
          el('ol', { class: 'import-steps' }, [
            el('li', null, ['Download the template and open it in Excel. ', el('button', { class: 'btn btn--small btn--ghost', type: 'button', onclick: downloadTemplate }, '⬇ Download the template')]),
            el('li', null, 'Copy in the cases from the register book, one case per row: all the books can go in the same sheet; write Civil, Criminal, Motions or Fundamental Human Rights in the Register column. Write dates day first (12/03/2024 or 12 March 2024). For a case disposed of, give the date of disposal and the remark. Next date and Coming up for are optional: a next date still to come goes into the Court Diary.'),
            el('li', null, 'Save it (as Excel .xlsx or as CSV) and choose it below. Click Check the File: nothing is saved yet, you see every row and any problem first.')
          ]),
          ui.field('The register file', file), el('div', { class: 'card__actions' }, [check]),
          result
        ]), { noFooter: true, wide: true, onOpen: (o) => { dialog = o; } });
      }

      function addEarlier() {
        const f = (label, node) => el('label', { class: 'form-field' }, [el('span', { class: 'form-field__label' }, label), node]);
        const type = el('select', null, settings.caseTypes.map(t => el('option', { value: t.key }, `${t.label} (${t.book === 'criminal' ? 'Criminal' : 'Civil'} Register)`)));
        const preferred = settings.caseTypes.find(t => t.book === book);
        if (preferred) type.value = preferred.key;
        const num = el('input', { type: 'text', placeholder: 'e.g. GM/77/2024' }), nature = el('input', { type: 'text', placeholder: 'e.g. Land, Contract, Armed robbery' });
        const first = el('input', { type: 'text' }), second = el('input', { type: 'text' });
        const filed = el('input', { type: 'date' }), assigned = el('input', { type: 'date' }), received = el('input', { type: 'date' });
        ui.modal('Add Earlier Case', el('div', { class: 'form-grid' }, [
          el('p', { class: 'muted form-field--full' }, 'For a case filed before the system started, so the register book is complete. Add its remark afterwards if it was disposed of.'),
          f('Case type *', type), f('Suit number *', num), f('First party', first), f('Second party', second),
          f('Type of case', nature), f('Date of filing', filed), f('Date of assignment', assigned), f('Date received', received)
        ]), {
          confirmText: 'Add to Register',
          onConfirm: async () => {
            await api.post('/process/register/earlier', { unitKey: unit.key, caseType: type.value, suitNumber: num.value, nature: nature.value,
              firstParty: first.value, secondParty: second.value, filedOn: filed.value, assignedOn: assigned.value, receivedOn: received.value });
            ui.toast('Added to the register.', 'success'); load(); return true;
          }
        });
      }

      function printRegister() {
        const bookName = BOOKS.find(b => b[0] === book)[1];
        const rows = shown().map(c => `<tr><td>${c.sn}</td><td>${esc(P.parties(c))}</td><td>${P.caseNoHtml(c.suitNumber)}</td><td>${esc(P.day(c.filedOn))}</td><td>${esc(P.day(assignedOn(c)))}</td><td>${esc(c.nature)}</td><td>${esc(P.day(c.reassignedAway ? c.reassignedAway.receivedAt : c.receivedAt))}</td><td>${esc(c.disposal ? P.day(c.disposal.date) : '')}</td><td>${esc(remarkText(c))}</td></tr>`).join('');
        const root = document.getElementById('print-root');
        root.innerHTML = `<article class="court-doc report-print register-print">
          <header class="doc-masthead"><img class="doc-emblem" src="/assets/highcourt.png" alt="">
            <div class="doc-titleblock"><div class="doc-line1">THE JUDICIARY</div><div class="doc-line2">GOMBE STATE HIGH COURT OF JUSTICE</div><div class="doc-line3">${esc(unit.name)} · ${esc(bookName)}</div></div>
            <img class="doc-emblem" src="/assets/coat.png" alt=""></header><div class="doc-rule"></div>
          <table class="doc-table"><thead><tr><th>S/No</th><th>Name of case</th><th>Suit number</th><th>Date of filing</th><th>Date of assignment</th><th>Type of case</th><th>Date received</th><th>Date of disposal</th><th>Remarks</th></tr></thead><tbody>${rows}</tbody></table>
          <footer class="doc-footer"><span>Printed ${esc(ui.fmtDate(new Date()))}</span><span>Powered by the Directorate of ICT, Gombe State High Court of Justice</span></footer>
        </article>`;
        const page = Object.assign(document.createElement('style'), { textContent: '@page { size: A4 landscape; margin: 10mm; }' });
        document.head.appendChild(page);
        document.body.classList.add('is-printing');
        const done = () => { document.body.classList.remove('is-printing'); root.innerHTML = ''; page.remove(); window.removeEventListener('afterprint', done); };
        window.addEventListener('afterprint', done);
        setTimeout(() => { window.print(); setTimeout(done, 1000); }, 300);
      }
      load();
    }
  };
})();
