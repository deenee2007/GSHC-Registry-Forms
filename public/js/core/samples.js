/*
 * public/js/core/samples.js — sample forms for review (administrators).
 *
 * Every form filled with a worked example, to print for the judges and
 * staff to read and suggest corrections. All names, numbers and addresses
 * are fictitious. Nothing here is saved: the samples are drawn by the same
 * templates as the real forms (App.output.render) with status "sample",
 * which puts the SAMPLE watermark, a sample QR code that leads to no record,
 * and the sample's number in the corner of each page.
 *
 * The forms follow a few stories, so a set reads like real case files:
 *   GM/45/2026   civil: Alhaji Musa Danladi Bello v. Garba Yakubu Tela, High Court No. 3
 *   GM/18c/2026  criminal: The People of Gombe State v. Ibrahim Sani Kumo
 *   GMA/3/2026   an appeal from the Upper Area Court, Gombe
 *   GM/MR/112/2026  the marriage of Abdullahi Musa Gidado and Hauwa'u Ibrahim Dukku
 * A form added later with no sample here is filled from its own labels.
 */
(function () {
  'use strict';
  window.App = window.App || {};

  const COURT = 'High Court No. 3, Gombe';
  const JUDGE = 'Hon. Justice Yusuf M. Abdullahi';
  const REGISTRAR = 'Aisha M. Usman';
  const CHIEF_BAILIFF = 'Salisu B. Kwami';

  // Civil: GM/45/2026
  const CIVIL = {
    suitNumber: 'GM/45/2026',
    plaintiff: 'Alhaji Musa Danladi Bello',
    plaintiffAddress: 'No. 14 Bauchi Road, Pantami, Gombe',
    defendant: 'Garba Yakubu Tela',
    defendantAddress: 'No. 7 Tudun Wada Street, Gombe'
  };
  // Criminal: GM/18c/2026
  const CRIM = {
    caseNumber: 'GM/18c/2026',
    complainant: 'The People of Gombe State',
    defendant: 'Ibrahim Sani Kumo',
    accusedName: 'Ibrahim Sani Kumo',
    accusedAddress: 'Behind Central Mosque, Kumo, Akko Local Government Area, Gombe State',
    offence: 'Criminal breach of trust in respect of the sum of ₦2,350,000 (Two Million, Three Hundred and Fifty Thousand Naira) entrusted to him as store keeper of Sabon Gari Traders Cooperative',
    offencePlace: 'Gombe Main Market, Gombe',
    offenceDate: '2026-08-11'
  };
  const MARRIAGE_NO = 'GM/MR/112/2026';
  const HUSBAND = 'Abdullahi Musa Gidado', WIFE = "Hauwa'u Ibrahim Dukku";

  const DATA = {
    // ── Registry ──
    'civil-summons': {
      division: 'Gombe Judicial Division', suitNumber: CIVIL.suitNumber,
      plaintiff: CIVIL.plaintiff, plaintiffAddress: CIVIL.plaintiffAddress, defendant: CIVIL.defendant,
      recipientName: CIVIL.defendant, recipientAddress: CIVIL.defendantAddress,
      courtPlace: 'Court Room 3, High Court Complex, Gombe', appearanceDate: '2027-01-12', appearanceTime: '9:00', timePeriod: 'forenoon',
      issuePlace: 'Gombe', issueDate: '2026-12-14', summonsFee: '1,000', serviceFee: '1,500', mileage: '500'
    },
    'witness-summons': {
      courtName: 'High Court of Justice, Gombe', caseNumber: CRIM.caseNumber, complainant: CRIM.complainant, defendant: CRIM.defendant,
      witnessName: 'Mallam Haruna Adamu Yola', witnessAddress: 'Shop C14, Gombe Main Market, Gombe',
      accusedName: CRIM.accusedName, accusedAddress: CRIM.accusedAddress, offenceDescription: CRIM.offence,
      appearBefore: 'the High Court of Justice, Gombe (High Court No. 3)', appearanceDate: '2027-01-19', appearanceTime: '9:00', issueDate: '2026-12-14'
    },
    'order-to-produce-prisoner': {
      courtName: 'High Court of Justice, Gombe', caseNumber: CRIM.caseNumber, complainant: CRIM.complainant, defendant: CRIM.defendant,
      prisonLocation: 'Custodial Centre, Gombe', prisonerName: CRIM.accusedName, courtToProduceBefore: 'High Court No. 3',
      courtLocation: 'Gombe', productionDate: '2027-01-19', productionTime: '9:00', issuedAt: 'Gombe', issueDate: '2026-12-14'
    },
    'criminal-summons': {
      courtLocation: 'Gombe', caseNumber: CRIM.caseNumber, complainant: CRIM.complainant, defendant: CRIM.defendant,
      accusedName: CRIM.accusedName, accusedAddress: CRIM.accusedAddress, offence: CRIM.offence,
      offencePlace: CRIM.offencePlace, offenceDate: CRIM.offenceDate, appearanceCourt: 'High Court No. 3, Gombe',
      appearanceDate: '2027-01-19', appearanceTime: '9:00', issueDate: '2026-12-14'
    },
    'warrant-of-arrest': {
      courtName: 'High Court of Justice, Gombe', caseNumber: CRIM.caseNumber, complainant: CRIM.complainant, defendant: CRIM.defendant,
      accusedName: CRIM.accusedName, accusedAddress: CRIM.accusedAddress + '. Dark in complexion, about 1.7 metres tall.',
      offenceDescription: CRIM.offence, offencePlace: CRIM.offencePlace, offenceDate: CRIM.offenceDate,
      officerAddressed: 'All Police Officers', courtToBringBefore: 'High Court No. 3, Gombe', issuedAt: 'Gombe', issueDate: '2026-12-14'
    },
    'bail-bond': {
      courtName: 'High Court of Justice, Gombe', caseNumber: CRIM.caseNumber, complainant: CRIM.complainant, defendant: CRIM.defendant,
      accusedName: CRIM.accusedName, accusedAddress: CRIM.accusedAddress, policeStation: 'Central Police Station, Gombe',
      appearanceCourt: 'High Court No. 3, Gombe', offenceDescription: CRIM.offence, appearanceDate: '2027-01-19', appearanceTime: '9:00',
      accusedBondAmount: '1,000,000', suretyName: 'Alhaji Sani Kumo Lawal', suretyAddress: 'No. 3 Kumo Road, Kumo, Akko Local Government Area, Gombe State',
      suretyBondAmount: '1,000,000', issueDate: '2026-12-14'
    },
    'affidavit-of-service': {
      division: 'Gombe Judicial Division', suitNumber: CIVIL.suitNumber, plaintiff: CIVIL.plaintiff, defendant: CIVIL.defendant,
      bailiffName: 'Yakubu Ahmed Garkuwa', serviceDate: '2026-12-16', serviceTime: '10:30 a.m.', servedUpon: CIVIL.defendant,
      personServedGender: 'Male', processServed: 'Civil Summons', processSuitNumber: CIVIL.suitNumber, processDate: '2026-12-14',
      issuedAt: 'Gombe', complaintOf: CIVIL.plaintiff, deliveredTo: CIVIL.defendant, recipientAddress: CIVIL.defendantAddress,
      placeOfService: 'His residence at ' + CIVIL.defendantAddress, unknownPerson: CIVIL.defendant, pointedOutBy: 'Mallam Bala Tela, his neighbour',
      askedIdentity: CIVIL.defendant, identityResponse: CIVIL.defendant, swornAt: 'High Court Registry, Gombe', swornDate: '2026-12-17'
    },
    'affidavit-of-means': {
      courtName: 'High Court of Justice, Gombe', caseNumber: CRIM.caseNumber, declarantName: 'Alhaji Sani Kumo Lawal',
      declarantAddress: 'No. 3 Kumo Road, Kumo, Akko Local Government Area, Gombe State', stateOfOrigin: 'Gombe State',
      accusedName: CRIM.accusedName, occupation: 'Businessman (grains merchant)', propertyAddress: 'A bungalow of four bedrooms at No. 3 Kumo Road, Kumo',
      estimatedWorth: '₦18,000,000', relationship: 'Uncle of the accused person, resident in Kumo for over 30 years',
      swornAt: 'High Court Registry, Gombe', swornDate: '2026-12-14', interpreterName: 'Usman Ali Bappah',
      feeWords: 'Five Hundred Naira', feeAmount: '500', receiptNumber: 'GSR 004512', receiptDate: '2026-12-14'
    },
    'subpoena-ad-testificandum': {
      courtName: 'High Court of Justice of Gombe State of Nigeria, Holden at Gombe', division: 'Gombe Judicial Division',
      suitNumber: CIVIL.suitNumber, plaintiff: CIVIL.plaintiff, defendant: CIVIL.defendant,
      witnessName: 'Surveyor Idris Kwami Jalo', witnessAddress: 'Ministry of Lands and Survey, Gombe',
      courtLocation: 'High Court of Justice, Gombe (High Court No. 3)', attendanceDate: '2027-01-26', attendanceTime: '9:00',
      causeDescription: 'To give evidence on behalf of the Plaintiff on the survey of Plot 22, Federal Lowcost Layout, Gombe', issueDate: '2026-12-14'
    },
    'subpoena-duces-tecum': {
      courtName: 'High Court of Justice of Gombe State of Nigeria', division: 'Gombe Judicial Division',
      suitNumber: CIVIL.suitNumber, plaintiff: CIVIL.plaintiff, defendant: CIVIL.defendant,
      recipientName: 'The Branch Manager, Northern Trust Bank Plc', recipientAddress: 'Biu Road Branch, Gombe',
      courtLocation: 'High Court No. 3, Gombe', attendanceDate: '2027-01-26', attendanceTime: '9:00',
      documents: 'Statement of account of Garba Yakubu Tela, account number 0123456789, from 1 January 2025 to 30 June 2026', issueDate: '2026-12-14'
    },
    'hearing-notice': {
      courtName: 'High Court of Justice, Gombe', suitNumber: CIVIL.suitNumber, plaintiff: CIVIL.plaintiff, defendant: CIVIL.defendant,
      recipientName: 'A. B. Waziri Esq., Counsel to the Defendant', recipientAddress: 'Waziri and Co., No. 5 Court Road, Gombe',
      stage: 'Hearing', hearingDate: '2027-01-26', hearingTime: '9:00', issuePlace: 'Gombe', issueDate: '2026-12-14'
    },
    'remand-warrant': {
      courtName: 'High Court of Justice, Gombe', caseNumber: CRIM.caseNumber, complainant: CRIM.complainant, defendant: CRIM.defendant,
      accusedName: CRIM.accusedName, raceOrTribe: 'Tangale', residence: CRIM.accusedAddress, occupation: 'Store keeper',
      prisonLocation: 'Custodial Centre, Gombe', offenceDescription: CRIM.offence, returnDate: '2027-01-19', issueDate: '2026-12-14'
    },
    'committal-warrant': {
      courtName: 'High Court of Justice, Gombe', caseNumber: CRIM.caseNumber, complainant: CRIM.complainant, defendant: CRIM.defendant,
      prisonerName: CRIM.accusedName, race: 'Tangale', residence: CRIM.accusedAddress, offence: CRIM.offence,
      sentencingCourt: 'High Court No. 3, Gombe', convictionDate: '2026-12-10', fineAmount: '₦200,000',
      imprisonmentTerm: 'Two (2) years', reducedTerm: '', prisonLocation: 'Custodial Centre, Gombe', issueDate: '2026-12-14'
    },
    'court-order': {
      sittingDate: '2026-12-10', judgeType: 'single', judgeName: JUDGE, judgeDesignation: 'JUDGE', judges: [],
      suitNumber: 'GM/45m/2026', partyType: 'applicant-respondent', leftParties: CIVIL.plaintiff, rightParties: CIVIL.defendant,
      processType: 'motion-on-notice', processDate: '2026-11-20', filingDate: '2026-11-20', counselName: 'M. S. Kaltungo Esq.',
      onBehalfOf: 'Applicant',
      prayer: 'an order of interlocutory injunction restraining the Respondent, his agents or privies from building on or selling Plot 22, Federal Lowcost Layout, Gombe, pending the determination of the substantive suit',
      applicableRules: 'The Rules of this Honourable Court and its inherent jurisdiction',
      furtherNarrative: 'AFTER HEARING the Applicant\'s counsel, the Respondent having been served and not opposing, the application is granted as follows:',
      orderItems: [
        { item: 'The Respondent, his agents or privies are restrained from building on or selling Plot 22, Federal Lowcost Layout, Gombe, pending the determination of the substantive suit.' },
        { item: 'The Applicant shall file an undertaking as to damages within seven (7) days.' },
        { item: 'The substantive suit is adjourned to 26 January 2027 for hearing.' }
      ],
      orderHeading: 'COURT ORDER', issueDate: '2026-12-10', registrarName: REGISTRAR, registrarDesignation: 'Senior Registrar'
    },
    'cause-list': {
      judgeType: 'single', judgeName: JUDGE, judges: [], listFor: 'day', sittingDate: '2027-01-19', sittingTime: '9:00',
      division: 'Gombe Judicial Division',
      entries: [
        { day: '', suitNumber: CRIM.caseNumber, parties: 'The People of Gombe State v. Ibrahim Sani Kumo', nature: 'Criminal breach of trust', stage: 'Hearing', counselFirst: 'H. A. Gombe (State Counsel)', counselSecond: 'K. L. Dukku Esq.', remarks: '' },
        { day: '', suitNumber: CIVIL.suitNumber, parties: 'Alhaji Musa Danladi Bello v. Garba Yakubu Tela', nature: 'Recovery of land', stage: 'Mention', counselFirst: 'M. S. Kaltungo Esq.', counselSecond: 'A. B. Waziri Esq.', remarks: '' },
        { day: '', suitNumber: 'GM/51/2026', parties: 'Zainab Adamu Billiri v. Gombe Building Society Ltd', nature: 'Breach of contract', stage: 'Continuation of hearing', counselFirst: 'R. T. Nafada Esq.', counselSecond: 'J. P. Kumo Esq.', remarks: '' },
        { day: '', suitNumber: 'GM/7m/2026', parties: 'Hassan Bello Funakaye v. Commissioner of Police', nature: 'Bail application', stage: 'Ruling', counselFirst: 'S. U. Deba Esq.', counselSecond: 'State Counsel', remarks: '' }
      ],
      preparedBy: REGISTRAR
    },

    // ── Appeals ──
    'summons-settle-record': {
      appealSession: 'Gombe', appellant: 'Bilkisu Haruna Pindiga', respondent: 'Adamu Musa Kwadon', appealNumber: 'GMA/3/2026',
      attendanceDate: '2027-01-14', attendanceTime: '10:00', datedAt: 'Gombe', issueDate: '2026-12-14'
    },
    'notice-appeal-fixed': {
      appealSession: 'Gombe', refNo: 'HCJ/GM/APP/VOL.II/37', letterDate: '2026-12-14', highCourtAppealNo: 'GMA/3/2026',
      lowerCourtName: 'Upper Area Court, Gombe', applicant: 'Bilkisu Haruna Pindiga', respondent: 'Adamu Musa Kwadon',
      hearingDate: '2027-02-02', originalDecisionDate: '2026-09-15', lowerCourtSuitNo: 'UACG/CV/88/2026',
      lowerApplicant: 'Adamu Musa Kwadon', lowerRespondent: 'Bilkisu Haruna Pindiga', depositAmount: '100',
      copyTo: 'The Appellant\nThe Respondent', registrarName: 'Ibrahim D. Abubakar', refNoBottom: 'HCJ/GM/APP/VOL.II/37', issueYear: '2026'
    },
    'criminal-appeal-notice': {
      appealSession: 'Gombe', registrarAddress: 'The High Court of Justice, Gombe State', caseNumber: 'GMA/4/2026',
      decisionCourt: 'Chief Magistrate Court II, Gombe', appellant: 'Danjuma Ali Bajoga', respondent: 'Commissioner of Police',
      dateOfDecision: '2026-10-21', offenceOrClaim: 'Theft of a motorcycle valued at ₦650,000',
      sentenceOrOrders: 'Convicted and sentenced to eighteen (18) months imprisonment with an option of fine of ₦100,000',
      groundsDecisionBody: 'the Chief Magistrate Court II, Gombe', additionalGrounds: '',
      issueDate: '2026-11-04', respondentAddress: 'Gombe State Police Command, Gombe', appellantPractitioner: 'Y. B. Kaltungo Esq.'
    },
    'civil-appeal-notice': {
      appealSession: 'Gombe', registrarAddress: 'The High Court of Justice, Gombe State', caseNumber: 'GMA/3/2026',
      decisionCourt: 'Upper Area Court, Gombe', appellant: 'Bilkisu Haruna Pindiga', respondent: 'Adamu Musa Kwadon',
      dateOfDecision: '2026-09-15', offenceOrClaim: 'Claim for the custody of two children of the marriage and their maintenance',
      sentenceOrOrders: 'Custody of the two children granted to the Respondent; the Appellant allowed visits on weekends',
      groundsDecisionBody: 'the Upper Area Court, Gombe', additionalGrounds: 'The trial court did not consider the welfare of the children as the paramount consideration.',
      issueDate: '2026-10-06', respondentAddress: 'No. 9 Kwadon Road, Kwadon, Yamaltu Deba Local Government Area', appellantPractitioner: 'F. A. Liman Esq.'
    },

    // ── Execution ──
    'ex-affidavit-of-service': {
      suitNumber: CIVIL.suitNumber, plaintiff: CIVIL.plaintiff, defendant: CIVIL.defendant, bailiffName: 'Yakubu Ahmed Garkuwa',
      serviceDate: '2026-12-16', serviceTime: '11:00 a.m.', servedUpon: CIVIL.defendant, processDescription: 'Writ of Attachment and Sale of Goods',
      processSuitNo: CIVIL.suitNumber, processDate: '2026-12-14', issuedAt: 'Gombe', complaintOf: CIVIL.plaintiff, deliveredTo: CIVIL.defendant,
      recipientAddress: CIVIL.defendantAddress, placeOfService: 'His residence at ' + CIVIL.defendantAddress, unknownPerson: CIVIL.defendant,
      pointedOutBy: 'Mallam Bala Tela, his neighbour', askedIdentity: CIVIL.defendant, identityResponse: CIVIL.defendant,
      swornAt: 'High Court Registry, Gombe', swornDate: '2026-12-17'
    },
    'writ-attachment-immovable': {
      writNo: 'WR/12/2026', suitNumber: CIVIL.suitNumber, propertyCategory: 'immovable', courtName: 'High Court of Justice, Gombe State', courtNo: '3',
      plaintiff: CIVIL.plaintiff, defendant: CIVIL.defendant, judgmentCreditorsName: CIVIL.plaintiff, judgmentDebtorName: CIVIL.defendant,
      courtSittingAt: 'Gombe', judgmentDate: '2026-10-06', judgmentSum: '4,500,000', installmentAmount: '', installmentPeriod: '',
      subsequentCosts: '150,000', defaultSum: '4,650,000', debtorPayableBy: CIVIL.defendant, movablePropertyDebtor: CIVIL.defendant,
      failureReason: 'no movable property of value was found at his residence', levyAmount: '4,650,000', remainingDueTo: CIVIL.plaintiff,
      propertyOwner: CIVIL.defendant, issueDate: '2026-12-14'
    },
    'writ-possession-property': {
      partyTerms: 'judgment', appellant: CIVIL.plaintiff, respondent: CIVIL.defendant, suitNumber: CIVIL.suitNumber, courtDate: '2026-10-06',
      entitledParty: 'first', propertyAddress: 'Plot 22, Federal Lowcost Layout, Gombe', houseScheme: 'Federal Lowcost Housing Scheme',
      appellantTenant: CIVIL.defendant, issueDate: '2026-12-14'
    },
    'writ-possession-children': {
      partyTerms: 'judgment', plaintiff: 'Adamu Musa Kwadon', defendant: 'Bilkisu Haruna Pindiga', suitNumber: 'GM/60/2026', courtDate: '2026-11-10',
      entitledParty: 'creditor', childrenResidence: 'No. 4 Pindiga Street, Jekadafari, Gombe', defendantPerson: 'Bilkisu Haruna Pindiga',
      custodyReceiver: 'Adamu Musa Kwadon', issueDate: '2026-12-14'
    },
    'writ-possession-premises': {
      partyTerms: 'judgment', plaintiff: 'Gombe Building Society Ltd', defendant: 'Musa Danjuma Shongom', suitNumber: 'GM/33/2026', courtHoldingAt: 'Gombe',
      entitledParty: 'creditor', judgmentDate: '2026-09-29', propertyType: 'Shop', propertyAddress: 'Shop 6, New Market Plaza, Biu Road, Gombe',
      partyEntitled: 'Gombe Building Society Ltd', defaultingParty: 'Musa Danjuma Shongom', beneficiary: 'Gombe Building Society Ltd', issueDate: '2026-12-14'
    },
    'judgment-summons': {
      suitNo: CIVIL.suitNumber, noJudgmentSummons: 'JS/4/2026', noOrderCommitment: '', plaintiffName: CIVIL.plaintiff,
      plaintiffResidence: CIVIL.plaintiffAddress + '. Businessman.', defendantDetails: CIVIL.defendant + ', ' + CIVIL.defendantAddress + '. Contractor.',
      commitmentDefendant: '', commitmentDefendantAddress: '',
      applicationFor: 'a Judgment Summons against the Judgment Debtor, Garba Yakubu Tela, for the sum of ₦4,650,000 being the judgment sum and costs',
      solicitorName: 'M. S. Kaltungo Esq., Solicitor for the Judgment Creditor', solicitorAddress: 'Kaltungo Chambers, No. 18 Ashaka Road, Gombe',
      ledgerFolio: '27', judgmentOrderDate: '2026-10-06', committedOn: '', committedFor: '', orderSuspendedFor: '', suspendedOnPayment: '',
      subsistenceAllowance: '', paidBeforeWarrant: '', applicationDate: '2026-12-14', applicationTime: '10:00 a.m.'
    },
    'notice-of-attachment': {
      suitNumber: CIVIL.suitNumber, plaintiff: CIVIL.plaintiff, defendant: CIVIL.defendant,
      attachedProperty: 'One Toyota Hilux vehicle, GME 214 AA',
      propertyDaysCount: '5', possessionFee: 'Two kobo', writAmount: '4,650,000', writCostFee: '5,000', totalAmountLevied: '4,655,000',
      expensesAfterAttachment: '20,000', issueDate: '2026-12-18'
    },
    'statutory-notice-auction': {
      ourRef: 'HCJ/GM/PLD/VOL.I/58', letterDate: '2026-12-18', recipientName: CIVIL.defendant, recipientAddress: CIVIL.defendantAddress,
      suitTitle: 'Bello v. Tela', suitNumber: CIVIL.suitNumber, courtName: 'High Court No. 3, Gombe', propertyCategory: 'movable', noticeDays: '5',
      chiefBailiffName: CHIEF_BAILIFF, issueDate: '2026-12-18'
    },
    'request-nscdc-personnel': {
      ourRef: 'HCJ/GM/PLD/VOL.I/59', letterDate: '2026-12-18', recipientTitle: 'The Commandant', recipientDivision: 'Nigeria Security and Civil Defence Corps',
      recipientAddress: 'Gombe State Command.', suitTitle: 'Alhaji Musa Danladi Bello v. Garba Yakubu Tela', suitNumber: CIVIL.suitNumber,
      courtName: 'High Court No. 3, Gombe', enforcementLocation: CIVIL.defendantAddress, chiefBailiffName: CHIEF_BAILIFF
    },
    'public-auction-receipt': {
      suitNumber: CIVIL.suitNumber, receivedFrom: 'Alhaji Umar Faruk Nafada of No. 30 Gombe Road, Nafada',
      sumAmount: 'Three Million, Two Hundred Thousand Naira (₦3,200,000)', beingPaymentFor: 'One Toyota Hilux vehicle, registration number GME 214 AA, sold at public auction on 6 January 2027',
      receiptDate: '2027-01-06', deputySheriffName: 'Barr. Fatima S. Liman', chiefBailiffName: CHIEF_BAILIFF, chiefRegistrarName: 'Barr. Ahmed T. Bello'
    },
    'request-police-assistance': {
      ourRef: 'HCJ/CRO/S/VOL.I/41', letterDate: '2026-12-18', recipientTitle: 'The Commissioner of Police', recipientDivision: 'Gombe State Command',
      recipientAddress: 'Headquarters, Gombe State.', suitTitle: 'Gombe Building Society Ltd v. Musa Danjuma Shongom', suitNumber: 'GM/33/2026',
      courtName: 'High Court No. 3, Gombe', enforcementLocation: 'Shop 6, New Market Plaza, Biu Road, Gombe', chiefBailiffName: CHIEF_BAILIFF
    },
    'notice-to-vacate': {
      ourRef: 'HCJ/GM/PLD/VOL.I/63', letterDate: '2027-01-08', recipientName: CIVIL.defendant, recipientAddress: CIVIL.defendantAddress,
      caseTitle: 'Alhaji Musa Danladi Bello v. Garba Yakubu Tela', suitNumber: CIVIL.suitNumber, judgmentSum: '4,650,000', propertyType: 'house',
      propertyAddress: 'Plot 22, Federal Lowcost Layout, Gombe', noticeDays: '7', chiefBailiffName: CHIEF_BAILIFF, issueDate: '2027-01-08'
    },
    'writ-attachment-goods': {
      judicialDivision: 'Gombe', courtNumber: '3', plaintiff: CIVIL.plaintiff, suitNo: CIVIL.suitNumber, defendant: CIVIL.defendant,
      judgmentDate: '2026-10-06', judgmentDetails: 'That the Defendant pay to the Plaintiff ₦4,500,000 and ₦150,000 costs',
      defaultDate: '2026-11-06', executionSumNaira: '4,650,000', executionSumKobo: '00', totalSumNaira: '4,650,000', totalSumKobo: '00',
      debtorName: CIVIL.defendant, exemptValue: 'five pounds', creditorName: CIVIL.plaintiff, amountCostRemaining: '4,650,000 : 00',
      feesOnIssue: '5,000 : 00', totalAmountLevied: '4,655,000', issueDate: '2026-12-14'
    },
    'writ-possession-occupancy': {
      partyTerms: 'judgment', plaintiff: CIVIL.plaintiff, defendant: CIVIL.defendant, suitNumber: CIVIL.suitNumber, courtDate: '2026-10-06',
      coDescription: 'Certificate of Occupancy No. GM/R/4471 in respect of Plot 22, Federal Lowcost Layout, Gombe', judgmentDebtorName: CIVIL.defendant,
      beneficiary: CIVIL.plaintiff, issueDate: '2026-12-14'
    },

    // ── Marriage ──
    'notice-of-marriage': {
      marriageNo: MARRIAGE_NO, registrarDistrict: 'Gombe', marriagePlace: 'Marriage Registry, High Court of Justice, Gombe', noticeNo: '112',
      noticeDate: '2026-11-02', caveatEnds: '2026-11-23', marriageFrom: '2026-11-24', expiryDate: '2027-02-02',
      husbandName: HUSBAND, husbandCondition: 'Bachelor', husbandOccupation: 'Civil Servant', husbandAge: '31',
      husbandAddress: 'No. 22 Federal Lowcost, Gombe', husbandConsent: '',
      wifeName: WIFE, wifeCondition: 'Spinster', wifeOccupation: 'Teacher', wifeAge: '27',
      wifeAddress: 'No. 9 Dukku Road, Jekadafari, Gombe', wifeConsent: ''
    },
    'marriage-particulars': {
      marriageNo: MARRIAGE_NO,
      husbandName: HUSBAND, husbandAge: '31', husbandOccupation: 'Civil Servant', husbandAddress: 'No. 22 Federal Lowcost, Gombe', husbandPhone: '0803 000 0001',
      husbandCondition: 'Bachelor', husbandFatherName: 'Musa Gidado', husbandFatherOccupation: 'Farmer', husbandDate: '2026-11-02',
      wifeName: WIFE, wifeAge: '27', wifeOccupation: 'Teacher', wifeAddress: 'No. 9 Dukku Road, Jekadafari, Gombe', wifePhone: '0803 000 0002',
      wifeCondition: 'Spinster', wifeFatherName: 'Ibrahim Dukku', wifeFatherOccupation: 'Trader', wifeDate: '2026-11-02'
    },
    'marriage-witnesses': {
      marriageNo: MARRIAGE_NO, husbandName: HUSBAND, wifeName: WIFE,
      husbandWitnessName: 'Kabiru Lawan Malala', husbandWitnessAge: '35', husbandWitnessOccupation: 'Engineer', husbandWitnessAddress: 'No. 4 Malala Close, Gombe',
      husbandWitnessPhone: '0803 000 0003', husbandWitnessCondition: 'Married', husbandWitnessFatherName: 'Lawan Malala', husbandWitnessFatherOccupation: 'Retired Teacher', husbandWitnessDate: '2026-11-24',
      wifeWitnessName: 'Rakiya Sule Bojude', wifeWitnessAge: '29', wifeWitnessOccupation: 'Nurse', wifeWitnessAddress: 'No. 11 Bojude Street, Gombe',
      wifeWitnessPhone: '0803 000 0004', wifeWitnessCondition: 'Married', wifeWitnessFatherName: 'Sule Bojude', wifeWitnessFatherOccupation: 'Trader', wifeWitnessDate: '2026-11-24'
    },
    'marriage-oath-taking': { marriageNo: MARRIAGE_NO, groomName: HUSBAND, brideName: WIFE, groomDate: '2026-11-24', brideDate: '2026-11-24' },
    'marriage-oath-affirmation': {
      marriageNo: MARRIAGE_NO, groomName: HUSBAND, brideName: WIFE, groomDate: '2026-11-24', brideDate: '2026-11-24',
      ringOathWith: "RING/BIBLE/QUR'AN", brideRingWith: "RING/BIBLE/QUR'AN"
    },
    'marriage-registrar-certificate': {
      marriageNo: MARRIAGE_NO, registrationNo: 'GM/RC/112/2026', registrarDistrict: 'Gombe', noticeDate: '2026-11-02', certificateDate: '2026-11-24',
      validUntil: '2027-02-02', caveatNote: '',
      husbandName: HUSBAND, husbandCondition: 'Bachelor', husbandOccupation: 'Civil Servant', husbandAge: '31', husbandConsent: '',
      husbandAddress: 'No. 22 Federal Lowcost, Gombe', husbandResidence: '6 years',
      wifeName: WIFE, wifeCondition: 'Spinster', wifeOccupation: 'Teacher', wifeAge: '27', wifeConsent: '',
      wifeAddress: 'No. 9 Dukku Road, Jekadafari, Gombe', wifeResidence: '27 years'
    },
    'prohibited-degrees': { marriageNo: MARRIAGE_NO, husbandName: HUSBAND, wifeName: WIFE, declarationDate: '2026-11-02' }
  };

  // The unit whose masthead each module's forms carry.
  const UNIT = { Registry: 'High Court 3 Registry', Appeals: 'Appeals Registry', Execution: 'Execution / Bailiffs Unit', Marriage: 'Marriage Registry' };
  const MODULES = ['Registry', 'Appeals', 'Execution', 'Marriage'];

  // Every form, in a fixed order, so "Sample 12" is always the same form
  // whether all are printed or one.
  function list() {
    const by = (window.App.allFormsByModule || {});
    const out = [];
    MODULES.forEach(m => Object.entries(by[m] || {}).forEach(([key, def]) => {
      if (!out.some(x => x.key === key)) out.push({ key, def, module: m, unitName: UNIT[m] });
    }));
    out.forEach((x, i) => { x.no = i + 1; });
    return out;
  }

  // A form with no sample written: its boxes filled from their labels.
  function fromLabels(def) {
    const d = {};
    (def.schema || []).forEach(f => {
      if (!f.name || f.type === 'hidden') return;
      if (f.type === 'date') d[f.name] = '2026-12-14';
      else if (f.type === 'select') d[f.name] = f.defaultValue || ((f.options || []).map(o => (typeof o === 'string' ? o : o.value)).find(Boolean) || '');
      else if (f.type === 'table') d[f.name] = [Object.fromEntries((f.columns || []).map(c => [c.name, c.type === 'date' ? '2026-12-14' : `Sample ${c.label || c.name}`]))];
      else d[f.name] = f.defaultValue || `Sample ${String(f.label || f.name).replace(/\s*\(.*\)$/, '')}`;
    });
    return d;
  }

  // The record a sample is drawn from: nothing saved, nothing signed.
  function record(item, qr) {
    const data = DATA[item.key] ? JSON.parse(JSON.stringify(DATA[item.key])) : fromLabels(item.def);
    return {
      formType: item.key, data, status: 'sample', signatures: [], sample: true, sampleNo: item.no,
      verifyCode: `SAMPLE ${item.no}`, qrDataUrl: qr || '', createdByName: 'Sample', updatedAt: new Date().toISOString()
    };
  }

  window.App.samples = { list, record, MODULES, has: (k) => !!DATA[k] };
})();
