/*
 * src/services/download.js — the Content-Disposition header for a file
 * served back to the browser under the name it was uploaded with. The name
 * is the uploader's, so it is cleaned: a plain name for every browser (no
 * quotes, backslashes or control characters) and the exact name encoded for
 * those that read it (RFC 6266 / RFC 5987).
 */
function disposition(kind, name, fallback = 'file') {
  const raw = String(name || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 150) || fallback;
  const plain = raw.replace(/[^\x20-\x7e]/g, '_').replace(/["\;]/g, '_');
  return `${kind === 'attachment' ? 'attachment' : 'inline'}; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(raw)}`;
}

module.exports = { disposition };
