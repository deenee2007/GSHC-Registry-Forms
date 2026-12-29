/*
 * core/api.js — talks to the server.
 * Every call carries the X-Requested-With header the server requires.
 * A dropped connection raises an OfflineError so callers can fall back to
 * saving drafts on this computer.
 */
(function () {
  window.App = window.App || {};

  class ApiError extends Error {
    constructor(status, message, body) { super(message); this.status = status; this.body = body; }
  }
  class OfflineError extends Error {
    constructor() { super('No connection to the server. You appear to be offline.'); this.offline = true; }
  }

  let onUnauthorized = null;

  // A thin bar across the top while any request takes longer than a moment,
  // so a slow connection never looks like a frozen screen.
  let inflight = 0, barTimer = null;
  function bar() {
    let b = document.getElementById('net-bar');
    if (!b) { b = document.createElement('div'); b.id = 'net-bar'; b.className = 'net-bar'; b.setAttribute('aria-hidden', 'true'); document.body.appendChild(b); }
    return b;
  }
  function started() {
    inflight++;
    if (inflight === 1 && !barTimer) barTimer = setTimeout(() => { barTimer = null; if (inflight > 0) bar().classList.add('net-bar--on'); }, 300);
  }
  function finished() {
    inflight = Math.max(0, inflight - 1);
    if (inflight === 0) {
      if (barTimer) { clearTimeout(barTimer); barTimer = null; }
      const b = document.getElementById('net-bar');
      if (b) b.classList.remove('net-bar--on');
    }
  }

  async function request(method, path, body) {
    started();
    try { return await send(method, path, body); }
    finally { finished(); }
  }

  async function send(method, path, body) {
    const opts = { method, headers: { 'X-Requested-With': 'GSHC' }, credentials: 'same-origin' };
    if (body instanceof FormData) opts.body = body;
    else if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }

    let res;
    try { res = await fetch('/api' + path, opts); }
    catch (e) { throw new OfflineError(); }

    // The service worker answers 503 + offline:true when it has nothing cached.
    const type = res.headers.get('content-type') || '';
    const data = type.includes('application/json') ? await res.json().catch(() => ({})) : null;
    if (res.status === 503 && data && data.offline) throw new OfflineError();
    if (!res.ok) {
      const err = new ApiError(res.status, (data && data.error) || `Request failed (${res.status}).`, data);
      if (res.status === 401 && onUnauthorized && !path.startsWith('/auth/')) onUnauthorized(err);
      throw err;
    }
    return data;
  }

  window.App.api = {
    ApiError, OfflineError,
    get:  (p)    => request('GET', p),
    post: (p, b) => request('POST', p, b === undefined ? {} : b),
    put:  (p, b) => request('PUT', p, b),
    patch:(p, b) => request('PATCH', p, b),
    del:  (p)    => request('DELETE', p),
    onUnauthorized(fn) { onUnauthorized = fn; },
    online: () => navigator.onLine !== false,
    qs(params) {
      const s = new URLSearchParams();
      Object.entries(params || {}).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') s.set(k, v); });
      const str = s.toString();
      return str ? '?' + str : '';
    }
  };
})();
