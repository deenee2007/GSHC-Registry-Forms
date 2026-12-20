/*
 * core/output.js — formal print-output engine (shared by all unit modules).
 *
 * Produces the official court document for a saved record: the standard
 * masthead (seal left · title centre · coat of arms right), the parties
 * block (BETWEEN flush-left, AND alone on its own line), justified body
 * prose, and the Directorate of ICT footer.
 *
 * Rules applied here, once, for every form:
 *   - Standard heading carries The Judiciary / Gombe State High Court of
 *     Justice / <unit>, so the court name is NOT repeated in form bodies.
 *   - Each form keeps its Judicial (GMS) Form number / statutory reference.
 *   - The suit/case number already contains the year (e.g. GM/234/2025);
 *     there is no separate "of ____" year blank.
 *   - English only (no Hausa fill guidance on output).
 */
(function () {
  window.App = window.App || {};

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
  }
  function fmt(v) { return esc(v).replace(/\n/g, "<br>"); }
  function L(v, size) { return `<span class="line ${size || "medium"}">${fmt(v)}</span>`; }

  function splitDate(value) {
    const none = { day: "", month: "", monthNum: "", year2: "", year4: "" };
    if (!value) return none;
    const date = new Date(value + "T00:00:00");
    if (isNaN(date)) return none;
    return {
      day: String(date.getDate()),
      month: date.toLocaleString("en-GB", { month: "long" }),
      monthNum: String(date.getMonth() + 1),
      year2: String(date.getFullYear()).slice(-2),
      year4: String(date.getFullYear())
    };
  }
  function formatDateTime(value) {
    const date = value ? new Date(value) : new Date();
    return date.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
  }
  // 1 → 1st, 2 → 2nd, 11 → 11th, 23 → 23rd.
  function ordinal(day) {
    const n = parseInt(day, 10);
    if (!n) return "";
    const v = n % 100, s = ["th", "st", "nd", "rd"];
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }
  // "the 15th day of October 2026"; a blank date leaves blanks to fill by hand.
  function dayOf(s) {
    return `${L(ordinal(s.day), "short")} day of ${L(s.month, "medium")} ${L(s.year4, "short")}`;
  }
  function dayLine(s) { return `this ${dayOf(s)}`; }
  function onDayLine(s) { return `on the ${dayOf(s)}`; }

  /* ---- shared building blocks ------------------------------------------ */

  function masthead(unitName) {
    return `<header class="doc-masthead">
      <img class="doc-emblem" src="/assets/highcourt.png" alt="">
      <div class="doc-titleblock">
        <div class="doc-line1">THE JUDICIARY</div>
        <div class="doc-line2">GOMBE STATE HIGH COURT OF JUSTICE</div>
        <div class="doc-line3">${esc(unitName)}</div>
      </div>
      <img class="doc-emblem" src="/assets/coat.png" alt="">
    </header>
    <div class="doc-rule"></div>`;
  }

  // BETWEEN flush-left; AND alone on its own centred line.
  function parties(leftName, leftRole, rightName, rightRole) {
    return `<div class="doc-parties">
      <div class="doc-between">BETWEEN:</div>
      <div class="doc-party"><span class="doc-party-name">${fmt(leftName)}</span><span class="doc-party-role">…… ${esc(leftRole)}</span></div>
      <div class="doc-and">AND</div>
      <div class="doc-party"><span class="doc-party-name">${fmt(rightName)}</span><span class="doc-party-role">…… ${esc(rightRole)}</span></div>
    </div>`;
  }

  function caseLine(label, value) {
    return `<div class="doc-caseno">${esc(label)}: ${L(value, "medium")}</div>`;
  }
  // The heading of a court sitting as one of the appeal sessions (Gombe, Dukku,
  // Kaltungo), each holden at its own town; else the judicial division's.
  const APPEAL_TOWNS = ["Gombe", "Dukku", "Kaltungo"];
  function appealHead(session) {
    const t = APPEAL_TOWNS.find(x => x.toLowerCase() === String(session || "").trim().toLowerCase());
    return t ? `IN THE HIGH COURT OF GOMBE STATE<br>IN THE ${t.toUpperCase()} APPEAL SESSION<br>HOLDEN AT ${t.toUpperCase()}` : "";
  }
  const venue = (d, divisionHead) => appealHead(d.appealSession) || divisionHead;
  function formRef(text) { return text ? `<div class="doc-formref">${text}</div>` : ""; }
  function title(t) { return `<div class="doc-title">${esc(t)}</div>`; }
  /* ---- digital signatures ----------------------------------------------
   * render() keeps the document being drawn in _doc. Each signature line a
   * template draws (sign / letterSign) takes the matching digital signature,
   * if there is one; any signature no line claimed is shown in a "Digitally
   * signed" block before the footer, so none is ever left off. */
  let _doc = null;

  const ROLE_WORDS = {
    judge: /judge|justice|magistrate/i,
    registrar: /registrar/i,
    marriage_registrar: /registrar/i,
    chief_registrar: /registrar/i,
    chief_bailiff: /bailiff/i,
    deputy_sheriff: /sheriff/i,
    director_of_litigation: /litigation/i,
    commissioner_for_oaths: /commissioner/i
  };

  function claimSignature(label) {
    if (!_doc || !_doc.signatures) return null;
    const anyLine = /signature or seal/i.test(label);
    const sig = _doc.signatures.find(s => !s._used && (anyLine || (ROLE_WORDS[s.role] && ROLE_WORDS[s.role].test(label)) ||
      String(label).trim().toLowerCase() === String(s.label).toLowerCase()));
    if (sig) sig._used = true;
    return sig || null;
  }

  function sigImage(sig) {
    return `<img class="doc-sig-img" src="${esc(sig.imageUrl)}" alt="Signature of ${esc(sig.name)}">`;
  }
  function sigMeta(sig) {
    return `<div class="doc-sig-meta">${esc([sig.title, sig.name].filter(Boolean).join(' '))}<br>Digitally signed ${esc(formatDateTime(sig.signedAt))}</div>`;
  }

  function sign(label) {
    const sig = claimSignature(label);
    if (!sig) return `<div class="doc-sign-wrap"><div class="doc-sign">${esc(label)}</div></div>`;
    return `<div class="doc-sign-wrap"><div class="doc-sign-block">${sigImage(sig)}<div class="doc-sign">${esc(label)}</div>${sigMeta(sig)}</div></div>`;
  }

  // Several signature lines, two to a row (an odd last one centred below),
  // each with the name typed on the form until the digital signature is
  // placed. A line may carry a second title in brackets under it.
  function signGrid(lines) {
    return `<div class="doc-signgrid">${lines.map(([label, name, also]) => {
      const sig = claimSignature(label);
      const title = `${esc(label)}${also ? `<br><span class="doc-sign-also">(${esc(also)})</span>` : ""}`;
      return sig
        ? `<div class="doc-sign-block">${sigImage(sig)}<div class="doc-sign">${title}</div>${sigMeta(sig)}</div>`
        : `<div class="doc-sign-block"><div class="doc-sig-space"></div><div class="doc-sign">${title}${name ? `<br>${esc(name)}` : ""}</div></div>`;
    }).join("")}</div>`;
  }

  // A judge's signature on a court order, for the judge named: by name where
  // it matches, else the next judge's signature not yet placed.
  function claimJudgeSignature(name) {
    if (!_doc || !_doc.signatures) return null;
    const plain = (s) => String(s || '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/\b(hon|honourable|justice|the)\b\.?/g, ' ').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
    const free = _doc.signatures.filter(s => !s._used && (s.role === 'judge' || ROLE_WORDS.judge.test(s.label || '')));
    const want = plain(name);
    const sig = (want && free.find(s => { const has = plain(s.name); return has && (has.includes(want) || want.includes(has)); })) || free[0] || null;
    if (sig) sig._used = true;
    return sig;
  }

  function leftoverSignatures() {
    if (!_doc || !_doc.signatures) return '';
    const rest = _doc.signatures.filter(s => !s._used);
    if (!rest.length) return '';
    rest.forEach(s => { s._used = true; });
    return `<div class="doc-esign">${rest.map(s =>
      `<div class="doc-sign-block">${sigImage(s)}<div class="doc-sign">${esc(s.label)}</div>${sigMeta(s)}</div>`).join('')}</div>`;
  }

  function verificationBlock(record) {
    // A sample: the QR code holds only the words "sample", and leads to no record.
    if (record.sample) return `<div class="doc-verify">
      ${record.qrDataUrl ? `<img class="doc-qr" src="${record.qrDataUrl}" alt="Sample QR code">` : ''}
      <div class="doc-verify__text">
        <div><strong>Verification code: ${esc(record.verifyCode)}</strong></div>
        <div>This is a sample. On a real form, scanning the QR code or entering the code at the address printed here confirms that the document is genuine; this QR code leads to no record.</div>
      </div>
    </div>`;
    if (!record.verifyCode || !record.qrDataUrl) return '';
    return `<div class="doc-verify">
      <img class="doc-qr" src="${record.qrDataUrl}" alt="Verification QR code">
      <div class="doc-verify__text">
        <div><strong>Verification code: ${esc(record.verifyCode)}</strong></div>
        <div>Scan the QR code, or visit ${esc(record.verifyUrl)}, to confirm this document is genuine.</div>
        <div>Issued ${esc(formatDateTime(record.finalizedAt))} through the GSHC Registry System. No handwritten signature is required.</div>
      </div>
    </div>`;
  }

  function footer(record) {
    const who = record.submittedByName || record.createdByName;
    const by = who ? `  ·  Prepared by: ${esc(who)}` : '';
    const when = record.finalizedAt ? `Issued: ${formatDateTime(record.finalizedAt)}` : `Generated: ${formatDateTime(record.updatedAt || record.createdAt)}`;
    if (record.sample) return `<footer class="doc-footer">
      <span>Sample ${esc(record.sampleNo)} for review. Not a court document. All names, numbers and addresses are fictitious.</span>
      <span>Powered by the Directorate of ICT, Gombe State High Court of Justice</span>
    </footer>`;
    return `<footer class="doc-footer">
      <span>${when}${by}</span>
      <span>Powered by the Directorate of ICT, Gombe State High Court of Justice</span>
    </footer>`;
  }

  // Anything not signed and final carries a watermark, so a draft copy can
  // never pass for the official document.
  const WATERMARK = { draft: 'DRAFT · NOT VALID', pending: 'AWAITING SIGNATURE · NOT VALID', returned: 'DRAFT · NOT VALID', offline: 'DRAFT · NOT VALID', revoked: 'REVOKED', sample: 'SAMPLE' };

  // A national form (the Registrar's Certificate of marriage): the coat of
  // arms alone, centred, without the High Court's masthead; landscape.
  // A sample carries its number in the corner, for comments to refer to.
  const sampleRef = (record) => record.sample ? `<div class="doc-sample-ref">SAMPLE ${esc(record.sampleNo)}</div>` : '';

  function nationalShell(inner, record) {
    const mark = WATERMARK[record.status];
    return `<article class="court-doc court-doc--landscape court-doc--national${mark ? ' court-doc--marked' : ''}"${mark ? ` data-watermark="${esc(mark)}"` : ''}>` +
      `${sampleRef(record)}<header class="doc-arms"><img class="doc-arms__img" src="/assets/coat.png" alt="Coat of arms of Nigeria"></header>${inner}${leftoverSignatures()}${verificationBlock(record)}${footer(record)}</article>`;
  }

  function shell(unitName, inner, record) {
    const mark = WATERMARK[record.status];
    return `<article class="court-doc${mark ? ' court-doc--marked' : ''}"${mark ? ` data-watermark="${esc(mark)}"` : ''}>` +
      `${sampleRef(record)}${masthead(unitName)}${inner}${leftoverSignatures()}${verificationBlock(record)}${footer(record)}</article>`;
  }

  /* ---- the 13 registry forms ------------------------------------------- */

  function civilSummons(d, u, r) {
    const ap = splitDate(d.appearanceDate), is = splitDate(d.issueDate);
    return shell(u,
      formRef(venue(d, `IN THE ${esc((d.division || "GOMBE JUDICIAL DIVISION").toUpperCase())}<br>HOLDEN AT GOMBE`)) +
      caseLine("Suit Number", d.suitNumber) +
      parties(d.plaintiff, "PLAINTIFF", d.defendant, "DEFENDANT") +
      title("CIVIL SUMMONS") +
      `<p>To ${L(d.recipientName)} of ${L(d.recipientAddress, "long")}</p>
       <p>You are hereby commanded to attend this Court at ${L(d.courtPlace, "long")} ${onDayLine(ap)},
       at ${L(d.appearanceTime, "short")} o'clock in the ${L(d.timePeriod)} to answer a suit by
       ${L(d.plaintiff)} of ${L(d.plaintiffAddress, "long")} against you.</p>
       <p>Issued at ${L(d.issuePlace)} ${dayLine(is)}.</p>
       <div class="doc-fees"><span>Summons: ₦ ${L(d.summonsFee, "short")}</span><span>Service: ₦ ${L(d.serviceFee, "short")}</span><span>Mileage: ₦ ${L(d.mileage, "short")}</span></div>` +
      sign("JUDGE") +
      `<p class="doc-notice"><strong>Take Notice:</strong> that if you fail to attend at the hearing of the suit or at any continuation or adjournment thereof, the Court may allow the Plaintiff to proceed to judgment and execution.</p>`,
      r);
  }

  function witnessSummons(d, u, r) {
    const ap = splitDate(d.appearanceDate), is = splitDate(d.issueDate);
    return shell(u,
      formRef("JUDICIAL (GMS) FORM 3 · Sections 47, 158, 163 etc., C.P.C.") +
      caseLine("Case No.", d.caseNumber) +
      parties(d.complainant, "COMPLAINANT", d.defendant, "DEFENDANT") +
      title("SUMMONS TO A WITNESS") +
      `<p>To ${L(d.witnessName)} of ${L(d.witnessAddress, "long")}</p>
       <p>WHEREAS complaint has been made before me that ${L(d.accusedName)} of ${L(d.accusedAddress, "long")}
       has (or is suspected to have) committed the offence of ${L(d.offenceDescription, "long")} and it appears
       likely that you can give material evidence.</p>
       <p>You are hereby summoned to appear before ${L(d.appearBefore, "long")} ${onDayLine(ap)},
       at ${L(d.appearanceTime, "short")} o'clock to testify what you know concerning the matter of the said
       complaint and not to depart thence without permission.</p>
       <p>And you are hereby warned that if you shall without just excuse fail to appear on the said date, a
       warrant will be issued to compel your attendance.</p>
       <p>Dated ${dayLine(is)}.</p>` +
      sign("Signature or Seal"),
      r);
  }

  function orderToProducePrisoner(d, u, r) {
    const pr = splitDate(d.productionDate), is = splitDate(d.issueDate);
    return shell(u,
      formRef("JUDICIAL (GMS) FORM 36") +
      caseLine("Case No.", d.caseNumber) +
      parties(d.complainant, "COMPLAINANT", d.defendant, "DEFENDANT") +
      title("ORDER TO PRODUCE PRISONER") +
      `<p>To the keeper of the prison at ${L(d.prisonLocation, "long")}</p>
       <p>WHEREAS ${L(d.prisonerName)}, a prisoner in your custody, is required to be produced before the
       ${L(d.courtToProduceBefore, "long")}.</p>
       <p>You are hereby required to produce the said prisoner before the ${L(d.courtToProduceBefore)} at
       ${L(d.courtLocation)} ${onDayLine(pr)} at ${L(d.productionTime, "short")} o'clock.</p>
       <p>Issued at ${L(d.issuedAt)} ${onDayLine(is)}.</p>` +
      sign("Signature or Seal"),
      r);
  }

  function criminalSummons(d, u, r) {
    const off = splitDate(d.offenceDate), ap = splitDate(d.appearanceDate), is = splitDate(d.issueDate);
    return shell(u,
      formRef(venue(d, `IN THE GOMBE JUDICIAL DIVISION<br>HOLDEN AT ${esc((d.courtLocation || "GOMBE").toUpperCase())}`)) +
      caseLine("Case No.", d.caseNumber) +
      parties(d.complainant, "COMPLAINANT", d.defendant, "DEFENDANT") +
      title("SUMMONS TO AN ACCUSED PERSON") +
      `<p>To ${L(d.accusedName)}<br>${fmt(d.accusedAddress)}</p>
       <p>WHEREAS your attendance is required to answer to a charge of: ${L(d.offence, "long")} committed at
       ${L(d.offencePlace)} ${onDayLine(off)}.</p>
       <p>YOU ARE HEREBY SUMMONED to appear in person before ${L(d.appearanceCourt, "long")} ${onDayLine(ap)}
       at ${L(d.appearanceTime, "short")} o'clock.</p>
       <p>HEREIN FAIL NOT.</p>
       <p>Dated ${dayLine(is)}.</p>` +
      sign("JUDGE"),
      r);
  }

  function warrantOfArrest(d, u, r) {
    const off = splitDate(d.offenceDate), is = splitDate(d.issueDate);
    const placeTxt = d.offencePlace ? ` at ${L(d.offencePlace)}` : "";
    const dateTxt = d.offenceDate ? ` ${onDayLine(off)}` : "";
    return shell(u,
      formRef(venue(d, "IN THE GOMBE JUDICIAL DIVISION<br>HOLDEN AT GOMBE")) +
      caseLine("Case No.", d.caseNumber) +
      parties(d.complainant, "COMPLAINANT", d.defendant, "DEFENDANT") +
      title("WARRANT OF ARREST") +
      `<p>To: ${L(d.officerAddressed, "long")}</p>
       <p>WHEREAS ${L(d.accusedName)} ${d.accusedAddress ? "of " + L(d.accusedAddress, "long") : ""} stands charged
       with the offence of ${L(d.offenceDescription, "long")}${placeTxt}${dateTxt}.</p>
       <p>You are hereby commanded forthwith to arrest the said ${L(d.accusedName)} and to bring him/her before
       ${L(d.courtToBringBefore, "long")} to be dealt with according to law.</p>
       <p>Issued at ${L(d.issuedAt)} ${dayLine(is)}.</p>` +
      sign("Signature or Seal"),
      r);
  }

  function bailBond(d, u, r) {
    const ap = splitDate(d.appearanceDate), is = splitDate(d.issueDate);
    return shell(u,
      formRef("JUDICIAL (GMS) FORM 18 · Section 340, C.P.C.") +
      caseLine("Case No.", d.caseNumber) +
      parties(d.complainant, "COMPLAINANT", d.defendant, "DEFENDANT") +
      title("BOND AND BAIL UNDER CHAPTER XXIX") +
      `<section class="doc-block">
        <p>I, ${L(d.accusedName)} of ${L(d.accusedAddress, "long")}, having been arrested${d.policeStation ? ` at ${L(d.policeStation)}` : ""}
        or brought before ${L(d.appearanceCourt)}, accused of the offence of ${L(d.offenceDescription, "long")},
        and being required to give security for my attendance, do hereby bind myself to attend at
        ${L(d.appearanceCourt)} ${onDayLine(ap)} at ${L(d.appearanceTime, "short")} o'clock and to continue
        so to attend until otherwise directed; and in case of my making default herein, I bind myself to
        forfeit to the Government the sum of ₦ ${L(d.accusedBondAmount, "medium")}.</p>
        <p>Dated ${dayLine(is)}.</p>
        ${sign("Signature or Seal")}
      </section>
      <section class="doc-block">
        <p>I, ${L(d.suretyName)} of ${L(d.suretyAddress, "long")}, hereby declare myself surety for the said
        ${L(d.accusedName)} that he/she shall attend at ${L(d.appearanceCourt)} ${onDayLine(ap)} and shall
        continue so to attend until otherwise directed; and in case of his/her making default therein, I bind
        myself to forfeit to the Government the sum of ₦ ${L(d.suretyBondAmount, "medium")}.</p>
        <p>Dated ${dayLine(is)}.</p>
        ${sign("Signature or Seal")}
      </section>`,
      r);
  }

  function affidavitOfService(d, u, r) {
    const sv = splitDate(d.serviceDate), sw = splitDate(d.swornDate), pr = splitDate(d.processDate);
    const fem = d.personServedGender === "Female";
    const subj = fem ? "she" : "he", obj = fem ? "her" : "him";
    return shell(u,
      formRef(venue(d, `IN THE ${esc((d.division || "GOMBE JUDICIAL DIVISION").toUpperCase())}<br>HOLDEN AT GOMBE`)) +
      caseLine("Suit No.", d.suitNumber) +
      parties(d.plaintiff, "PLAINTIFF", d.defendant, "DEFENDANT") +
      title("AFFIDAVIT OF SERVICE") +
      `<p>I, ${L(d.bailiffName)}, Bailiff of this Honourable Court, make oath and say that ${onDayLine(sv)} at
       ${L(d.serviceTime, "short")} o'clock, I served upon ${L(d.servedUpon)}</p>
       <p>a ${L(d.processServed)} ${d.processSuitNumber ? "in Suit No. " + L(d.processSuitNumber) : ""}
       ${d.processDate ? "dated " + onDayLine(pr) : ""} being a true copy issued out of this Court at ${L(d.issuedAt)}.</p>
       ${d.complaintOf ? `<p>Upon the complaint/application of ${L(d.complaintOf)}.</p>` : ""}
       <p>By delivering the same personally to ${L(d.deliveredTo)} of ${L(d.recipientAddress, "long")} at
       ${L(d.placeOfService)}.</p>
       ${(d.unknownPerson || d.pointedOutBy || d.askedIdentity || d.identityResponse) ?
        `<p>Before the day I served the process, ${L(d.unknownPerson)} I did not know personally, but after
        ${subj} was pointed out to me by ${L(d.pointedOutBy)}, I asked ${obj} if ${subj} was ${L(d.askedIdentity)}
        and ${subj} said that ${subj} was ${L(d.identityResponse)}.</p>` : ""}` +
      sign("DEPONENT") +
      `<p>Sworn to at ${L(d.swornAt)} ${dayLine(sw)}.</p><div class="doc-beforeme">Before me</div>` +
      sign("Commissioner for Oaths"),
      r);
  }

  function affidavitOfMeans(d, u, r) {
    const sw = splitDate(d.swornDate), rc = splitDate(d.receiptDate);
    return shell(u,
            (d.caseNumber ? caseLine("Case No.", d.caseNumber) : "") +
      title("AFFIDAVIT OF MEANS") +
      `<p>I, ${L(d.declarantName)} of ${L(d.declarantAddress, "long")}${d.stateOfOrigin ? ", a native of " + L(d.stateOfOrigin) : ""},
       do hereby make oath and state as follows:</p>
       <ol class="doc-list">
        <li>That I am the proposed surety for ${L(d.accusedName)}.</li>
        <li>That I am engaged / employed as ${L(d.occupation)}.</li>
        ${d.propertyAddress ? `<li>That I have a house / property situate at ${L(d.propertyAddress, "long")}.</li>` : ""}
        ${d.estimatedWorth ? `<li>That my estimated worth / value is ${L(d.estimatedWorth)}.</li>` : ""}
        ${d.relationship ? `<li>That ${L(d.relationship, "long")}.</li>` : ""}
        <li>That I depose to this affidavit conscientiously believing the facts stated herein to be true and correct.</li>
       </ol>
       <p>Sworn at ${L(d.swornAt)} ${dayLine(sw)}.</p>
       <div class="doc-twosign"><div class="doc-sign">Signature of Declarant</div><div class="doc-sign">Commissioner for Oaths</div></div>
       ${d.interpreterName ? `<p>Signature of Interpreter: ${L(d.interpreterName)}</p>` : ""}
       <section class="doc-receipt">
        <p>Fee paid in words: ${L(d.feeWords, "long")}</p>
        <p>Amount: ₦ ${L(d.feeAmount, "short")} &nbsp; Receipt No: ${L(d.receiptNumber)}
        ${d.receiptDate ? "&nbsp; Date: " + L(`${rc.day} ${rc.month} ${rc.year4}`) : ""}</p>
       </section>`,
      r);
  }

  function subpoenaTestification(d, u, r) {
    const at = splitDate(d.attendanceDate), is = splitDate(d.issueDate);
    return shell(u,
      formRef(`FORM 40<br>` + venue(d, `IN THE ${esc((d.division || "GOMBE JUDICIAL DIVISION").toUpperCase())}<br>HOLDEN AT GOMBE`)) +
      caseLine("Suit No.", d.suitNumber) +
      parties(d.plaintiff, "PLAINTIFF / APPLICANT", d.defendant, "DEFENDANT / RESPONDENT") +
      title("SUBPOENA AD TESTIFICANDUM") +
      `<p>To ${L(d.witnessName)} of ${L(d.witnessAddress, "long")}</p>
       <p>You are commanded in the name of the Governor of Gombe State to attend before this Court at
       ${L(d.courtLocation)} ${onDayLine(at)} at ${L(d.attendanceTime, "short")} o'clock in the forenoon, and so
       from day to day, to give evidence in the above-named cause ${d.causeDescription ? L(d.causeDescription, "long") : ""}.</p>
       <p>Dated ${dayLine(is)}.</p>` +
      sign("Judge"),
      r);
  }

  function subpoenaDuces(d, u, r) {
    const at = splitDate(d.attendanceDate), is = splitDate(d.issueDate);
    return shell(u,
      formRef(venue(d, `IN THE ${esc((d.division || "GOMBE JUDICIAL DIVISION").toUpperCase())}<br>HOLDEN AT GOMBE`)) +
      caseLine("Suit No.", d.suitNumber) +
      parties(d.plaintiff, "PLAINTIFF", d.defendant, "DEFENDANT") +
      title("SUBPOENA DUCES TECUM") +
      `<p>To ${L(d.recipientName)}<br>${fmt(d.recipientAddress)}</p>
       <p>You are commanded in the name of the Governor of Gombe State to attend before the Court at
       ${L(d.courtLocation)} ${onDayLine(at)} at ${L(d.attendanceTime, "short")} o'clock in the forenoon, and so
       from day to day until the above cause is tried, and to produce the following documents:</p>
       <div class="doc-docsbox">${fmt(d.documents)}</div>
       <p>Dated ${dayLine(is)}.</p>` +
      sign("JUDGE"),
      r);
  }

  function hearingNotice(d, u, r) {
    const hr = splitDate(d.hearingDate), is = splitDate(d.issueDate);
    return shell(u,
      formRef(appealHead(d.appealSession)) +
      caseLine("Suit No.", d.suitNumber) +
      parties(d.plaintiff, "PLAINTIFF", d.defendant, "DEFENDANT") +
      title("HEARING NOTICE") +
      `<p>To ${L(d.recipientName)}<br>${fmt(d.recipientAddress)}</p>
       <p>This cause will be transferred from the General Cause List to the Hearing Paper for:
       ${L(d.stage)} ${onDayLine(hr)} at ${L(d.hearingTime, "short")} o'clock in the forenoon, and will come on
       that day if the business of the Court permits or otherwise on some adjournment day of which you will
       receive no further notice.</p>
       <p>If either party desires to postpone the hearing he must apply to the Court as soon as possible for the
       purpose; and if the application is based on any matter of fact, he must be prepared to give proof of those facts.</p>
       <p>The parties are warned that at the hearing they are required to bring forward all the evidence by
       witnesses or by documents which each of them desires to rely on in support of his own case and in
       contradiction of that of his opponent. The proof will be required at the hearing, and not on a subsequent day.</p>
       <p>Parties desirous to enforce the attendance of witnesses should apply at once to the Court to issue summons.</p>
       <p>Any party summoning a witness becomes liable to pay such witness a reasonable sum of money for expenses,
       and the Court may decline to enforce attendance unless such sum has been deposited.</p>
       <p>Dated at ${L(d.issuePlace)} ${dayLine(is)}.</p>` +
      sign("REGISTRAR"),
      r);
  }

  function remandWarrant(d, u, r) {
    const ret = splitDate(d.returnDate), is = splitDate(d.issueDate);
    return shell(u,
      formRef("JUDICIAL (GMS) FORM 25 · Section 255, C.P.C.") +
      caseLine("Case No.", d.caseNumber) +
      parties(d.complainant, "COMPLAINANT", d.defendant, "DEFENDANT") +
      title("WARRANT OF COMMITMENT TO PRISON ON REMAND") +
      `<table class="doc-table"><thead><tr><th>Name of Accused</th><th>Race or Tribe</th><th>Residence</th><th>Occupation</th></tr></thead>
       <tbody><tr><td>${fmt(d.accusedName)}</td><td>${fmt(d.raceOrTribe)}</td><td>${fmt(d.residence)}</td><td>${fmt(d.occupation)}</td></tr></tbody></table>
       <p>To the official in charge of the prison at ${L(d.prisonLocation, "long")}</p>
       <p>WHEREAS the above-named person has been arrested and brought before me accused of the offence of
       ${L(d.offenceDescription, "long")}.</p>
       <p>You are hereby authorised and required to receive him/her and detain him/her in custody until further order,
       provided that, if no further order has been made as to his/her disposal before the ${dayOf(ret)}, you shall bring him/her before me with this warrant for an
       order as to his/her disposal.</p>
       <p>Dated ${dayLine(is)}.</p>` +
      sign("Signature or Seal"),
      r);
  }

  function committalWarrant(d, u, r) {
    const cv = splitDate(d.convictionDate), is = splitDate(d.issueDate);
    return shell(u,
      formRef("JUDICIAL (GMS) FORM 30") +
      caseLine("Case No.", d.caseNumber) +
      parties(d.complainant, "COMPLAINANT", d.defendant, "DEFENDANT") +
      title("WARRANT OF COMMITMENT TO PRISON") +
      `<table class="doc-table"><thead><tr><th>Name</th><th>Race</th><th>Residence</th><th>Offence</th><th>Court</th></tr></thead>
       <tbody><tr><td>${fmt(d.prisonerName)}</td><td>${fmt(d.race)}</td><td>${fmt(d.residence)}</td><td>${fmt(d.offence)}</td><td>${fmt(d.sentencingCourt)}</td></tr></tbody></table>
       <p>To the official in charge of the prison at ${L(d.prisonLocation, "long")}</p>
       <p>WHEREAS ${onDayLine(cv)} the above-named prisoner was convicted of the above-stated offence and
       ordered to pay a fine of ₦ ${L(d.fineAmount, "medium")}, and in default of payment of the said fine, to
       imprisonment for a term of ${L(d.imprisonmentTerm, "medium")};</p>
       <p>AND WHEREAS he/she has failed to pay the said fine, this is to authorise and require you to receive
       him/her into your custody and carry out the said sentence of imprisonment${d.reducedTerm ? `, reduced to a term of ${L(d.reducedTerm, "medium")} on account of part payment of the fine` : ""}.</p>
       <p>Dated ${dayLine(is)}.</p>` +
      sign("Signature or Seal"),
      r);
  }

  function causeList(d, u, r) {
    const sd = splitDate(d.sittingDate);
    const months = ['January','February','March','April','May','June',
                    'July','August','September','October','November','December'];
    const dateStr = sd.day && sd.month && sd.year4
      ? `${parseInt(sd.day, 10)} ${months[parseInt(sd.monthNum,10)-1] || sd.month} ${sd.year4}`
      : (d.sittingDate || '');

    // Judge block — single or panel
    const isPanel = d.judgeType === 'panel';
    let judgeBlock = '';
    if (isPanel) {
      let panelJudges = [];
      try { panelJudges = Array.isArray(d.judges) ? d.judges : JSON.parse(d.judges || '[]'); } catch(e) { panelJudges = []; }
      const names = panelJudges.filter(j => j.name).map(j => `<div class="doc-cl-judge-name">${esc(j.name)}</div>`).join('');
      judgeBlock = `<div class="doc-cl-judge">BEFORE THEIR LORDSHIPS:</div>${names}`;
    } else {
      judgeBlock = `<div class="doc-cl-judge">BEFORE HIS LORDSHIP: ${esc(d.judgeName || '')}</div>`;
    }

    // parse entries — stored as JSON string by the repeater field
    let entries = [];
    try { entries = Array.isArray(d.entries) ? d.entries : JSON.parse(d.entries || '[]'); } catch(e) { entries = []; }
    if (!entries.length) entries = [{ sn:'', suitNumber:'', parties:'', nature:'', stage:'', counselFirst:'', counselSecond:'', remarks:'' }];

    const rowsOf = (list, own) => list.map((e, i) => `
      <tr>
        <td style="text-align:center">${esc(own ? String(i+1) : (e.sn || String(i+1)))}</td>
        <td>${esc(e.suitNumber || '')}</td>
        <td>${(() => { const p = e.parties || ''; const m = p.match(/^(.*?)\s+VS\s+(.*?)$/i); return m ? `${esc(m[1].trim())}<br><span style="display:block;text-align:center;font-weight:700">VS</span>${esc(m[2].trim())}` : esc(p); })()}</td>
        <td>${esc(e.nature || '')}</td>
        <td>${esc(e.stage || '')}</td>
        <td>${esc(e.counselFirst || e.counsel || '')}</td>
        <td>${esc(e.counselSecond || '')}</td>
        <td>${esc(e.remarks || '')}</td>
      </tr>`).join('');
    const table = (rows) => `<table class="doc-table doc-cl-table">
        <thead>
          <tr>
            <th style="width:4%">S/N</th>
            <th style="width:12%">Suit No.</th>
            <th style="width:20%">Parties</th>
            <th style="width:12%">Nature of Case</th>
            <th style="width:12%">Stage / Purpose</th>
            <th style="width:15%">Counsel for Plaintiff / Complainant</th>
            <th style="width:15%">Counsel for Defendant / Accused</th>
            <th style="width:10%">Remarks</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>`;
    const longDay = (iso) => { const x = splitDate(iso); const wd = /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' }) : '';
      return x.day && x.year4 ? `${wd ? wd + ', ' : ''}${parseInt(x.day, 10)} ${months[parseInt(x.monthNum, 10) - 1] || x.month} ${x.year4}` : (iso || ''); };

    // A week: a heading for each day (in order), its cases under it, numbered from 1.
    const weekly = d.listFor === 'week';
    let body;
    if (weekly) {
      // Rows left blank are not printed; the week runs Monday to Friday from the date of sitting.
      entries = entries.filter(e => ['suitNumber', 'parties', 'nature', 'stage', 'counselFirst', 'counsel', 'counselSecond', 'remarks'].some(k => String(e[k] || '').trim()));
      const days = [...new Set(entries.map(e => e.day || ''))].sort((a, b) => (a || '9').localeCompare(b || '9'));
      const plus = (iso, n) => { const x = new Date(iso + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
      const start = /^\d{4}-\d{2}-\d{2}$/.test(d.sittingDate || '') ? d.sittingDate : days.find(Boolean);
      const range = start ? `${longDay(start)} TO ${longDay(plus(start, 4))}` : dateStr;
      body = `<div class="doc-cl-date">WEEK OF: ${esc(range.toUpperCase())} &nbsp;&nbsp; TIME: ${esc(d.sittingTime || '')} O'CLOCK</div>` +
        judgeBlock + title('CAUSE LIST FOR THE WEEK') +
        days.map(day => `<div class="doc-cl-day">${esc(day ? longDay(day).toUpperCase() : 'DAY NOT GIVEN')}</div>` + table(rowsOf(entries.filter(e => (e.day || '') === day), true))).join('');
    } else {
      body = `<div class="doc-cl-date">DATE: ${esc(dateStr)} &nbsp;&nbsp; TIME: ${esc(d.sittingTime || '')} O'CLOCK</div>` +
        judgeBlock + title('CAUSE LIST') + table(rowsOf(entries, false));
    }

    return shell(u,
      formRef(venue(d, `IN THE ${esc((d.division || 'GOMBE JUDICIAL DIVISION').toUpperCase())}<br>HOLDEN AT GOMBE`)) +
      body +
      `<div class="doc-cl-cert">Prepared by: ${esc(d.preparedBy || '')} &nbsp;&nbsp;&nbsp; Registrar</div>` +
      sign('Registrar'),
      r);
  }

  const TEMPLATES = {
    "civil-summons": civilSummons,
    "witness-summons": witnessSummons,
    "order-to-produce-prisoner": orderToProducePrisoner,
    "criminal-summons": criminalSummons,
    "warrant-of-arrest": warrantOfArrest,
    "bail-bond": bailBond,
    "affidavit-of-service": affidavitOfService,
    "affidavit-of-means": affidavitOfMeans,
    "subpoena-ad-testificandum": subpoenaTestification,
    "subpoena-duces-tecum": subpoenaDuces,
    "hearing-notice": hearingNotice,
    "remand-warrant": remandWarrant,
    "committal-warrant": committalWarrant,
    "cause-list": causeList,

    /* ── Execution Unit forms ── */
    "ex-affidavit-of-service":      exAffidavitOfService,
    "writ-attachment-immovable":    writAttachmentImmovable,
    "writ-possession-property":     writPossessionProperty,
    "writ-possession-children":     writPossessionChildren,
    "writ-possession-premises":     writPossessionPremises,
    "judgment-summons":             judgmentSummons,
    "notice-of-attachment":         noticeOfAttachment,
    "statutory-notice-auction":     statutoryNoticeAuction,
    "request-nscdc-personnel":      requestSecurityPersonnel,
    "public-auction-receipt":       publicAuctionReceipt,
    "request-police-assistance":    requestSecurityPersonnel,
    "notice-to-vacate":             noticeToVacate,
    "writ-attachment-goods":        writAttachmentGoods,
    "writ-possession-occupancy":    writPossessionOccupancy,

    /* ── Appeals forms ── */
    "criminal-appeal-notice": appealNotice,
    "civil-appeal-notice":    appealNotice,

    /* ── Additional Appeals forms ── */
    "summons-settle-record":  summonsSettleRecord,
    "notice-appeal-fixed":    noticeAppealFixed,

    /* ── Registry: Court Order ── */
    "court-order":            courtOrder,

    /* ── Marriage Registry ── */
    "notice-of-marriage":        noticeOfMarriage,
    "marriage-particulars":      marriageParticulars,
    "marriage-witnesses":        marriageWitnesses,
    "marriage-oath-taking":      marriageOathTaking,
    "marriage-oath-affirmation": marriageOathAffirmation,
    "prohibited-degrees":        prohibitedDegrees,
    "marriage-registrar-certificate": registrarCertificate
  };

  /* ── Marriage Registry forms: signed by hand by the parties and witnesses ── */
  const longDate = (v) => { const x = splitDate(v); return x.day ? `${ordinal(x.day)} ${x.month} ${x.year4}` : ''; };
  const marriageFile = (d) => d.marriageNo ? `<div class="doc-official">Marriage File No.: ${esc(d.marriageNo)}</div>` : "";
  const handSign = (label) => `<div class="doc-handsign"><span class="doc-handsign__label">${esc(label)}:</span> <span class="line long"></span></div>`;
  const handSignDated = (label, date) => `<div class="doc-handsign-pair">${handSign(label)}<div class="doc-handsign"><span class="doc-handsign__label">Date:</span> ${L(longDate(date), "medium")}</div></div>`;
  // One person's particulars as a card: a coloured band with the role, the
  // details in labelled boxes two to a row, and a box for the signature.
  function marriagePerson(heading, p, d, icon) {
    // where: "wide" (the whole row), "left" (left of a pair) or none (right of a pair).
    const cell = (label, v, where) => `<div class="mcard__cell${where ? ` mcard__cell--${where}` : ""}"><div class="mcard__label">${esc(label)}</div><div class="mcard__value">${fmt(v || "")}</div></div>`;
    return `<section class="mcard">
      <div class="mcard__band"><span class="mcard__icon">${icon || ""}</span>${esc(heading)}</div>
      <div class="mcard__grid">` +
        cell("Name", d[p + "Name"], "wide") +
        cell("Age", d[p + "Age"], "left") + cell("Phone No.", d[p + "Phone"]) +
        cell("Occupation", d[p + "Occupation"], "left") + cell("Condition", d[p + "Condition"]) +
        cell("Address", d[p + "Address"], "wide") +
        cell("Father's Name & Surname", d[p + "FatherName"], "left") + cell("Father's Occupation", d[p + "FatherOccupation"]) +
        cell("Date", longDate(d[p + "Date"]), "left") +
        `<div class="mcard__cell mcard__cell--sign"><div class="mcard__label">Signature</div><div class="mcard__value"></div></div>
      </div>
    </section>`;
  }
  // The court's heading above already names the Marriage Registry: the form's name only.
  const marriageHead = (sub) => `<div class="mhead"><div class="mhead__form">${sub}</div></div>`;
  function marriageParticulars(d, u, r) {
    return shell(u, marriageFile(d) + marriageHead("Particulars of Husband and Wife") +
      `<div class="mcards">${marriagePerson("Husband", "husband", d, "♂")}${marriagePerson("Wife", "wife", d, "♀")}</div>`, r);
  }
  function marriageWitnesses(d, u, r) {
    const of = d.husbandName || d.wifeName ? `<div class="mcouple">Marriage of <strong>${esc(d.husbandName || "")}</strong> and <strong>${esc(d.wifeName || "")}</strong></div>` : "";
    return shell(u, marriageFile(d) + marriageHead("Particulars of Witnesses") + of +
      `<div class="mcards">${marriagePerson("Husband Witness", "husbandWitness", d)}${marriagePerson("Wife Witness", "wifeWitness", d)}</div>`, r);
  }
  function marriageOathTaking(d, u, r) {
    return shell(u, marriageFile(d) + title("OATH TAKING") +
      `<div class="moath"><span class="moath__tag">Groom</span></div><p>I ${L(d.groomName, "long")} call upon all persons present to bear me witness, that I ${L(d.groomName, "long")}
      take you ${L(d.brideName, "long")} to be my lawful wife, to have and to hold from this moment hence forth, for better, for worse,
      for richer for poorer, in sickness and in health. To love and to cherish forsaking all other women clinging to you only till death
      do us part. Amen.</p>` + handSignDated("Groom Signature", d.groomDate) +
      `<div class="moath"><span class="moath__tag">Bride</span></div><p>I ${L(d.brideName, "long")} call upon all persons present to bear me witness, that I ${L(d.brideName, "long")}
      take you ${L(d.groomName, "long")} to be my lawful husband to have and to hold, from this moment hence forth, for better, for worse,
      for richer for poorer, in sickness and in health. To love and to cherish forsaking all other men, clinging to you only till death
      do us part. Amen.</p>` + handSignDated("Bride Signature", d.brideDate), r);
  }
  function marriageOathAffirmation(d, u, r) {
    const ringOath = (who, me, you, meRole, youRole, withWhat) => `<div class="moath"><span class="moath__tag">${who}</span></div>
      <p class="doc-upper">I ${L(me, "long")} (${meRole}) WITH THIS ${esc(withWhat || "RING/BIBLE/QUR'AN")} I WED YOU ${L(you, "long")}
      (${youRole}) WITH MY BODY I ADORE YOU, WITH ALL MY WORLDLY PROPERTY; I ENDOW YOU FOR AS LONG AS BOTH OF US SHALL LIVE.</p>`;
    return shell(u, marriageFile(d) + `<div class="mcompact">` + title("OATH AFFIRMATION") +
      `<p>I hereby affirm, that all statements as contained in this affidavit and attested to by my signature thereof, are all correct
      and true, the whole truth and nothing but the truth. So help me God Amen.</p>` +
      `<div class="doc-handsign-row">${handSignDated("Groom Signature", d.groomDate)}${handSignDated("Bride Signature", d.brideDate)}</div>` +
      title("RING OATH") +
      ringOath("Groom", d.groomName, d.brideName, "HUSBAND", "WIFE", d.ringOathWith) + handSignDated("Groom Signature", d.groomDate) +
      ringOath("Bride", d.brideName, d.groomName, "WIFE", "HUSBAND", d.brideRingWith) + handSignDated("Bride Signature", d.brideDate) +
      `</div>`, r);
  }
  // Notice of Marriage (Form A, Schedule 1): its dates are worked out and
  // shown: the caveat period (21 days), the day the marriage may hold (the
  // day after), and the expiry (three months from the notice).
  function noticeOfMarriage(d, u, r) {
    const nd = splitDate(d.noticeDate);
    const row = (p) => `<tr><td>${fmt(d[p + "Name"])}</td><td>${esc(d[p + "Condition"])}</td><td>${fmt(d[p + "Occupation"])}</td><td>${esc(d[p + "Age"])}</td><td>${fmt(d[p + "Address"])}</td><td>${fmt(d[p + "Consent"])}</td></tr>`;
    const when = (v) => esc(v ? longDate(v) : "………………");
    // A notice saved before these dates were kept: work them out from its date.
    const iso = /^\d{4}-\d{2}-\d{2}$/.test(d.noticeDate || "") ? d.noticeDate : "";
    const plusDays = (n) => { if (!iso) return ""; const x = new Date(iso + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
    const plusMonths = (n) => { if (!iso) return ""; const [y, m, dd] = iso.split("-").map(Number); const t = y * 12 + m - 1 + n, yy = Math.floor(t / 12), mm = t % 12 + 1;
      return `${yy}-${String(mm).padStart(2, "0")}-${String(Math.min(dd, new Date(Date.UTC(yy, mm, 0)).getUTCDate())).padStart(2, "0")}`; };
    d = { ...d, caveatEnds: d.caveatEnds || plusDays(21), marriageFrom: d.marriageFrom || plusDays(22), expiryDate: d.expiryDate || plusMonths(3) };
    return shell(u, marriageFile(d) + title("NOTICE OF MARRIAGE") + `<div class="doc-formref doc-formref--left">Form A. Schedule 1</div>
      <p class="mnotice__to">To the Registrar of Marriage for the ${L(d.registrarDistrict, "medium")} District of Nigeria</p>
      <p>I hereby give you notice that a marriage is intended to be had within three months from the date hereof at
      ${L(d.marriagePlace, "long")} between me the undersigned and the other party herein named.</p>
      <table class="mnotice"><thead><tr><th>Name</th><th>Condition</th><th>Occupation, Rank or Profession</th><th>Age</th><th>Dwelling or Place of Abode</th><th>Consent, if any, and by whom given</th></tr></thead>
        <tbody>${row("husband")}${row("wife")}</tbody></table>
      <div class="mnotice__foot">
        <div>Witness my hand this ${L(ordinal(nd.day), "short")} day of ${L(nd.month, "medium")} 20${L(nd.year2, "short")}</div>
        <div class="mnotice__sign">${(() => {
          const sig = claimSignature("Marriage Registrar");
          return sig ? `<div class="doc-sign-block">${sigImage(sig)}<div class="doc-sign">Marriage Registrar</div>${sigMeta(sig)}</div>`
            : `<div class="line long"></div><div class="mnotice__role">Marriage Registrar</div>`;
        })()}<div>No. ${L(d.noticeNo, "medium")}</div></div>
      </div>
      <div class="mexpiry">
        <div class="mexpiry__item"><span class="mexpiry__label">Caveat period ends</span><span class="mexpiry__date">${when(d.caveatEnds)}</span></div>
        <div class="mexpiry__item"><span class="mexpiry__label">Marriage may hold from</span><span class="mexpiry__date">${when(d.marriageFrom)}</span></div>
        <div class="mexpiry__item"><span class="mexpiry__label">Notice expires on</span><span class="mexpiry__date">${when(d.expiryDate)}</span></div>
        <span class="mexpiry__note">Any caveat must be filed within 21 days of this notice. If none is filed, the marriage may hold from the day after the 21 days,
        and must be had within three months from the date of this notice; after that a new notice is needed.</span></div>`, r);
  }
  // As on the registry's form, with its slips corrected (a repeated
  // "Mother" and "Wife's daughter's daughter", two entries run together).
  const PROHIBITED_MAN = ["Mother", "Daughter", "Father's mother", "Son's daughter", "Daughter's daughter", "Sister", "Wife's mother", "Wife's daughter",
    "Father's wife", "Son's wife", "Father's father's wife", "Mother's father's wife", "Wife's mother's mother", "Wife's daughter's daughter",
    "Wife's son's daughter", "Son's son's wife", "Daughter's son's wife", "Mother's mother", "Father's sister", "Mother's sister", "Brother's daughter", "Sister's daughter"];
  const PROHIBITED_WOMAN = ["Father", "Son", "Father's father", "Daughter's son", "Son's son", "Brother", "Husband's father", "Husband's son",
    "Mother's Husband", "Daughter's Husband", "Mother's mother's Husband", "Father's mother's Husband", "Husband's father's father", "Husband's daughter's son",
    "Husband's son's son", "Daughter's Daughter's husband", "Son's Daughter's Husband", "Husband's mother's father", "Mother's brother",
    "Father's brother", "Sister's son", "Brother's son"];
  // The Registrar's Certificate, as on the registry's form (its slips
  // corrected: "said", "delivered to the hand of the Registrar").
  function registrarCertificate(d, u, r) {
    const cd = splitDate(d.certificateDate), nd = splitDate(d.noticeDate), vu = splitDate(d.validUntil);
    // The Registrar's name, from their signature once signed (left for the
    // signature line below to place).
    const signed = ((_doc && _doc.signatures) || []).find(g => g.role === "marriage_registrar");
    const registrar = signed ? [signed.title, signed.name].filter(Boolean).join(" ") : "";
    const row = (p) => `<tr><td>${fmt(d[p + "Name"])}</td><td>${esc(d[p + "Condition"] || "")}</td><td>${fmt(d[p + "Occupation"])}</td><td>${esc(d[p + "Age"] || "")}</td><td>${fmt(d[p + "Consent"])}</td><td>${fmt(d[p + "Address"])}</td><td>${esc(d[p + "Residence"] || "")}</td></tr>`;
    const dayMonth = (x) => `${L(ordinal(x.day), "short")} day of ${L(x.month ? `${x.month} ${x.year4}` : "", "medium")}`;
    // A caveat entered and later withdrawn or removed is stated, as the form provides.
    const cav = String(d.caveatNote || "").split(";").filter(Boolean).map(x => { const [lodged, decided, how] = x.split("|"); return { lodged: splitDate(lodged), decided: splitDate(decided), how }; });
    const caveat = cav.length
      ? cav.map(c => `<p>A caveat was entered against the issue of this certificate on the ${dayMonth(c.lodged)} in this District, but it has been ${c.how === "withdrawn" ? "withdrawn" : "removed"}${c.decided.day ? ` on the ${dayMonth(c.decided)}` : ""}.</p>`).join("")
      : `<p>No caveat has been entered against the issue of this certificate.</p>`;
    return nationalShell(
      `<div class="rcert__regno">REGISTRATION NO. ${L(d.registrationNo, "medium")}</div>
      <div class="rcert__title">NIGERIA · REGISTRAR'S CERTIFICATE</div>
      <p>I, ${L(registrar, "long")}, Registrar of Marriage in the ${L(d.registrarDistrict, "medium")} District of Nigeria, certify that on the
      ${dayMonth(nd)}, Notice was duly entered in the Marriage Notice Book of this District of the Marriage intended between the parties
      herein named and described, such notice being delivered to the hand of the Registrar on behalf of the parties, that is to say:</p>
      <table class="rcert__table"><thead><tr><th>Name</th><th>Condition</th><th>Occupation</th><th>Age</th><th>Consent</th><th>Dwelling Place</th><th>Length of Residence</th></tr></thead>
        <tbody>${row("husband")}${row("wife")}</tbody></table>
      <div class="rcert__dates"><span>Date of Notice entered: ${L(longDate(d.noticeDate), "medium")}</span><span>Date of Certificate given: ${L(longDate(d.certificateDate), "medium")}</span></div>
      ${caveat}
      <p>Witness my hand this ${dayMonth(cd)}.</p>
      <p class="rcert__note"><strong>NOTE:</strong> This certificate will not be valid unless the marriage is solemnized on or before the ${dayMonth(vu)}.</p>
      ${sign("Registrar of Marriage")}`, r);
  }

  function prohibitedDegrees(d, u, r) {
    const rows = PROHIBITED_MAN.map((m, i) => `<tr><td>${esc(m)}</td><td>${esc(PROHIBITED_WOMAN[i] || "")}</td></tr>`).join("");
    const dd = splitDate(d.declarationDate);
    return shell(u, `<div class="doc-official">(For Official Use Only)${d.marriageNo ? `<br>Marriage File No.: ${esc(d.marriageNo)}` : ""}</div>` + title("PROHIBITED DEGREES OF RELATIONSHIP") +
      `<table class="doc-degrees"><thead><tr><th>A Man must not marry his:</th><th>A Woman must not marry her:</th></tr></thead><tbody>${rows}</tbody></table>
      <p>We hereby certify that after reading the above, we understand which Degrees of relationship are prohibited by law for couples
      intending to marry.</p><p>We declare that we are in no way affected.</p>
      <div class="doc-twosign">
        <div class="doc-sign">${esc(d.husbandName || "")}<br>Proposed Husband's Signature</div>
        <div class="doc-sign">${esc(d.wifeName || "")}<br>Proposed Wife's Signature</div>
      </div>
      <p>Dated this ${L(ordinal(dd.day), "short")} Day of ${L(dd.month ? `${dd.month} ${dd.year4}` : "", "medium")} at the Gombe Marriage Registry.</p>`, r);
  }

  /* ── Summons to Settle Record of Appeal ── */
  function summonsSettleRecord(d, u, r) {
    const ad = splitDate(d.attendanceDate), is = splitDate(d.issueDate);
    return shell(u,
      formRef(appealHead(d.appealSession || 'Gombe')) +
      title('SUMMONS TO PARTIES BY REGISTRAR TO SETTLE RECORD OF APPEAL') +
      (d.appealNumber ? caseLine('Appeal No.', d.appealNumber) : '') +
      parties(d.appellant, 'Appellant', d.respondent, 'Respondent') +
      `<p>TAKE NOTICE that all parties concerned are required to attend before me at the
      Appeal Registry on the ${dayOf(ad)} at the hour of ${L(d.attendanceTime)} O'clock in the
      forenoon to proceed with settling of the record of the appeal therein.</p>
      <p>Dated at ${L(d.datedAt)} ${dayLine(is)}.</p>` +
      sign('Appeal Registrar'),
      r);
  }

  /* ── Notice of Appeal Fixed (letter to lower court registry) ── */
  function noticeAppealFixed(d, u, r) {
    const ld = d.letterDate ? new Date(d.letterDate + 'T00:00:00')
      .toLocaleDateString('en-GB', {day:'numeric',month:'long',year:'numeric'}) : '';
    const od = splitDate(d.originalDecisionDate);
    const odStr = od.day ? `${od.day}/${od.monthNum}/${od.year4}` : '';
    // Older drafts held the hearing date as three text boxes.
    const hd = splitDate(d.hearingDate);
    const hearingTxt = hd.day ? onDayLine(hd)
      : `on the ${L(d.hearingDay)} day of ${L(d.hearingMonth)} ${L(d.hearingYear)}`;
    const amt = esc(d.depositAmount || '100');
    return shell(u,
      formRef(appealHead(d.appealSession || 'Gombe')) +
      `<div class="doc-letter-meta">
        <span>Ref No: ${L(d.refNo)} &nbsp;&nbsp; Appeals Registry,<br>
        High Court of Justice, Gombe<br>
        Date: ${L(ld)}<br>
        High Court Appeal No: ${L(d.highCourtAppealNo)}</span>
      </div>` +
      `<p>The Registry,<br>${L(d.lowerCourtName)}</p>` +
      `<p>${L(d.applicant)} &mdash; Applicant<br>
      <strong>VS</strong><br>
      ${L(d.respondent)} &mdash; Respondent</p>` +
      `<p>I have to inform you that a Notice of Appeal has been fixed in this Hon. Court
      ${hearingTxt}.</p>
      <p>Against the decision of your Court on ${L(odStr)} in Case/Suit No. ${L(d.lowerCourtSuitNo)}:</p>
      <p>${L(d.lowerApplicant)} Vs ${L(d.lowerRespondent)}</p>
      <ol start="2">
        <li>I have advised the Appellant that he/she must immediately (a) file two copies of the Notice
        of Appeal in your Court and at the same time (b) deposit in your Court the sum of
        N${L(amt)} towards the cost of certified copies of the record.</li>
        <li>Under Order II Rule 4 of the Gombe State High Court (Appeal from Area Court Rules 1960)
        you are required to take the following steps.</li>
        <li>Upon receipt of the two copies of the Notice of Appeal, you are required to serve one copy
        immediately upon the Respondent in civil cases, or upon the Hon. Attorney General in
        criminal cases.</li>
        <li>Upon receipt from the Appellant of the deposit of N${L(amt)} for certified copies of the
        record, you are required to forward to the High Court five (5) certified true copies of the
        record within one month from the date of receipt of the Notice of Appeal, in a file cover
        in the form set out in Form 2 of the First Schedule to the Gombe State High Court (Appeal
        from Area Court Rules 1960).</li>
        <li>Please note that when the Appellant comes to file his/her copies of the Notice of Appeal,
        he/she is required to deposit in your Court at the same time the sum of N${L(amt)} for
        certified copies of the record. Please also note that you are required to comply strictly
        with Rule 4(3) of Order II by forwarding, within one month from the date of receipt of the
        Notice of Appeal, the number of certified true copies of the record requested herein.</li>
      </ol>
      <div style="display:flex; justify-content:space-between; margin-top:20px; font-size:10.5pt;">
        <div>
          <strong>COPY TO:</strong><br>
          ${fmt(d.copyTo)}<br><br>
          <em>Please comply with the instructions<br>in the above paragraphs without delay.</em>
        </div>
        <div style="text-align:center;">
          ${d.registrarName ? fmt(d.registrarName) + '<br>' : ''}(REGISTRAR)<br><strong>HIGH COURT REGISTRY<br>GOMBE</strong><br>
          REF. NO: ${L(d.refNoBottom)}<br>
          GOMBE STATE ${L(d.issueYear)}
        </div>
      </div>`,
      r);
  }

  /* ── Court Order Generator ── */
  function courtOrder(d, u, r) {
    const sd = splitDate(d.sittingDate), is = splitDate(d.issueDate);

    const ord = n => ordinal(n).toUpperCase();
    const DAYS  = ['SUNDAY','MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY'];
    const MONTHS= ['JANUARY','FEBRUARY','MARCH','APRIL','MAY','JUNE',
                   'JULY','AUGUST','SEPTEMBER','OCTOBER','NOVEMBER','DECEMBER'];
    const sDate  = sd.day && sd.year4 ? new Date(d.sittingDate + 'T00:00:00') : null;
    const dayName= sDate ? DAYS[sDate.getDay()] : '';
    const ordDay = sd.day ? ord(parseInt(sd.day, 10)) : '';
    const mthName= sd.monthNum ? (MONTHS[parseInt(sd.monthNum,10)-1] || '') : '';
    const yr4    = sd.year4 || ('20' + (sd.year2 || ''));

    // Judge block: each judge's signature above the judge's name (space to
    // sign by hand until then); the court's seal is placed on the paper.
    function judgeBlock(name, designation) {
      const sig = claimJudgeSignature(name);
      return `<div class="co-judge">` +
        (sig ? sigImage(sig) : `<div class="co-sig-space"></div>`) +
        `<div class="co-judge-name">${esc(name)}</div>` +
        (designation ? `<div style="font-size:9pt">(${esc(designation)})</div>` : '') +
        (sig ? `<div class="doc-sig-meta">Digitally signed ${esc(formatDateTime(sig.signedAt))}</div>` : '') +
        `</div>`;
    }
    // The Registrar signs below the order, after the Judge: their digital
    // signature sits above the name and designation typed on the form.
    function registrarSign() {
      const sig = claimSignature('Registrar');
      const line = `<div class="doc-sign">${esc(d.registrarName || (sig ? sig.name : ''))}<br>(${esc(d.registrarDesignation || 'REGISTRAR')})</div>`;
      return `<div class="doc-sign-wrap">${sig ? `<div class="doc-sign-block">${sigImage(sig)}${line}${sigMeta(sig)}</div>` : line}</div>`;
    }
    const isPanel = d.judgeType === 'panel';
    let judgeLeft = '';
    let judgeFullLine = '';
    if (isPanel) {
      let pj = [];
      try { pj = Array.isArray(d.judges) ? d.judges : JSON.parse(d.judges || '[]'); } catch(e) {}
      judgeLeft = pj.filter(j=>j.name).map(j => judgeBlock(j.name, j.designation)).join('');
    } else {
      judgeLeft = judgeBlock(d.judgeName || '', d.judgeDesignation || 'JUDGE');
      judgeFullLine = `${esc(d.judgeName||'')} (${esc(d.judgeDesignation||'JUDGE')})`;
    }

    // Party labels
    const pMap = {
      'applicant-respondent': ['APPLICANTS','RESPONDENTS'],
      'plaintiff-defendant':  ['PLAINTIFF','DEFENDANT'],
      'appellant-respondent': ['APPELLANTS','RESPONDENTS']
    };
    const [leftRole, rightRole] = pMap[d.partyType] || ['APPLICANTS','RESPONDENTS'];

    // Process preamble
    const pTypeMap = {
      'motion-on-notice':   'MOTION ON NOTICE',
      'ex-parte':           'EX-PARTE MOTION',
      'writ-of-summons':    'WRIT OF SUMMONS',
      'originating-summons':'ORIGINATING SUMMONS',
      'chamber-summons':    'CHAMBER SUMMONS',
      'petition':           'PETITION',
      'other':              'APPLICATION'
    };
    const pLabel = pTypeMap[d.processType] || esc(d.processType || '');
    const pd = splitDate(d.processDate), fd = splitDate(d.filingDate);
    const pdStr = pd.day ? `${pd.day}/${pd.monthNum}/${pd.year4}` : '';
    const fdStr = fd.day ? `${fd.day}/${fd.monthNum}/${fd.year4}` : '';

    const preamble =
      `UPON ${pLabel} dated ${L(pdStr)} filed on the ${L(fdStr)}` +
      (d.applicableRules ? ` brought pursuant to ${fmt(d.applicableRules)}` : '') + `. ` +
      `The learned counsel ${L(d.counselName)} moved the motion praying on behalf of the ` +
      `${esc(d.onBehalfOf||'')} for ${fmt(d.prayer)}.` +
      (d.furtherNarrative ? `<br><br>${fmt(d.furtherNarrative)}` : '');

    // Order items
    let items = [];
    try { items = Array.isArray(d.orderItems) ? d.orderItems : JSON.parse(d.orderItems||'[]'); } catch(e){}
    const itemsHtml = items.length
      ? `<ol>${items.map(it => `<li>${fmt(it.item)}</li>`).join('')}</ol>`
      : `<ol><li>${L('')}</li></ol>`;

    // Additional suits
    const addSuits = d.additionalSuits
      ? d.additionalSuits.split('\n').filter(Boolean)
          .map(s => `<p style="text-align:right;font-weight:700">${esc(s.trim())}</p>`).join('')
      : '';

    // Closing line
    const closingJudge = isPanel
      ? 'THE PANEL OF JUSTICES'
      : (judgeFullLine ? judgeFullLine + ' ' : 'THE HONOURABLE JUDGE ');
    const closingDate = is.day
      ? `${ord(parseInt(is.day,10))} DAY OF ${MONTHS[parseInt(is.monthNum,10)-1]||''} ${is.year4||'20'+(is.year2||'')}`
      : '_____ DAY OF _____________ 20____';

    return shell(u,
      formRef(venue(d, `IN THE GOMBE JUDICIAL DIVISION<br>HOLDEN AT GOMBE`)) +
      `<div style="text-align:center;font-weight:700;font-size:11pt;margin:4px 0">` +
        `ON ${dayName} THE ${ordDay} DAY OF ${mthName}, ${yr4}</div>` +
      `<div style="text-align:center;font-size:11pt;margin:2px 0">` +
        (isPanel ? `<strong>BEFORE THEIR LORDSHIPS:</strong>` : `<strong>BEFORE HIS LORDSHIP: ${esc(d.judgeName||'')}</strong>`) +
      `</div>` +
      `<div style="text-align:right;font-weight:700;margin:8px 0">SUIT NO. ${esc(d.suitNumber||'')}</div>` +
      addSuits +
      `<div class="co-parties">
        <p><strong>BETWEEN:</strong></p>
        <div class="co-party-row">
          <div class="co-party-names">${fmt(d.leftParties)}</div>
          <div class="co-party-role">${leftRole}</div>
        </div>
        <p style="text-align:center"><strong>AND</strong></p>
        <div class="co-party-row">
          <div class="co-party-names">${fmt(d.rightParties)}</div>
          <div class="co-party-role">${rightRole}</div>
        </div>
      </div>` +
      `<table class="co-table">
        <tr>
          <td class="co-left-col"></td>
          <td class="co-right-col">
            <div class="co-order-title">${esc(d.orderHeading||'COURT ORDER')}</div>
            <p class="co-preamble">${preamble}</p>
          </td>
        </tr>
        <tr>
          <td class="co-left-col" style="vertical-align:top;padding-top:4px;">${judgeLeft}</td>
          <td class="co-right-col">
            <div class="co-it-is-ordered">IT IS HEREBY ORDERED THAT;</div>
            <div class="co-items">${itemsHtml}</div>
          </td>
        </tr>
      </table>` +
      `<div class="co-closing">THE ORDER IS GIVEN UNDER THE HAND AND SEAL OF ${closingJudge}<br>
        DATED THE ${closingDate}.</div>` +
      registrarSign(),
      r);
  }

  /* ============================================================
   * EXECUTION UNIT — 14 form renderers
   * ============================================================ */

  /* shared letter helpers */
  function letterMeta(d) {
    return `<div class="doc-letter-meta">
      <span>Our Ref: ${L(d.ourRef)}</span>
      <span>Date: ${L(d.letterDate ? (new Date(d.letterDate + 'T00:00:00')).toLocaleDateString('en-GB', {day:'numeric',month:'long',year:'numeric'}) : '')}</span>
    </div>`;
  }
  function letterTo(name, address) {
    const addrHtml = fmt(address);
    return `<div class="doc-letter-to"><strong>${fmt(name)},</strong><br>${addrHtml}</div>`;
  }
  function letterSubject(text) {
    return `<div class="doc-letter-subject"><u><strong>${esc(text)}</strong></u></div>`;
  }
  function letterBody(...paras) {
    return paras.map(p => `<p class="doc-letter-para">${p}</p>`).join('');
  }
  function letterSign(name, role1, role2) {
    const sig = claimSignature(role1);
    const line = `<div class="doc-sign">${esc(sig ? sig.name : name)}<br>${esc(role1)}${role2 ? '<br>' + esc(role2) : ''}</div>`;
    return `<div class="doc-letter-sign">
      <div class="doc-sign-wrap">${sig ? `<div class="doc-sign-block">${sigImage(sig)}${line}${sigMeta(sig)}</div>` : line}</div>
    </div>`;
  }

  /* 1 ── Affidavit of Service (Execution) */
  function exAffidavitOfService(d, u, r) {
    const sv = splitDate(d.serviceDate), sw = splitDate(d.swornDate), pr = splitDate(d.processDate);
    return shell(u,
      formRef(`IN THE GOMBE JUDICIAL DIVISION<br>HOLDEN AT GOMBE`) +
      title('AFFIDAVIT OF SERVICE') +
      caseLine('Suit No.', d.suitNumber) +
      parties(d.plaintiff, 'Plaintiff', d.defendant, 'Defendant') +
      `<p>I, ${L(d.bailiffName)}, Bailiff of the High Court of Justice, Gombe State, make oath and say that
      ${onDayLine(sv)} at ${L(d.serviceTime)} o'clock I served upon ${L(d.servedUpon)}
      a ${L(d.processDescription)} in Suit No. ${L(d.processSuitNo)} dated ${L(pr.day ? `${pr.day} ${pr.month} ${pr.year4}` : '')},
      a true copy whereof is hereunto annexed, issued out of this Court at ${L(d.issuedAt)}
      upon the complaint/application of ${L(d.complaintOf)},
      by delivering the same personally to ${L(d.deliveredTo)}
      of ${L(d.recipientAddress)}
      at ${L(d.placeOfService)}.</p>
      <p>Before the day I served the process, I did not know ${L(d.unknownPerson)}
      personally, but after he/she was pointed out to me by ${L(d.pointedOutBy)},
      I asked him/her if he/she was ${L(d.askedIdentity)}
      and he/she said that he/she was ${L(d.identityResponse)}.</p>` +
      sign('DEPONENT') +
      `<p>Sworn to at ${L(d.swornAt)}</p>
      <p>${dayLine(sw).replace(/^this/, 'This')}</p>
      <div class="doc-beforeme">Before me</div>` +
      sign('Commissioner for Oaths'),
      r);
  }

  /* 2 ── Writ of Attachment and Sale (Movable/Immovable Property) */
  function writAttachmentImmovable(d, u, r) {
    const jd = splitDate(d.judgmentDate), is = splitDate(d.issueDate);
    const propCat = d.propertyCategory === 'movable' ? 'Movable Property' : 'Immovable Property';
    const propAdj = d.propertyCategory === 'movable' ? 'movable' : 'immovable';
    return shell(u,
      formRef('FORM II · ORDER 19 RULE 7') +
      title('WRIT OF ATTACHMENT AND SALE') +
      `<div class="doc-title" style="font-size:11pt;font-weight:normal;">(${propCat})</div>` +
      caseLine('No.', d.writNo) +
      (d.suitNumber ? caseLine('Suit No.', d.suitNumber) : '') +
      `<p>In the ${L(d.courtName)} Court No. ${L(d.courtNo)}</p>` +
      parties(d.plaintiff, 'Plaintiff', d.defendant, 'Defendant') +
      `<p><em>(If more than one, all should be named)</em>. To all Bailiffs and Messengers of this Court.</p>
      <p>Whereas the above named ${L(d.judgmentCreditorsName)} obtained a judgment against the above named
      ${L(d.judgmentDebtorName)} in this Court sitting at ${L(d.courtSittingAt)} ${onDayLine(jd)}
      for the payment of N${L(d.judgmentSum)}${(d.installmentAmount || d.installmentPeriod) ?
        ` by instalments of N${L(d.installmentAmount)} for every ${L(d.installmentPeriod)}` : ''}. And subsequent costs have been incurred and
      allowed by the Court amounting to N${L(d.subsequentCosts)}. And whereas default has been made in the
      payment of the sum of N${L(d.defaultSum)} payable by the above named ${L(d.debtorPayableBy)}.
      And whereas a Writ has been issued by this Court for the attachment and sale of the movable property
      of the said ${L(d.movablePropertyDebtor)}, but the execution of such Writ has failed to realise the
      full amount due from the said ${L(d.movablePropertyDebtor)} in pursuance of the said Judgment/Order.
      You are hereby commanded forthwith to levy the sum of N${L(d.levyAmount)} still remaining due to the
      above named ${L(d.remainingDueTo)} under the said Judgment/Order together with the costs of this Writ
      and the costs of executing the same by the attachment of the ${propAdj} property of the said
      ${L(d.propertyOwner)} wheresoever such property may be found within the area of jurisdiction of this
      Court and to make a report of what you have done under this Writ immediately upon execution thereof.</p>
      <p>DATED ${dayLine(is)}.</p>` +
      sign('HON. JUDGE'),
      r);
  }

  /* 3 ── Writ of Possession of Property (Ejectment) Form M */
  function writPossessionProperty(d, u, r) {
    const cd = splitDate(d.courtDate), is = splitDate(d.issueDate);
    // Drafts made before the choice existed: Appellant / Respondent, with
    // the Respondent entitled.
    const terms = { judgment: ['Judgment Creditor', 'Judgment Debtor'], suit: ['Plaintiff', 'Defendant'],
      appeal: ['Appellant', 'Respondent'] }[d.partyTerms] || ['Appellant', 'Respondent'];
    const firstEntitled = d.entitledParty === 'first';
    const entitled = firstEntitled ? terms[0] : terms[1];
    const other = firstEntitled ? terms[1] : terms[0];
    return shell(u,
      formRef('IN THE GOMBE JUDICIAL DIVISION<br>HOLDEN AT GOMBE') +
      formRef('FORM M') +
      title('WRIT OF POSSESSION OF PROPERTY (EJECTMENT)') +
      (d.suitNumber ? caseLine('Suit No.', d.suitNumber) : '') +
      parties(d.appellant, terms[0], d.respondent, terms[1]) +
      `<p><strong>WHEREAS</strong> at the Court Holden at Gombe ${onDayLine(cd)}, it was adjudged that the
      ${esc(entitled)} is entitled to possession of the property situated at ${L(d.propertyAddress)}${d.houseScheme ?
        `, ${L(d.houseScheme)} House Scheme,` : ''} and it was ordered that:</p>
      <ol>
        <li>The ${esc(other)} and/or his/her tenant (in occupation) be ejected from the said property.</li>
        <li>The ${esc(other)} and/or any person claiming through him/her is restrained from trespassing on or
        further interfering with the ${esc(entitled)}'s possession of the said property.</li>
      </ol>
      <p><strong>AND WHEREAS</strong> the ${esc(other)}/Tenant to wit ${L(d.appellantTenant)} has not obeyed the said order.</p>
      <p>These are therefore to authorise and require you forthwith to give possession of the said
      property to the ${esc(entitled)}.</p>
      <p>Dated ${dayLine(is)}.</p>` +
      sign('JUDGE'),
      r);
  }

  /* 4 ── Writ of Possession of Child/Children Form M */
  function writPossessionChildren(d, u, r) {
    const cd = splitDate(d.courtDate), is = splitDate(d.issueDate);
    // Parties are Judgment Creditor / Judgment Debtor unless the form says
    // Plaintiff / Defendant (drafts made before the choice existed).
    const judgmentTerms = d.partyTerms ? d.partyTerms === 'judgment' : false;
    const creditor = judgmentTerms ? 'Judgment Creditor' : 'Plaintiff';
    const debtor   = judgmentTerms ? 'Judgment Debtor' : 'Defendant';
    const entitled = d.entitledParty === 'debtor' ? debtor : creditor;
    const entitledName = d.entitledParty === 'debtor' ? d.defendant : d.plaintiff;
    return shell(u,
      formRef('IN THE GOMBE JUDICIAL DIVISION<br>HOLDEN AT GOMBE') +
      formRef('FORM M') +
      title('WRIT OF POSSESSION OF CUSTODY OF CHILD/CHILDREN') +
      (d.suitNumber ? caseLine('Suit No.', d.suitNumber) : '') +
      parties(d.plaintiff, creditor, d.defendant, debtor) +
      `<p><strong>WHEREAS</strong> at the Court Holden at Gombe ${onDayLine(cd)}, it was adjudged that
      the ${esc(entitled)} is entitled to possession of the Child/Children living in ${L(d.childrenResidence)}.</p>
      <p>The Child/Children ordered that:</p>
      <ol>
        <li>The ${esc(debtor)} and/or any person (in custody) of the said Child/Children.</li>
        <li>The ${esc(debtor)} and/or any person claiming through him/her is enjoined from custody or further
        interfering with the ${L(entitledName)}'s Possession of the said Child/Children custody.</li>
      </ol>
      <p><strong>AND WHEREAS</strong> the ${esc(debtor)} to wit ${L(d.defendantPerson)} has not obeyed the said order.</p>
      <p>These are therefore to authorise and require you forthwith to give possession of the said
      Child/Children to the ${L(d.custodyReceiver)}.</p>
      <p>Dated ${dayLine(is)}.</p>` +
      sign('JUDGE'),
      r);
  }


  /* 5 ── Writ of Possession of Premises Form M */
  function writPossessionPremises(d, u, r) {
    const jd = splitDate(d.judgmentDate), is = splitDate(d.issueDate);
    const propType = esc(d.propertyType || 'House/Plot/Farmland');
    // Drafts made before the choice existed print Plaintiff / Defendant.
    const judgmentTerms = d.partyTerms === 'judgment';
    const creditor = judgmentTerms ? 'Judgment Creditor' : 'Plaintiff';
    const debtor   = judgmentTerms ? 'Judgment Debtor' : 'Defendant';
    const other = d.entitledParty === 'debtor' ? creditor : debtor;
    return shell(u,
      formRef('IN THE GOMBE JUDICIAL DIVISION<br>HOLDEN AT GOMBE') +
      formRef('FORM M') +
      title('WRIT OF POSSESSION OF PREMISES') +
      (d.suitNumber ? caseLine('Suit No.', d.suitNumber) : '') +
      parties(d.plaintiff, creditor, d.defendant, debtor) +
      `<p><strong>WHEREAS</strong> at the Court Holden at ${L(d.courtHoldingAt)} ${onDayLine(jd)}
      it was adjudged that ${L(d.partyEntitled)} is entitled to possession of the property
      (${propType}) situated at ${L(d.propertyAddress)}.</p>
      <p><strong>And it is ordered that:</strong></p>
      <ol>
        <li>The ${esc(other)} and/or his/her tenant (in occupation) be ejected
        from the said ${propType.toLowerCase()}.</li>
        <li>The ${esc(other)} and/or any person claiming through him/her is
        restrained from trespassing on or further interfering with the ${L(d.partyEntitled)}'s
        possession of the said ${propType.toLowerCase()}.</li>
      </ol>
      <p><strong>AND WHEREAS THE ${esc(other.toUpperCase())} TO WIT</strong>
      ${L(d.defaultingParty)} has not obeyed the said order. These are therefore to authorise and
      require you forthwith to give possession of the said ${propType.toLowerCase()} to ${L(d.beneficiary)}.</p>
      <p>Dated ${dayLine(is)}.</p>` +
      sign('JUDGE'),
      r);
  }

  /* 6 ── Judgment Summons */
  function judgmentSummons(d, u, r) {
    const ad = splitDate(d.applicationDate), jod = splitDate(d.judgmentOrderDate),
          con = splitDate(d.committedOn);
    return shell(u,
      formRef('JUDGMENTS 3, 13 AND 55 (PRAECIPE)') +
      title('JUDGMENT SUMMONS') +
      `<div class="doc-kv"><strong>No. of Plaint/Suit:</strong> ${L(d.suitNo)}</div>
      <div class="doc-kv"><strong>No. of Judgment Summons:</strong> ${L(d.noJudgmentSummons)}</div>
      <div class="doc-kv"><strong>No. of Order of Commitment:</strong> ${L(d.noOrderCommitment)}</div>
      <div class="doc-kv"><strong>Plaintiff's Name in Full:</strong> ${L(d.plaintiffName)}</div>
      <div class="doc-kv"><strong>Residence and Occupation or Description:</strong><br>${fmt(d.plaintiffResidence)}</div>
      <div class="doc-kv"><strong>Full Names and Addresses of All Defendants (with occupations if known):</strong><br>${fmt(d.defendantDetails)}</div>
      <p><em>Note: A separate order of warrant must be issued against every defendant required to be arrested.</em></p>
      <div class="doc-kv"><strong>Name of Defendant Against Whom Order of Commitment Was Made:</strong><br>${L(d.commitmentDefendant)}</div>
      <div class="doc-kv"><strong>Address and Occupation or Description:</strong><br>${fmt(d.commitmentDefendantAddress)}</div>
      <p>I apply for the issue of ${L(d.applicationFor)}.</p>
      <p>I am aware that, if I do not prove to the satisfaction of the Court at the hearing that the
      defendant has, or has had since the date of the judgment/order, the means to pay the sum in
      respect of which he/she has made default, I may have to pay the costs of this summons.</p>` +
      sign('Judgment Creditor / Solicitor for Judgment Creditor') +
      `<div class="doc-kv"><strong>Solicitor's Address:</strong><br>${fmt(d.solicitorAddress)}</div>
      <hr style="border:1px solid #ccc; margin:16px 0;">
      <div class="doc-preaciple">
        <p><strong><em>To be completed by the Registrar:</em></strong></p>
        <div class="doc-kv"><strong>Ledger Folio:</strong> ${L(d.ledgerFolio)} &nbsp;&nbsp;
          <strong>Date of Judgment/Order:</strong> ${L(jod.day ? (jod.day + ' ' + jod.month + ' ' + jod.year4) : '')}</div>
        <div class="doc-kv">Committed on ${L(d.committedOn ? (con.day + ' ' + con.month + ' ' + con.year4) : '')}
          for ${L(d.committedFor)}</div>
        <div class="doc-kv">Order Suspended for ${L(d.orderSuspendedFor)}
          on payment of ${L(d.suspendedOnPayment)}</div>
        <div class="doc-kv">Subsistence allowance ${L(d.subsistenceAllowance)} per diem
          ${L(d.paidBeforeWarrant)} to be paid before issue of warrant</div>
        <div class="doc-kv">Date and time of application: the ${dayOf(ad)}
          at ${L(d.applicationTime)}</div>
      </div>`,
      r);
  }

  /* 7 ── Notice of Attachment (Form 41) */
  function noticeOfAttachment(d, u, r) {
    const is = splitDate(d.issueDate);
    return shell(u,
      formRef('JUDICIAL FORM 41<br>IN THE GOMBE JUDICIAL DIVISION') +
      title('NOTICE OF ATTACHMENT') +
      caseLine('Suit No.', d.suitNumber) +
      parties(d.plaintiff, 'Plaintiff', d.defendant, 'Defendant') +
      `<p>To the Defendant.</p>
      <p><strong>TAKE NOTICE</strong> that a writ has been issued for the attachment and sale of your
      ${L(d.attachedProperty)} in execution of the judgment/order obtained against you in this action/matter
      and the amount for which it has been issued is stated below.</p>
      <p><strong>AND TAKE NOTICE</strong> that your ${L(d.attachedProperty)} is hereby Attached and you are
      prohibited from selling the same or any right or interest therein.</p>
      <p>If you pay to the Bailiff the total amount to be levied, as stated below, within an hour after
      the service of this notice you will incur no further fees or expenses.</p>
      <p>Otherwise, you may be liable to pay the Sheriff a fee of ${L(d.possessionFee || 'Two kobo')} daily for keeping possession of
      the property and also the reasonable expenses, if any, of feeding animals, until the amount to be levied,
      together with the amount of such fees and expenses, is paid, or the property is sold.</p>
      <p>If you do not pay the amount to be levied and any fees and expenses subsequently incurred, the
      property will be sold; any amount that remains unpaid together with costs of sale will be deducted
      from the proceeds and the balance, if any, will be paid to you.</p>
      <p>Your ${L(d.attachedProperty)} will not be sold until after ${L(d.propertyDaysCount)} days
      next following the day on which it was attached unless it is of a perishable nature or at your request.</p>
      <table class="doc-table" style="width:50%;margin-left:auto;">
        <tr><td>Amount for which the writ has been issued</td><td>N${L(d.writAmount)}</td></tr>
        <tr><td>Fees on issue of the writ cost</td><td>N${L(d.writCostFee)}</td></tr>
        <tr><td>Total amount to be levied exclusive of fees</td><td>N${L(d.totalAmountLevied)}</td></tr>
        <tr><td>Expenses incurred after attachment</td><td>N${L(d.expensesAfterAttachment)}</td></tr>
      </table>
      <p>Dated ${dayLine(is)}.</p>` +
      sign('REGISTRAR'),
      r);
  }

  /* 8 ── Statutory Notice for Public Auction */
  function statutoryNoticeAuction(d, u, r) {
    const ld = d.letterDate ? new Date(d.letterDate + 'T00:00:00').toLocaleDateString('en-GB',
      {day:'numeric',month:'long',year:'numeric'}) : '';
    return shell(u,
      letterMeta(d) +
      letterTo(d.recipientName, d.recipientAddress) +
      letterSubject(`STATUTORY NOTICE FOR PUBLIC AUCTION (MOVABLE/IMMOVABLE): ${esc(d.suitTitle)}${d.suitNumber ? ` (SUIT NO. ${esc(d.suitNumber)})` : ''}`) +
      letterBody(
        `You may recall that your ${esc(d.propertyCategory === 'movable' ? 'movable property' : 'immovable property')} was attached in compliance with the Judgment of ${L(d.courtName)}.`,
        `Take notice that you are hereby given ${L(d.noticeDays)} days from the date you are served with
        this notice to come and satisfy the judgment sum. If you fail to do so within the said
        ${L(d.noticeDays)} days, your property shall be sold by public auction.`
      ) +
      letterSign(d.chiefBailiffName || '', 'Chief Bailiff', 'For: Deputy Sheriff'),
      r);
  }

  /* 9 & 11 ── Request for Security Personnel (NSCDC / Police — shared renderer) */
  function requestSecurityPersonnel(d, u, r) {
    const isPolice = r.formType === 'request-police-assistance';
    const subject  = 'REQUEST FOR PERSONNEL'; // no number of personnel, also on older drafts that gave one
    return shell(u,
      letterMeta(d) +
      letterTo(
        d.recipientTitle || '',
        [d.recipientDivision, d.recipientAddress].filter(Boolean).join(',\n')
      ) +
      letterSubject(`${subject}: ${esc(d.suitTitle)} — SUIT NO. ${esc(d.suitNumber)}`) +
      letterBody(
        'The above subject matter refers.',
        `We write to apply for the above underlined subject matter; this is to enable our office to enforce
        the judgment of ${L(d.courtName)}.`,
        `The enforcement is to take place at ${L(d.enforcementLocation)}.`,
        `Attached herewith ${isPolice ? 'is a copy of the Court Orders and writs of attachment' :
          'is a writ of fi. fa. and the Court Order'} for your record purposes.`,
        'Thank you.'
      ) +
      letterSign(d.chiefBailiffName || '', 'Chief Bailiff', 'For: Deputy Sheriff'),
      r);
  }

  /* 10 ── Public Auction Receipt */
  function publicAuctionReceipt(d, u, r) {
    const rd = splitDate(d.receiptDate);
    return shell(u,
      title('HIGH COURT PUBLIC AUCTION RECEIPT') +
      (d.suitNumber ? caseLine('Suit No.', d.suitNumber) : '') +
      `<p>Received from ${L(d.receivedFrom)}</p>
      <p>The sum of ${L(d.sumAmount)}</p>
      <p>Being payment for ${L(d.beingPaymentFor)}</p>
      <p>DATED THIS ${dayOf(rd).toUpperCase()}.</p>` +
      signGrid([
        ['CHIEF BAILIFF', d.chiefBailiffName], ['DEPUTY SHERIFF', d.deputySheriffName, 'Director of Litigation'],
        ['CHIEF REGISTRAR', d.chiefRegistrarName]
      ]),
      r);
  }

  /* 12 ── Notice to Vacate After Sale */
  function noticeToVacate(d, u, r) {
    const propType = esc(d.propertyType || 'property');
    return shell(u,
      letterMeta(d) +
      letterTo(d.recipientName, d.recipientAddress) +
      letterSubject(`RE: CASE OF ${esc(d.caseTitle)}${d.suitNumber ? ` (SUIT NO. ${esc(d.suitNumber)})` : ''}`) +
      letterBody(
        `Pursuant to the judgment given against you for the payment of the sum of
        N${L(d.judgmentSum)} to the judgment creditor(s), which you failed to pay, resulting in the
        attachment and sale of your ${propType} located at ${L(d.propertyAddress)}, Gombe State,
        you are hereby put on notice to vacate the said ${propType} and its appurtenances within
        ${L(d.noticeDays)} days of the receipt of this notice.`,
        `Take further notice that your failure to comply with the terms of this notice will result
        in your forcible ejection.`
      ) +
      letterSign(d.chiefBailiffName || '', 'Chief Bailiff', 'For: Deputy Sheriff'),
      r);
  }

  /* 13 ── Writ of Attachment and Sale of Goods */
  function writAttachmentGoods(d, u, r) {
    const jd = splitDate(d.judgmentDate), dd = splitDate(d.defaultDate),
          is = splitDate(d.issueDate);
    // The field holds the division's name ("Gombe"); older drafts may hold
    // "Gombe Judicial Division", which must not print the words twice, or a
    // court number typed in the division box ("No. 9"), which is the court.
    let division = String(d.judicialDivision || '').replace(/\s*judicial\s+division\s*$/i, '').trim();
    const courtNo = (v) => String(v || '').trim().replace(/^(high\s*)?(court\s*)?(no\.?\s*)?/i, '').trim();
    let court = courtNo(d.courtNumber);
    if (/^(high\s*)?(court\s*)?(no\.?\s*)?\d+$/i.test(division)) { court = court || courtNo(division); division = 'Gombe'; }
    return shell(u,
      formRef('JUDGMENTS FORM 4, 5, 6 AND 27') +
      title('WRIT OF ATTACHMENT AND SALE OF GOODS') +
      `<p>In the High Court of Justice of the ${L(division)} Judicial Division${court ? `, High Court No. ${L(court, 'short')}` : ''}.</p>` +
      parties(d.plaintiff, 'Plaintiff', d.defendant, 'Defendant') +
      caseLine('Plaint/Suit No.', d.suitNo) +
      `<p><strong>WHEREAS</strong> ${onDayLine(jd)} ${fmt(d.judgmentDetails)}</p>
      <p><strong>AND WHEREAS</strong> default has been made in payment according to the said judgment/order
      and upon the application of the Plaintiff it was ${onDayLine(dd)}.</p>
      <p>Ordered that execution should issue for sum of N: ${L(d.executionSumNaira)} : k: ${L(d.executionSumKobo)}
      being part of the sum of N: ${L(d.totalSumNaira)} : k: ${L(d.totalSumKobo)} remaining unpaid.</p>
      <p>These are therefore to require and order you forthwith to make and levy the amount due to the
      ${L(d.creditorName)} (Judgment Creditor) under the said judgment/order together with the cost of the writ and the cost
      of executing the same, by distress and sale of the goods and chattels of the ${L(d.debtorName)} (Judgment Debtor)
      wheresoever they may be found within the ${L(division)} Judicial Division (except the
      wearing apparel and bedding of him/her and his/her family, and the tools and implements of his/her
      trade, to the value of ${L(d.exemptValue || 'five pounds')}) and also by seizing and taking any money, bank notes, cheques, bills
      of exchange, promissory notes, bonds or securities for money belonging to the ${L(d.debtorName)}
      which may be found there, or such part or so much thereof as may be sufficient to satisfy this
      execution, and to bring what you shall have so levied into court and to make return of what you have
      done under this writ immediately upon the execution thereof.</p>
      <p>Dated ${dayLine(is)}.</p>` +
      sign('Judge / Magistrate') +
      `<div class="doc-preaciple">
        <p><strong>To the Sheriff:</strong></p>
        <table class="doc-table" style="width:50%;margin-left:auto;">
          <tr><td>Amount/cost remaining due</td><td>N: ${L(d.amountCostRemaining)} : k</td></tr>
          <tr><td>Fees on issue of this writ</td><td>N: ${L(d.feesOnIssue)} : k</td></tr>
          <tr><td>Total amount to be levied exclusive of further cost</td><td>N ${L(d.totalAmountLevied)}</td></tr>
        </table>
      </div>`,
      r);
  }

  /* 14 ── Writ of Possession of Certificate of Occupancy */
  function writPossessionOccupancy(d, u, r) {
    const cd = splitDate(d.courtDate), is = splitDate(d.issueDate);
    const suitTerms = d.partyTerms === 'suit';
    const creditor = suitTerms ? 'Plaintiff' : 'Judgment Creditor';
    const debtor   = suitTerms ? 'Defendant' : 'Judgment Debtor';
    return shell(u,
      formRef('IN THE GOMBE JUDICIAL DIVISION<br>HOLDEN AT GOMBE') +
      title('WRIT OF POSSESSION OF CERTIFICATE OF OCCUPANCY') +
      (d.suitNumber ? caseLine('Suit No.', d.suitNumber) : '') +
      parties(d.plaintiff, creditor, d.defendant, debtor) +
      `<p><strong>WHEREAS</strong> at the Court Holden at Gombe ${onDayLine(cd)}, it was adjudged that the
      ${esc(creditor)} is entitled to possession of the Certificate of Occupancy ${L(d.coDescription)},
      and it was ordered that:</p>
      <ol>
        <li>The ${esc(debtor)}(s) is/are hereby ordered to release and surrender the Certificate of
        Occupancy to the ${esc(creditor)}.</li>
      </ol>
      <p><strong>AND WHEREAS THE ${esc(debtor.toUpperCase())} TO WIT</strong> ${L(d.judgmentDebtorName)}
      has not obeyed the said order. These are therefore to authorise and require you forthwith to deliver
      the said Certificate of Occupancy to ${L(d.beneficiary)}.</p>
      <p>Dated ${dayLine(is)}.</p>` +
      sign('JUDGE'),
      r);
  }

  /* ── Appeals — Criminal and Civil Appeal Notice (Form 97, Order 43 Rule 2) ── */
  function appealNotice(d, u, r) {
    const isCriminal = r.formType === 'criminal-appeal-notice';
    const dd = splitDate(d.dateOfDecision), is = splitDate(d.issueDate);

    // Grounds wording differs between criminal and civil
    const groundsBody = isCriminal
      ? `That the decision of ${L(d.groundsDecisionBody)} is unreasonable, unwarranted and cannot be
         supported having regard to the evidence adduced before the court.`
      : `That the decision of ${L(d.groundsDecisionBody)} cannot be supported having regard to the
         weight of evidence adduced before the court.`;

    return shell(u,
      formRef('FORM 97 · ORDER 43 RULE 2<br>' + appealHead(d.appealSession || 'Gombe')) +
      title(isCriminal ? 'NOTICE OF CRIMINAL APPEAL' : 'NOTICE OF CIVIL APPEAL') +
      `<p>The Registrar,<br>${fmt(d.registrarAddress)}</p>
      <p>This is to give notice of appeal against the decision of the: ${L(d.decisionCourt)},
      details of which are as follows:</p>
      <p>1. Date of Decision: ${L(dd.day ? dd.day + ' ' + dd.month + ' ' + dd.year4 : '')}</p>
      <p>2. Name of Parties:</p>` +
      parties(d.appellant, 'Appellant', d.respondent, 'Respondent') +
      `<p>3. Offence (in Criminal case) or Claim (in Civil matters):<br>
      ${fmt(d.offenceOrClaim)}</p>
      <p>4. Sentence (in Criminal cases) or Orders (in Civil matters):<br>
      ${fmt(d.sentenceOrOrders)}</p>` +
      `<div style="margin:14px 0"><strong>MY/OUR GROUNDS OF APPEAL ARE:</strong></div>` +
      `<p>${groundsBody}</p>
      <p>That more grounds will be filed upon receipt of the record of proceedings.
      ${d.additionalGrounds ? '<br>' + fmt(d.additionalGrounds) : ''}</p>
      <p>DATE: ${dayLine(is)}.</p>
      <div class="doc-twosign">
        <div class="doc-sign">${fmt(d.respondentAddress)}<br>(RESPONDENT ADDRESS)</div>
        <div class="doc-sign">${esc(d.appellantPractitioner || '')}<br>(APPELLANT / LEGAL PRACTITIONER)</div>
      </div>`,
      r);
  }

  function generic(d, u, r, def) {
    const rows = (def && def.schema ? def.schema : []).filter(s => s.name)
      .map(s => `<div class="doc-kv"><strong>${esc(s.label)}:</strong> ${fmt(d[s.name])}</div>`).join("");
    return shell(u, title(def ? def.label : "FORM") + rows + sign("Registrar / Authorised Officer"), r);
  }

  // Render the formal document HTML for a record.
  function render(record, unitName, def) {
    _doc = { signatures: (record.signatures || []).map(s => ({ ...s })) };
    try {
      const t = TEMPLATES[record.formType];
      return t ? t(record.data || {}, unitName, record) : generic(record.data || {}, unitName, record, def);
    } finally { _doc = null; }
  }

  // Wait until signature, seal and QR images have loaded, so the printout
  // never goes out with a blank where a signature should be.
  function imagesReady(root) {
    const imgs = Array.from(root.querySelectorAll("img"));
    return Promise.all(imgs.map(img => (img.complete ? Promise.resolve()
      : new Promise(res => { img.onload = img.onerror = res; setTimeout(res, 8000); }))));
  }

  // Send a record to the printer via the dedicated print root. A signed
  // document passes its saved copy as markup, so it prints exactly as signed.
  // One form, one A4 page: a form that runs a little over (long grounds, a
  // long address) is shrunk evenly to fit, down to 80% at most, rather than
  // spilling its signature, QR block or footer onto a second sheet. Longer
  // documents (a long cause list) still run on, at 80%. Measured at A4 width
  // with the screen's spacing, which is a little looser than print's.
  const A4_HEIGHT = 1123, FIT_TARGET = 1070, MIN_ZOOM = 0.8;
  function fitToPage(root) {
    const page = root && root.querySelector(".court-doc");
    if (!page) return 1;
    const before = root.getAttribute("style");
    root.style.cssText = "display:block;position:absolute;left:-10000px;top:0;visibility:hidden";
    const z = fitDoc(page);
    if (before === null) root.removeAttribute("style"); else root.setAttribute("style", before);
    return z;
  }
  // Shrink one document to its sheet; it must be measurable (on the page).
  function fitDoc(page) {
    page.style.zoom = ""; page.style.width = "";
    page.style.maxWidth = "none";
    // A landscape form (the Registrar's Certificate) on a sideways A4 sheet.
    const wide = page.classList.contains("court-doc--landscape");
    const W = wide ? 1123 : 794, TARGET = wide ? 755 : FIT_TARGET;
    if (wide) page.style.width = `${W}px`;
    const height = () => page.getBoundingClientRect().height;
    let h = height(), z = 1;
    if (h > TARGET) {
      z = Math.max(MIN_ZOOM, TARGET / h);
      for (let i = 0; i < 8; i++) {
        page.style.zoom = String(z);
        page.style.width = `${Math.round(W / z)}px`; // still the full width of the sheet
        if (height() <= TARGET || z <= MIN_ZOOM) break;
        z = Math.max(MIN_ZOOM, z - 0.02);
      }
    }
    return z;
  }

  async function print(record, unitName, def, markup) {
    let root = document.getElementById("print-root");
    if (!root) { root = document.createElement("div"); root.id = "print-root"; document.body.appendChild(root); }
    root.innerHTML = markup || render(record, unitName, def);
    await imagesReady(root);
    const missing = Array.from(root.querySelectorAll("img.doc-sig-img")).filter(i => !i.naturalWidth);
    if (missing.length) {
      root.innerHTML = "";
      throw new Error("A signature image could not be loaded. Check the connection and try again.");
    }
    fitToPage(root);
    // A landscape form prints on a sideways sheet.
    const sideways = root.querySelector(".court-doc--landscape") ? Object.assign(document.createElement("style"), { textContent: "@page { size: A4 landscape; margin: 0; }" }) : null;
    if (sideways) document.head.appendChild(sideways);
    document.body.classList.add("is-printing");
    const cleanup = () => { document.body.classList.remove("is-printing"); root.innerHTML = ""; if (sideways) sideways.remove(); window.removeEventListener("afterprint", cleanup); };
    window.addEventListener("afterprint", cleanup);
    window.print();
    setTimeout(cleanup, 1000);
  }

  // Several documents in one print job, each on its own sheet (a landscape
  // one on a sideways sheet). docs: the markup of each, in order.
  async function printMany(docs) {
    let root = document.getElementById("print-root");
    if (!root) { root = document.createElement("div"); root.id = "print-root"; document.body.appendChild(root); }
    root.innerHTML = docs.map(h => `<div class="print-page">${h}</div>`).join("");
    await imagesReady(root);
    root.style.cssText = "display:block;position:absolute;left:-10000px;top:0;visibility:hidden";
    root.querySelectorAll(".print-page").forEach(p => {
      const doc = p.querySelector(".court-doc");
      if (!doc) return;
      if (doc.classList.contains("court-doc--landscape")) p.classList.add("print-page--wide");
      fitDoc(doc);
    });
    root.removeAttribute("style");
    document.body.classList.add("is-printing");
    const cleanup = () => { document.body.classList.remove("is-printing"); root.innerHTML = ""; window.removeEventListener("afterprint", cleanup); };
    window.addEventListener("afterprint", cleanup);
    window.print();
    setTimeout(cleanup, 1000);
  }

  // The first page of a set of samples: what they are, and the list.
  function sampleCover(items) {
    const rows = items.map(x => `<tr><td>${x.no}</td><td>${esc(x.def.label)}</td><td>${esc(x.module)}</td></tr>`).join("");
    return `<article class="court-doc court-doc--marked" data-watermark="SAMPLE">${masthead("Directorate of ICT")}` +
      title("SAMPLE FORMS FOR REVIEW") +
      `<p>These are samples of the forms of the GSHC Registry System, filled in as staff would fill them, for review by the Honourable Judges and the registry. They are not court documents. All names, numbers and addresses in them are fictitious.</p>
      <p>To suggest a correction, write the sample number shown at the top right of the page, and the change. For example: "Sample ${items[0] ? items[0].no : 1}, paragraph 2: replace ... with ...".</p>
      <table class="doc-table doc-table--compact"><thead><tr><th>Sample</th><th>Form</th><th>Unit</th></tr></thead><tbody>${rows}</tbody></table>
      <footer class="doc-footer"><span>Printed ${esc(formatDateTime(new Date().toISOString()))}. ${items.length} form${items.length === 1 ? "" : "s"}.</span><span>Powered by the Directorate of ICT, Gombe State High Court of Justice</span></footer></article>`;
  }

  window.App.output = { render, print, printMany, sampleCover, fitToPage, splitDate, formatDateTime };
})();
