# GSHC Registry & Units Forms Automation System

Online forms system for the **Gombe State High Court of Justice**.
*Directorate of ICT.*

Registry staff fill in official court forms, judges and registrars sign them
digitally, and the printed document carries a QR code anyone can scan to
confirm it is genuine.

> **Status:** online backend and screens complete. Tested end to end in a
> browser: admin setup, judge signature, submission, approval, printing,
> QR verification and offline drafts.

## Units
* **Court Registries:** High Court 1 to 9 (one shared module, 15 forms); more can be added
* **Appeals Registry** (4 forms). One registry serves the three appeal
  sessions (Gombe, Dukku and Kaltungo, each holden at its own town). Every
  appeal form asks for its session and is headed "In the High Court of
  Gombe State, in the ... Appeal Session, holden at ...", never a judicial
  division. The Court Registry forms with a court heading (summonses,
  warrant of arrest, affidavit of service, subpoenas, hearing notice, cause
  list, court order) have a **Sitting as** box: Judicial Division by
  default, or an appeal session when the court sits on an appeal.
* **Execution / Bailiffs Unit** (14 forms)
* **Settings** (administrators only)

## One form, one page
Every form prints on one A4 page. When the text runs a little over (long
grounds of appeal, a long address), printing shrinks the whole form evenly
to fit, down to 80% at most, rather than letting the signature, the QR
block or the footer spill onto a second sheet; the screen keeps it at full
size. A downloaded saved copy does the same when printed from the file.
Only a document too long even at 80% (a long cause list) runs on.

## Sample forms for review
**Settings → Sample Forms** (administrators) prints every form filled
with a worked example, for the Honourable Judges and the registry to read
and suggest corrections: all 40 at once (with a cover page listing them),
one unit's forms, the forms ticked, or one form, with **Preview** to read
one on screen. The samples are drawn by the same templates as the real
forms, so a corrected form prints its new version at once. Each page
carries SAMPLE across it, its sample number at the top right (Sample 12 is
always the same form), and a QR code that holds only the words "sample
form, not a court document" and so leads to no record or address. Nothing
is saved, no form number is used and no email is sent; the audit log notes
who printed them and which forms. All names, numbers and addresses in the
samples are fictitious. Save as PDF in the print window gives a file to
send.

## User guide
**❓ Help** in the menu (and **User guide** on the sign in screen) opens
`/guide`: one page each for everyone, registry and unit staff, judges and
signers, the Execution / Bailiffs Unit, administrators, and checking a
document. Each prints on one A4 sheet (**Print this page**), or all
together. It works offline. When a button or menu name changes, update
`public/guide.html`; `test/guide.test.js` fails if the guide names a button
the app no longer has.

## How signing works
1. A staff member fills a form and saves it as a **draft**.
2. On **Submit**, each signature line on the form is handled:
   * if the submitter holds that signing role (for example a Registrar on a
     hearing notice), they confirm with their signing PIN and their signature
     is placed at once;
   * otherwise the form goes to the person chosen to sign (the court's judge,
     the Chief Registrar, the Chief Bailiff and so on).
3. The signer sees it in their **inbox**, previews it, and either **approves**
   with their PIN (their signature is placed automatically) or **returns** it
   with comments.
4. When every line is signed, the record is **final** and locked. It returns
   to the submitter under **Approved**, ready to print.
5. For appeal panels, the submitter chooses the judges and whether **any one**
   or **all** of them must approve.
6. A signed document can be **revoked** with a reason; it is never deleted.
7. A line may be set to **sign after the lines above** (Settings, Signing
   Rules). It opens only once every line above it is signed, and its signer
   is then told it is their turn. The **Court Order** is signed this way: the
   Judge (or the panel), then the Registrar, whose signature goes above the
   Registrar's name and designation at its foot. A Registrar who submits it
   does not sign at submission but after the Judge. Once the Judge has
   signed, the form can only be signed: it cannot be withdrawn, and the
   Registrar cannot return it (the Judge or an administrator can).

Who signs which form is set per form in Settings. Forms signed by people
outside the system (deponents, sureties, counsel) have no digital signature
line; finalising them still locks them and issues a verification code.

## Screens
* **The bar at the top** (every screen, phones too): the **🔔** bell with the
  number unread in red; clicked, it opens the notifications (newest first,
  unread marked, scrolling), each opening what it is about, with **Mark all
  as read**, **✕** to clear one and **Clear all**. On the right, the user's
  name, role and initials; clicked, **My Account**, **My Signature**
  (signers), **Help** and **Sign Out**.
* **Home:** what needs your attention and quick links to each form. Every
  figure opens what it counts: Drafts, Awaiting Signature, Returned and
  Signed open **Documents** (the forms of all your units, by status, with
  the unit, a search and Open); the administrator's Active Users and
  Signers open Settings, Users with that list shown, and Units opens
  Settings, Units. Users and signers counted are the work accounts, as
  Settings lists them.
* **Awaiting My Signature** (signers): forms sent to you; review, approve
  with your PIN, or return with comments.
* **My Submissions:** forms you submitted, under Approved (ready to print),
  Awaiting Signature, Returned and Revoked.
* **Unit pages:** each unit's records, with search and status filters.
* **My Signature** (signers): draw or upload your signature, set your PIN.
* **Settings** (administrators): users, units, form access, signing rules,
  audit log. The dashboard shows the automatic backups (see Backups).

## Working offline
The app keeps working when the internet drops. It still opens, shows the
last loaded lists, and lets staff fill in and save drafts, which are kept on
that computer and sent to the server automatically when the connection
returns (the sidebar shows how many are waiting). Submitting, approving and
signing need a connection, because they must be recorded centrally for the
QR check to work. Signing never stores a PIN on the computer.

## Verification
Every final document gets a code such as `GSHC-7KQ4-9XM2-AB3D`, a QR code
linking to `/verify/<code>`, and a SHA-256 fingerprint of its content. The
public page at `/verify` shows whether a document is **genuine**, **revoked**,
**altered** or **not found**, with the form type, reference, court and
signers, but not the document's contents.

QR links use the address the app was opened from (the Render address during
testing, the court's domain later). Set `PUBLIC_BASE_URL` to pin them to one
domain.

## Security
* Passwords hashed with bcrypt; minimum 8 characters with letters and numbers.
* Sessions held on the server (MongoDB), in secure cookies, with automatic
  sign out after 60 minutes without activity, and after 12 hours however
  active (everyone signs in again).
* Every permission and every record lock is enforced by the server.
* Accounts lock for 15 minutes after 5 wrong passwords, whether at the sign
  in screen or inside the system (change password, My Signature, signing
  PIN, email); signing locks after 5 wrong PINs. Each attempt is counted in
  the database before it is checked, so guesses sent together cannot get
  past the limit. Sign in attempts are also limited per computer.
* A one time password or activation code works for 7 days; after that the
  administrator (or the Directorate of Personnel) gives a new one.
* Units: a user reaches the units given to them in Settings, Users. Only the
  Hon. Chief Judge, the Chief Registrar and administrators reach every unit
  without units given; any other account without units reaches none.
* Spreadsheet downloads keep a value starting with = + - or @ as text, so it
  cannot run as an Excel formula; uploaded files are served back under
  cleaned names.
* Check the packages for known flaws with `npm audit --omit=dev` before each
  release, and update them (`npm audit fix`).
* Signature images are private Cloudinary assets, served only to users who
  can view the record.
* Every action is written to an audit log.

## Running locally
1. Install [Node.js](https://nodejs.org) 20 or later and have a MongoDB
   available (local, or an Atlas connection string).
2. Copy `.env.example` to `.env` and fill it in.
3. Run:
   ```
   npm install
   npm start
   ```
4. Open `http://localhost:3100`. On first start the server creates the admin
   account (password from `ADMIN_PASSWORD`, or a random one printed in the
   log) and asks for a new password at first sign in.

Tests: `npm test` (needs a MongoDB at `TEST_MONGODB_URI`, default
`mongodb://127.0.0.1:27017/gshc_registry_test`).

## Deploying on Render
The repository includes `render.yaml`. Create the service from it, then
enter `MONGODB_URI`, `CLOUDINARY_URL` and `ADMIN_PASSWORD` when asked.
`SESSION_SECRET` is generated automatically. A paid instance is recommended
for daily use, because free instances sleep when idle.

## Passwords and email
* **Signing in:** staff sign in with their **email address** (or a username,
  for staff who have no email). A new user added with an email needs no
  username: the email is used. On the first start after this change, every
  existing account with an email address switched to it (once). The built in
  `admin` account keeps the username "admin", which ADMIN_RESET looks for,
  and can also sign in with its email. When an administrator adds or
  changes someone's email, they sign in with the new email.
* **Removing an account:** **Deactivate** (under More) stops someone signing
  in and warns how many forms are waiting for their signature; documents
  they made or signed stay valid with their name. A deactivated account that
  is in no document at all (a test account) can be **Deleted permanently**,
  which frees its email for a new account. Adding an email that belongs to a
  deactivated account offers to activate that account instead.
* **New accounts:** if the user has an email address, the admin can email
  an invitation link; the user chooses their own password (link valid 24
  hours, works once). Without email, the admin gets a one time password
  with a Copy button.
* **Forgot password:** "Forgot password?" on the sign in screen emails a
  reset link (valid 60 minutes, works once). The answer is the same whether
  or not the account exists. Admins can also send a link from Settings.
* **My Account:** anyone signed in can change their password. Changing or
  resetting a password signs that user out on every other computer.
* Every password and PIN field has a show / hide button.

Email is sent through Brevo. Set `BREVO_API_KEY` (an API key, starting
`xkeysib-`) and `MAIL_FROM` (a sender address verified in Brevo) on Render.
Without them, the email features are hidden and everything else works.

**When an email fails**, the message says why, in plain words, with what to
put right: the server's IP address blocked by Brevo, the API key not
accepted, the sender address not verified, no credits left, too many at
once, or Brevo unreachable. **Settings, Users, ✉ Send a Test Email** checks
the email settings at any time.

**Brevo and the server's IP address:** if IP blocking is on in Brevo
(Security, Authorised IPs), Brevo refuses email from any address not on its
list. Render sends from a range of addresses, shown on the service under
**Connect, Outbound** (for example `74.220.51.0/24` and `74.220.59.0/24`).
Allow every address in those ranges, or turn the blocking off; allowing a
single address breaks email whenever Render uses another one.

## Reports
**📊 Reports** in the menu shows what happened in a period: forms created,
submitted, signed, returned and revoked, forms awaiting signature now, and
approval times, broken down by form, by court (administrators) and by
signer, with the list of documents signed (or forms created).
* Filters: period (today, this week, this month, last month, this year or
  any dates), form, current status and signer.
* Administrators see every court and unit and can filter by court. Other
  users need the **reports** privilege and see only their own unit.
* **Print** gives an A4 report with the court masthead; **Download for
  Excel** saves a CSV file that opens in Excel.

## Case File
**📁 Case File** in the menu: type a suit, case or appeal number (or part of
one, such as `45/2026`) to see every document for it, in all units, oldest
first, with its status. Capitals and spaces do not matter (`gm / 45 / 2026`
finds `GM/45/2026`). A document's **📁 Case File** button opens its case;
**Print list** prints the case list on A4.
* Numbers are read from every number box on a form, including each line of
  a cause list and the extra suit numbers on a court order. Forms that had no
  suit number box (the writs of possession, statutory notice, notice to
  vacate, auction receipt, summons to settle record) now have an optional one.
* **Filling a new form:** when a suit or case number is typed on a new
  form, the system looks for earlier documents for that case that you can
  open and offers to fill the empty boxes (parties, addresses, court,
  offence and so on) with **Fill them in**. Dates, times, fees, amounts,
  references and service details are never copied, and boxes already
  filled are left alone.
* Documents in your own unit can be opened. Documents in other units are
  listed by form, unit, status and date only, without their contents, and
  other units' drafts are not listed. Administrators see everything.

## Hearing reminders
Court dates are read from signed documents: hearing notices, civil and
criminal summonses, witness summonses, subpoenas, bail bonds, orders to
produce a prisoner, remand return dates, cause lists, summonses to settle
record and notices of appeal fixed.
* **Home** shows each court's dates for the next 14 days (time, case number,
  parties, what is happening), with Open. Administrators see every court.
* **Email:** every working day from 07:00 (`REMINDER_HOUR`), each person
  with an email address in a court is sent that court's dates for the next
  working day; on Friday, Monday's. One email per person, once a day. The
  same switches as the other alerts apply (My Account, and the
  administrator's per user and global switches).
* A date changed in court shows here only once a new document with the new
  date is signed. Set `PUBLIC_BASE_URL` so the email carries a button back
  to the app.

## Email alerts
When email is set up, people are emailed when a form waits for their
signature, and when a form they submitted is approved, returned or revoked.
* Each user can switch alerts off under **My Account**.
* The administrator can switch them off for one user (Edit user) or for
  everybody (Settings → Users). In app notifications continue either way.

## Saved copies
When a document is signed, the server keeps a copy exactly as signed: one
HTML file containing its styles, signatures and QR code. **Download Copy**
(in the document view and My Submissions) saves it; it opens and prints in
any browser, even offline. Revoked documents download with a REVOKED notice.
**Print** on a signed document also prints this copy, so a document always
prints exactly as it was signed, even after a form's wording is corrected.

When a form gains new boxes, a draft saved before the change shows a notice
naming them when it is next edited.

## Backups
Once a day the server makes a backup by itself and keeps it privately on
Cloudinary (no public address; only the server can read it):
* one compressed file with **every collection of the system**, exact to
  the second: units, users, signing rules, records, cases, the Court
  Diary, the nominal roll, staff folders, leave, the cash flow (items,
  submissions to the CJ, mandatories, printed sheets, the overhead received),
  notifications, settings and the audit log. The list is taken from the
  system itself, so a new feature is never left out; only short lived
  sign in links and the list of backups are not kept (a test checks this);
* each signed document's saved copy, once, as its own file.

Backups are kept 30 days (`BACKUP_KEEP_DAYS`); the newest is never removed.
The server checks every hour, so if it was asleep at the usual time it backs
up soon after it wakes. If a backup fails, administrators with an email
address are told (at most once a day) and it is tried again every hour.

On the **Dashboard**, administrators see the last backup, the list of kept
backups with **Download**, and **Back up now**. Signature images, scanned
case documents, receipts, staff documents and cash flow attachments are not
in the file: the file holds their links, and the files stay in Cloudinary.

**Keep a copy away from Cloudinary.** The backups and the uploaded files are
in the same Cloudinary account, so losing that account would lose both.
Once a week, **Download** the newest backup from the Dashboard and keep it
on a computer or drive of the Directorate of ICT (and a second copy
elsewhere). The file holds personal data and passwords' hashes: keep it
where only the ICT staff can reach it.

**Restoring** (only into a new, empty database; it refuses to touch one
that has users):
```
MONGODB_URI=<new database> CLOUDINARY_URL=<same as on Render> npm run restore -- --latest
npm run restore -- gshc_2026-10-19_020000_000.json.gz --uri <new database>
```
Then point `MONGODB_URI` on Render at the restored database. Everyone's
password, PIN and signature carry over.

**The restore drill** (do it before going live, then every three months, so
the steps are known before they are needed). On a computer with Node.js and
a copy of this repository (`npm install` once):
1. Choose a new, empty database: the same MongoDB address as `MONGODB_URI`
   with a new database name at the end, for example `.../gshc_drill`.
2. Restore the newest backup into it:
   `MONGODB_URI=<the drill database> CLOUDINARY_URL=<same as on Render> npm run restore -- --latest`
   It lists each collection with the number of entries restored.
3. Run the system against it on that computer:
   `MONGODB_URI=<the drill database> CLOUDINARY_URL=<same as on Render> npm start`,
   open `http://localhost:3100`, sign in as an administrator, and check a
   signed document (its QR check), a case with its scanned documents, a
   staff record, a leave application and the cash flow.
4. Delete the drill database (in the MongoDB console), so two copies of the
   court's data are not left lying about.

The automatic tests run the same drill on every change: every collection is
backed up, restored into an empty database, and compared entry by entry.

## Process Registry
New cases are filed, numbered and assigned to a court here.
1. **Filing** (Process Registry staff): **+ New Filing** with the case type,
   parties, nature of case, originating process, counsel, date of filing,
   the fees (picked from the fee schedule; the total is worked out). Then
   **🧾 Print Invoice** for the filer to go and pay: an A5 invoice with the
   fees, the total in figures and words, the payment details set by the
   administrator and a reference (INV/2026/0001, from 1 again each year;
   printing again after the fees change keeps the reference). When the
   filer returns, the receipt number and an **upload of the payment
   receipt** (photo or PDF, kept privately; the administrator can make the
   upload optional). Optionally, the email addresses of the parties and
   counsel: each gets a short email when the invoice is issued, the case is
   registered, assigned to a court, and its file received there. The emails
   give only the stage, and each one sent is noted on the case. They can be
   switched off in Settings → Process Registry. They use the Brevo account
   (the free plan allows about 300 emails a day in all). **Official** (criminal cases filed by the State, EFCC
   matters) needs no fee or receipt; ticking **EFCC matter** makes a case
   official. Then **Send to Process Registrar**. The Process Registrar may
   file a case themselves and register it at once, with no sending.
2. **Registration** (Process Registrar): checks the filing and the receipt,
   then **Register and Give Number**, or **Return with Comments**. Each
   letter counts on its own and starts again at 1 each year: GM/1/2026 (civil),
   GM/1<sup>c</sup>/2026 (criminal), GM/1<sup>p</sup>/2026 (petition). Case
   types may share a letter (Criminal and EFCC matters both c) and then share
   one count; a number already used by a case entered by hand is passed over.
   Where cases were numbered by hand earlier in the year, an administrator
   sets the last number used for each letter once (Settings, Process
   Registry, **Suit numbers this year**); it cannot go below a number the
   system has given, it is audited, and the next year starts at 1. The
   next court in turn is proposed: after the court proposed last, back to
   High Court 1 after the last; EFCC matters go round the EFCC courts only.
3. **Assignment** (Hon. Chief Judge): **⚖ Awaiting Assignment** lists the
   registered cases with the proposed court. The Chief Judge keeps it or
   chooses another and assigns with their signing PIN. The rotation
   continues from the court proposed.
4. **Slip and dispatch** (Process Registry): **🖨 Print Assignment Slip**
   (or **🖨 Print Slips** for several, one A6 card each) prints the slip for
   the file: "Assigned to High Court No. IX", the suit number and the
   parties (first named on each side, "and others"), the date of
   assignment, the Chief Judge's signature and a QR code. **📦 Dispatch
   Files** marks the files sent to their courts (each court is told), with
   an optional Dispatch List for the receiving clerks to sign. The court can
   mark a file received only after it is dispatched.
5. **Case Register** (court registry): **📒 Case Register** in the menu
   (and on the court's page; someone in several courts chooses the court)
   keeps four books, **Civil Register**, **Criminal Register**, **Motions
   Register** and **Fundamental Human Rights Register**, as on paper. The
   book follows the case type: Motion (GM/12<sup>m</sup>/2026) and
   Fundamental Human Rights (GM/12<sup>fr</sup>/2026) each have their own
   letter, count and book; Petition (p) stays in the Civil book. A Motion
   case is one filed on its own for a particular prayer (civil or criminal,
   bail among them); a motion with a writ or in a pending case is a process
   filed in that case. Each is numbered from 1 and has the columns S/No, Name of case,
   Suit number, Date of filing, Date of assignment, Type of case, Date
   received, Date of disposal and Remarks. **File received** when the file
   arrives; **Record Remark** with the date of disposal when the case is
   disposed of (Judgment entered, Struck out, Withdrawn, Dismissed,
   Transferred, or Other typed in). Recording the remark disposes
   of the case and **locks** it: only View, Reports and Statistics remain; no
   remark, process, party change, document (by the court or the Process
   Registry) or diary date, and its dates still fixed in the Court Diary are
   taken out (kept with the disposal). A remark entered in error is undone
   with **Undo** by the person who recorded it, the same day; after that an
   administrator **Reopen**s the case with a reason. Either way the case is
   pending again, its dates still to come return to the diary, and the
   disposal stays in the case's history and the audit log. A disposal
   recorded from the Court Diary takes no next date. **View** has its own
   column before Remarks; the register fits the screen without sideways
   scrolling.
   **+ Add Earlier Case** enters a case filed before the system. A newly assigned case shows on the court's
   Home (**New Cases Assigned**) and as a number beside **📒 Case Register**
   until its file is received. The Chief Judge who assigns a case is not
   sent the court's notice for it, even when they sit in that court.
   The court does nothing on a case until it has received the file: no
   remark or disposal, process, party or counsel change, document, diary
   date or form filled from the case (the server refuses each, and the
   screens hide the buttons, with a note on the case). The Process Registry
   may still add documents. A case reassigned waits for its new court to
   receive it.
6. **Reassignment** (Hon. Chief Judge alone; a court cannot ask for it
   through the system): **Reassign** on a case under **Assigned** moves one
   case, with the court, the reason and the signing PIN. The **Reassign** tab moves
   many cases of a court at once, each to the court chosen, all to one
   court, or spread across courts in turn, with the reason and the signing
   PIN. The suit number stays; the case goes back to "assigned" with a new
   slip and QR code (the old code then reads "Replaced by a reassignment"),
   and the file goes through the Process Registry again. Dates fixed ahead
   in the former court's diary are taken out. The former court keeps the
   case in its register, marked reassigned, read only. The courts, the
   Process Registry and the parties are told.

**Parties and counsel.** In a case's View, the court's registry records
changes the court orders: **+ Join a Party** (first, second or third party,
with address and email), **Strike Out a Party** (the name stays in the title
marked "(struck out)" or leaves it, as the registry chooses) and
**Substitute Counsel** (chosen party by party from the parties in the case;
each party may have its own counsel, and a party not changed keeps its
side's counsel from the filing; the cause list shows each counsel with the
parties they act for when a side has more than one). Each change is
kept, dated by the order, with who recorded it, and audited; the filing is
not changed. Diary dates still to come and the cause list (counsel for each
side) follow. Email updates go to a party joined or new counsel at once; for
a party struck out or a counsel replaced they stop, unless the registry
unticks the box (only addresses known to be that party's are ticked; a
counsel who still acts for another party keeps receiving them).

**Processes filed later and the fees list.** In a case's View, the court's
registry records a process filed later, recorded against the suit number
with no number of its own. Every process after the originating process
(writ of summons and statement of claim, originating summons, petition,
charge, which go to the Process Registry) is filed at the court's registry:
memorandum of appearance, statement of defence (with or without a
counterclaim), reply, defence to counterclaim, amended pleading, witness
statement on oath, lists of witnesses and documents, motion on notice,
motion ex parte, counter affidavit, further affidavit, notice of
preliminary objection, written address, reply on points of law, additional
proof of evidence, notice to produce, notice of
change of counsel, notice of discontinuance and terms of settlement to
start with, kept in Settings → Process Registry, with Others typed in.
Subpoenas and hearing notices are not on it: the court issues them, as
registry forms. Its
fees from the fee list, an invoice (the same INV numbering) for the filer to
pay at revenue, the receipt number and file, and its documents. One receipt
pays for one filing: a receipt number already on another filing is refused
(compared without spaces or punctuation), unless a registrar or an
administrator confirms it, which is audited. The **💰 Fees List** gives
every payment of a day or period, new filings and later processes, with
invoice and receipt numbers and totals, to print or download: the Process
Registry sees its own, each court its own, the Chief Judge and
administrators all.

**Fill a form from a case.** In the court registries and the Execution
Unit, **📝 Fill a Form** (Case Register View, Case File, Court Diary) or
**Choose a case** at the top of a new form fills the form from a
registered case: the suit number; the parties in the form's own boxes
(Plaintiff and Defendant, Complainant and Accused, Applicant and
Respondent); the party addresses given at filing; the court as "High
Court No. 9" in Issued At (or its number where the form asks for it); the
court's judge where it has one; counsel; the offence for a criminal case;
and from a diary entry, its date, time and business. Other boxes come from
earlier documents of the case. Only empty boxes (and court or party boxes
still at the form's starting wording) are filled; filled boxes are shaded
until edited. Nothing is saved until the form is.

**Court Order.** The judge's signature is placed above the judge's name in
the left column (each judge's above their own on a panel order), with
space to sign by hand before signing; the box for the seal is gone, as the
court's seal is placed on the paper.

**Register import.** **⬆ Import Register** in the Case Register brings in
a court's existing book from Excel (.xlsx) or CSV, using the template's
columns (S/No, Register, Name of case, Suit number, Date of filing, Date of
assignment, Type of case, Date received, Date of disposal, Remarks, Next
date, Coming up for; in any order, found by their headings). Dates are read
day first, or as Excel dates. Every row is checked and shown before
anything is saved: a row with no suit number, an unreadable date, or a
suit number already in a register (or twice in the sheet) is left out.
The case type comes from the Register column or the letter in the suit
number. A next date still to come goes into the Court Diary. The file is
read with Node's own zlib (no spreadsheet library); old .xls files must be
saved as .xlsx first.

**Scanned documents.** Each case has **Documents**: the Process Registry
(at filing) and the assigned court's staff add scanned PDFs or photos (up
to 10 MB each, the most Cloudinary's free plan takes for one file; a long
document goes in parts), with the type, title and date filed. They are
kept privately in Cloudinary and open only for the Process Registry, the
Chief Judge and the assigned court; other users see them listed in the
Case File but cannot open them. The uploader may delete a document the
same day, an administrator at any time; each upload and deletion is in
the audit log.

**Court Diary.** **📅 Court Diary** in the menu gives each court one diary,
shared by its registry and its judges. **+ Fix a Date** takes a case from
the Case Register (or one typed in), the date and time, and what it is
coming up for: the list is set in Settings → Process Registry (Mention,
Hearing, Continuation of hearing, Ruling, Judgment, Report of service to
start with; Others is always offered), with an optional limit of cases a
day for each court (a warning, which staff can pass). **Record Outcome**
after the sitting notes what happened and the next date (a new entry),
and a disposal goes to the Case Register. Parties and counsel with an
email are told each date fixed or changed. Day, week and month views;
diary dates also show on Home and in the day before email. **📋 Draw Cause
List** takes the day's cases in order, with any others added, into the
court's Cause List form to check, save and sign as usual. From the Week
view, **📋 Draw Weekly Cause List** does the same for Monday to Friday of
that week: one Cause List, headed with the week, with a heading for each
day and that day's cases under it (a day with no case is left out). Each
day of the list counts as a court date for Upcoming Court Dates and the
reminders.

**Public holidays.** Public holidays are marked throughout the diary: a
badge on the day in the Day and Week views, a shaded cell in the Month view,
a note on each holiday in Draw Cause List (daily and weekly), and the
holiday's name in the printed diary. Fixing, changing or adjourning a case
to a holiday shows a note under the date and then a warning, which staff can
pass. The administrator keeps the list in Settings → Public Holidays: the
holidays on the same day every year (New Year's Day, Workers' Day, Democracy
Day, Independence Day, Christmas Day and Boxing Day to start with), Good
Friday and Easter Monday worked out for each year, and the holidays declared
on a given date (Eid el Fitr, Eid el Kabir and Eid el Maulud, which follow
the moon, or a day given in place of a holiday on a weekend), entered as
they are announced.

**Today in Court.** Home shows each court's cases for the day from the
diary, with **Record Outcome** (only on or after the day of a sitting), and
the number fixed for tomorrow; always for judges, and for court staff on a
day with cases.

**Court Statistics** (Hon. Chief Judge and administrators): for a period,
cases assigned and disposed of, sittings and adjournments per court; as
they stand today, cases pending with their average and oldest age and in
bands (under 1 year, 1 to 3, 3 to 5, over 5); each court's pending cases,
oldest first, with adjournments and the next date. Print, or download for
Excel (CSV).

Roles: give the **Process Registrar** and **Hon. Chief Judge** signing roles
in Settings → Users; Process Registry staff need the Process Registry unit
(the Process Registrar role alone is enough to see it).
Settings → **Process Registry**: the number prefix (GM), case types with their
letters and register book (Civil, Criminal, Motions or Fundamental Human
Rights), the payment details on
the invoice, whether the receipt upload is required, the fee schedule, and the courts that hear EFCC matters. The Process
Registry's **Summary** tab gives cases registered by type, official cases,
fees recorded and cases assigned per court for any period. Cases are in the
Case File, the daily backup, and Clear Test Data (which also restarts the
numbering at 1 and the rotation at High Court 1). Receipt files stay in
Cloudinary, like signatures.

## Directorate of Personnel: the Nominal Roll
The **Directorate of Personnel** is a unit (listed under Units, opened like
the others), given to staff in Settings, Users; unlike the other units it
is never reached by a signer left with no unit ticked. Its page is the
**Nominal Roll**: one record per member of staff (signing in or not), kept
by the PSN, which is unique. Inside the unit, the privilege **Nominal Roll:
view** (`personnel_view`) shows the roll and **Nominal Roll: edit**
(`personnel_edit`, for Secret Registry staff; also opens confidential
documents) changes it; every opening of a record is audited. Those who had
these privileges before the unit existed were given it once.

**Personal staff accounts.** Work accounts are for a unit's or registry's
work only. Each officer may also have a **personal account**, signed in
with their **PSN**, for their own matters: Home (their leave for the year
and their record, read only), **🌴 My Leave** (apply, follow, print the
letter) and My Account (their own email, under **My Email**, for
notifications and password resets). Appraisal (APER), notices about
promotion and retirement, and in-service applications are to follow. The
**Director Personnel** or the administrator activates it from the
officer's record (**👤 Personal Account**: **Activate Account**, an email
optional), only for those who need it; a printed slip gives the PSN and a
one time activation code, and the officer chooses a password at the first
sign in. **New Code** and **Deactivate** are on the same record. The server
refuses every work screen to a personal account; personal accounts are not
listed in Settings, Users. In a work account, **🌴 Leave** is only for the
approving officers (Staff Officer, Director Personnel, Chief Registrar,
Hon. Chief Judge) and the Directorate. An officer's work account, if any,
is linked on the record as their work account (records linked before were
moved to it once), so they never act on their own leave.

* **The record:** name, sex, rank and cadre (and, for a Deputy Chief
  Registrar, the portfolio: Magistracy, Litigation…, kept apart from the
  rank as it changes with transfers), grade level (01 to 17, or Cons.
  for the Chief Registrar) and step, highest qualification and others, date
  of birth, of first appointment, of present appointment and of
  confirmation, LGA, station, contract and its end, phone, email, address,
  next of kin, status, an optional photo and a link to a sign in account.
* **Locked dates:** the date of birth and the date of first appointment,
  from which retirement is worked out, cannot be changed once entered, by
  anyone (the administrator included), so a retirement cannot be moved. A
  date left empty can be entered once; a date the import was unsure of can
  be corrected until it is marked **Dates are right**. The date of present
  appointment changes with promotions and stays editable. A locked date is
  corrected only with **📅 Correct a Locked Date** on the record, by the
  Director Personnel or the administrator, with the reason and a scan of
  the supporting document: the scan goes into the officer's folder, the
  retirement date is worked out again, and the old and new dates, the
  reason and the corrector go into the record of service and the audit log.
* **Retirement** is worked out: 60 years of age or 35 years of service,
  whichever comes first (or the end of a contract). **Due to Retire** lists
  those retiring within a period and those past the date still in service.
* **Printed lists, as the Directorate keeps them:** the **Nominal Roll**
  ("HIGH COURT OF JUSTICE STAFF NOMINAL ROLL AS AT" the year: S/No, Name,
  Sex, Highest Qualification, GL, PSN, DOB, DOFA, LGA, Contract, DOPA, and
  the expected date of retirement by age or by service) and the **Seniority
  List** ("HIGH COURT OF JUSTICE GOMBE STATE, STAFF SENIORITY LIST AS AT" the
  month: S/No, Name, Sex, Rank, Hig. Qual, GL, PSN, DOB, DOFA, LGA, DOPA and
  both expected dates of retirement, the one that applies in bold). The
  Seniority List is in order of grade level (Cons. first); within a grade
  level by cadre, in the order of the cadres in Settings; then the earlier
  date of present appointment, the earlier first appointment, and the older
  officer. Each prints landscape and downloads as CSV.
* **Record of service:** promotions, postings, confirmation, changes of
  status, notes and corrections, each dated with who recorded it.
* **Documents folder:** scanned letters and certificates; a confidential one
  opens only for those who edit the roll.
* **Import** from Excel or CSV in the columns of the existing roll, checked
  first. Ranks and LGAs are tidied; dates are read day first; an Excel date
  with its day and month swapped is settled from the sheet's own expected
  date of retirement, and a record that cannot be settled is marked
  **check dates** with the reason. The ranks as the Directorate writes them
  ("SNR. REGISTRAR II", "PRIN. EXE. OFFICER", "DCR MAGISTRACY") are
  recognised, a DCR's portfolio kept apart. **⬇ Problems Report (Excel)**
  gives the check as a spreadsheet, row by row, for whoever keeps the roll.
  For officers already on the roll, **✎ Fill In Missing Details** adds from
  the file what their record lacks (highest qualification, sex, LGA,
  portfolio, station, phone, email), changing nothing already entered.
* **Print and Excel** in the columns of the paper roll; a **Summary** by
  station, cadre, grade level and LGA.
* **Settings, Personnel:** stations, ranks (with cadre and other spellings),
  the cadres in their order of seniority (moved with ↑ and ↓), and kinds of
  documents. Changing a rank's cadre moves its officers with it. Clear Test Data clears the roll, staff
  folders and leave made in training (the settings stay).

**🌴 Leave.** An application starts from the officer's record: by the
officer when their account is linked to it (**My Leave**), or by the
Secret Registry for them. The last day and the day to resume are worked out
(working days leave out weekends and the public holidays in Settings) and
the days are checked against what is left for the year. It goes through the
**Staff Officer** to the **Director Personnel** (new signing roles), or for
senior officers (GL 15 and up by default) the Director recommends and the
**Chief Registrar** approves; the Chief Registrar's own leave goes to the
Hon. Chief Judge. Each step is signed with the PIN, or declines with a
reason. Approval gives the reference (GSHC/PER/LV/2026/0001), the approval
letter with the approver's signature, and an entry in the record of
service. **Leave Roster** shows who is away in a period. The kinds of leave
and days (defaults: annual 21 days below GL 07 and 30 from GL 07, in working
days; casual 7; maternity 112 calendar days; paternity 14; sick, study,
examination and compassionate as approved), the senior grade level, the
relief officer rule and the holidays are set in Settings, Personnel, to be
confirmed by the Directorate.

Other staff matters (promotion exercises, postings, discipline) will start
from the officer's record too.

## Marriage Registry
A unit of its own (**Marriage Registry**, created by itself on databases
made before it) with the forms in use at the registry: Notice of Marriage
(Form A, Schedule 1), its dates worked out (on screen as typed, and by the
server when saved) and printed: the caveat period ends 21 days after the
notice, the marriage may hold from the day after, and the notice expires
three months from its date; the unit's list shows each notice's stage (in
caveat period, marriage may hold, expired); Particulars of
Husband and Wife; Particulars of Witnesses (Husband Witness and Wife
Witness); Oath Taking (Vows); Oath Affirmation and Ring Oaths (one for the
groom and one for the bride, each with its signature); and the
declaration on the Prohibited Degrees of Relationship. The **Notice of
Marriage** is signed in the system by the **Marriage Registrar** (a signing
role of its own): a clerk submits it to them, or a Marriage Registrar signs
it as they finalise it; the signature goes on the line under "Witness my
hand". The other forms are signed by hand by the parties and witnesses, so
each is finalised (locked, with its QR code) and printed for signing. Each form takes a **Marriage File No.**;
typed on a later form, it offers to fill the names and particulars from the
couple's earlier forms (the groom being the husband, the bride the wife),
and the Case File shows the couple's forms together. Each form, with its
QR block, prints on one A4 page.

**Registrar's Certificate.** Made only from a signed Notice of Marriage
(its **📜 Registrar's Certificate** button; it is not under New Entry),
once the 21 days have lapsed, while the notice is still valid, with no
caveat open or upheld, and once for each notice (the server checks each,
again at submission). It is filled from the notice (registration number,
district, dates, both parties); the length of residence is added; the
Marriage Registrar signs it. It prints on a landscape A4 page under the
coat of arms alone (it is a national form, without the High Court's
masthead), with its QR block; the caveat line states either that no caveat
was entered, or that one was entered and later withdrawn or removed, with
the dates; it is valid only if the marriage is solemnized by the notice's
expiry date.

**Caveats.** On a notice of marriage, **⚠ Enter a Caveat** records who
lodged it (name, address, phone), the date lodged (not before the notice,
not after it expired, not in the future) and the grounds. While a caveat is
open the notice shows **Caveat entered: marriage on hold** on the list,
even after the 21 days. Only the **Marriage Registrar** (a user of the unit
with the Marriage Registrar signing role) resolves it, with the signing
PIN: **withdrawn** by the caveator, or **removed** or **upheld** after
inquiry (reasons required for these two). Withdrawn or removed, the notice
goes back to its stage by the dates; upheld, it shows **Caveat upheld: the
marriage cannot hold on this notice** and takes no further caveats.
Caveats sit outside the notice's signed content, so its QR verification is
unchanged; each entry and decision is in the record's History. The
Registrar's certificate, the marriage certificate and the marriage register
are to follow.

## Cash Flow
**💵 Cash Flow** in the menu, by signing role. The roles held only for the
cash flow (the Aide to the Hon. Chief Judge, the DCR Admin and Finance, the
Chief Accountant) open no unit: without a unit, such an account sees only
Home, Cash Flow and My Account.

* **The month's money:** the **Chief Registrar** (or the administrator)
  enters the overhead received from the government each month. With the
  balance brought forward, it is what is available; the mandatories come
  out first, and what is left is for the cash flow. The Hon. Chief Judge,
  the Chief Registrar and the administrator see the money.
* **Cash flow items:** the Aide to the Hon. Chief Judge, the Chief
  Registrar and the DCR Admin and Finance request items. Each item has its
  lines (quantity × unit price, worked out), in sections where it has parts
  (for example Roofing, Painting, each with a subtotal).
* **The DCR Admin and Finance** receives every request: corrects it if need
  be, or returns it to the requester with a query, and enters who is to be
  paid (beneficiaries, bank, 10 digit account number, amount, adding up to
  the item). That is the request for the release of funds, and it goes up
  with the item. The DCR submits to the Hon. Chief Judge the month's cash
  flow at once, selected items, or later a supplementary submission; each
  submission prints as a memo.
* **The Hon. Chief Judge** approves an item (all, part of its lines, or a
  lower amount, with the signing PIN; several at once if he chooses), and
  so approves the release of its funds: if he approves less, each
  beneficiary is reduced in the same proportion, and both the requested
  and the approved amounts are shown. Or he declines it, or returns it to
  the DCR with a query. Items left waiting move to the next month; an item
  not approved is carried forward (back to the DCR) or dismissed.
* **Payment:** the DCR transmits the approved item to the **Chief
  Registrar**, all at once or in instalments (the amount for each
  beneficiary each time; no new approval). The Chief Registrar sends it to
  the **Chief Accountant** (several at once if he chooses), who pays each
  beneficiary at the amount transmitted and records the PV. When all that
  was approved is paid, the item is paid; when less is enough, the CJ or
  the DCR closes it as paid.
* **Monthly mandatories:** the standing payments made every month (casual
  staff, subscriptions, allowances…). The Chief Accountant prepares the
  month's list (a copy of last month's, or imported from a spreadsheet);
  the Chief Registrar approves it and sends it to the Hon. Chief Judge, who
  approves it with the PIN (all, or without some mandatories); the Chief
  Registrar transmits it; the Chief Accountant pays. They do not pass
  through the DCR Admin and Finance. The list prints with a QR code.
* **Printing and checking:** the approved cash flow (with each item's
  beneficiaries) and each list of mandatories print with the Chief Judge's
  signature and a QR code. The public check confirms what was approved,
  with the account numbers masked, and says if anything was altered since;
  an item or list altered after approval cannot be transmitted or paid.

Each step is notified, kept in the history and in the audit log.

## Checklist for going live
Work through it in order on the day before going live, and tick each item.

**1. The server (Render, the service, Environment)**
- [ ] A paid instance (free instances sleep, and the daily backup and
      reminders then wait until someone opens the site).
- [ ] `MONGODB_URI`: the production database.
- [ ] `SESSION_SECRET`: present (generated by Render). Never share it.
- [ ] `ADMIN_PASSWORD`: a strong password, known only to the ICT officers.
      `ADMIN_RESET` absent or off.
- [ ] `PUBLIC_BASE_URL`: the court's real address (for example
      `https://registry.example.gov.ng`, no slash at the end). QR codes and
      email links are built from it: once documents are printed, it should
      not change.
- [ ] `CLOUDINARY_URL`: present (files, signatures and backups).
- [ ] `BREVO_API_KEY` and `MAIL_FROM` (a sender verified in Brevo);
      `MAIL_FROM_NAME` if not "GSHC Registry".
- [ ] `APP_TIMEZONE` absent (it defaults to Africa/Lagos) or set to it.

**2. Email**
- [ ] Brevo, Security, Authorised IPs: Render's outbound ranges allowed (see
      **Passwords and email**), or the blocking turned off.
- [ ] Settings, Users, **✉ Send a Test Email** arrives (check spam too).
- [ ] Each service using Brevo has its own API key, named after it.

**3. Backups**
- [ ] Dashboard: **Back up now** succeeds, and the list shows the file.
- [ ] The **restore drill** done once (see **Backups**), and the steps kept
      with the ICT records.
- [ ] A weekly offline copy arranged (Dashboard, Download), and who does it.

**4. Clearing the training data** (see the next section)
- [ ] Every training form, case, staff record, leave and cash flow entry is
      to go: tell the users first.
- [ ] Home, **Before Going Live**, **🗑 Clear Test Data**. It backs up
      first, then clears; it can be done once only.
- [ ] Afterwards, check the kept configuration: units and their forms,
      signing rules, Process Registry case types and fees, a starting suit
      number set by hand, leave and personnel settings, email switches.

**5. People and records**
- [ ] The real accounts created, each with the right units, privileges and
      signing roles. In particular: the Hon. Chief Judge, the Chief
      Registrar, the Registrars and Judges, the Process Registrar, the
      Marriage Registrar, the Director of Personnel and Staff Officer, the
      Aide to the Hon. Chief Judge, the DCR Admin and Finance, and the
      Chief Accountant.
- [ ] Every signer has registered a signature and a signing PIN (Home
      reminds them until they do).
- [ ] The real nominal roll imported (Directorate of Personnel), and the
      personal staff accounts activated.
- [ ] The overhead received for the first month entered (Chief Registrar,
      Cash Flow).

**6. The first day**
- [ ] One real form signed and printed; its QR code checked from a phone.
- [ ] One real case filed at the Process Registry, through to assignment.
- [ ] The next morning: the Dashboard shows the night's backup.

## Before going live: clearing test data
Training and testing are done on the live site; then everything is cleared
once, so the system starts fresh. Until it has been used, Home shows
administrators a **Before Going Live** section with **🗑 Clear Test Data**,
listing what it will remove. Typing `CLEAR TEST DATA` removes:
* every form, saved copy and notification;
* the Process Registry's cases, scanned documents, later processes and
  Court Diary dates;
* the nominal roll, staff folders and leave applications;
* the whole cash flow: items, submissions to the CJ, mandatories, printed
  sheets, the overhead entered, and their numbering;
* every user account except the administrator clearing it and the built-in
  administrator, with their signatures, PINs, sign-in sessions and any
  invitation or reset link not yet used;
* the whole audit log (the clearing itself is its first new entry);
* all numbering (suits, invoices, leave letters, cash flow items, releases,
  mandatories) and the court rotation, which start again from 1.

Every collection of the system is either cleared or kept on purpose; a test
fails if a new one is neither.

Kept, as configuration: units and their forms, signing rules, Process
Registry settings (case types, fees), leave and personnel settings and the
email switches. Check them once after clearing; a starting suit number set
by hand must be set again. A backup of everything is made first; if the
backup fails, nothing is cleared. It works **once only**: afterwards the
section disappears and the server refuses it, so it can never touch real
court records. Training QR codes then show "Not found". Then create the
real staff accounts and import the real nominal roll.

## Units
Settings → Units → **+ Add Unit** adds either another **Court Registry**
(numbered automatically, with the registry forms) or an **Other Unit**
(Probate, Accounts, Open Registry and so on), which starts with no forms;
choose its forms under Form Access. Its own forms and workflow can be added
to the system later as a new module.

Each unit shows whether it is active and what it holds (forms, cases,
diary dates, users). **Deactivate** takes a unit off the menus and closes
it to new forms and cases; what it holds stays readable in the Case File
and Reports, and **Activate** brings it back. It is refused while the unit
has cases pending (reassign them first) or forms awaiting signature, and
never allowed for the Process Registry. **Delete permanently** (typing
DELETE) is only for a unit never used, and never for the units the system
makes itself (Process, Appeals, Execution, Marriage); the unit is also
taken off its users. Each step is in the audit log.

## Startup log and admin recovery
Each start prints the database in use and how many accounts it holds:
```
  Database: GSHC_DB  ·  users: 12  ·  active administrators: 1
```
It warns if the database contains accounts this app did not create, which
means `MONGODB_URI` points at another application's database. In production
the app refuses to start if `MONGODB_URI` names no database at all.

If the admin password is lost or the account is locked:
1. On Render, set `ADMIN_PASSWORD` to a temporary password and add
   `ADMIN_RESET` = `true`.
2. Restart the service. The log confirms the reset.
3. Sign in as `admin` with that password and choose a new one.
4. Remove `ADMIN_RESET`. (Leaving it on does no harm: it acts only once for
   each `ADMIN_PASSWORD` value.)

## Project layout
```
server.js                 entry point: connect, first run setup, listen
src/
  config.js               settings from environment variables
  app.js                  Express app, security headers, sessions, routes
  models/index.js         MongoDB collections
  forms/catalogue.js      reads the form definitions from public/js/modules
  forms/signers.js        signing roles and default signer per form
  middleware/auth.js      sign in and permission checks
  routes/                 auth, me (signature, PIN), admin, catalogue,
                          records (workflow), notifications, verify
  services/               audit, passwords, seed, signature storage,
                          verification codes and QR
public/
  index.html, css/, js/   browser app (forms, print templates, screens)
  verify.html             public verification page
test/                     end to end API tests
```

## Adding or changing forms
Form fields are defined once, in `public/js/modules/registry.js`,
`appeals.js` and `execution.js`; the server reads the same definitions.
Printed layouts are in `public/js/core/output.js`. The Reference and Party / Title
every list shows come from `public/js/core/summary.js`, which the server
also runs: the suit, case, appeal or marriage file number; the parties
("Plaintiff v. Defendant", "Husband and Wife"), never the court's name; a
cause list's court and day ("High Court 3, 19 January 2027"). When that
rule changes, raise `SUMMARY_VERSION` in `src/services/seed.js` and saved
records are brought up to date once at startup. A new form also needs a
signing rule, which an administrator sets in Settings. Add its worked
example to `public/js/core/samples.js` (a form with none prints with its
boxes filled from their labels); `test/samples.test.js` checks that every
form has one and that it fills only the form's own boxes.
