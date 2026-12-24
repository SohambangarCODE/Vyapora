# Phase 3a Inventory Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A stock register per business: items, categories, suppliers, insert-only stock movements with a
cached total, stock in / out / count / undo, multi-line purchases with cancel, low-stock card and filter,
stock value and CSV export.

**Architecture:** Two migrations (16: items, categories, suppliers, movements and their RPCs; 17: purchases)
in the repo's style — RLS read for owner/manager, every write through a `security definer` RPC that calls
`assert_access(biz, '{owner,manager}', 'inventory')`. An `after insert` trigger keeps `items.stock_qty`
equal to the sum of the item's movements; a stored generated column `items.is_low` makes "low stock" a
plain filter. Shared zod schemas and helpers in `packages/shared/src/inventory.ts`; screens under
`apps/mobile/src/inventory/` with routes in `apps/mobile/src/app/(app)/m/inventory/`.

**Tech Stack:** Postgres/Supabase (PGlite + Vitest tests), Expo Router, TanStack Query, react-hook-form +
zod, jest-expo + RNTL, i18n en/hi/mr.

**Spec:** `docs/superpowers/specs/2026-12-24-phase-3a-inventory-design.md` (parent:
`docs/superpowers/specs/2026-12-23-vyapora-saas-design.md` §8.5, §9)

## Global Constraints

- Who: owner and manager read and write everything in inventory; staff (role `staff`) see nothing.
- All writes through RPCs; tables get `revoke all … from anon, authenticated` then `grant select … to authenticated`; RPCs `revoke execute … from public, anon` then `grant execute … to authenticated`.
- RPCs: `security definer`, `set search_path = ''`, errors `raise exception 'UPPER_SNAKE' using errcode = 'P0001'`.
- Money `numeric(12,2)`, ≥ 0, at most 2 decimals, ≤ ₹10,00,000 per unit price → `INVALID_AMOUNT`. Quantities `numeric(12,3)`, > 0 in inputs, at most 3 decimals, ≤ 1,000,000 per movement → `INVALID_QTY`. Validated on the server and in zod.
- Units exactly: `pcs`, `kg`, `g`, `l`, `ml`, `m`, `box`, `pack`, `set`, `pair`; decimal keypad only for `kg`, `g`, `l`, `ml`, `m`.
- Movements are insert-only. Kinds: in `purchase`, `stock_in`; out `used`, `sold`, `damaged`, `lost`, `returned_to_supplier`; either sign `adjustment`, `reversal`; reserved `invoice`, `job` (never created in 3a).
- Note required for `damaged`, `lost`, `adjustment`, `reversal` → `NOTE_REQUIRED` (use `public.require_note`). Notes ≤ 200 chars.
- Undo (`reversal`): only on `stock_in` and the out kinds, once per movement, any age, archived items allowed. Never on `reversal`, `adjustment`, `purchase`.
- Cost price changes only when a unit cost > 0 is given (stock in and purchase lines). 0 or none leaves it.
- Low stock: `(reorder_level > 0 and stock_qty <= reorder_level) or stock_qty < 0`. Negative stock allowed, shown as "Count again".
- Names unique per business case-insensitively (items and SKUs among active items only; categories; suppliers). Item unit locked once the item has movements → `UNIT_LOCKED`.
- Stock value = Σ (stock_qty × cost_price) over active items with stock_qty > 0 and a cost price.
- CSV columns exactly `Name,Category,Unit,SKU,Stock,Reorder level,Cost price,Sale price,Stock value`, active items, list order, formula-injection safe.
- Audit rows for item/category/supplier saves and archive/restore, purchase create/cancel, undo.
- Every user-visible string in en, hi and mr (the i18n parity test enforces it).
- C: drive is full: before node/pnpm commands set `TEMP`/`TMP` to `A:\claude-tmp\claude\s\030469175400\scratchpad\tmp`.

## Review Focus

1. A count while another change lands on the same item — `count_stock` must lock the item row (`for update`) before computing `counted − stock_qty`, so the adjustment is right for the stock at that moment (PGlite can't race two connections; check by reading).
2. Decimal quantities — 0.1 l + 0.2 l is exactly 0.3 in the database and shows as "0.3" in the app, never 0.30000000000000004 (tests in Tasks 1 and 3).
3. Undo pressed on two phones for the same entry — the second gets `ALREADY_UNDONE`, stock moves once (unique `reverses_id`; test in Task 1).
4. Cancelling a purchase whose goods were already sold — allowed; stock goes negative and the item shows "Count again" (test in Task 2).
5. Ids from another business passed to any RPC (item, category, supplier, purchase line item) — `NOT_ALLOWED`, nothing written (tests in Tasks 1 and 2).

---

### Task 1: Items, categories, suppliers and stock movements (migration 16)

**Files:**
- Create: `supabase/migrations/20261224000016_inventory.sql`
- Create: `supabase/tests/017_inventory.test.ts`
- Modify: `supabase/tests/fixtures.ts` (add `createItem`)
- Modify: `packages/shared/src/database.types.ts` (hand-edit in the cloud generator's style; regenerate after the push)

**Interfaces:**
- Produces (SQL): enums `public.stock_unit`, `public.stock_move_kind`; tables `public.item_categories(id, business_id, name, created_at)`, `public.items(id, business_id, name, category_id, unit, sku, cost_price, sale_price, reorder_level, stock_qty, is_low, active, created_at, updated_at)`, `public.suppliers(id, business_id, name, phone, gstin, note, active, created_at, updated_at)`, `public.stock_movements(id, business_id, item_id, qty, kind, note, unit_cost, supplier_id, purchase_id, reverses_id, created_by, created_at)`.
- Produces (RPCs, all return as shown):
  - `save_item(p_business_id uuid, p_item_id uuid, p_name text, p_category_id uuid, p_unit stock_unit, p_sku text, p_cost_price numeric, p_sale_price numeric, p_reorder_level numeric, p_opening_qty numeric) returns uuid` — create when `p_item_id` is null (opening qty > 0 adds a `stock_in` with note `Opening stock`); update otherwise (opening ignored).
  - `set_item_active(p_item_id uuid, p_active boolean) returns void`
  - `save_category(p_business_id uuid, p_category_id uuid, p_name text) returns uuid`; `delete_category(p_category_id uuid) returns void`
  - `save_supplier(p_business_id uuid, p_supplier_id uuid, p_name text, p_phone text, p_gstin text, p_note text) returns uuid`; `set_supplier_active(p_supplier_id uuid, p_active boolean) returns void`
  - `stock_in(p_item_id uuid, p_qty numeric, p_unit_cost numeric, p_supplier_id uuid, p_note text) returns uuid`
  - `stock_out(p_item_id uuid, p_qty numeric, p_kind stock_move_kind, p_note text) returns uuid`
  - `count_stock(p_item_id uuid, p_counted numeric, p_note text) returns uuid` (null when no difference)
  - `undo_movement(p_movement_id uuid, p_note text) returns uuid`
- Produces (errors): `NOT_ALLOWED`, `MODULE_DISABLED`, `ITEM_NAME_TAKEN`, `SKU_TAKEN`, `UNIT_LOCKED`, `CATEGORY_NAME_TAKEN`, `CATEGORY_IN_USE`, `SUPPLIER_NAME_TAKEN`, `GSTIN_INVALID`, `INVALID_QTY`, `INVALID_AMOUNT`, `NOTE_REQUIRED`, `ITEM_ARCHIVED`, `CANNOT_UNDO`, `ALREADY_UNDONE`.
- Produces (fixture): `createItem(tx: Tx, biz: string, input?: { name?: string; unit?: string; reorderLevel?: number; costPrice?: number | null; openingQty?: number }) => Promise<string>`.

- [ ] **Step 1: Write the failing tests** in `supabase/tests/017_inventory.test.ts` (one `createTestDb`, an owner+business, a manager via `addManager`, a worker via `joinedWorker`, a second owner+business for cross-tenant). Use unique names per test (CI shares one database).

```ts
it('owner creates an item with opening stock; stock_qty equals the sum of its movements', …
  // save_item(..., p_unit 'l', p_reorder_level 5, p_opening_qty 12.5) → items.stock_qty = 12.5,
  // one movement kind 'stock_in' qty 12.5 note 'Opening stock'
it('a manager can stock in and out; a worker can read no inventory and call no inventory RPC', …
  // worker: select from items/stock_movements/suppliers/item_categories → 0 rows; stock_in → NOT_ALLOWED
it('0.1 + 0.2 litres is exactly 0.3', …  // stock_in 0.1 then 0.2 on a new item → stock_qty::text = '0.300'
it('stock in with a unit cost above zero sets cost_price; zero or none leaves it', …
  // cost 40 → 40.00; then cost 0 → still 40.00; then null → still 40.00
it('stock out needs an out kind, and a note for damaged and lost', …
  // kind 'stock_in' → NOT_ALLOWED; 'damaged' with blank note → NOTE_REQUIRED; 'used' with no note OK, qty stored negative
it('stock may go negative and the item is then low', …  // out 3 of 1 → stock_qty -2, is_low true
it('is_low follows the reorder level', …  // reorder 5: stock 5 → true, 6 → false; reorder 0 and stock 0 → false
it('count_stock records the difference, and nothing when it matches', …
  // stock 10, counted 7 → adjustment -3, stock 7; counted 7 again → returns null, no new row; blank note → NOTE_REQUIRED
it('undo reverses a stock out once; a second undo is ALREADY_UNDONE', …
  // reversal qty = -original, reverses_id set, stock back; again → ALREADY_UNDONE
it('undo is refused on adjustments and reversals, allowed on a stock_in', …
  // adjustment → CANNOT_UNDO; the reversal itself → CANNOT_UNDO; a stock_in (incl. opening stock) → OK; blank reason → NOTE_REQUIRED
it('undo works on an archived item; new stock changes on it are ITEM_ARCHIVED', …
it('movements cannot be inserted, updated or deleted directly', …
  // as owner: insert/update/delete on stock_movements → permission denied (42501)
it('item names and SKUs are unique among active items, case-insensitive', …
  // 'Engine Oil' then 'engine oil' → ITEM_NAME_TAKEN; archive the first → the second saves; same for sku
it('an item\'s unit cannot change once it has movements', …  // UNIT_LOCKED; a new item with no movements can change unit
it('quantities and prices are validated on the server', …
  // qty 0, -1, 1000001, 0.0001 → INVALID_QTY; cost -1, 1000001, 1.005 → INVALID_AMOUNT
it('categories: unique names, cannot delete one in use', …  // CATEGORY_NAME_TAKEN, CATEGORY_IN_USE
it('suppliers: unique names and GSTIN format', …  // '27ABCDE1234F1Z5' OK; '27abcde' → GSTIN_INVALID
it('ids from another business are refused', …
  // stock_in on other biz item, save_item with other biz category, stock_in with other biz supplier → NOT_ALLOWED
it('writes are audited', …  // audit_log actions 'item.saved', 'item.archived', 'category.saved', 'supplier.saved', 'movement.undone'
it('with the inventory module off, RPCs say MODULE_DISABLED', …  // delete from business_modules for the module, then stock_in
```

- [ ] **Step 2: Run to verify they fail**

Run: `cd supabase && pnpm test -- 017`
Expected: FAIL — `function public.save_item(...) does not exist`.

- [ ] **Step 3: Write migration 16** `supabase/migrations/20261224000016_inventory.sql`. Approach notes (the rest follows the Global Constraints and the advances migration's style):
  - `items.is_low boolean generated always as ((reorder_level > 0 and stock_qty <= reorder_level) or stock_qty < 0) stored`.
  - Unique indexes: `item_categories (business_id, lower(name))`; `items (business_id, lower(name)) where active`; `items (business_id, lower(sku)) where active and sku is not null`; `suppliers (business_id, lower(name))`. Catch `unique_violation` in the RPCs and raise the named error.
  - `stock_movements`: `check (qty <> 0)`, `reverses_id uuid unique references public.stock_movements (id)`, `purchase_id uuid` (FK added in migration 17), indexes `(item_id, created_at desc)` and `(supplier_id) where supplier_id is not null`.
  - Trigger `stock_movements_apply after insert … for each row`: `update public.items set stock_qty = stock_qty + new.qty where id = new.item_id`.
  - GSTIN check `^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$` on the upper-cased trimmed value.
  - `count_stock`: `select … from public.items where id = p_item_id for update` before computing the difference.
  - `undo_movement`: lock the movement row; `CANNOT_UNDO` unless kind in (`stock_in`,`used`,`sold`,`damaged`,`lost`,`returned_to_supplier`); `ALREADY_UNDONE` if a row with that `reverses_id` exists; no `ITEM_ARCHIVED` check.
  - Guard each RPC with `assert_access(v_business, '{owner,manager}', 'inventory')` using the business of the row the id points to; any referenced category/supplier must belong to that same business, else `NOT_ALLOWED`.
  - RLS select policy on all four tables: `public.has_role(business_id, '{owner,manager}')`.

- [ ] **Step 4: Add `createItem` to fixtures, hand-edit `database.types.ts`** (tables, enums, the 10 functions, inserted alphabetically like the generator).

- [ ] **Step 5: Run to verify they pass**

Run: `cd supabase && pnpm test`
Expected: all files PASS (017 included), then `npx tsc -p tsconfig.json` exit 0.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20261224000016_inventory.sql supabase/tests/017_inventory.test.ts supabase/tests/fixtures.ts packages/shared/src/database.types.ts
git commit -m "feat(db): items, categories, suppliers and an insert-only stock ledger"
```

### Task 2: Purchases (migration 17)

**Files:**
- Create: `supabase/migrations/20261224000017_purchases.sql`
- Create: `supabase/tests/018_purchases.test.ts`
- Modify: `packages/shared/src/database.types.ts`

**Interfaces:**
- Consumes: Task 1's tables, `stock_movements.purchase_id`, `createItem`.
- Produces: tables `public.purchases(id, business_id, supplier_id, bill_no, bill_date, note, total, status, cancel_reason, created_by, created_at)` with `status text check (status in ('active','cancelled'))`, `public.purchase_lines(id, business_id, purchase_id, item_id, qty, unit_cost, movement_id)`; FK `stock_movements.purchase_id → purchases.id`.
- Produces: `create_purchase(p_business_id uuid, p_supplier_id uuid, p_bill_no text, p_bill_date date, p_note text, p_lines jsonb) returns uuid` where `p_lines = [{"item_id": uuid, "qty": number, "unit_cost": number}]`; `cancel_purchase(p_purchase_id uuid, p_reason text) returns void`.
- Produces (errors): `NO_LINES` (0 lines or > 100), `DATE_IN_FUTURE` (after `public.local_today(biz)`), `ALREADY_CANCELLED`, plus Task 1's `INVALID_QTY`, `INVALID_AMOUNT`, `ITEM_ARCHIVED`, `NOT_ALLOWED`, `NOTE_REQUIRED`.

- [ ] **Step 1: Write the failing tests** in `supabase/tests/018_purchases.test.ts`:

```ts
it('a purchase adds one purchase movement per line and the server computes the total', …
  // 2 lines: 10 × 40.50 and 2.5 × 100 → total 655.00; movements kind 'purchase' with purchase_id; stock up
it('lines with cost above zero set the item cost price; a zero-cost line does not', …
it('the bill date defaults to today and cannot be in the future', …  // tomorrow → DATE_IN_FUTURE
it('no lines, or more than 100, is NO_LINES', …
it('cancelling reverses every line once, needs a reason, and cannot be repeated', …
  // blank → NOTE_REQUIRED; ok → status 'cancelled', one reversal per line, stock back; again → ALREADY_CANCELLED
it('cancelling after the goods were sold makes stock negative and the item low', …
it('cancelling reverses lines of archived items too', …
it('purchase movements cannot be undone one by one', …  // undo_movement on a purchase movement → CANNOT_UNDO
it('a line item, supplier or purchase from another business is refused', …  // NOT_ALLOWED, no rows written
it('a worker cannot see or create purchases', …
it('create and cancel are audited', …  // 'purchase.created', 'purchase.cancelled'
```

- [ ] **Step 2: Run to verify they fail**

Run: `cd supabase && pnpm test -- 018`
Expected: FAIL — `function public.create_purchase(...) does not exist`.

- [ ] **Step 3: Write migration 17.** Insert the purchase, then for each line (in array order) insert its `purchase` movement (with `unit_cost`, `supplier_id`, `purchase_id`) and the `purchase_lines` row with `movement_id`; update cost price for cost > 0; set `total = Σ round(qty × unit_cost, 2)`. `cancel_purchase` locks the purchase row, inserts a `reversal` per line movement (note = reason), sets status and reason. Grants and RLS as Task 1.

- [ ] **Step 4: Hand-edit `database.types.ts`** for the two tables and two functions.

- [ ] **Step 5: Run to verify they pass**

Run: `cd supabase && pnpm test`
Expected: all PASS; `npx tsc -p tsconfig.json` exit 0.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20261224000017_purchases.sql supabase/tests/018_purchases.test.ts packages/shared/src/database.types.ts
git commit -m "feat(db): multi-item purchases that stock in together and cancel with a reason"
```

### Task 3: Shared inventory rules, CSV and formatting

**Files:**
- Create: `packages/shared/src/inventory.ts`, `packages/shared/src/inventory.test.ts`
- Modify: `packages/shared/src/index.ts` (export it)
- Create: `apps/mobile/src/lib/csv.ts` (move `cell` from `advances-csv.ts` as exported `csvCell`), `apps/mobile/src/inventory/inventory-csv.ts`, `apps/mobile/src/inventory/inventory-csv.test.ts`
- Modify: `apps/mobile/src/payroll/advances-csv.ts` (import `csvCell`; its tests stay green unchanged)

**Interfaces:**
- Produces (shared): `STOCK_UNITS`, `type StockUnit`, `DECIMAL_UNITS: readonly StockUnit[]` (`kg g l ml m`), `OUT_KINDS`, `type OutKind`, `UNDOABLE_KINDS`, `MAX_QTY = 1_000_000`; zod `itemSchema` (name 1–80, categoryId?, unit, sku? ≤40, costPrice?, salePrice?, reorderLevel default 0, openingQty?), `stockInSchema` (qty, unitCost? ≥ 0, supplierId?, note?), `stockOutSchema` (qty, kind: OutKind, note? — required for damaged/lost), `countSchema` (counted ≥ 0, note required), `supplierSchema` (name, phone?, gstin? with the Task 1 regex after upper-casing, note?), `purchaseSchema` (supplierId?, billNo?, billDate, note?, lines 1–100 of {itemId, qty, unitCost ≥ 0}); `formatQty(n: number): string` (≤ 3 decimals, trailing zeros dropped); `isLowStock(i: {stock_qty: number; reorder_level: number}): boolean`; `stockValue(items: {stock_qty: number; cost_price: number | null; active: boolean}[]): number` (rounded to paise); `canUndo(m: {kind: string; id: string}, undoneIds: Set<string>): boolean`.
- Produces (mobile): `csvCell(value: string): string`; `inventoryCsv(rows: InventoryCsvRow[]): string` with `InventoryCsvRow = { name; category: string | null; unit; sku: string | null; stock: number; reorderLevel: number; costPrice: number | null; salePrice: number | null }`.

- [ ] **Step 1: Write the failing tests.** `inventory.test.ts`:

```ts
it('formatQty drops float noise and trailing zeros', () => {
  expect(formatQty(0.1 + 0.2)).toBe('0.3'); expect(formatQty(12.5)).toBe('12.5'); expect(formatQty(-2)).toBe('-2');
});
it('isLowStock matches the server rule', () => { /* reorder 5/stock 5 true; 5/6 false; 0/0 false; 0/-1 true */ });
it('stockValue skips archived, negative and cost-less items', () => { /* [{2,10.5,true},{-1,5,true},{3,null,true},{4,1,false}] → 21 */ });
it('canUndo only for stock_in and out kinds not already undone', () => { /* adjustment/reversal/purchase false */ });
it('stockOutSchema needs a note for damaged and lost', …);
it('quantities: > 0, ≤ 1,000,000, ≤ 3 decimals; money ≤ 2 decimals', …);
it('supplierSchema upper-cases and checks GSTIN', () => { /* '27abcde1234f1z5' → '27ABCDE1234F1Z5'; '27ABC' fails */ });
it('purchaseSchema needs 1 to 100 lines', …);
```

`inventory-csv.test.ts`:

```ts
it('has the exact header and computes stock value per row', () => {
  expect(inventoryCsv([{ name: 'Oil', category: 'Fluids', unit: 'l', sku: null, stock: 2.5, reorderLevel: 5, costPrice: 400, salePrice: 450 }]))
    .toBe('Name,Category,Unit,SKU,Stock,Reorder level,Cost price,Sale price,Stock value\nOil,Fluids,l,,2.5,5,400.00,450.00,1000.00\n');
});
it('neutralises formulas and quotes commas', () => { /* name '=SUM(A1)' → "'=SUM(A1)"; 'A, B' → "A, B" quoted */ });
it('negative stock gives zero stock value', …);
```

- [ ] **Step 2: Run to verify they fail**

Run: `cd packages/shared && pnpm test -- inventory` and `cd apps/mobile && node ../../node_modules/jest/bin/jest.js src/inventory src/payroll/advances-csv`
Expected: FAIL — module `./inventory` / `./inventory-csv` not found (advances-csv still passes).

- [ ] **Step 3: Implement** the shared module (reuse the money/note helpers' approach from `payroll.ts`), `csvCell`, and `inventoryCsv`.

- [ ] **Step 4: Run to verify they pass** — same commands. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src apps/mobile/src/lib/csv.ts apps/mobile/src/inventory apps/mobile/src/payroll/advances-csv.ts
git commit -m "feat(shared): inventory rules, quantity formatting and stock CSV"
```

### Task 4: Items list, item form and the home low-stock card

**Files:**
- Create: `apps/mobile/src/inventory/use-inventory.ts` (items, categories, item save/archive hooks)
- Create: `apps/mobile/src/inventory/items-list-screen.tsx` (+ `.test.tsx`), `item-form-screen.tsx` (+ `.test.tsx`), `low-stock-card.tsx` (+ `.test.tsx`)
- Create routes: `apps/mobile/src/app/(app)/m/inventory/_layout.tsx` (Stack, no header, like payroll), `index.tsx`, `items/new.tsx`, `items/[id]/edit.tsx`
- Modify: `apps/mobile/src/app/(app)/index.tsx` (render `<LowStockCard />` above the module cards for owner/manager when inventory is enabled)
- Modify: `apps/mobile/src/i18n/locales/{en,hi,mr}.json` (`inventory.*` keys)

**Interfaces:**
- Consumes: Task 1 RPCs/tables; Task 3 `itemSchema`, `formatQty`, `isLowStock`, `stockValue`, `inventoryCsv`, `STOCK_UNITS`, `DECIMAL_UNITS`.
- Produces: `useItems(businessId, filter: 'all' | 'low' | 'archived')`, `useItem(itemId)`, `useLowStockCount(businessId)` (`select('id', { count: 'exact', head: true }).eq('is_low', true).eq('active', true)`), `useCategories(businessId)`, `useSaveItem()`, `useSetItemActive()`, `useSaveCategory()`; `type Item` (snake_case columns as numbers). Query keys start with `['inventory', …]`; every mutation invalidates `['inventory']`.
- Produces routes: `/m/inventory`, `/m/inventory/items/new`, `/m/inventory/items/[id]` (Task 5), `/m/inventory/items/[id]/edit`, `/m/inventory/purchases`, `/m/inventory/suppliers` (Task 6).

- [ ] **Step 1: Write the failing tests** (mock `@/lib/supabase` and `useActiveBusiness` as `advance-form-screen.test.tsx` does):

```ts
// items-list-screen.test.tsx
it('lists items with stock and unit, a red low marker, and "Count again" for negative stock', …)  // testIDs item-row-<id>, low-<id>, recount-<id>
it('search filters by name or SKU', …)   // testID items-search
it('filter chips All / Low stock / Archived change the query', …)  // filter-low → .eq('is_low', true) called
it('shows the stock value of active items in the header', …)  // testID stock-value text '₹1,000.00'
it('Export CSV shares the inventory CSV', …)  // expo-file-system/expo-sharing mocked as in advances-report-screen.test
it('is empty-state friendly', …)  // testID items-empty with an "Add your first item" button
// item-form-screen.test.tsx
it('adds an item with opening stock; the RPC gets the numbers and the chosen unit', …)  // save_item called with p_opening_qty 12.5, p_unit 'l'
it('decimal keypad only for decimal units', …)  // keyboardType 'decimal-pad' for l, 'number-pad' for pcs on quantity fields
it('shows ITEM_NAME_TAKEN and SKU_TAKEN as field errors', …)
it('edit hides opening stock and locks the unit when the item has movements', …)  // UNIT_LOCKED from server shown too
it('creates a category inline', …)  // save_category then selected
it('renames and deletes a category from the category picker; CATEGORY_IN_USE shown', …)
it('archive asks to confirm and calls set_item_active false', …)
// low-stock-card.test.tsx
it('shows "3 items low on stock" and opens the low filter', …)  // router.navigate('/m/inventory?filter=low')
it('is hidden when nothing is low', …)
```

- [ ] **Step 2: Run to verify they fail**

Run: `cd apps/mobile && node ../../node_modules/jest/bin/jest.js src/inventory`
Expected: FAIL — screens not found.

- [ ] **Step 3: Implement** hooks, screens, routes, home card and strings. The list reads the `filter` search param so the card can deep-link. Archive/restore sit on the edit screen.

- [ ] **Step 4: Run to verify they pass**

Run: `cd apps/mobile && node ../../node_modules/jest/bin/jest.js src/inventory src/i18n src/app`
Expected: PASS (i18n parity included); `npx tsc --noEmit` exit 0.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile/src
git commit -m "feat(mobile): items list, item form and low-stock card"
```

### Task 5: Item page — stock in, stock out, count, history and undo

**Files:**
- Create: `apps/mobile/src/inventory/item-screen.tsx` (+ `.test.tsx`), `stock-change-sheet.tsx`
- Create route: `apps/mobile/src/app/(app)/m/inventory/items/[id]/index.tsx`
- Modify: `apps/mobile/src/inventory/use-inventory.ts` (`useItemMovements`, `useStockIn`, `useStockOut`, `useCountStock`, `useUndoMovement`, `useSuppliers` read-only list for the picker)
- Modify: locales

**Interfaces:**
- Consumes: Task 1 RPCs; Task 3 `stockInSchema`, `stockOutSchema`, `countSchema`, `canUndo`, `formatQty`, `OUT_KINDS`.
- Produces: `useItemMovements(itemId)` → movements newest first with `created_by` name (join `profiles(full_name)`) and a computed `balance` after each row (running sum from oldest); `useSuppliers(businessId, includeArchived = false)` (Task 6 reuses it).

- [ ] **Step 1: Write the failing tests** (`item-screen.test.tsx`):

```ts
it('shows stock, prices and reorder level, and history newest first with running balance, who and note', …)
it('Stock in: qty, optional cost and supplier → stock_in RPC', …)  // p_unit_cost null when blank
it('Stock out: picks a kind; damaged needs a note before saving', …)
it('Count: enter counted 7 when stock is 10 → count_stock with p_counted 7; shows the difference before saving', …)  // preview text '−3'
it('Undo shows only on eligible rows, asks for a reason, then calls undo_movement', …)  // no undo-<id> on adjustment, purchase, reversal, or already-undone rows
it('an undone row shows "Undone" and links to its reversal', …)
it('archived item: buttons hidden except Undo, with an "Archived" banner', …)
it('a stock change offline shows the "needs a connection" message', …)  // RPC rejects with a network error → testID offline-error
```

- [ ] **Step 2: Run to verify they fail**

Run: `cd apps/mobile && node ../../node_modules/jest/bin/jest.js src/inventory/item-screen`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement** the screen and one sheet with three modes (`'in' | 'out' | 'count'`); server errors map to translated messages (`inventory.errors.<CODE>`).

- [ ] **Step 4: Run to verify they pass**

Run: `cd apps/mobile && node ../../node_modules/jest/bin/jest.js src/inventory src/i18n`
Expected: PASS; `npx tsc --noEmit` exit 0.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile/src
git commit -m "feat(mobile): item page with stock in, out, count, history and undo"
```

### Task 6: Suppliers, purchases, and the Phase 3a README

**Files:**
- Create: `apps/mobile/src/inventory/suppliers-screen.tsx`, `supplier-form-screen.tsx`, `supplier-screen.tsx`, `purchases-screen.tsx`, `purchase-form-screen.tsx`, `purchase-screen.tsx` (+ a `.test.tsx` for each of: suppliers-screen, supplier-form-screen, supplier-screen, purchase-form-screen, purchase-screen)
- Create routes under `apps/mobile/src/app/(app)/m/inventory/`: `suppliers/index.tsx`, `suppliers/new.tsx`, `suppliers/[id]/index.tsx`, `suppliers/[id]/edit.tsx`, `purchases/index.tsx`, `purchases/new.tsx`, `purchases/[id].tsx`
- Modify: `items-list-screen.tsx` (header links "Purchases" and "Suppliers"), `use-inventory.ts` (`useSaveSupplier`, `useSetSupplierActive`, `usePurchases`, `usePurchase`, `useCreatePurchase`, `useCancelPurchase`, `useSupplierHistory`), locales, `README.md`

**Interfaces:**
- Consumes: Task 2 RPCs; Task 3 `supplierSchema`, `purchaseSchema`; Task 5 `useSuppliers`.
- Produces: `useSupplierHistory(supplierId)` → purchases of the supplier plus `stock_in` movements with that `supplier_id`, merged newest first.

- [ ] **Step 1: Write the failing tests:**

```ts
// purchase-form-screen.test.tsx
it('adds lines with the item picker and shows a running total', …)  // 10 × 40.50 + 2.5 × 100 → '₹655.00'
it('saves through create_purchase with p_lines as item_id/qty/unit_cost', …)
it('refuses a future bill date and an empty purchase', …)
it('an archived item is not offered in the picker', …)
// purchase-screen.test.tsx
it('shows lines, total, supplier and bill number', …)
it('Cancel asks for a reason and calls cancel_purchase; a cancelled purchase shows its reason and no Cancel button', …)
// suppliers-screen / supplier-form-screen / supplier-screen tests
it('lists active suppliers; adds one with an upper-cased GSTIN', …)
it('shows SUPPLIER_NAME_TAKEN and GSTIN_INVALID on the fields', …)
it('supplier page lists its purchases and stock-ins, newest first', …)
it('archive and restore a supplier', …)
```

- [ ] **Step 2: Run to verify they fail**

Run: `cd apps/mobile && node ../../node_modules/jest/bin/jest.js src/inventory`
Expected: FAIL — new screens not found.

- [ ] **Step 3: Implement** screens, routes, hooks and strings. Add a README "Phase 3a: inventory" section before "Going to production — checklist" with the one-time step `pnpm exec supabase db push --remote` (applies migrations 16 and 17) and a two-line "what you can do" summary.

- [ ] **Step 4: Run the full check**

Run: `pnpm turbo run typecheck lint test --concurrency=1 --force`
Expected: `Tasks: 14 successful, 14 total`.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile/src README.md
git commit -m "feat(mobile): suppliers and purchases; README for Phase 3a"
```
