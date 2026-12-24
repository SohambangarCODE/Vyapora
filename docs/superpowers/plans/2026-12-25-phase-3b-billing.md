# Phase 3b Billing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Customers, gap-free numbered invoices from items and free-text lines with simple GST, payments
with undo, cancel with stock reversal, invoice PDF with UPI QR shared on WhatsApp, owner-only billing
settings, basic sales reports with an invoice CSV, and a home "Today · Owed" card.

**Architecture:** Three migrations in the 3a style — 18: billing settings columns, customers, item GST
fields; 19: invoices, lines, payments, counters and their RPCs; 20: the reports RPC. RLS read for
owner/manager; every write through a `security definer` RPC guarded by `assert_access`. Tax math lives in
`packages/shared/src/billing.ts` (integer paise) and is mirrored in SQL; one shared vector file
(`billing-vectors.ts`) is asserted by both the shared tests and the database tests, so the app's preview
equals the saved invoice. Screens under `apps/mobile/src/billing/`, routes under
`apps/mobile/src/app/(app)/m/{customers,invoices,reports}/` and `(app)/billing-settings.tsx`.

**Tech Stack:** Postgres/Supabase (PGlite + Vitest), Expo Router, TanStack Query, react-hook-form + zod,
jest-expo + RNTL, expo-print + expo-sharing (already used by payslips), `qrcode-generator` (new, pure JS,
MIT), i18n en/hi/mr.

**Spec:** `docs/superpowers/specs/2026-12-25-phase-3b-billing-design.md` (parent:
`docs/superpowers/specs/2026-12-23-vyapora-saas-design.md` §8.6; base: Phase 3a spec and
`docs/superpowers/plans/2026-12-24-phase-3a-inventory.md`, whose conventions this plan reuses)

## Global Constraints

- Who: owner and manager do everything in customers, invoices and reports; **billing settings are owner only**; staff (role `staff`) see nothing.
- Modules: customer RPCs check `'customers'`, invoice/payment RPCs `'invoices'`, the report RPC `'reports'` via `public.assert_access(biz, roles, module)`. Billing settings check `public.has_role(biz, '{owner}')` → else `NOT_ALLOWED`.
- Tables: `revoke all … from anon, authenticated`, `grant select … to authenticated`, RLS select `public.has_role(business_id, '{owner,manager}')`. RPCs: `security definer`, `set search_path = ''`, `revoke execute … from public, anon`, `grant execute … to authenticated`, errors `raise exception 'UPPER_SNAKE' using errcode = 'P0001'`.
- GST rates exactly `0, 0.25, 3, 5, 18, 40` → else `INVALID_GST_RATE`. HSN/SAC optional, 4–8 digits → `HSN_INVALID`. GSTIN regex `^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$` on the trimmed upper-cased value → `GSTIN_INVALID`.
- UPI ID: 3–50 chars, exactly one `@`, only letters/digits/`.`/`-`/`_` → `UPI_ID_INVALID`. Customer phone: strip spaces/dashes and a leading `+91`, then exactly 10 digits → `PHONE_INVALID`.
- Money `numeric(12,2)` per rate/discount/payment (≤ ₹10,00,000 rate, 2 decimals → `INVALID_AMOUNT`); invoice totals `numeric(14,2)`, grand total ≤ ₹1,00,00,000 → `INVOICE_TOO_LARGE`. Quantities as 3a (`INVALID_QTY`).
- Tax math in paise, rounding half away from zero (Postgres `round(x, 2)`; JS `Math.round` on non-negative paise). Exactly as the spec's "Tax math" section; round-off to the nearest rupee.
- Number format `INV/<FY>/<n>`: FY `2026-27` = April–March of the invoice date; n zero-padded to at least 4 digits, never truncated. Gap-free per business per FY; cancelled invoices keep their number.
- Invoices, lines and payments are never edited; payments are voided (row stays); invoices are cancelled (row stays).
- Snapshots on the invoice: customer name/phone/GSTIN/address; business name/address/GSTIN/phone/footer/charge_gst. Lines: description, unit, HSN. UPI ID is read live when the PDF is made.
- Notes, reasons, footer, address ≤ 200 chars; reasons required (`public.require_note` → `NOTE_REQUIRED`).
- Lists page with `.range()` in pages of 1000 (3a lesson: API max_rows 1000).
- Audit actions: `customer.saved`, `customer.archived`, `customer.restored`, `billing.settings_saved`, `billing.next_number_set`, `invoice.created`, `invoice.cancelled`, `payment.added`, `payment.voided`.
- Every user-visible string in en, hi and mr (parity test). New error codes added to `apps/mobile/src/business/map-rpc-error.ts`.
- C: drive is full: before node/pnpm commands set `TEMP`/`TMP` to `A:\claude-tmp\claude\s\030469175400\scratchpad\tmp` and `npm_config_cache` to `A:\claude-tmp\claude\s\030469175400\scratchpad\npm-cache`.

## Review Focus

1. Invoice number 10,000 in a year — `lpad(n, 4, '0')` truncates longer strings; `INV/2026-27/10000` must come out whole (test in Task 3).
2. Two invoices saved at the same moment — both get distinct consecutive numbers, none skipped (serialised by a per-business transaction advisory lock plus the counter row lock; PGlite can't race, check by reading; test that a failed save, e.g. `INVALID_GST_RATE` on line 2, consumes no number — Task 3).
3. Prices-include-GST lines whose tax split is odd paise — CGST equals SGST, line total equals the shown price exactly, and the PDF's tax summary adds up to the grand total (vectors in Task 1, asserted again in Task 3).
4. Billing settings changed after invoices exist — old invoices keep their snapshot title, GSTIN and address (test in Task 3: change GSTIN/charge_gst, re-read old invoice).
5. Ids from another business (customer, item, invoice, payment) passed to any RPC — `NOT_ALLOWED`, nothing written, no number consumed (tests in Tasks 2 and 3).

---

### Task 1: Shared billing rules, tax math and vectors

**Files:**
- Create: `packages/shared/src/billing.ts`, `packages/shared/src/billing.test.ts`, `packages/shared/src/billing-vectors.ts` (no imports — the database tests import it by relative path)
- Modify: `packages/shared/src/index.ts` (export `./billing` and `./billing-vectors`)

**Interfaces:**
- Produces: `GST_RATES = [0, 0.25, 3, 5, 18, 40] as const`, `type GstRate`; `PAYMENT_METHODS = ['cash','upi','bank'] as const`, `type PaymentMethod`.
- Produces: `type LineInput = { qty: number; rate: number; discount: number; gstRate: number }`; `type TaxOptions = { chargeGst: boolean; pricesIncludeGst: boolean }`; `lineTotals(l: LineInput, o: TaxOptions): { gross: number; taxable: number; cgst: number; sgst: number; total: number }` (rupees, computed in paise); `invoiceTotals(lines: LineInput[], o: TaxOptions): { subtotal; cgst; sgst; roundOff; grandTotal; taxSummary: { rate: number; taxable: number; cgst: number; sgst: number }[] }` (summary sorted by rate, rates with lines only).
- Produces: `financialYear(isoDate: string): string` (`'2027-03-31'` → `'2026-27'`, `'2027-04-01'` → `'2027-28'`); `formatInvoiceNo(fy: string, n: number): string`; `amountInWords(rupees: number): string` (Indian system, "Rupees … Only", paise as "and … Paise"); `normalizeIndianPhone(s: string): string | null`; `isValidUpiId(s: string): boolean`; `upiPayLink(o: { upiId: string; payee: string; amount: number; note: string }): string`; `invoiceTitle(o: { chargeGst: boolean; gstin: string | null }): 'tax_invoice' | 'bill_of_supply' | 'invoice'`.
- Produces (zod): `customerSchema` (name 2–80, phone? via `normalizeIndianPhone`, gstin?, address? ≤200, note? ≤200), `billingSettingsSchema` (name 2–80, address? ≤200, gstin?, chargeGst — refine: true needs gstin, upiId? via `isValidUpiId`, invoicePhone? ≤20, invoiceFooter? ≤200), `invoiceLineSchema` (discriminated `kind: 'item' | 'text'`; item needs `itemId`; text needs description 1–120, unit? from `STOCK_UNITS`; qty, rate, discount ≥ 0 ≤ qty×rate, gstRate in `GST_RATES`, hsn? 4–8 digits), `invoiceSchema` (customerId?, invoiceDate, pricesIncludeGst, note?, lines 1–100, payment `{ mode: 'full'|'part'|'none'; amount?; method }` — refine: no customer ⇒ mode `full`; part ⇒ 0 < amount), `paymentSchema` (amount > 0, method, paidOn, note?).
- Produces (vectors): `BILLING_VECTORS: { name: string; options: TaxOptions; lines: LineInput[]; expected: { subtotal: number; cgst: number; sgst: number; roundOff: number; grandTotal: number } }[]`.

- [ ] **Step 1: Write the vectors and failing tests.** `billing-vectors.ts` must contain at least these cases (compute expected values by hand from the spec's formulas and write them in):
  - exclusive 18%: 2 × ₹100 → subtotal 200, cgst 18, sgst 18, round 0, total 236
  - inclusive 18%: 1 × ₹100 → cgst = sgst = round(10000 × 1800 / (2 × 11800)) paise = 7.63 → taxable 84.74, total 100.00
  - inclusive 5% odd paise: 1 × ₹99.99
  - 0.25% and 3% lines on one invoice (exclusive)
  - qty 2.345 × ₹33.33 with discount ₹1.11 at 18% exclusive (gross rounding)
  - round-off exactly +0.50 (e.g. total 100.50 → 101) and a negative round-off (100.49 → 100)
  - GST off: rate 18 on the line is ignored → cgst 0
  - mixed rates 5 and 18 (summary has two rows)

`billing.test.ts`:

```ts
it.each(BILLING_VECTORS)('$name', ({ options, lines, expected }) => {
  expect(pick(invoiceTotals(lines, options), ['subtotal','cgst','sgst','roundOff','grandTotal'])).toEqual(expected);
});
it('cgst always equals sgst and summary sums to the totals', …)          // over every vector
it('inclusive line total equals qty × rate − discount exactly', …)
it('financialYear splits at 1 April', …)                                  // '2027-03-31' → '2026-27'; '2027-04-01' → '2027-28'
it('formatInvoiceNo pads to 4 and never truncates', () => {
  expect(formatInvoiceNo('2026-27', 7)).toBe('INV/2026-27/0007');
  expect(formatInvoiceNo('2026-27', 12345)).toBe('INV/2026-27/12345');
});
it('amountInWords uses lakh and crore', () => {
  expect(amountInWords(120000)).toBe('Rupees One Lakh Twenty Thousand Only');
  expect(amountInWords(10000000)).toBe('Rupees One Crore Only');
  expect(amountInWords(101.5)).toBe('Rupees One Hundred One and Fifty Paise Only');
  expect(amountInWords(0)).toBe('Rupees Zero Only');
});
it('normalizeIndianPhone', …)      // '+91 98765-43210' → '9876543210'; '12345' → null
it('isValidUpiId', …)              // 'shop@okaxis' true; 'a@b@c', 'no-at', 'x y@ok' false
it('upiPayLink URL-encodes the payee and note', () => {
  expect(upiPayLink({ upiId: 'shop@okaxis', payee: 'Ravi & Sons', amount: 1180, note: 'INV/2026-27/0001' }))
    .toBe('upi://pay?pa=shop%40okaxis&pn=Ravi%20%26%20Sons&am=1180.00&cu=INR&tn=INV%2F2026-27%2F0001');
});
it('invoiceTitle', …)              // gst on → tax_invoice; gstin + off → bill_of_supply; none → invoice
it('invoiceSchema: walk-in must pay full; discount ≤ qty × rate; rate must be a GST slab; 1–100 lines', …)
it('billingSettingsSchema: chargeGst needs a GSTIN; GSTIN upper-cased', …)
```

- [ ] **Step 2: Run to verify they fail**

Run: `cd packages/shared && pnpm test -- billing`
Expected: FAIL — module `./billing` not found.

- [ ] **Step 3: Implement `billing.ts`.** All math on integers: `qtyMilli = round(qty*1000)`, `ratePaise = round(rate*100)`, `rBp = round(gstRate*100)`; `grossP = round(qtyMilli*ratePaise/1000) − discountP`; exclusive `cgstP = round(taxableP*rBp/20000)`; inclusive `cgstP = round(grossP*rBp/(2*(10000+rBp)))`, `taxableP = grossP − 2*cgstP`; rate treated as 0 when `!chargeGst`. Round-off: `grandP = round(totalP/100)*100`.

- [ ] **Step 4: Run to verify they pass** — same command. Expected: PASS. Then `npx tsc --noEmit -p packages/shared` exit 0.

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src
git commit -m "feat(shared): billing rules, GST math in paise and shared test vectors"
```

### Task 2: Billing settings, customers and item GST fields (migration 18)

**Files:**
- Create: `supabase/migrations/20261225000018_billing_settings_customers.sql`, `supabase/tests/019_billing_settings_customers.test.ts`
- Modify: `supabase/tests/fixtures.ts` (add `createCustomer`), `packages/shared/src/database.types.ts` (hand-edit, generator style)

**Interfaces:**
- Produces (SQL): `businesses` new columns `charge_gst boolean not null default false` (check: true ⇒ gstin not null), `invoice_phone text` (≤ 20), `invoice_footer text` (≤ 200); checks on `gstin` (regex) and `upi_id` (UPI rule). `revoke update (name, address, gstin, upi_id) on public.businesses from authenticated` (lat/lng/radius stay — the shop-location screen updates them).
- Produces: `items` new columns `gst_rate numeric(5,2) not null default 0` (check in the rate list), `hsn text` (check `^[0-9]{4,8}$`). `save_item` gains trailing params `p_gst_rate numeric default 0, p_hsn text default null` (drop and recreate; grants re-applied).
- Produces: table `public.customers(id, business_id, name, phone, gstin, address, note, active, created_at, updated_at)`; unique index `(business_id, phone) where active and phone is not null`.
- Produces (RPCs): `save_billing_settings(p_business_id uuid, p_name text, p_address text, p_gstin text, p_charge_gst boolean, p_upi_id text, p_invoice_phone text, p_invoice_footer text) returns void`; `save_customer(p_business_id uuid, p_customer_id uuid, p_name text, p_phone text, p_gstin text, p_address text, p_note text) returns uuid`; `set_customer_active(p_customer_id uuid, p_active boolean) returns void`.
- Produces (errors): `NOT_ALLOWED`, `MODULE_DISABLED`, `INVALID_NAME`, `GSTIN_INVALID`, `GST_NEEDS_GSTIN`, `UPI_ID_INVALID`, `PHONE_INVALID`, `PHONE_TAKEN`, `INVALID_GST_RATE`, `HSN_INVALID`, `TEXT_TOO_LONG`.
- Produces (fixture): `createCustomer(tx: Tx, biz: string, input?: { name?: string; phone?: string | null }) => Promise<string>`.

- [ ] **Step 1: Write the failing tests** in `019_billing_settings_customers.test.ts` (owner+business, manager via `addManager`, worker via `joinedWorker`, second owner for cross-tenant; unique names per test):

```ts
it('the owner saves billing settings; values are trimmed and the GSTIN upper-cased', …)
it('a manager cannot save billing settings (NOT_ALLOWED), and nobody can update gstin/upi_id/name/address directly', …)
  // owner: update businesses set upi_id = 'x@y' → permission denied 42501
it('charge GST needs a GSTIN; bad GSTIN and UPI ID are refused', …)   // GST_NEEDS_GSTIN, GSTIN_INVALID, UPI_ID_INVALID
it('the shop-location update of lat/lng still works for the owner', …)
it('customers: create, edit, archive and restore; phone normalised to 10 digits', …)  // '+91 98765 43210' → '9876543210'
it('two active customers cannot share a phone; an archived one frees it; same names are fine', …)  // PHONE_TAKEN
it('bad phone and GSTIN are refused', …)                                // PHONE_INVALID, GSTIN_INVALID
it('a worker sees no customers and cannot call customer RPCs', …)
it('with the customers module off, customer RPCs say MODULE_DISABLED', …)
it('save_item stores gst_rate and hsn; 12 is INVALID_GST_RATE, "12a" is HSN_INVALID', …)
it('existing save_item callers without the new params still work (defaults 0 and null)', …)
it('a customer id from another business is refused', …)                // set_customer_active → NOT_ALLOWED
it('writes are audited', …)                                            // billing.settings_saved, customer.saved, customer.archived
```

- [ ] **Step 2: Run to verify they fail**

Run: `cd supabase && pnpm test -- 019`
Expected: FAIL — `function public.save_billing_settings(...) does not exist`.

- [ ] **Step 3: Write migration 18.** Before adding the `gstin`/`upi_id` checks, normalise existing rows (`update … set gstin = nullif(upper(btrim(gstin)),'')`, same for `upi_id` with `lower`) and null out values that would fail, so the push can't break on old data. Catch `unique_violation` on the phone index → `PHONE_TAKEN`.

- [ ] **Step 4: Add `createCustomer`, hand-edit `database.types.ts`** (new columns, table, three functions, `save_item` args).

- [ ] **Step 5: Run to verify they pass**

Run: `cd supabase && pnpm test`
Expected: all files PASS (017 and 018 still green); `npx tsc -p tsconfig.json` exit 0.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20261225000018_billing_settings_customers.sql supabase/tests packages/shared/src/database.types.ts
git commit -m "feat(db): owner-only billing settings, customers and item GST fields"
```

### Task 3: Invoices, payments and numbering (migration 19)

**Files:**
- Create: `supabase/migrations/20261225000019_invoices.sql`, `supabase/tests/020_invoices.test.ts`
- Modify: `supabase/tests/fixtures.ts` (add `createInvoice`), `packages/shared/src/database.types.ts`

**Interfaces:**
- Consumes: Task 1 `BILLING_VECTORS` (import `../../packages/shared/src/billing-vectors`), Task 2 tables and `createCustomer`, 3a `createItem`, `stock_movements`.
- Produces (SQL): `public.fy_label(d date) returns text`; `public.invoice_counters(business_id, fy, next_no int, primary key (business_id, fy))` (no client grants); `public.invoices(id, business_id, number, fy, seq, invoice_date, customer_id, customer_name, customer_phone, customer_gstin, customer_address, biz_name, biz_address, biz_gstin, biz_phone, biz_footer, charge_gst, prices_include_gst, subtotal, cgst, sgst, round_off, grand_total, paid_amount, balance_due, note, status text check in ('active','cancelled'), cancel_reason, cancelled_at, created_by, created_at)` with unique `(business_id, number)`; `public.invoice_lines(id, business_id, invoice_id, position, item_id, description, unit, hsn, qty, rate, discount, gst_rate, taxable, cgst, sgst, line_total, movement_id)`; `public.payments(id, business_id, invoice_id, customer_id, amount, method text check in ('cash','upi','bank'), paid_on, note, created_by, created_at, voided_at, voided_by, void_reason)`; `stock_movements.invoice_id uuid references invoices`; view `public.customer_dues` (`with (security_invoker = true)`: customer columns + `due numeric` = Σ `balance_due` of active invoices, 0 when none), select granted to authenticated.
- Produces (RPCs):
  - `create_invoice(p_business_id uuid, p_customer_id uuid, p_invoice_date date, p_prices_include_gst boolean, p_note text, p_lines jsonb, p_payment_mode text, p_payment_amount numeric, p_payment_method text) returns uuid` — `p_lines = [{"item_id": uuid|null, "description": text|null, "unit": text|null, "hsn": text|null, "qty": n, "rate": n, "discount": n, "gst_rate": n}]`; an item line takes description, unit and (when null) hsn from the item.
  - `add_payment(p_invoice_id uuid, p_amount numeric, p_method text, p_paid_on date, p_note text) returns uuid`
  - `void_payment(p_payment_id uuid, p_reason text) returns void`
  - `cancel_invoice(p_invoice_id uuid, p_reason text) returns void`
  - `set_next_invoice_number(p_business_id uuid, p_next int) returns void` (owner only; FY of `local_today`; 1–999999)
- Produces (errors): `NO_LINES`, `INVALID_LINE` (item line without item / text line without description), `INVALID_DISCOUNT`, `INVALID_GST_RATE`, `HSN_INVALID`, `ITEM_ARCHIVED`, `DATE_IN_FUTURE`, `DATE_BEFORE_LAST_INVOICE`, `WALK_IN_MUST_PAY`, `INVALID_PAYMENT_MODE`, `PAYMENT_TOO_LARGE`, `PAYMENT_BEFORE_INVOICE`, `INVOICE_CANCELLED`, `ALREADY_VOIDED`, `WALK_IN_NO_UNDO`, `INVOICE_HAS_PAYMENTS`, `ALREADY_CANCELLED`, `INVOICES_EXIST`, `INVOICE_TOO_LARGE`, `CUSTOMER_ARCHIVED`, plus 3a's `INVALID_QTY`, `INVALID_AMOUNT`, `NOTE_REQUIRED`, `NOT_ALLOWED`, `MODULE_DISABLED`.
- Produces (fixture): `createInvoice(tx: Tx, biz: string, input?: { customerId?: string | null; date?: string; lines?: object[]; paymentMode?: 'full'|'part'|'none'; paymentAmount?: number }) => Promise<string>` (defaults: walk-in, one text line 1 × ₹100, full cash).

- [ ] **Step 1: Write the failing tests** in `020_invoices.test.ts`:

```ts
it.each(BILLING_VECTORS)('totals match the shared vector: $name', …)
  // set charge_gst per vector (business with a GSTIN), create_invoice with text lines, compare subtotal/cgst/sgst/round_off/grand_total
it('numbers run INV/<FY>/0001, 0002… per business and restart in a new FY', …)   // 2026-04-01 starts 2026-27/0001
it('number 10000 is not truncated', …)                    // set_next_invoice_number 10000 → 'INV/2026-27/10000'
it('a failed save consumes no number', …)                 // line 2 gst 12 → INVALID_GST_RATE; next good save gets the next number
it('set_next_invoice_number only before the first invoice of the FY, owner only', …)  // INVOICES_EXIST; manager → NOT_ALLOWED
it('date: not in the future, not before the latest invoice (cancelled included)', …)
it('item lines take stock out with an invoice movement; text lines do not', …)  // kind 'invoice', qty negative, invoice_id set, stock may go negative
it('item lines snapshot description, unit and hsn; later item edits do not change the invoice', …)
it('customer and business details are snapshotted; later edits and settings changes leave old invoices unchanged', …)
it('walk-in must be paid in full; part and none need a customer', …)   // WALK_IN_MUST_PAY
it('payment at save: full = grand total; part stores the amount; balance_due follows', …)
it('add_payment up to the balance; more is PAYMENT_TOO_LARGE; before invoice date is PAYMENT_BEFORE_INVOICE', …)
it('void_payment needs a reason, restores the balance once; walk-in payments cannot be voided', …)  // ALREADY_VOIDED, WALK_IN_NO_UNDO
it('cancel needs a reason; refused while payments are active; reverses each item line once', …)  // INVOICE_HAS_PAYMENTS, ALREADY_CANCELLED
it('cancelling a walk-in voids its payments with the cancel reason', …)
it('cancel reverses lines of archived items too; undo_movement on an invoice movement is CANNOT_UNDO', …)
it('archived items and archived customers cannot be billed', …)   // ITEM_ARCHIVED, CUSTOMER_ARCHIVED
it('GST off: line gst_rate is stored as 0 whatever was sent', …)
it('discount above qty × rate is INVALID_DISCOUNT; 0 or 101 lines is NO_LINES', …)
it('customer_dues shows each customer\'s total balance and 0 for none', …)
it('ids from another business are refused and consume no number', …)  // customer, item, invoice, payment
it('a worker sees no invoices, lines, payments or dues and cannot call the RPCs', …)
it('invoices, lines and payments cannot be written directly', …)     // 42501
it('writes are audited', …)   // invoice.created, invoice.cancelled, payment.added, payment.voided, billing.next_number_set
```

- [ ] **Step 2: Run to verify they fail**

Run: `cd supabase && pnpm test -- 020`
Expected: FAIL — `function public.create_invoice(...) does not exist`.

- [ ] **Step 3: Write migration 19.** Approach notes:
  - `create_invoice` order: `assert_access(biz, '{owner,manager}', 'invoices')`; `perform pg_advisory_xact_lock(hashtext('invoice:' || p_business_id))`; validate everything (date, customer, every line, payment) **before** touching the counter; then `insert into invoice_counters … on conflict do nothing`, `select next_no … for update`, number = `'INV/' || fy || '/' || case when length(n::text) < 4 then lpad(n::text, 4, '0') else n::text end`, `update … set next_no = next_no + 1`.
  - Per-line math mirrors Task 1 exactly in numeric: `gross = round(qty*rate, 2) − discount`; exclusive `cgst = round(taxable*r/200, 2)`; inclusive `cgst = round(gross*r/(2*(100+r)), 2)`, `taxable = gross − 2*cgst`; round-off `round(total) − total`.
  - Item lines: insert the movement (`kind 'invoice'`, `qty = −qty`, `invoice_id`, note = number) and set `movement_id`.
  - `paid_amount` and `balance_due` are columns kept up to date by `create_invoice`, `add_payment`, `void_payment` and `cancel_invoice` (cancelled ⇒ balance 0); lock the invoice row (`for update`) in each.
  - `cancel_invoice`: walk-in (customer_id null) ⇒ void active payments with the reason first; otherwise any active payment ⇒ `INVOICE_HAS_PAYMENTS`. Reversals via the 3a pattern (`kind 'reversal'`, `reverses_id`, note = reason).

- [ ] **Step 4: Add `createInvoice`, hand-edit `database.types.ts`** (tables, view, functions, `stock_movements.invoice_id`).

- [ ] **Step 5: Run to verify they pass**

Run: `cd supabase && pnpm test`
Expected: all PASS; `npx tsc -p tsconfig.json` exit 0.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20261225000019_invoices.sql supabase/tests packages/shared/src/database.types.ts
git commit -m "feat(db): gap-free invoices with GST, payments with undo, cancel with stock reversal"
```

### Task 4: Sales report (migration 20)

**Files:**
- Create: `supabase/migrations/20261225000020_sales_report.sql`, `supabase/tests/021_sales_report.test.ts`
- Modify: `packages/shared/src/database.types.ts`

**Interfaces:**
- Consumes: Task 3 tables, `createInvoice`; 3a `purchases`.
- Produces: `sales_report(p_business_id uuid, p_from date, p_to date) returns jsonb` with exactly these keys: `sales`, `invoice_count`, `collected`, `cgst`, `sgst`, `purchases`, `owed_now`, `bucket` (`'day'` or `'month'`), `series` (`[{ "period": "YYYY-MM-DD", "sales": n, "collected": n }]`, every day/month in range, zeros included, ascending), `top_items` (`[{ "item_id", "name", "qty", "amount" }]`, ≤ 10, by amount desc, item lines of active invoices, `amount` = Σ `line_total`).
- Produces (errors): `INVALID_RANGE` (from > to, or more than 366 days), plus `NOT_ALLOWED`, `MODULE_DISABLED` (`'reports'`).

- [ ] **Step 1: Write the failing tests** (`021_sales_report.test.ts`):

```ts
it('sales and count exclude cancelled invoices and use the invoice date', …)
it('collected uses active payments by paid_on, also for invoices from before the range', …)
it('cgst/sgst sum active invoices; purchases sums active purchases by bill date', …)
it('owed_now is all active balances regardless of range', …)
it('series has every day with zeros; bucket is month when the range is over 62 days', …)
it('top_items ranks item lines by amount, at most 10', …)
it('a range over 366 days or reversed is INVALID_RANGE', …)
it('a manager can run it; a worker cannot; reports module off → MODULE_DISABLED', …)
```

- [ ] **Step 2: Run to verify they fail**

Run: `cd supabase && pnpm test -- 021`
Expected: FAIL — function does not exist.

- [ ] **Step 3: Write migration 20** (`language sql stable` or plpgsql, `security definer`; `generate_series` for the buckets).

- [ ] **Step 4: Hand-edit `database.types.ts`.**

- [ ] **Step 5: Run to verify they pass**

Run: `cd supabase && pnpm test`
Expected: all PASS; `npx tsc -p tsconfig.json` exit 0.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20261225000020_sales_report.sql supabase/tests packages/shared/src/database.types.ts
git commit -m "feat(db): sales report with collections, GST, dues, series and top items"
```

### Task 5: Billing settings screen, customers screens, item GST fields

**Files:**
- Create: `apps/mobile/src/billing/use-billing.ts` (settings, customers hooks), `billing-settings-screen.tsx` (+ test), `customers-screen.tsx` (+ test), `customer-form-screen.tsx` (+ test), `customer-screen.tsx` (+ test)
- Create routes: `apps/mobile/src/app/(app)/billing-settings.tsx`; `apps/mobile/src/app/(app)/m/customers/_layout.tsx` (Stack, no header), `index.tsx`, `new.tsx`, `[id]/index.tsx`, `[id]/edit.tsx`
- Modify: `apps/mobile/src/app/(app)/more.tsx` (owner-only "Billing settings" row when `invoices` is enabled), `apps/mobile/src/inventory/item-form-screen.tsx` (+ its test: GST rate chips and HSN when the business charges GST; passes `p_gst_rate`, `p_hsn`), `apps/mobile/src/business/map-rpc-error.ts`, locales

**Interfaces:**
- Consumes: Task 2 RPCs; Task 3 `set_next_invoice_number`, `customer_dues`, `invoices`, `payments`; Task 1 `billingSettingsSchema`, `customerSchema`, `GST_RATES`, `invoiceTitle`, `financialYear`, `formatInvoiceNo`; payroll `formatMoney`.
- Produces: `useBillingSettings(businessId)` → `{ name, address, gstin, chargeGst, upiId, invoicePhone, invoiceFooter }`, key `['billing','settings',id]`; `useSaveBillingSettings()`; `useCustomers(businessId, filter: 'all'|'owes'|'archived', search)` reading `customer_dues` with `.range()` paging; `useCustomer(id)` (from `customer_dues`); `useSaveCustomer()`; `useSetCustomerActive()`; `useSetNextInvoiceNumber()`; `useCustomerActivity(customerId)` → `{ invoices, payments }` (newest first, ≤ 200 each, like 3a supplier history). All billing keys start with `['billing', …]`; every billing mutation invalidates `['billing']` and `['inventory']`.

- [ ] **Step 1: Write the failing tests:**

```ts
// billing-settings-screen.test.tsx
it('loads current settings and saves them through save_billing_settings', …)
it('Charge GST switch is disabled until a GSTIN is entered', …)
it('shows GSTIN_INVALID and UPI_ID_INVALID on their fields', …)
it('a manager sees a read-only notice instead of the form', …)          // testID settings-owner-only
it('Next invoice number: shows the preview INV/<FY>/<n>, saves via set_next_invoice_number, INVOICES_EXIST shown', …)
// customers-screen.test.tsx
it('lists customers with what each owes and a header "₹X owed by N customers"', …)  // testID dues-header
it('search by name or phone; chips All / Owes money / Archived change the query', …)  // filter-owes → .gt('due', 0)
// customer-form-screen.test.tsx
it('saves a customer with a normalised phone; PHONE_TAKEN shown on the phone field', …)
it('archive asks to confirm and calls set_customer_active false', …)
// customer-screen.test.tsx
it('shows details, balance due, invoices and payments, and a New invoice button', …)  // router to /m/invoices/new?customer=<id>
// item-form-screen.test.tsx (added)
it('shows GST rate chips and HSN only when the business charges GST, and sends them', …)
```

- [ ] **Step 2: Run to verify they fail**

Run: `cd apps/mobile && node ../../node_modules/jest/bin/jest.js src/billing src/inventory/item-form-screen`
Expected: FAIL — billing screens not found; new item-form test fails.

- [ ] **Step 3: Implement** hooks, screens, routes, More row, item-form fields, error codes, strings.

- [ ] **Step 4: Run to verify they pass**

Run: `cd apps/mobile && node ../../node_modules/jest/bin/jest.js src/billing src/inventory src/i18n src/app`
Expected: PASS; `npx tsc --noEmit` exit 0.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile/src
git commit -m "feat(mobile): billing settings, customers and item GST fields"
```

### Task 6: Invoices list and New invoice

**Files:**
- Create: `apps/mobile/src/billing/invoices-screen.tsx` (+ test), `invoice-form-screen.tsx` (+ test), `customer-picker.tsx`, `invoice-line-sheet.tsx`
- Create routes: `apps/mobile/src/app/(app)/m/invoices/_layout.tsx`, `index.tsx`, `new.tsx`
- Modify: `use-billing.ts` (`useInvoices`, `useCreateInvoice`), locales

**Interfaces:**
- Consumes: Task 3 `create_invoice`; Task 1 `invoiceSchema`, `invoiceTotals`, `lineTotals`, `GST_RATES`; Task 5 `useBillingSettings`, `useCustomers`, `useSaveCustomer`; 3a `useItems`, `formatQty`, `STOCK_UNITS`; `useEnabledModules`.
- Produces: `useInvoices(businessId, filter: 'all'|'unpaid'|'cancelled', search)` (`.or('number.ilike.%s%,customer_name.ilike.%s%')`, newest first, `.range()` paging); `useCreateInvoice()` → new invoice id; route `/m/invoices/new?customer=<id>` preselects the customer; after saving, `router.replace('/m/invoices/<id>')` (Task 7's page).

- [ ] **Step 1: Write the failing tests:**

```ts
// invoice-form-screen.test.tsx
it('adds an item line pre-filled with sale price, GST rate and HSN, and a free-text line', …)
it('live totals equal invoiceTotals for the lines (subtotal, CGST, SGST, round off, total)', …)  // testIDs total-*
it('the prices-include-GST switch is shown only when GST is charged and changes the totals', …)
it('item lines are not offered when inventory is off (tuition)', …)
it('walk-in: Part and None are disabled; choosing a customer enables them', …)
it('saves through create_invoice with p_lines in the documented shape and opens the invoice', …)
it('a ?customer= param preselects the customer; a new customer can be created inline', …)
it('server errors show translated (DATE_BEFORE_LAST_INVOICE, WALK_IN_MUST_PAY); offline shows the connection message', …)
it('GST not set up: a "Set up GST and UPI" link for the owner, a note for a manager', …)
// invoices-screen.test.tsx
it('lists number, customer or "Walk-in", date, total and a Paid / Part paid / Unpaid / Cancelled badge', …)
it('search and chips All / Unpaid / Cancelled change the query', …)   // unpaid → .eq('status','active').gt('balance_due',0)
it('empty state has a New invoice button', …)
```

- [ ] **Step 2: Run to verify they fail**

Run: `cd apps/mobile && node ../../node_modules/jest/bin/jest.js src/billing/invoice`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement.** The form keeps lines in react-hook-form `useFieldArray`; totals via `invoiceTotals` on every change; the status badge is derived (`cancelled` → Cancelled; `balance_due = 0` → Paid; `paid_amount > 0` → Part paid; else Unpaid).

- [ ] **Step 4: Run to verify they pass**

Run: `cd apps/mobile && node ../../node_modules/jest/bin/jest.js src/billing src/i18n`
Expected: PASS; `npx tsc --noEmit` exit 0.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile/src
git commit -m "feat(mobile): invoices list and new invoice with live GST totals"
```

### Task 7: Invoice page, payments, cancel, PDF with UPI QR

**Files:**
- Create: `apps/mobile/src/billing/invoice-screen.tsx` (+ test), `payment-sheet.tsx`, `invoice-html.ts` (+ `invoice-html.test.ts`), `share-invoice.ts` (+ test, mirrors `payroll/share-payslip.ts`), `upi-qr.ts` (+ test)
- Create route: `apps/mobile/src/app/(app)/m/invoices/[id].tsx`
- Modify: `apps/mobile/package.json` (add `qrcode-generator`, exact version pinned), `pnpm-lock.yaml`, `use-billing.ts` (`useInvoice`, `useAddPayment`, `useVoidPayment`, `useCancelInvoice`), locales

**Interfaces:**
- Consumes: Task 3 RPCs and tables; Task 1 `invoiceTitle`, `amountInWords`, `upiPayLink`; Task 5 `useBillingSettings` (live UPI ID).
- Produces: `useInvoice(id)` → invoice + lines (by position) + payments (newest first, with `created_by` name) ; `upiQrSvg(text: string): string` (an `<svg>` string from `qrcode-generator`, error level M); `invoiceHtml(inv: InvoiceView, opts: { upiId: string | null; labels: InvoiceLabels }): string` (labels are translated strings passed in, so the function stays pure); `shareInvoice(html: string, fileName: string): Promise<void>` (file name `<number with / replaced by ->.pdf`).

- [ ] **Step 1: Install the QR library** (pure JS, MIT, no native code — no new app build):

Run: `cd apps/mobile && pnpm add qrcode-generator`
Expected: added to dependencies; `pnpm install` clean.

- [ ] **Step 2: Write the failing tests:**

```ts
// upi-qr.test.ts
it('returns an svg for a upi link', () => { expect(upiQrSvg('upi://pay?pa=a%40b')).toMatch(/^<svg[\s\S]*<\/svg>\s*$/); });
// invoice-html.test.ts
it('Tax Invoice shows GSTIN, HSN and GST columns and a tax summary by rate', …)
it('Bill of Supply and plain Invoice omit tax columns', …)
it('includes the amount in words, paid and balance due', …)
it('adds the UPI QR only when a UPI ID is set and balance due > 0', …)
it('a cancelled invoice carries a CANCELLED mark and no QR', …)
it('escapes HTML in customer names, descriptions and the footer', …)   // '<b>' → '&lt;b&gt;'
// invoice-screen.test.tsx
it('shows the invoice like the PDF, with payments and a status badge', …)
it('Add payment: amount defaults to the balance, method chips, calls add_payment', …)
it('Undo on a payment asks for a reason and calls void_payment; not offered on walk-in invoices', …)
it('Cancel is offered only with no active payments (walk-in: always), asks for a reason, calls cancel_invoice', …)
it('Share PDF builds the HTML with the live UPI ID and calls shareInvoice', …)
```

- [ ] **Step 3: Run to verify they fail**

Run: `cd apps/mobile && node ../../node_modules/jest/bin/jest.js src/billing`
Expected: FAIL — new modules not found.

- [ ] **Step 4: Implement** the helpers, sheet, screen and route; HTML styled for A4 like `payslip-html.ts`.

- [ ] **Step 5: Run to verify they pass**

Run: `cd apps/mobile && node ../../node_modules/jest/bin/jest.js src/billing src/i18n`
Expected: PASS; `npx tsc --noEmit` exit 0.

- [ ] **Step 6: Commit**

```bash
git add apps/mobile/package.json pnpm-lock.yaml apps/mobile/src
git commit -m "feat(mobile): invoice page with payments, cancel, and PDF with UPI QR"
```

### Task 8: Reports, invoice CSV, home card, README

**Files:**
- Create: `apps/mobile/src/billing/reports-screen.tsx` (+ test), `invoices-csv.ts` (+ test), `billing-today-card.tsx` (+ test)
- Create routes: `apps/mobile/src/app/(app)/m/reports/_layout.tsx`, `index.tsx`
- Modify: `apps/mobile/src/app/(app)/index.tsx` (card for owner/manager when `invoices` enabled, next to the low-stock card), `use-billing.ts` (`useSalesReport`, `useInvoicesForCsv`), locales, `README.md`

**Interfaces:**
- Consumes: Task 4 `sales_report`; Task 3 `invoices`; `apps/mobile/src/lib/csv.ts` `csvCell`; `formatMoney`.
- Produces: `useSalesReport(businessId, from, to)`; `invoicesCsv(rows: InvoiceCsvRow[]): string` with header exactly `Number,Date,Customer,Customer GSTIN,Taxable,CGST,SGST,Round off,Total,Paid,Balance,Status` (walk-in → `Walk-in`; Status `Paid|Part paid|Unpaid|Cancelled`).

- [ ] **Step 1: Write the failing tests:**

```ts
// invoices-csv.test.ts
it('has the exact header and one row per invoice', …)
it('neutralises formulas and quotes commas', …)
// reports-screen.test.tsx
it('defaults to This month and shows sales, collected, GST, purchases and owed', …)
it('presets Today / This month / Last month / Custom call sales_report with the right dates', …)
it('custom ranges over 366 days are refused in the app', …)
it('shows the series and top items', …)
it('Export CSV pages through invoices in the period and shares the CSV', …)
// billing-today-card.test.tsx
it('shows "Today ₹X · Owed ₹Y" and opens the invoices list', …)
it('is hidden for staff and when invoices are off', …)
```

- [ ] **Step 2: Run to verify they fail**

Run: `cd apps/mobile && node ../../node_modules/jest/bin/jest.js src/billing/reports src/billing/invoices-csv src/billing/billing-today`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement** screens, route, card and strings. Add a README section "Phase 3b: billing" before "Going to production — checklist": `pnpm exec supabase db push --remote` applies migrations 18–20; the owner fills in Billing settings (More → Billing settings) before the first invoice; what you can do, in three lines.

- [ ] **Step 4: Run the full check**

Run: `pnpm turbo run typecheck lint test --concurrency=1 --force`
Expected: `Tasks: 14 successful, 14 total`.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile/src README.md
git commit -m "feat(mobile): sales reports, invoice CSV and today card; README for Phase 3b"
```
