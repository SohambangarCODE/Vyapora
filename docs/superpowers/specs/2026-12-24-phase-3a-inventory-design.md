# Phase 3a: Inventory — design

Approved by the owner on 2026-12-24 (design as proposed in chat; Phase 3 split into 3a inventory and
3b billing). Parent spec: `docs/superpowers/specs/2026-12-23-vyapora-saas-design.md` §8.5, §9.

## Intent and why

Owners and managers of small shops (car workshops, salons, tuition classes, and more) should always know
what's in stock, what it's worth and what to reorder, without a notebook. Stock goes missing today
because nobody can see who took what out and when. Phase 3a gives every business a stock register in
which **every change is a permanent, attributed entry**. It is also the base that Phase 3b (invoices take
items out of stock) and Phase 4 (workshop job cards and salon services use parts and products) build on.

## Goals

- An items list per business: name, category, unit, stock on hand, cost price, selling price, reorder
  level, optional SKU/barcode text, active/archived.
- Every stock change is a row in `stock_movements`; stock on hand is the sum of movements, cached on the
  item by a trigger (spec §8.5).
- Stock in, stock out and count adjustments from the item page; multi-item purchases from a supplier;
  a supplier list.
- Low stock visible: a red marker on the item, a "low stock" filter, and a home-screen card.
- History per item with who, when, why and running balance. CSV export of the stock list.

## Non-goals (this phase)

- Customers, invoices, GST on sales, UPI QR, payments, reports — Phase 3b.
- Push notifications for low stock — needs push setup and a new build; deferred (as advance pushes
  were in Phase 2a). The home card and filter cover it in-app.
- Transfers between branches — Vyapora has no branches inside a business (each shop is a business).
- "Used in a job" movements from job cards/services — Phase 4; the movement kinds leave room for them.
- Camera barcode scanning — the SKU/barcode is a text field for now.
- Offline stock changes — stock changes need a connection (unlike clock-in); the app says so.
- Stock valuation methods (FIFO/weighted average), batches/expiry dates, multiple units per item.

## Anti-goals (a failure even if it works)

- A stock change that can be silently edited or deleted. Mistakes are fixed by a new, linked entry.
- Blocking a shop's real work because the app thinks stock is zero. Stock may go negative; the item is
  flagged for a recount instead.
- Workers (role `staff`) seeing costs, stock values or suppliers.

## Decisions

**Who:** owner and manager can read and do everything in inventory; staff see nothing. All writes go
through `security definer` RPCs that check `has_role(business, '{owner,manager}')` and
`module_enabled(business, 'inventory')`; tables are read through RLS with the same rule. No direct table
writes from clients.

**Items** (`items`): business, name (unique per business among active items, case-insensitive), category
(optional, from `item_categories`), unit (one of: `pcs`, `kg`, `g`, `l`, `ml`, `m`, `box`, `pack`,
`set`, `pair`), sku (optional text, unique per business when set), cost_price, sale_price (rupees,
2 decimals, ≥ 0, optional), reorder_level (≥ 0, default 0), stock_qty (cached, read-only to clients),
active. Quantities are `numeric(12,3)` (litres and kilos need decimals); `pcs`-like units still accept
decimals (the app's keypad shows decimals only for kg/g/l/ml/m). An item's unit can't change once it
has movements *(builder's call)*. SKU uniqueness counts active items only, like the name. Archiving hides an item from lists and
pickers but keeps its history; an item with stock ≠ 0 can still be archived (the owner was asked).

**Categories** (`item_categories`): business, name (unique per business, case-insensitive). Created
inline from the item form ("+ New category"); rename and delete (delete only when no item uses it).

**Movements** (`stock_movements`): business, item, qty (signed, never 0), kind, reason note, ref
(`purchase_id` or `reverses_id`), unit_cost (for stock in), supplier_id (optional, for `stock_in`),
created_by, created_at. Kinds:
- in: `purchase` (from a purchase), `stock_in` (manual, e.g. opening stock or a gift)
- out: `used`, `sold`, `damaged`, `lost`, `returned_to_supplier`
- either sign: `adjustment` (from a count), `reversal` (undoes one earlier movement)
- reserved for later phases: `invoice`, `job` (not created in 3a)

Rules: movements are insert-only (no update/delete grants, no RPC to edit). A **reversal** ("Undo")
inserts the negated qty with `reverses_id`. *(Builder's call, settled in the design review:)* Undo is
offered on `stock_in` and the out kinds only, once per movement, at any age, also on archived items. It
is **not** offered on a reversal, on an `adjustment` (after later changes, undoing a count doesn't restore
the count — count again instead), or on a `purchase` movement (cancel the purchase instead, below).
A trigger keeps `items.stock_qty = sum(qty)`. A `note` is required for `damaged`, `lost`, `adjustment`
and `reversal`.

**Adjust after a count:** the user enters the counted quantity; the server computes
`counted − stock_qty` at that moment and inserts an `adjustment` for the difference (nothing if zero).
Doing the subtraction on the server avoids a race with another change.

**Stock in from the item page:** qty, optional unit cost, optional supplier, note. It is a `stock_in`
movement carrying the supplier on the movement itself (not a hidden one-line purchase), so Undo works on
it; the supplier page lists both its purchases and these stock-ins *(builder's call)*. If a unit cost
**above zero** is given, the item's cost_price becomes that cost (last purchase price — no averaging). A
cost of 0 or none leaves cost_price unchanged, so free samples don't wipe an item's stock value
*(builder's call; the same rule applies to purchase lines)*.

**Opening stock** *(builder's call)*: the add-item form has an optional "Opening stock" quantity, saved as
a `stock_in` movement with the note "Opening stock" in the same transaction as the item.

**Purchases** (`purchases`, `purchase_lines`): supplier (optional), bill number (optional), bill date
(default today, not in the future), note, lines (item, qty > 0, unit_cost ≥ 0), total = Σ qty×cost
computed by the server. Saving a purchase inserts one `purchase` movement per line and updates each
item's cost_price (lines with cost > 0 only) — all in one transaction. A purchase can't be edited; it can be **cancelled with a
reason**, which inserts a `reversal` for each line's movement (archived items included) and marks the purchase cancelled (cost
prices are not rolled back). GST on purchases is not tracked (only the supplier's GSTIN is stored).

**Suppliers** (`suppliers`): name (unique per business, case-insensitive), phone, GSTIN (optional,
15-character format check), note, active. Supplier page lists its purchases.

**Negative stock:** allowed. An item with `stock_qty < 0` shows a "Count again" warning and appears in
the low-stock filter.

**Low stock:** `stock_qty <= reorder_level` and `reorder_level > 0`, or `stock_qty < 0`. The home screen
(owner/manager, inventory enabled) shows a card "N items low on stock" that opens the filtered list; it
is hidden when N = 0.

**Audit:** item create/edit/archive, category and supplier changes, purchase create/cancel and
reversals write `audit_log` rows (the movement row itself is the record for stock changes).

**Money and quantities:** rupees as `numeric(12,2)` with at most 2 decimals and ≤ ₹10,00,000 per unit
price; quantities `numeric(12,3)`, > 0 in inputs, ≤ 1,000,000 per movement. Both validated on the
server, not only in the app (a Phase 2a lesson).

**Stock value:** Σ (stock_qty × cost_price) over active items with stock_qty > 0, shown on the items
list header (owner and manager).

**CSV export** (active items only, in the list's order): Name, Category, Unit, SKU, Stock, Reorder level, Cost price, Sale price, Stock value;
formula-injection safe (same rule as the advances CSV).

**App screens (Expo Router under `m/inventory/`):**
- Items list: search by name/SKU, filter chips All / Low stock / Archived, value header, "+ Item".
- Item form (add/edit).
- Item page: details, stock, buttons Stock in / Stock out / Count, history (newest first, running
  balance, who, note, reversal link and "Undo" on eligible movements).
- Purchases list and New purchase (supplier picker, bill no./date, add lines with item picker).
- Suppliers list and supplier form/page.
- Strings in en/hi/mr.

## Approaches considered

- **Movement ledger + cached total by trigger (chosen):** what the spec prescribes. History and
  auditability come free; stock never drifts from its history; cheap reads.
- **Stock column edited directly, history as a side log:** simpler writes, but the number and the history
  can disagree, which is exactly how stock "goes missing" on paper. Rejected.
- **Computing stock from movements on every read (no cache):** always correct but every list needs an
  aggregate over a table that grows forever. Rejected; the trigger keeps the cache exact inside the same
  transaction.

## Left to the builder

Table/column/RPC names beyond those above, indexes, screen layout details, how the item picker works in
the purchase form, test structure, and the exact module manifest/tab wiring (inventory already exists in
`packages/modules` and the business templates).
