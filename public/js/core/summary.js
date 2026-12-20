/*
 * public/js/core/summary.js — the Reference and the "Party / Title" a form
 * shows in every list (unit pages, Documents, My Submissions, Awaiting My
 * Signature, the Case File), worked out from what was filled in.
 *
 * One rule for the browser and the server: the server runs this same file
 * (src/forms/catalogue.js), so a list never disagrees with itself.
 *
 *   Reference: the suit, case or appeal number (the marriage file number
 *              for the Marriage Registry), before a letter's own reference.
 *   Party / Title: the parties, "Plaintiff v. Defendant" (for a marriage,
 *              "Husband and Wife"); a cause list, its court and day; else
 *              the person the document is about. Never the court's name.
 */
(function () {
  window.App = window.App || {};

  // Boxes that hold the reference, in order of preference.
  const REF_FIELDS = ['suitNumber', 'suitNo', 'caseNumber', 'appealNumber', 'highCourtAppealNo', 'marriageNo', 'writNo', 'refNo', 'ourRef'];

  // The two sides of a document, in order of preference.
  const SIDES = [
    ['plaintiff', 'defendant'], ['complainant', 'defendant'], ['appellant', 'respondent'], ['applicant', 'respondent'],
    ['leftParties', 'rightParties'], ['plaintiffName', 'defendantDetails']
  ];
  const COUPLES = [['husbandName', 'wifeName'], ['groomName', 'brideName']];

  // Who a document is about, when it has no two sides.
  const SUBJECT = ['suitTitle', 'caseTitle', 'witnessName', 'accusedName', 'prisonerName', 'declarantName', 'recipientName', 'receivedFrom'];

  // Never a summary: the court, the place, the judge, the officer.
  const NOT_A_SUMMARY = /court|division|session|place|location|judge|registrar|bailiff|sheriff|officer|prepared|issued|sworn|designation|heading/i;

  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function longDate(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
    return m ? `${parseInt(m[3], 10)} ${MONTHS[parseInt(m[2], 10) - 1]} ${m[1]}` : '';
  }

  // The first line of a box, before an address that follows the name.
  // A box that runs on with an address after a comma (defendantDetails,
  // receivedFrom) gives the part before it; others keep their commas
  // ("Musa Ali, Hauwa Ali" are two parties).
  const ADDRESS_AFTER_COMMA = new Set(['defendantDetails', 'receivedFrom']);
  function nameOf(v, key) {
    let s = String(v == null ? '' : v).split(/\r?\n/)[0];
    if (ADDRESS_AFTER_COMMA.has(key)) s = s.replace(/,\s.*$/, '');
    return s.replace(/\s+of\s+(no\.|plot\b|house\b|shop\b|behind\b|along\b|opposite\b).*$/i, '').trim();
  }
  const text = (v) => (typeof v === 'string' ? v.trim() : '');
  const cut = (s) => (s.length > 300 ? s.slice(0, 297) + '...' : s);

  // "High Court 3 Registry" reads "High Court 3" on a cause list.
  const courtOf = (unitName) => String(unitName || '').replace(/\s+registry$/i, '').trim();

  function describe(formType, data, schema, unitName) {
    const d = data || {};
    const fields = (schema || []).filter(s => s.name);
    const has = (k) => text(d[k]) !== '';

    // Reference.
    let ref = REF_FIELDS.find(has);
    if (!ref) {
      const f = fields.find(s => /no\.?$|number|ref|suitno/i.test(s.name) && !/court|phone|days|count/i.test(s.name) && has(s.name));
      ref = f && f.name;
    }

    // Party / Title.
    let summary = '';
    if (formType === 'cause-list') {
      const court = courtOf(unitName) || 'Cause list';
      const day = longDate(d.sittingDate);
      summary = day ? `${court}, ${d.listFor === 'week' ? 'week of ' : ''}${day}` : court;
    }
    if (!summary) {
      const pair = SIDES.find(([a, b]) => has(a) && has(b));
      if (pair) summary = `${nameOf(d[pair[0]], pair[0])} v. ${nameOf(d[pair[1]], pair[1])}`;
    }
    if (!summary) {
      const pair = COUPLES.find(([a, b]) => has(a) && has(b));
      if (pair) summary = `${nameOf(d[pair[0]], pair[0])} and ${nameOf(d[pair[1]], pair[1])}`;
    }
    // A box a form marks as its summary (summary: true), when it has no two sides.
    const marked = fields.find(s => s.summary && has(s.name));
    if (!summary && marked) summary = text(d[marked.name]);
    if (!summary) {
      const k = SUBJECT.find(has);
      if (k) summary = k === 'suitTitle' || k === 'caseTitle' ? text(d[k]) : nameOf(d[k], k);
    }
    if (!summary) {
      const f = fields.find(s => /title|party|name|plaintiff|appellant/i.test(s.name) && !NOT_A_SUMMARY.test(s.name) && has(s.name));
      if (f) summary = nameOf(d[f.name], f.name);
    }
    return { ref: ref ? cut(text(d[ref])) : '', summary: cut(summary) };
  }

  window.App.formSummary = { describe, courtOf };
})();
