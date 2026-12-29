/*
 * core/icons.js — the menu's line icons, drawn the same on every computer
 * and phone (emoji look different on each and are not official looking).
 * Each icon is a few strokes on a 24 by 24 grid, in the text's colour.
 */
(function () {
  window.App = window.App || {};
  const P = {
    home: 'M3 11l9-8 9 8M5 9.5V21h5v-6h4v6h5V9.5',
    scales: 'M12 3v18M7 21h10M4 7h16M7 7l-3 7a3 3 0 006 0zM17 7l-3 7a3 3 0 006 0z',
    pen: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4',
    send: 'M21 3L10 14M21 3l-6.5 18-4.5-7-7-4.5z',
    folder: 'M3 7.5A1.5 1.5 0 014.5 6H9l2 2h8.5A1.5 1.5 0 0121 9.5v8a1.5 1.5 0 01-1.5 1.5h-15A1.5 1.5 0 013 17.5z',
    book: 'M5 4h11a2 2 0 012 2v14H7a2 2 0 01-2-2zM5 18a2 2 0 012-2h11M9 8h5',
    calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h2M14 14h2',
    file: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
    chart: 'M4 20V11M10 20V5M16 20v-6M2 20h20',
    tag: 'M3 12V4h8l10 10-8 8zM7.5 8h.01',
    cash: 'M2 7h20v10H2zM12 9.5a2.5 2.5 0 110 5 2.5 2.5 0 010-5zM5.5 12h.01M18.5 12h.01',
    sun: 'M12 8a4 4 0 110 8 4 4 0 010-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
    key: 'M8 11a4 4 0 110 8 4 4 0 010-8zM10.9 12.1L19 4M15.5 7.5l2.5 2.5M18 5l2 2',
    help: 'M12 3a9 9 0 110 18 9 9 0 010-18zM9.6 9.2a2.5 2.5 0 014.8 1c0 1.6-2.4 2-2.4 3.6M12 17h.01',
    sliders: 'M4 6h9M17 6h3M15 4v4M4 12h3M11 12h9M9 10v4M4 18h11M19 18h1M17 16v4',
    building: 'M3 21h18M5 21V9l7-5 7 5v12M9 21v-5h6v5M9 11h.01M15 11h.01',
    chevron: 'M9 6l6 6-6 6'
  };
  // The emoji the menu labels were written with, and the icon for each.
  const FROM_EMOJI = {
    '🏠': 'home', '⚖': 'scales', '✍': 'pen', '📤': 'send', '📁': 'folder', '📒': 'book', '📅': 'calendar',
    '📊': 'file', '📈': 'chart', '💰': 'tag', '💵': 'cash', '🌴': 'sun', '🔑': 'key', '❓': 'help', '🖊': 'pen', '⚙': 'sliders'
  };
  const NS = 'http://www.w3.org/2000/svg';
  function svg(name) {
    const d = P[name];
    if (!d) return null;
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'icon icon--' + name); s.setAttribute('aria-hidden', 'true');
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.8');
    s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
    const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); s.appendChild(p);
    return s;
  }
  // "🏠  Home" → [the home icon, "Home"]; a label with no known emoji stays as it is.
  function split(label) {
    const m = /^(\S+)\s+(.+)$/.exec(label || '');
    const key = m && FROM_EMOJI[m[1].replace(/\uFE0F/g, '')];
    return key ? { icon: key, text: m[2] } : { icon: null, text: label };
  }
  window.App.icons = { svg, split };
})();
