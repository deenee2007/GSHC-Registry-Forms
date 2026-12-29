/*
 * src/models/index.js — MongoDB collections.
 */
const mongoose = require('mongoose');
const { Schema } = mongoose;
const { SIGNER_ROLES } = require('../forms/signers');

// personnel_view / personnel_edit: the Nominal Roll of the Directorate of
// Personnel (staff records), apart from the unit forms.
const PRIVILEGES = ['view', 'create', 'edit', 'finalize', 'delete', 'print', 'reports', 'personnel_view', 'personnel_edit'];

// Where a signature image lives: Cloudinary (production) or inline in
// MongoDB (local development without Cloudinary).
const ImageRef = new Schema({
  provider: { type: String, enum: ['cloudinary', 'inline'], required: true },
  publicId: String,
  format: String,
  dataUrl: String
}, { _id: false });

const UserSchema = new Schema({
  username:     { type: String, required: true, unique: true, lowercase: true, trim: true },
  fullName:     { type: String, required: true, trim: true },
  title:        { type: String, trim: true, default: '' },     // e.g. "Hon. Justice", printed under a signature
  email:        { type: String, trim: true, lowercase: true },  // for invitations and password reset links
  emailAlerts:  { type: Boolean, default: true },   // the user's own choice (My Account)
  emailAlertsBlocked: { type: Boolean, default: false }, // switched off by an administrator
  passwordHash: { type: String, required: true },
  role:         { type: String, enum: ['admin', 'user'], default: 'user' },
  // work: for a unit's or registry's work. personal: one officer's own
  // account (leave, appraisal and the like), signed in with their PSN,
  // made from their record on the Nominal Roll, and reaching nothing else.
  kind:         { type: String, enum: ['work', 'personal'], default: 'work' },
  unitKeys:     { type: [String], default: [] },               // empty = every unit (admins, Chief Registrar)
  privileges:   { type: [String], enum: PRIVILEGES, default: [] },
  signerRoles:  { type: [String], enum: Object.keys(SIGNER_ROLES), default: [] },
  signature:    { type: ImageRef, default: null },
  signatureUpdatedAt: Date,
  signingPinHash: { type: String, default: null },
  pinFailures:  { type: Number, default: 0 },
  pinLockedUntil: Date,
  mustChangePassword: { type: Boolean, default: true },
  tempPasswordAt: { type: Date, default: null },                // when a one time password or activation code was given (they expire)
  active:       { type: Boolean, default: true },
  failedLogins: { type: Number, default: 0 },
  lockedUntil:  Date,
  lastLoginAt:  Date
}, { timestamps: true });

// An email address belongs to one account, so a reset link always reaches the right person.
UserSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } });

UserSchema.methods.toSafeJSON = function () {
  return {
    id: String(this._id), username: this.username, fullName: this.fullName, title: this.title, email: this.email || '',
    role: this.role, kind: this.kind || 'work', unitKeys: this.unitKeys, privileges: this.privileges, signerRoles: this.signerRoles,
    emailAlerts: this.emailAlerts !== false, emailAlertsBlocked: !!this.emailAlertsBlocked,
    hasSignature: !!this.signature, hasSigningPin: !!this.signingPinHash,
    mustChangePassword: this.mustChangePassword, active: this.active,
    lastLoginAt: this.lastLoginAt, createdAt: this.createdAt
  };
};

const UnitSchema = new Schema({
  key:          { type: String, required: true, unique: true, lowercase: true, trim: true },
  type:         { type: String, enum: ['registry', 'appeals', 'execution', 'general', 'process', 'marriage', 'personnel'], required: true },
  name:         { type: String, required: true, trim: true },
  courtNo:      Number,
  allowedForms: { type: [String], default: null },
  active:       { type: Boolean, default: true }
}, { timestamps: true });

const FormConfigSchema = new Schema({
  formType: { type: String, required: true, unique: true },
  // after: this line opens only once every line above it is signed.
  signers:  [{ _id: false, role: { type: String, enum: Object.keys(SIGNER_ROLES), required: true }, label: { type: String, required: true }, after: { type: Boolean, default: false } }]
}, { timestamps: true });

// A signature placed on a record. The image reference is copied at signing
// time so a later change of signature never alters documents already signed.
const SignatureSchema = new Schema({
  user:     { type: Schema.Types.ObjectId, ref: 'User', required: true },
  name:     String,
  title:    String,
  image:    ImageRef,
  signedAt: { type: Date, required: true }
}, { _id: false });

// One signature line on a form (e.g. "Judge"), the people asked to sign it,
// and whether any one of them or all of them must sign (panels).
const SlotSchema = new Schema({
  role:       { type: String, required: true },
  label:      { type: String, required: true },
  rule:       { type: String, enum: ['any', 'all'], default: 'any' },
  after:      { type: Boolean, default: false },   // signed only once the lines above are
  approvers:  [{ type: Schema.Types.ObjectId, ref: 'User' }],
  signatures: { type: [SignatureSchema], default: [] }
}, { _id: false });

const STATUSES = ['draft', 'pending', 'returned', 'final', 'revoked'];

const RecordSchema = new Schema({
  unitKey:   { type: String, required: true, index: true },
  formType:  { type: String, required: true },
  status:    { type: String, enum: STATUSES, default: 'draft', index: true },
  ref:       { type: String, default: '' },
  summary:   { type: String, default: '' },
  caseNos:   { type: [String], default: undefined, index: true }, // suit / case / appeal numbers, for the case file
  events:    { type: [{ _id: false, date: String, time: String, what: String }], default: undefined }, // court dates, for reminders
  data:      { type: Schema.Types.Mixed, default: {} },
  slots:     { type: [SlotSchema], default: [] },

  createdBy:     { type: Schema.Types.ObjectId, ref: 'User', required: true },
  createdByName: String,
  updatedBy:     { type: Schema.Types.ObjectId, ref: 'User' },
  submittedBy:   { type: Schema.Types.ObjectId, ref: 'User', index: true },
  submittedByName: String,
  submittedAt:   Date,
  returnComment: String,
  returnedBy:    String,
  returnedAt:    Date,

  finalizedAt:   Date,
  verifyCode:    { type: String, unique: true, sparse: true },
  verifyUrl:     String,
  contentHash:   String,
  revokedAt:     Date,
  revokedBy:     String,
  revokeReason:  String,
  firstPrintedAt: Date,
  printCount:    { type: Number, default: 0 },
  // Caveats against a notice of marriage (Marriage Registry), resolved by the
  // Registrar. Kept outside the signed content, so they never alter the
  // notice's verification.
  caveats:       { type: [{ caveator: String, address: String, phone: String, grounds: String, lodgedOn: String,
    enteredBy: String, enteredAt: Date, status: { type: String, enum: ['open', 'withdrawn', 'upheld', 'removed'], default: 'open' },
    decidedOn: String, decision: String, resolvedBy: String, resolvedAt: Date }], default: undefined }
}, { timestamps: true, minimize: false, optimisticConcurrency: true });

RecordSchema.index({ 'slots.approvers': 1, status: 1 });
RecordSchema.index({ ref: 1 });
RecordSchema.index({ 'events.date': 1, status: 1 });

const AuditLogSchema = new Schema({
  at:       { type: Date, default: Date.now, index: true },
  user:     { type: Schema.Types.ObjectId, ref: 'User' },
  username: String,
  action:   { type: String, required: true },
  record:   { type: Schema.Types.ObjectId, ref: 'Record', index: true },
  unitKey:  String,
  details:  Schema.Types.Mixed,
  ip:       String
});

const NotificationSchema = new Schema({
  user:    { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  kind:    { type: String, enum: ['submitted', 'approved', 'returned', 'revoked', 'signed', 'case', 'leave', 'cashflow'], required: true },
  link:    String, // for a case notice: the screen it opens ("assign", "process" or "register:<unit key>")
  record:  { type: Schema.Types.ObjectId, ref: 'Record' },
  message: String,
  read:    { type: Boolean, default: false }
}, { timestamps: true });

// One time links for setting a password: an invitation for a new account,
// or a reset. Only a hash of the token is stored; MongoDB deletes expired
// ones by itself.
const PasswordTokenSchema = new Schema({
  user:      { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  kind:      { type: String, enum: ['invite', 'reset'], required: true },
  tokenHash: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true },
  usedAt:    Date
}, { timestamps: true });
PasswordTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

// The exact document as it was signed: a standalone HTML file with its
// styles, signature images and QR code inside, kept for download.
const DocumentCopySchema = new Schema({
  record:      { type: Schema.Types.ObjectId, ref: 'Record', required: true, unique: true },
  html:        { type: String, required: true },
  generatedAt: { type: Date, default: Date.now },
  late:        { type: Boolean, default: false }, // made after signing (record signed before copies existed)
  backedUpAt:  Date                                 // copied to the backup store (src/services/backup.js)
});

// ── Process Registry ──
// A file kept privately (the payment receipt of a filing).
const FileRef = new Schema({
  provider:    { type: String, enum: ['cloudinary', 'inline'], required: true },
  publicId:    String,
  dataUrl:     String,
  contentType: String,
  name:        String,
  bytes:       Number,
  uploadedAt:  Date
}, { _id: false });

// draft → submitted (to the Process Registrar) → awaiting_assignment (number
// given) → assigned (by the Chief Judge) → received (by the court) → disposed.
// "returned" goes back to the filer with the Process Registrar's comment.
const CASE_STATUSES = ['draft', 'submitted', 'returned', 'awaiting_assignment', 'assigned', 'dispatched', 'received', 'disposed'];

// A case filed at the Process Registry: registered with the next suit
// number of its type, assigned to a court by the Hon. Chief Judge, then
// kept in that court's Case Register until disposed of. A case filed
// before the system ("earlier case") is entered straight into a register.
const CaseSchema = new Schema({
  caseType:      { type: String, required: true },   // key from the Process Registry settings (civil, criminal, ...)
  suitNumber:    { type: String, trim: true },       // GM/1/2026, GM/45c/2026; set at registration
  seq:           Number,
  year:          Number,
  earlier:       { type: Boolean, default: false },  // entered by a court registry for a case filed before the system
  firstParty:    { type: String, trim: true, default: '' },
  secondParty:   { type: String, trim: true, default: '' },
  nature:        { type: String, trim: true, default: '' },
  process:       { type: String, trim: true, default: '' },   // originating process
  counsel:       { type: String, trim: true, default: '' },   // counsel for the first party (the filer)
  counselAddress:{ type: String, trim: true, default: '' },
  firstPartyAddress:  { type: String, trim: true, default: '' },
  secondPartyAddress: { type: String, trim: true, default: '' },
  // Joined later by order of court, and counsel for the other sides.
  thirdParty:    { type: String, trim: true, default: '' },
  thirdPartyAddress: { type: String, trim: true, default: '' },
  counselSecond: { type: String, trim: true, default: '' },
  counselSecondAddress: { type: String, trim: true, default: '' },
  counselThird:  { type: String, trim: true, default: '' },
  counselThirdAddress: { type: String, trim: true, default: '' },
  // Counsel for one party, where it differs from the side's counsel above.
  partyCounsel:  { type: [{ _id: false, side: String, party: String, name: String, address: String, emails: [String] }], default: [] },
  // Changes the court's registry records on the order of the court: a party
  // joined or struck out, counsel substituted. The filing itself stays.
  partyLog:      { type: [{ _id: false, kind: String, side: String, name: String, previous: String, address: String, emails: [String],
                   orderDate: String, note: String, party: String, keepInTitle: Boolean, stoppedEmails: [String], byName: String, at: Date }], default: [] },
  filedOn:       String,                              // YYYY-MM-DD
  efcc:          { type: Boolean, default: false },
  official:      { type: Boolean, default: false },  // no filing fee (criminal cases filed by the State, EFCC matters)
  fees:          { type: [{ _id: false, item: String, amount: Number, qty: Number }], default: [] },
  feeTotal:      { type: Number, default: 0 },
  receiptNumber: { type: String, trim: true, default: '' },
  receiptKey:    { type: String, index: true },        // the receipt number written one way, to find it used twice
  receipt:       { type: FileRef, default: null },
  // Email updates on the stage of the case, to the addresses given at filing.
  emails:        { type: { _id: false, firstParty: [String], secondParty: [String], counsel: [String], thirdParty: [String], counselSecond: [String], counselThird: [String] },
                   default: () => ({ firstParty: [], secondParty: [], counsel: [], thirdParty: [], counselSecond: [], counselThird: [] }) },
  emailLog:      { type: [{ _id: false, stage: String, to: String, at: Date, ok: Boolean }], default: [] },
  // The invoice given to the filer to go and pay: its reference and what it listed.
  invoice:       { type: { _id: false, reference: String, issuedAt: Date, issuedByName: String,
                   fees: [{ _id: false, item: String, amount: Number, qty: Number }], total: Number }, default: null },

  status:        { type: String, enum: CASE_STATUSES, default: 'draft', index: true },
  returnComment: String,
  returnedByName: String,
  createdBy:     { type: Schema.Types.ObjectId, ref: 'User' },
  createdByName: String,
  registeredBy:  { type: Schema.Types.ObjectId, ref: 'User' },
  registeredByName: String,
  registeredAt:  Date,

  proposedUnit:  String,                              // court the rotation proposed
  assignedUnit:  { type: String, index: true },       // court the Chief Judge assigned
  assignedAt:    Date,
  assignment:    { type: SignatureSchema, default: null },  // the Chief Judge's signature on the assignment
  verifyCode:    { type: String, unique: true, sparse: true },
  verifyUrl:     String,
  contentHash:   String,

  // Reassignment: the court's request (until the Chief Judge acts on it), the
  // courts the case was in before (their registers keep it, marked
  // reassigned), and the court the present assignment came from.
  reassignRequest: { type: { _id: false, reason: String, note: String, by: Schema.Types.ObjectId, byName: String, at: Date }, default: null },
  formerUnits:   { type: [{ _id: false, unitKey: String, assignedAt: Date, dispatchedAt: Date, receivedAt: Date, leftAt: Date,
                   toUnit: String, reason: String, byName: String, verifyCode: String, signedByName: String }], default: [] },
  reassignedFrom: String,
  dispatchedAt:  Date,                                // the Process Registry sent the file to the court
  dispatchedByName: String,
  receivedAt:    Date,
  receivedByName: String,
  // The remark that disposed of the case (it is then locked); the diary
  // dates it took out are kept, to return if it is reopened.
  disposal:      { type: { _id: false, remark: String, date: String, byName: String, byId: Schema.Types.ObjectId, at: Date, removedDates: [Schema.Types.Mixed] }, default: null },
  // Each disposal undone (by its recorder, the same day) or reopened (by an administrator).
  reopenLog:     { type: [{ _id: false, kind: String, remark: String, date: String, disposedBy: String, disposedAt: Date, reason: String, byName: String, at: Date }], default: [] },
  caseNos:       { type: [String], index: true }      // for the case file
}, { timestamps: true, optimisticConcurrency: true });
CaseSchema.index({ suitNumber: 1 }, { unique: true, partialFilterExpression: { suitNumber: { $type: 'string' } } });
CaseSchema.index({ 'formerUnits.unitKey': 1 });
CaseSchema.index({ 'formerUnits.verifyCode': 1 });
// "RC 1001", "rc1001" and "RC-1001" are the same receipt.
const receiptKey = (n) => String(n || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
CaseSchema.pre('save', function () { this.receiptKey = receiptKey(this.receiptNumber) || undefined; });

// A process filed later in a case (a motion, ...), at the court's registry:
// its fees, the invoice the filer takes to pay at revenue, and the receipt.
// It is recorded against the suit number; it has no number of its own.
const CaseProcessSchema = new Schema({
  case:          { type: Schema.Types.ObjectId, ref: 'Case', required: true, index: true },
  unitKey:       { type: String, required: true, index: true },   // the court's registry
  processType:   { type: String, trim: true, required: true },    // Motion on notice, Motion ex parte, ...
  filedOn:       { type: String, index: true },                   // YYYY-MM-DD
  fees:          { type: [{ _id: false, item: String, amount: Number, qty: Number }], default: [] },
  feeTotal:      { type: Number, default: 0 },
  invoice:       { type: { _id: false, reference: String, issuedAt: Date, issuedByName: String,
                   fees: [{ _id: false, item: String, amount: Number, qty: Number }], total: Number }, default: null },
  receiptNumber: { type: String, trim: true, default: '' },
  receiptKey:    { type: String, index: true },
  receipt:       { type: FileRef, default: null },
  createdBy:     { type: Schema.Types.ObjectId, ref: 'User' },
  createdByName: String,
  updatedByName: String
}, { timestamps: true, optimisticConcurrency: true });
CaseProcessSchema.pre('save', function () { this.receiptKey = receiptKey(this.receiptNumber) || undefined; });

// A scanned document attached to a case (writ, motion, affidavit, exhibit, ...).
const DOC_TYPES = ['Writ of summons', 'Statement of claim', 'Statement of defence', 'Originating summons', 'Petition', 'Motion',
  'Affidavit', 'Counter affidavit', 'Written address', 'Exhibit', 'Charge', 'Proof of evidence', 'Order', 'Judgment', 'Ruling'];
const CaseDocumentSchema = new Schema({
  case:          { type: Schema.Types.ObjectId, ref: 'Case', required: true, index: true },
  title:         { type: String, trim: true, required: true },
  docType:       { type: String, trim: true, default: '' },  // one of DOC_TYPES, or typed under Others
  filedOn:       String,                                     // YYYY-MM-DD: when the document was filed in court
  file:          { type: FileRef, required: true },
  unitKey:       String,                                     // where it was uploaded: 'process' or the court
  process:       { type: Schema.Types.ObjectId, ref: 'CaseProcess' }, // filed with a later process, if so
  uploadedBy:    { type: Schema.Types.ObjectId, ref: 'User' },
  uploadedByName: String
}, { timestamps: true });

// A date in a court's diary: one case, the day and time, and the business
// (Mention, Hearing, ...). The registry and the judges of the court share
// it. After the sitting, the outcome is recorded; an adjournment makes the
// next entry. Cases not in the register can be entered by number.
const DiaryEntrySchema = new Schema({
  unitKey:       { type: String, required: true, index: true },   // the court
  date:          { type: String, required: true, index: true },   // YYYY-MM-DD
  time:          { type: String, default: '' },                   // HH:MM
  case:          { type: Schema.Types.ObjectId, ref: 'Case', index: true },
  suitNumber:    { type: String, trim: true, required: true },
  parties:       { type: String, trim: true, default: '' },
  nature:        { type: String, trim: true, default: '' },
  counsel:       { type: String, trim: true, default: '' },   // for the first party
  counselSecond: { type: String, trim: true, default: '' },   // for the second party
  business:      { type: String, trim: true, required: true },
  notes:         { type: String, trim: true, default: '' },
  status:        { type: String, enum: ['fixed', 'done'], default: 'fixed', index: true },
  outcome:       { type: { _id: false, text: String, nextDate: String, at: Date, byName: String }, default: null },
  previous:      { type: Schema.Types.ObjectId, ref: 'DiaryEntry' },  // the sitting this was adjourned from
  createdBy:     { type: Schema.Types.ObjectId, ref: 'User' },
  createdByName: String,
  updatedByName: String
}, { timestamps: true, optimisticConcurrency: true });

// A request on the monthly cash flow: an item asked for by the CJ's aide,
// the Chief Registrar or the DCR Admin and Finance; approved (in full or a
// lower amount), declined or returned with a query by the Hon. Chief Judge,
// item by item; paid by the Accountant. An item not approved is carried to
// the next month or dismissed. Each step is kept in its history.
// with_dcr: with the DCR Admin and Finance (new, answered, or returned by the CJ);
// returned: returned to the requester with a query; pending: with the CJ.
const CASH_STATUSES = ['with_dcr', 'pending', 'returned', 'approved', 'declined', 'paid', 'dismissed'];
const CashPayee = { name: String, bank: String, accountNo: String, accountName: String, amount: Number, approved: { type: Number, default: null } };
const CashItemSchema = new Schema({
  month:         { type: String, required: true, index: true },        // YYYY-MM: the cash flow it is on
  sn:            { type: Number, required: true },                      // its number on that month's list
  item:          { type: String, required: true, trim: true },
  description:   { type: String, trim: true, default: '' },
  quantity:      { type: Number, default: null },                       // (earlier items, before sections)
  unitPrice:     { type: Number, default: null },
  // The breakdown: sections (e.g. Roofing, Painting), each with its lines
  // (quantity × unit price). A simple item has one section with no title.
  // The CJ may strike lines out when approving part of an item.
  sections:      { type: [{ _id: false, title: { type: String, default: '' }, lines: [{ _id: false,
    description: String, quantity: Number, unitPrice: Number, amount: Number, struck: { type: Boolean, default: false } }] }], default: [] },
  amount:        { type: Number, required: true },                      // requested: the grand total
  department:    { type: String, trim: true, default: '' },
  justification: { type: String, trim: true, default: '' },
  attachments:   { type: [{ _id: false, name: String, file: FileRef }], default: [] },
  status:        { type: String, enum: CASH_STATUSES, default: 'with_dcr', index: true },
  // Who is to be paid, entered by the DCR Admin and Finance with the item
  // (the request for the release of funds goes up with it). `amount` is as
  // requested; `approved`, after the CJ's decision (scaled down with it).
  payees:        { type: [CashPayee], default: [] },
  // The DCR's submission to the CJ (the month's cash flow, selected items, or supplementary).
  submission:    { type: { _id: false, id: Schema.Types.ObjectId, refNo: String, byName: String, at: Date }, default: null },
  // After approval, the DCR transmits to the Chief Registrar (all at once, or
  // in instalments); the Chief Registrar sends each to the Chief Accountant.
  tranches:      { type: [{ no: Number, amount: Number, byName: String, note: String, at: Date,
    sent: { type: { _id: false, byName: String, note: String, at: Date }, default: null },
    payees: [{ payee: Schema.Types.ObjectId, name: String, bank: String, accountNo: String, accountName: String, amount: Number,
      paid: { type: { _id: false, pvNo: String, date: String, amount: Number, byName: String, at: Date }, default: null } }] }], default: [] },
  contentHash:   { type: String, default: '' },                         // fixed at approval: what the CJ approved
  requestedBy:   { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  requestedByName: String,
  requestedByRole: String,
  query:         { type: { _id: false, text: String, byName: String, by: String, at: Date }, default: null },
  decision:      { type: { _id: false, kind: String, amount: Number, note: String, by: Schema.Types.ObjectId, byName: String, title: String, at: Date, image: ImageRef }, default: null },
  requesterDecides: { type: Boolean, default: false },                  // the CJ left carrying or dismissing to the requester
  payment:       { type: { _id: false, pvNo: String, date: String, amount: Number, byName: String, at: Date }, default: null },  // (earlier items)
  // Payments, made through approved releases of funds: one per beneficiary
  // paid, with the cash flow month it was paid in.
  payments:      { type: [{ _id: false, release: Schema.Types.ObjectId, refNo: String, payee: String, payeeId: Schema.Types.ObjectId, bank: String, accountNo: String,
    pvNo: String, date: String, amount: Number, month: String, byName: String, at: Date }], default: [] },
  carriedFrom:   { type: String, default: '' },                         // the month it came from
  history:       { type: [{ _id: false, action: String, byName: String, note: String, at: Date }], default: [] }
}, { timestamps: true, optimisticConcurrency: true });
CashItemSchema.index({ month: 1, sn: 1 });

// A printed approved cash flow: what was printed, fixed under its own
// verification code, so its QR code confirms it (and shows if altered).
// The DCR Admin and Finance's submission of cash flow items to the Hon.
// Chief Judge, with their beneficiaries (the request for the release of
// funds): the month's cash flow, selected items, or a supplementary one.
const CashSubmissionSchema = new Schema({
  refNo:         { type: String, required: true, unique: true },
  month:         { type: String, required: true, index: true },
  items:         { type: [{ type: Schema.Types.ObjectId, ref: 'CashItem' }], default: [] },
  total:         { type: Number, default: 0 },
  supplementary: { type: Boolean, default: false },
  note:          { type: String, trim: true, default: '' },
  by:            { type: Schema.Types.ObjectId, ref: 'User' },
  byName:        String
}, { timestamps: true, optimisticConcurrency: true });

// The monthly mandatories: the standing payments made every month (casual
// staff, subscriptions, allowances to heads of units and directors…),
// approved directly by the Hon. Chief Judge, not on the cash flow. The
// Chief Accountant prepares the month's list; the Chief Registrar approves
// it and sends it to the Chief Judge, who approves it with the signing PIN
// (all, or without some mandatories); the Chief Registrar then transmits it
// to the Chief Accountant, who pays each beneficiary. They are paid from
// the month's overhead, before the cash flow.
const CashMandatorySchema = new Schema({
  refNo:         { type: String, required: true, unique: true },
  month:         { type: String, required: true, index: true },
  items:         { type: [{ _id: false, title: String, amount: Number, struck: { type: Boolean, default: false },
    payees: [{ name: String, bank: String, accountNo: String, accountName: String, amount: Number,
      paid: { type: { _id: false, pvNo: String, date: String, amount: Number, byName: String, at: Date }, default: null } }] }], default: [] },
  total:         { type: Number, required: true },
  approvedTotal: { type: Number, default: 0 },
  note:          { type: String, trim: true, default: '' },
  status:        { type: String, enum: ['with_cr', 'pending', 'returned', 'approved', 'paid'], default: 'with_cr', index: true },
  preparedBy:    { type: Schema.Types.ObjectId, ref: 'User', required: true },
  preparedByName: String,
  query:         { type: { _id: false, text: String, byName: String, by: String, at: Date }, default: null },
  forwarded:     { type: { _id: false, byName: String, note: String, at: Date }, default: null },
  decision:      { type: { _id: false, kind: String, note: String, by: Schema.Types.ObjectId, byName: String, title: String, at: Date, image: ImageRef }, default: null },
  verifyCode:    { type: String, unique: true, sparse: true },
  contentHash:   { type: String, default: '' },
  transmitted:   { type: { _id: false, by: Schema.Types.ObjectId, byName: String, note: String, at: Date }, default: null },
  history:       { type: [{ _id: false, action: String, byName: String, note: String, at: Date }], default: [] }
}, { timestamps: true, optimisticConcurrency: true });

const CashSheetSchema = new Schema({
  month:       { type: String, required: true, index: true },
  verifyCode:  { type: String, required: true, unique: true },
  items:       { type: [{ _id: false, sn: Number, item: String, requestedByName: String, amount: Number, approved: Number, approvedBy: String, approvedAt: Date, paid: Boolean, pvNo: String,
    payees: { type: [{ _id: false, name: String, bank: String, accountNo: String, amount: Number }], default: undefined } }], default: [] },
  total:       Number,
  contentHash: String,
  printedByName: String,
  printedAt:   Date
}, { timestamps: true, optimisticConcurrency: true });

// A member of staff on the Nominal Roll of the Directorate of Personnel,
// whether or not they sign in. The PSN is unique to each officer. Dates are
// YYYY-MM-DD. The retirement date is worked out (60 years of age or 35
// years of service, whichever comes first; a contract officer, the end of
// the contract). Changes of rank, station and status are kept as the
// record of service.
const STAFF_STATUSES = ['in_service', 'on_leave', 'suspended', 'retired', 'resigned', 'deceased', 'transferred_out', 'dismissed'];
const StaffSchema = new Schema({
  psn:           { type: String, required: true, trim: true, unique: true },
  name:          { type: String, required: true, trim: true },
  title:         { type: String, trim: true, default: '' },
  sex:           { type: String, enum: ['M', 'F', ''], default: '' },
  rank:          { type: String, trim: true, default: '' },
  cadre:         { type: String, trim: true, default: '' },
  portfolio:     { type: String, trim: true, default: '' },                 // a DCR's (Magistracy, Litigation…): changes with transfers
  gl:            { type: String, trim: true, default: '' },    // 01 to 17, or Cons. (consolidated)
  step:          { type: Number, default: null },
  qualification: { type: String, trim: true, default: '' },    // the highest
  qualifications: { type: [{ _id: false, name: String, institution: String, year: String }], default: [] },
  dob:           { type: String, default: '' },
  dofa:          { type: String, default: '' },                 // date of first appointment
  dopa:          { type: String, default: '' },                 // date of present appointment
  confirmedOn:   { type: String, default: '' },
  lga:           { type: String, trim: true, default: '' },
  station:       { type: String, trim: true, default: '', index: true },
  contract:      { type: Boolean, default: false },
  contractEnds:  { type: String, default: '' },
  phone:         { type: String, trim: true, default: '' },
  email:         { type: String, trim: true, lowercase: true, default: '' },
  address:       { type: String, trim: true, default: '' },
  nextOfKin:     { type: { _id: false, name: String, relationship: String, phone: String }, default: () => ({ name: '', relationship: '', phone: '' }) },
  status:        { type: String, enum: STAFF_STATUSES, default: 'in_service', index: true },
  statusDate:    { type: String, default: '' },
  photo:         { type: FileRef, default: null },
  user:          { type: Schema.Types.ObjectId, ref: 'User', default: null },  // their personal account (PSN), if activated
  workUser:      { type: Schema.Types.ObjectId, ref: 'User', default: null },  // their work account, if any: they never act on their own leave
  accountActivatedBy: String,
  accountActivatedAt: Date,
  retiresOn:     { type: String, default: '', index: true },    // worked out on save
  retiresBy:     { type: String, default: '' },                 // age, service or contract
  checkDates:    { type: Boolean, default: false },             // the import could not be sure of a date
  history:       { type: [{ _id: false, kind: String, date: String, text: String, byName: String, at: Date }], default: [] },
  createdByName: String,
  updatedByName: String
}, { timestamps: true, optimisticConcurrency: true });
StaffSchema.index({ name: 1 });
StaffSchema.pre('save', function () {
  const r = retirement(this);
  this.retiresOn = r.date; this.retiresBy = r.by;
});
// The day an officer reaches a number of years from a date (29 February: 28 February).
function addYears(isoDate, n) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate || '');
  if (!m) return '';
  const y = +m[1] + n, mo = +m[2], d = Math.min(+m[3], new Date(Date.UTC(y, mo, 0)).getUTCDate());
  return `${y}-${m[2]}-${String(d).padStart(2, '0')}`;
}
// 60 years of age or 35 years of service, whichever comes first; a contract, its end.
function retirement(s) {
  if (s.contract && s.contractEnds) return { date: s.contractEnds, by: 'contract' };
  const age = addYears(s.dob, 60), service = addYears(s.dofa, 35);
  if (age && (!service || age <= service)) return { date: age, by: 'age' };
  if (service) return { date: service, by: 'service' };
  return { date: '', by: '' };
}

// A scanned document in an officer's folder. A confidential one (a query,
// a disciplinary paper) opens only for those who edit the roll.
const StaffDocumentSchema = new Schema({
  staff:         { type: Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  title:         { type: String, trim: true, required: true },
  docType:       { type: String, trim: true, default: '' },
  date:          String,
  confidential:  { type: Boolean, default: false },
  file:          { type: FileRef, required: true },
  uploadedBy:    { type: Schema.Types.ObjectId, ref: 'User' },
  uploadedByName: String
}, { timestamps: true });

// An application for leave, made from the officer's record (by the officer
// if their account is linked to it, or by the registry for them). It goes
// through the steps of the route in Settings (Staff Officer, then Director
// Personnel, or the Chief Registrar for senior officers), each signed with
// the PIN. Approval gives the letter and the record of service entry.
const LeaveStepSchema = new Schema({
  role:     { type: String, required: true },  // signer role that acts on this step
  label:    String,                            // e.g. "Staff Officer"
  action:   String,                            // "Forward" or "Approve"
  status:   { type: String, enum: ['waiting', 'done', 'declined'], default: 'waiting' },
  by:       { type: Schema.Types.ObjectId, ref: 'User' },
  byName:   String,
  title:    String,
  image:    { type: ImageRef, default: null },  // the signature, on the final step
  at:       Date,
  comment:  String
}, { _id: false });
const LeaveSchema = new Schema({
  staff:         { type: Schema.Types.ObjectId, ref: 'Staff', required: true, index: true },
  psn:           String,
  name:          String,
  rank:          String,
  gl:            String,
  station:       String,
  type:          { type: String, required: true },   // key of the kind of leave in Settings
  typeName:      String,
  year:          { type: Number, index: true },      // the leave year it counts against
  from:          { type: String, required: true },   // YYYY-MM-DD, first day of leave
  to:            { type: String, required: true },   // last day of leave
  resume:        String,                             // the day to resume duty
  days:          { type: Number, required: true },
  working:       { type: Boolean, default: true },   // days counted are working days
  reason:        { type: String, default: '' },
  address:       { type: String, default: '' },      // address while on leave
  phone:         { type: String, default: '' },
  relief:        { type: String, default: '' },      // the officer who covers the duties
  status:        { type: String, enum: ['pending', 'approved', 'declined', 'withdrawn'], default: 'pending', index: true },
  steps:         { type: [LeaveStepSchema], default: [] },
  waitingRole:   { type: String, index: true },      // the role of the step now waiting
  reference:     String,                             // of the approval letter
  appliedBy:     { type: Schema.Types.ObjectId, ref: 'User' },
  appliedByName: String,
  forSelf:       { type: Boolean, default: false }
}, { timestamps: true, optimisticConcurrency: true });

// One run of the backup: the data file it wrote, or why it failed.
const BackupSchema = new Schema({
  at:          { type: Date, default: Date.now, index: true },
  ok:          { type: Boolean, required: true },
  reason:      { type: String, enum: ['scheduled', 'manual'], default: 'scheduled' },
  by:          String,                 // username, for a manual run
  file:        String,                 // name in the backup store
  bytes:       Number,
  counts:      Schema.Types.Mixed,     // documents per collection
  copiesAdded: { type: Number, default: 0 },
  error:       String,
  deleted:     { type: Boolean, default: false } // removed from the store by retention
});

module.exports = {
  PRIVILEGES, STATUSES, STAFF_STATUSES, retirement, addYears,
  User:         mongoose.model('User', UserSchema),
  Unit:         mongoose.model('Unit', UnitSchema),
  FormConfig:   mongoose.model('FormConfig', FormConfigSchema),
  Record:       mongoose.model('Record', RecordSchema),
  AuditLog:     mongoose.model('AuditLog', AuditLogSchema),
  Notification: mongoose.model('Notification', NotificationSchema),
  PasswordToken: mongoose.model('PasswordToken', PasswordTokenSchema),
  DocumentCopy: mongoose.model('DocumentCopy', DocumentCopySchema),
  Backup:       mongoose.model('Backup', BackupSchema),
  Case:         mongoose.model('Case', CaseSchema),
  CaseDocument: mongoose.model('CaseDocument', CaseDocumentSchema),
  CaseProcess:  mongoose.model('CaseProcess', CaseProcessSchema),
  Staff:        mongoose.model('Staff', StaffSchema),
  StaffDocument: mongoose.model('StaffDocument', StaffDocumentSchema),
  Leave:        mongoose.model('Leave', LeaveSchema),
  receiptKey,
  DiaryEntry:   mongoose.model('DiaryEntry', DiaryEntrySchema),
  CashItem:     mongoose.model('CashItem', CashItemSchema),
  CashSheet:    mongoose.model('CashSheet', CashSheetSchema),
  CashSubmission: mongoose.model('CashSubmission', CashSubmissionSchema),
  CashMandatory: mongoose.model('CashMandatory', CashMandatorySchema),
  CASE_STATUSES, DOC_TYPES
};
