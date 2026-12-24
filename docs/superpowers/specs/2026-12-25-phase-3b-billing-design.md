# Phase 3b: Billing (customers, invoices, payments, reports) — design

Approved choices by the owner on 2026-12-25: **simple GST** (option A: per-business on/off, rate per line,
always CGST + SGST, HSN optional) and **the same pattern as inventory** (one database action per save,
saved invoices never change, cancel with a reason; reports totalled in the database). Billing settings are **owner only**. The rest of the design was proposed in chat and not changed;
design-review answers are marked as builder's calls. Parent spec: `docs/superpowers/specs/2026-12-23-vyapora-saas-design.md`
§8.6, §9, §11 (Phase 3). Builds on Phase 3a: `docs/superpowers/specs/2026-12-24-phase-3a-inventory-design.md`.

## Intent and why

A shop owner should be able to bill a customer in under a minute on a phone, hand over a proper PDF on
WhatsApp with a UPI QR to pay, and always know who still owes money. Billing items takes them out of
stock, so Phase 3a's stock numbers stay true without a second entry. Parent-spec Phase 3 deliverable:
"A shop can track stock and bill customers."

## Goals

- Customers: a list per business with what each one owes.
- Invoices from items (stock goes out) and/or free-text lines (labour, services, fees), with optional
  GST, per-line discount, and "prices include GST" per invoice.
- Gap-free invoice numbers per financial year; saved invoices never change; cancel with a reason.
- Payments: full or part, cash / UPI / bank, at save or later; undo a payment with a reason.
- Invoice PDF made on the phone, shared on WhatsApp, with a UPI QR for the balance due.
- Basic reports: sales, collections, GST totals, dues, top items, invoice CSV for the accountant.
- Billing settings: GSTIN, charge-GST switch, UPI ID, phone and footer shown on invoices.

## Non-goals (this phase)

- IGST / out-of-state customers, place of supply, e-invoicing (IRN), e-way bills, GST returns or
  return-ready exports (parent spec §2 non-goal). A bill to another state shows CGST + SGST; the owner
  accepted this.
- Drafts / estimates / quotations — workshop job cards (Phase 4) cover estimates.
- A saved service menu — salon services arrive in Phase 4; free-text lines cover services now.
- Credit notes / sales returns as documents. Cancelling the whole invoice is the only correction.
- Advance payments or customer credit balances (a payment can't exceed the invoice's balance).
- Plan enforcement: `invoices` and `reports` are Pro-plan modules in the registry, but plans aren't
  enforced until subscriptions (Phase 5). Every business gets them for now.
- Offline billing — needs a connection, like stock changes; the app says so.
- Thermal/Bluetooth printer support, SMS sending, payment gateway.
- Staff commission from invoice lines — Phase 4 (salon).

## Anti-goals (a failure even if it works)

- An invoice number that is skipped, reused, or changes after saving.
- A saved invoice whose amounts, lines or customer details change later (also when the customer or
  item is edited afterwards). Old PDFs must reprint identically.
- Billing blocked because stock shows zero (stock may go negative, as in 3a).
- Tax amounts on the PDF that don't add up to the total, or a total in the app that differs from the
  saved one.
- Workers (role `staff`) seeing invoices, customers' dues, sales or reports.

## Decisions

**Who:** owner and manager only, like inventory. All writes go through `security definer` RPCs that check
`has_role(business, '{owner,manager}')` and the relevant module (`customers`, `invoices`, `reports`) with
`module_enabled`; tables are read through RLS with the same role rule. No direct table writes. Every
business type's template already enables `customers`, `invoices` and `reports` (tuition too). Tuition
has no `inventory` module, so its invoice form offers free-text lines only.

**Billing settings** (new screen, opened from the More tab and from the invoice form when GST/UPI isn't
set up). **Owner only** (decided by the owner: a manager able to change the UPI ID could redirect invoice
QR payments; managers still bill, take payments and see reports, and see the invoice form's "set up"
prompt as a note to ask the owner): business name and address *(builder's call: no
screen edits them today, and every invoice snapshots them)*, GSTIN (optional, same 15-character check as
suppliers), **Charge GST** switch (only possible when a GSTIN is set), UPI ID (optional, format
`name@bank`: 3–50 chars, one `@`, letters/digits/`.`/`-`/`_`), phone on invoice (optional), invoice
footer (optional, ≤ 200 chars, e.g. "Thank you, visit again"). Saved through one RPC with server
validation (the existing direct `update` grant on `businesses.gstin/upi_id` is revoked so invalid values
can't bypass it). Where phone and footer are stored is the builder's call. Composition-scheme businesses
have a GSTIN but keep Charge GST off.

**Invoice title:** Charge GST on → "Tax Invoice". GSTIN set, GST off → "Bill of Supply". No GSTIN →
"Invoice".

**Customers** (`customers`): business, name (2–80 chars, not unique — two Rahuls are normal), phone
(optional, Indian 10-digit after stripping `+91`/spaces; unique per business among active customers when
set, so the phone tells same-named customers apart), GSTIN (optional, checked), address (optional,
≤ 200), note, active. Archive only, no delete. A customer can be created inline from the invoice form.
List: search by name/phone, filter chips All / Owes money / Archived, header "₹X owed by N customers".
Customer page: details, balance due, invoices (newest first), payments, "New invoice" button.

**Items get two fields** (alter `items`): `gst_rate` (default 0) and `hsn` (optional, 4–8 digits).
Shown on the item form only when the business charges GST. They pre-fill invoice lines.

**GST rates allowed:** 0, 0.25, 3, 5, 18, 40 (the slabs since Sept 2025, plus gold 3% and rough stones
0.25%). Checked on the server; the app shows them as chips.

**Invoice** (`invoices`, `invoice_lines`):
- Customer optional. **An invoice without a customer ("walk-in") must be fully paid when saved**, since an
  unpaid balance with no customer can't be followed up.
- Date: default today (business timezone), not in the future, and not earlier than the date of the
  business's **latest invoice** (any status, cancelled included), so numbers stay in date order.
- "Prices include GST" switch per invoice, default on (Indian retail prices usually include tax). Hidden
  when GST is off.
- Lines (1–100): either an **item line** (item, qty > 0, rate defaults to the item's sale price, GST rate
  and HSN default from the item) or a **free-text line** (description 1–120 chars, qty > 0, optional unit
  from the 3a unit list, rate, GST rate, optional HSN/SAC). Per-line discount in rupees, ≥ 0 and ≤ the
  line's qty × rate. Archived items can't be billed (`ITEM_ARCHIVED`).
- Note (optional, ≤ 200).
- **Snapshots:** the invoice stores the customer's name, phone, GSTIN and address, and the business's
  name, address, GSTIN, phone, footer and Charge GST setting, as they were at save. Lines store their
  description, unit and HSN. Later edits to the customer, item or settings never change a saved invoice.

**Tax math (per line, in paise, rounding half away from zero — Postgres `round()` behaviour; the app's
preview uses the same function in `packages/shared`, tested with shared vectors so preview = saved):**
- gross = qty × rate − discount, rounded to paise.
- Prices exclude GST: taxable = gross; cgst = sgst = round(taxable × r / 200); line total = taxable + cgst + sgst.
- Prices include GST: cgst = sgst = round(gross × r / (2 × (100 + r))); taxable = gross − cgst − sgst;
  line total = gross (the customer pays exactly the shown price).
- GST off (or r = 0): cgst = sgst = 0, taxable = gross.
- Invoice: subtotal (Σ taxable), CGST and SGST totals, a tax summary grouped by rate, then
  **round-off to the nearest rupee** (shown as a "Round off" line, between −0.50 and +0.50), grand total.
- Limits: rate ≤ ₹10,00,000, qty ≤ 1,000,000 (3a rules); grand total ≤ ₹1,00,00,000.

**Numbering:** `INV/<FY>/<n>` with FY like `2026-27` (April–March, business timezone, taken from the
invoice date) and n zero-padded to 4 digits, growing past 9999 if needed (16 chars at 4 digits, the GST
maximum). A per-business, per-FY counter row is locked and incremented inside the save transaction, so
numbers are gap-free and never reused. Cancelled invoices keep their number.
*(Builder's call, from the design review:)* Billing settings has a "Next invoice number" for the current
FY, changeable only while the business has no invoice in that FY, so a shop moving from paper or another
app mid-year continues its series instead of reusing numbers. No custom prefix.

**Saving an invoice** (one RPC, one transaction): validate everything, take the number, insert the
invoice, lines and one `invoice` stock movement (qty negative) per item line with `invoice_id` set
(add the column to `stock_movements`), and insert the optional payment taken at save. Returns the
invoice id. The `invoice` movement kind already exists (reserved in 3a). Undo is not offered on
`invoice` movements (cancel the invoice instead), same as purchase movements.

**Payments** (`payments`): invoice, amount (> 0, ≤ balance due), method `cash` / `upi` / `bank`, paid on
(default today, not in the future, not before the invoice date), note, created_by. At save the form
offers "Paid now: Full / Part / None" (Full preselected; None not available for walk-in). Later payments
from the invoice page or customer page. **Undo payment** needs a reason and marks it voided
(voided_at, voided_by, void_reason; the row stays). Balance due = grand total − Σ active payments.
Status is derived: Paid / Part paid / Unpaid / Cancelled.

**Cancel invoice:** reason required; **only allowed when it has no active payments** (the app says "Undo
the payments first" — refunds are explicit). Inserts a `reversal` for each item line's movement (archived
items included) and marks the invoice cancelled. The number stays used.
*(Builder's call, from the design review:)* **Walk-in invoices** are the exception, so they never sit
with money owed and nobody to collect from: Undo payment isn't offered on them, and cancelling one voids
its payments in the same step with the cancel reason. To fix a wrong payment method on a walk-in bill,
cancel and bill again.

**Invoices list:** search by number or customer name, filter chips All / Unpaid / Cancelled, newest
first, paged with `.range()` like the 3a items list. Invoice page: everything on the PDF, payments with
Undo, buttons Share PDF / Add payment / Cancel.

**PDF** (`expo-print` from HTML, shared with `expo-sharing`, as payslips already do): title; business
name, address, phone, GSTIN; invoice number and date; bill-to (snapshot); lines (description, HSN, qty +
unit, rate, discount, taxable, GST %, amount — tax columns omitted when GST is off); tax summary by rate
(taxable, CGST, SGST); subtotal, round off, grand total, amount in words (English, Indian numbering:
"Rupees One Lakh Twenty Thousand Only"); paid and balance due; note; footer. **UPI QR** when a UPI ID is
set and balance due > 0: a QR of
`upi://pay?pa=<upi_id>&pn=<business name>&am=<balance due>&cu=INR&tn=<invoice no>` (values
URL-encoded), drawn as SVG by a pure-JavaScript QR library (no native code, no new app build). A
cancelled invoice's PDF carries a "CANCELLED" mark.

**Reports** (`reports` module): period presets Today / This month / Last month / Custom (≤ 366 days),
default This month. One RPC returns: sales (Σ grand total of non-cancelled invoices by invoice date),
invoice count, collected (Σ active payments by paid-on date), CGST and SGST totals, purchases total
(3a purchases, non-cancelled, by bill date), amount owed now (all customers, not period-bound), a
per-day series (per-month when the range > 62 days), and top 10 items by sales amount. CSV export of the
period's invoices: Number, Date, Customer, Customer GSTIN, Taxable, CGST, SGST, Round off, Total, Paid,
Balance, Status (formula-injection safe, like the other CSVs).

**Home screen** (owner/manager, `invoices` enabled): a card "Today ₹<sales> · Owed ₹<due>" that opens
the invoices list, next to the 3a low-stock card.

**Audit:** customer create/edit/archive, billing-settings change, invoice create/cancel, payment
add/undo write `audit_log` rows.

**Money:** rupees `numeric(12,2)` (grand totals up to ₹1 crore need `numeric(14,2)` on invoice totals),
quantities `numeric(12,3)`; validated on the server, not only in the app.

**Errors:** new UPPER_SNAKE codes mapped in `map-rpc-error.ts` with en/hi/mr strings (e.g.
`WALK_IN_MUST_PAY`, `PAYMENT_TOO_LARGE`, `INVOICE_HAS_PAYMENTS`, `INVALID_GST_RATE`, `UPI_ID_INVALID`,
`DATE_BEFORE_LAST_INVOICE`; final names are the builder's).

**App screens (Expo Router):** `m/customers/` (list, form, page), `m/invoices/` (list, new invoice with
customer picker + item picker + free-text line + payment section + live totals, invoice page),
`m/reports/` (period picker, cards, daily list, top items, CSV), and a Billing settings screen reachable
from the More tab and from the invoice form when GST/UPI isn't set up. Strings in en/hi/mr.

## Approaches considered

- **Same pattern as inventory (chosen):** one RPC per save that numbers the invoice, takes stock out and
  records the first payment; invoices immutable; cancel with reversals; reports aggregated by database
  functions. Matches purchases, keeps numbers gap-free, least new code. Cost: no half-finished bills.
- **Drafts first:** draft (no number, no stock change) → edit → finalise. Suits bills built over a day,
  but adds a state to every invoice, more screens, and stale drafts; Phase 4 job cards cover that case.
  Rejected.
- **Reports totalled on the phone:** simpler, but downloads every invoice over patchy internet and breaks
  past the 1,000-row API limit. Dropped.

## Left to the builder

Table/column/RPC names beyond those above, indexes, where phone/footer settings live, the QR library
choice (pure JS, MIT-style licence), screen layouts, how pickers work, the amount-in-words helper's
location, report chart vs list presentation, and test structure.
