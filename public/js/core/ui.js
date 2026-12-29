/*
 * core/ui.js — shared UI helpers used by every module.
 * Keeps modules small: they describe data, ui.js renders it.
 */
(function () {
  window.App = window.App || {};

  // Tiny DOM builder: el('div', {class:'x'}, [child, 'text'])
  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) Object.entries(attrs).forEach(([k, v]) => {
      if (k === 'class') node.className = v;
      else if (k === 'html') node.innerHTML = v;
      else if (k === 'onclick' && typeof v === 'function') node.addEventListener('click', guard(node, v));
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
      else if (v !== null && v !== undefined) node.setAttribute(k, v);
    });
    (Array.isArray(children) ? children : [children]).forEach(c => {
      if (c === null || c === undefined) return;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }

  // ── Busy guard for every click handler ──
  // A handler that returns a promise (it is saving, loading or sending) makes
  // its element busy until the promise settles: further clicks are ignored,
  // so a request cannot be sent twice, and a button shows a small spinner
  // when the wait is longer than a blink.
  function guard(node, fn) {
    return function (ev) {
      if (node._busy) { ev.preventDefault(); ev.stopImmediatePropagation(); return undefined; }
      const r = fn.call(this, ev);
      if (r && typeof r.then === 'function') {
        node._busy = true;
        node.setAttribute('aria-busy', 'true');
        const t = setTimeout(() => node.classList.add('is-busy'), 150);
        const done = () => { clearTimeout(t); node._busy = false; node.removeAttribute('aria-busy'); node.classList.remove('is-busy'); };
        r.then(done, (e) => { done(); throw e; });
      }
      return r;
    };
  }

  // The standard waiting line: a spinner and a few words.
  function loading(text) {
    return el('div', { class: 'loader', role: 'status' }, [el('span', { class: 'spinner', 'aria-hidden': 'true' }), text || 'Loading…']);
  }

  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); return node; }

  function toast(message, type, ms) {
    const t = el('div', { class: 'toast toast--' + (type || 'info'), role: 'status' }, message);
    document.body.appendChild(t);
    setTimeout(() => t.classList.add('toast--show'), 10);
    setTimeout(() => { t.classList.remove('toast--show'); setTimeout(() => t.remove(), 300); }, ms || 3500);
  }

  // Modal returning a Promise (resolves with form data on save, null on cancel)
  function modal(title, bodyNode, opts) {
    opts = opts || {};
    return new Promise((resolve) => {
      const overlay = el('div', { class: 'modal-overlay' });
      const close = (val) => { overlay.remove(); resolve(val); };
      const confirmBtn = el('button', { class: 'btn ' + (opts.confirmClass || 'btn--primary'), onclick: async () => {
        confirmBtn.disabled = true;
        try {
          const result = opts.onConfirm ? await opts.onConfirm() : true;
          if (result !== undefined && result !== null && result !== false) close(result);
        } catch (e) {
          toast(e.message || 'Something went wrong.', 'error');
        } finally { confirmBtn.disabled = false; }
      } }, opts.confirmText || 'Save');
      const footer = el('div', { class: 'modal__footer' }, [
        el('button', { class: 'btn btn--ghost', onclick: () => close(null) }, opts.cancelText || 'Cancel'),
        confirmBtn
      ]);
      const box = el('div', { class: 'modal' + (opts.wide ? ' modal--wide' : '') }, [
        el('div', { class: 'modal__header' }, title),
        el('div', { class: 'modal__body' }, bodyNode),
        opts.noFooter ? null : footer
      ]);
      overlay.appendChild(box);
      overlay.addEventListener('click', (e) => { if (e.target === overlay && !opts.noBackdropClose) close(null); });
      overlay.close = () => close(null);
      document.body.appendChild(overlay);
      if (opts.onOpen) opts.onOpen(overlay, close);
    });
  }

  // Build a form from a schema: [{name,label,type,options?,required?}]
  // Returns { node, getValues(), setValues(obj), validate() }
  // A date some months after another (the day kept, or the month's last day).
  function addMonths(iso, n) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return '';
    const total = (+m[1]) * 12 + (+m[2] - 1) + n, y = Math.floor(total / 12), mo = total % 12 + 1;
    const d = Math.min(+m[3], new Date(Date.UTC(y, mo, 0)).getUTCDate());
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  function addDays(iso, n) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return '';
    const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function computeValue(c, value) {
    const iso = c.addMonths ? addMonths(value, c.addMonths) : c.addDays ? addDays(value, c.addDays) : '';
    return iso ? new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';
  }

  // A box left alone in its half of a row (the next item takes the whole
  // row) widens to fill the row, so the form has no empty half rows.
  function pairUp(wrap) {
    let lone = null;
    [...wrap.children].forEach(c => {
      if (c.tagName === 'INPUT' && c.type === 'hidden') return;
      const full = c.classList.contains('form-field--full') || c.classList.contains('form-section');
      if (full) { if (lone) lone.classList.add('form-field--full'); lone = null; }
      else lone = lone ? null : c;
    });
    if (lone) lone.classList.add('form-field--full');
  }

  // A textarea as tall as its text (between two and fourteen lines).
  function grow(t) {
    if (CSS.supports && CSS.supports('field-sizing', 'content')) return;
    t.style.height = 'auto';
    if (t.scrollHeight) t.style.height = Math.min(t.scrollHeight + 2, 360) + 'px';
  }

  function form(schema, initial) {
    const computed = [];
    const fields = {};
    const tableCtrls = {};   // holds table controllers for type:'table' fields
    const wrap = el('div', { class: 'form-grid' });

    schema.forEach(f => {
      if (!f.name && f.section) {
        wrap.appendChild(el('div', { class: 'form-section' }, f.section));
        return;
      }

      // ── Dynamic repeating table (e.g. cause list entries) ──
      if (f.type === 'table') {
        const cols = f.columns || [];
        const tbody = el('tbody');

        function addRow(vals) {
          const cells = cols.map(c => {
            const inp = el('input', { type: c.type === 'date' ? 'date' : 'text', placeholder: c.label, class: 'ft-inp', 'aria-label': c.label });
            if (vals && vals[c.name] !== undefined) inp.value = vals[c.name];
            else if (vals && c.legacy && vals[c.legacy] !== undefined) inp.value = vals[c.legacy]; // saved before the column was renamed
            return el('td', null, [inp]);
          });
          const snCell = el('td', { class: 'ft-sn' }, String(tbody.children.length + 1));
          const delBtn = el('button', { class: 'btn btn--ghost btn--small ft-del', type: 'button', title: 'Remove this row',
            onclick: () => { row.remove(); reNumber(); }
          }, '✕');
          // Move a row up or down: the order printed (e.g. of a cause list).
          const move = (up) => () => {
            const other = up ? row.previousElementSibling : row.nextElementSibling;
            if (!other) return;
            if (up) tbody.insertBefore(row, other); else tbody.insertBefore(other, row);
            reNumber();
          };
          const upBtn = el('button', { class: 'btn btn--ghost btn--small ft-move', type: 'button', title: 'Move up', 'aria-label': 'Move up', onclick: move(true) }, '↑');
          const downBtn = el('button', { class: 'btn btn--ghost btn--small ft-move', type: 'button', title: 'Move down', 'aria-label': 'Move down', onclick: move(false) }, '↓');
          const row = el('tr', null, [snCell, ...cells, el('td', { class: 'ft-actions' }, [upBtn, downBtn, delBtn])]);
          tbody.appendChild(row);
        }

        function reNumber() {
          Array.from(tbody.rows).forEach((r, i) => { r.cells[0].textContent = String(i + 1); });
        }

        // seed with initial values or one blank row
        let initRows = [];
        if (initial && initial[f.name]) {
          try { initRows = Array.isArray(initial[f.name]) ? initial[f.name] : JSON.parse(initial[f.name]); } catch(e) { initRows = []; }
        }
        if (initRows.length) initRows.forEach(r => addRow(r));
        else addRow();

        const thead = el('thead', null, [
          el('tr', null, [
            el('th', { class: 'ft-sn' }, 'S/N'),
            ...cols.map(c => el('th', null, c.label)),
            el('th', { class: 'ft-sn' }, '')
          ])
        ]);

        const tbl = el('table', { class: 'ft-table' }, [thead, tbody]);
        const addBtn = el('button', { class: 'btn btn--ghost btn--small', type: 'button',
          onclick: () => addRow()
        }, '+ Add Row');

        const container = el('div', { class: 'form-field form-field--full' }, [
          el('span', { class: 'form-field__label' }, f.label + (f.required ? ' *' : '')),
          el('div', { class: 'ft-scroll' }, [tbl]), // a wide table scrolls on its own, not the whole form
          el('div', { class: 'ft-add' }, [addBtn])
        ]);
        wrap.appendChild(container);

        tableCtrls[f.name] = {
          getValues() {
            return Array.from(tbody.rows).map((row, i) => {
              const obj = { sn: String(i + 1) };
              cols.forEach((c, ci) => { obj[c.name] = row.cells[ci + 1].querySelector('input').value.trim(); });
              return obj;
            });
          },
          validate() {
            if (f.required && tbody.rows.length === 0) { toast('Please add at least one entry to ' + f.label, 'error'); return false; }
            return true;
          }
        };
        return;
      }

      // ── Kept with the form but not shown (e.g. the notice a certificate comes from) ──
      if (f.type === 'hidden') {
        const input = el('input', { type: 'hidden' });
        input.name = f.name;
        if (initial && initial[f.name] !== undefined) input.value = initial[f.name];
        fields[f.name] = input;
        wrap.appendChild(input);
        return;
      }

      // ── A box worked out from another (e.g. an expiry date): shown, not typed ──
      if (f.type === 'computed') {
        const input = el('input', { type: 'text', readonly: 'readonly', class: 'form-computed', tabindex: '-1' });
        input.name = f.name;
        fields[f.name] = input;
        computed.push([f, input]);
        wrap.appendChild(el('label', { class: 'form-field' }, [el('span', { class: 'form-field__label' }, f.label), input,
          f.help ? el('span', { class: 'form-field__help' }, f.help) : null]));
        return;
      }

      // ── Standard fields ──
      let input;
      if (f.type === 'textarea') {
        // Starts two lines high and grows with what is typed.
        input = el('textarea', { rows: f.rows || 2, class: f.rows ? null : 'grow' });
        if (!f.rows) input.addEventListener('input', () => grow(input));
      }
      else if (f.type === 'select') {
        input = el('select');
        (f.options || []).forEach(o => input.appendChild(el('option', { value: o.value !== undefined ? o.value : o }, o.label || o)));
      } else input = el('input', { type: f.type || 'text' });
      input.name = f.name;
      // A saved draft made before this field existed takes legacyValue, so
      // editing it keeps the meaning it printed with.
      const init = (initial && initial[f.name] !== undefined) ? initial[f.name]
                 : (initial && f.legacyValue !== undefined) ? f.legacyValue
                 : (f.defaultValue !== undefined ? f.defaultValue : '');
      if (init !== '') input.value = init;
      fields[f.name] = input;
      const isFull = f.full || f.type === 'textarea';
      const cell = el('label', { class: 'form-field' + (isFull ? ' form-field--full' : '') }, [
        el('span', { class: 'form-field__label' }, f.label + (f.required ? ' *' : '')),
        input,
        f.help ? el('span', { class: 'form-field__help' }, f.help) : null
      ]);
      wrap.appendChild(cell);
    });

    pairUp(wrap);
    setTimeout(() => wrap.querySelectorAll('textarea.grow').forEach(grow), 0);

    // Worked-out boxes follow the box they come from as it changes.
    const refresh = () => computed.forEach(([f, input]) => {
      const src = fields[f.compute.from];
      input.value = src ? computeValue(f.compute, src.value) : '';
    });
    wrap.addEventListener('input', refresh);
    wrap.addEventListener('change', refresh);
    refresh();

    return {
      node: wrap,
      getValues() {
        const o = {};
        Object.entries(fields).forEach(([k, i]) => o[k] = i.value.trim ? i.value.trim() : i.value);
        Object.entries(tableCtrls).forEach(([k, ctrl]) => o[k] = ctrl.getValues());
        return o;
      },
      validate() {
        for (const f of schema) {
          if (!f.name) continue;
          if (f.type === 'table') { if (!tableCtrls[f.name].validate()) return false; continue; }
          if (f.required && !fields[f.name].value.trim()) { toast('Please fill: ' + f.label, 'error'); fields[f.name].focus(); return false; }
        }
        return true;
      }
    };
  }

  // Render a records table with optional row actions
  // On a phone each row shows as a card: the primary column (c.primary,
  // else the first) is its title; c.num columns are number tiles.
  function table(columns, rows, actions) {
    const head = el('tr', null, columns.map(c => el('th', null, c.label)));
    if (actions) head.appendChild(el('th', null, 'Actions'));
    const primary = Math.max(0, columns.findIndex(c => c.primary));
    const cls = (c, i) => [i === primary ? 'td-primary' : '', c.num ? 'td-num' : ''].filter(Boolean).join(' ');
    const body = rows.map(r => {
      const tr = el('tr', null, columns.map((c, i) => el('td', { ...(c.label ? { 'data-label': c.label } : {}), ...(cls(c, i) ? { class: cls(c, i) } : {}) },
        c.node ? c.node(r) : String(c.value ? c.value(r) : (r[c.key] ?? '')))));
      if (actions) {
        const cell = el('td', { class: 'row-actions' });
        actions.forEach(a => { if (!a.show || a.show(r)) cell.appendChild(el('button', { class: 'btn btn--small ' + (a.class || ''), onclick: () => a.onClick(r) }, typeof a.label === 'function' ? a.label(r) : a.label)); });
        tr.appendChild(cell);
      }
      return tr;
    });
    return el('div', { class: 'table-scroll' }, [el('table', { class: 'data-table' }, [el('thead', null, head), el('tbody', null, body)])]);
  }

  const STATUS_LABELS = {
    draft: 'Draft', pending: 'Awaiting Signature', returned: 'Returned',
    final: 'Signed', revoked: 'Revoked', offline: 'Not Synced'
  };
  function statusBadge(status) {
    status = status || 'draft';
    return el('span', { class: 'badge badge--' + status }, STATUS_LABELS[status] || status);
  }

  // Labelled input for small dialogs.
  function field(label, input, help) {
    return el('label', { class: 'form-field form-field--full' }, [
      el('span', { class: 'form-field__label' }, label), input,
      help ? el('span', { class: 'form-field__help' }, help) : null
    ]);
  }

  function fmtDate(v) {
    if (!v) return '';
    return new Date(v).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function empty(text) { return el('p', { class: 'muted empty' }, text); }

  // ── Show / hide for every password and PIN field ──
  // Any <input type="password"> added anywhere gets an eye button, so each
  // screen does not have to remember to add one.
  function addReveal(input) {
    if (input.dataset.reveal) return;
    input.dataset.reveal = '1';
    const btn = el('button', { type: 'button', class: 'pw-toggle', 'aria-label': 'Show password', title: 'Show' }, '👁');
    btn.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? '🙈' : '👁';
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      btn.title = show ? 'Hide' : 'Show';
      input.focus();
    });
    const wrap = el('span', { class: 'pw-wrap' });
    input.parentNode.insertBefore(wrap, input);
    wrap.append(input, btn);
  }
  function revealAll(root) {
    if (root.matches && root.matches('input[type=password]')) addReveal(root);
    if (root.querySelectorAll) root.querySelectorAll('input[type=password]').forEach(addReveal);
  }
  new MutationObserver(list => list.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) revealAll(n); })))
    .observe(document.documentElement, { childList: true, subtree: true });

  // Copy text, with a fallback for browsers that block the clipboard API.
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch (e) {
      const ta = el('textarea', { style: 'position:fixed;opacity:0' });
      ta.value = text; document.body.appendChild(ta); ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      ta.remove();
      return ok;
    }
  }

  window.App.ui = { el, clear, loading, toast, modal, form, table, statusBadge, STATUS_LABELS, field, fmtDate, empty, copyText };
})();
