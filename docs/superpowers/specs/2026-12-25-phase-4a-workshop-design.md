# Phase 4a: Workshop (vehicles, job cards) — design

Parent spec: `docs/superpowers/specs/2026-12-23-vyapora-saas-design.md` §8.7 (Workshop), §12 (Phase 4).
Builds on Phase 3a inventory and Phase 3b billing (`2026-12-24-phase-3a-inventory-design.md`,
`2026-12-25-phase-3b-billing-design.md`).

On 2026-12-25 the owner asked for every module to solve real problems of the business, not to tick spec
items, and then asked to "solve important problems like this in our app and plan how to implement it and do
it". The problems below come from research shown to the owner (trade press, consumer-rights guides, an
NCDRC order, competitor feature lists). The owner did not choose between options; every decision here is
the builder's call unless marked otherwise, and the owner can redirect.

## Intent and why

An independent Indian car workshop loses money and customers to the same few failures. Each feature here
exists to fix one of them:

| # | Real problem | What Workshop does |
|---|---|---|
| P1 | **"I never approved this."** Bills grow past the estimate with work the customer didn't OK; consumer courts expect the estimate approved before work. | Estimate lines must be **approved by the customer** (who, when, how recorded). Lines added later stay "needs OK". **A car can't be delivered with unapproved lines.** The job card PDF shows each approval. |
| P2 | **"You scratched my car" / "My things were in the car."** | A **check-in record** fixed at creation: km, fuel level, existing damage note, belongings, and check-in photos. |
| P3 | **No trust that parts were replaced.** | **Before/after photos** on the job, and an "old parts returned to customer" tick at delivery, printed on the PDF. |
| P4 | **Missed delivery times and "is it ready?" calls.** | A **promised time** per job; overdue jobs show red on the board; one tap sends "your car is ready" on WhatsApp. |
| P5 | **Money leaks:** parts leave the shelf but never reach the bill; the owner can't see what's happening. | Parts are job-card lines from inventory. **Delivery turns the job into an invoice** (Phase 3b) in one step, which takes those parts out of stock. A **job board** shows every car, its mechanics and status. Mechanics see their own jobs and mark Started / Ready. |
| P6 | **Customers don't come back** for the next service. | Next service date/km saved at delivery; a **"Due for service"** list with a tap-to-WhatsApp reminder and "reminded" mark. |
| P7 | **Comebacks:** the same fault returns; no history. | **Vehicle history** by registration number; a job can be marked **re-work of an earlier job**. |

Parent-spec Phase 4 deliverable for this business type: "a workshop has its own day-to-day flow".

## Goals

- Vehicles under customers, found by registration number.
- Job cards from check-in to delivery: check-in record, mechanics, parts and labour lines with live totals,
  customer approval of the estimate, status, photos, delivery into an invoice.
- WhatsApp messages from the owner's own phone (no paid API): estimate PDF, "ready", service reminder.
- Mechanics (role `staff`) see and update only their own jobs, without prices.
- Service-due list, vehicle history, re-work marking.

## Non-goals (this phase)

- Mechanic commission (deferred to Salon, Phase 4c, where commission is central; `staff_pay.commission_pct`
  stays unused). Labour time tracking per mechanic.
- Appointments/bookings, pick-up and drop, insurance claims, customer self-service links, digital
  signatures, OTP-verified approvals.
- WhatsApp Business API / automatic sending. Every message opens WhatsApp with text filled in; the person
  taps Send.
- Reserving stock while a job is open; buying parts for a job from a supplier (Phase 3a purchases cover
  buying). Stock leaves only at delivery, as the parent spec says.
- Editing an approved line. Changing an approved price is exactly the dispute this prevents: remove it and
  add a new line, which then needs approval.
- Job-card reports (comeback rate, mechanic productivity). The board and history cover daily use.
- Offline job cards: needs a connection, like billing.

## Anti-goals (a failure even if it works)

- A delivered job whose invoice includes a line the customer never approved.
- A check-in record (km, fuel, damage, belongings) that can be changed after the job is created.
- A mechanic (role `staff`) seeing prices, totals, other mechanics' jobs, customers' phones or invoices.
- Delivering twice (two invoices for one job), or a delivered/cancelled job that can still change.
- Parts taken out of stock without being billed, or billed twice.
- Photos filling the free storage: they must be small and expire.

## Decisions

**Who.** Owner and manager do everything (module `workshop`; delivery also needs module `invoices`).
Role `staff` (mechanics) only through two RPCs: list their assigned open jobs without money fields, and
move one of their jobs between Open / In progress / Ready; they can also add photos to their jobs. All
writes through `security definer` RPCs with `assert_access`; tables readable by owner/manager via RLS.
The `workshop` module becomes visible to staff in the app (its tab shows "My jobs").

**Vehicles** (`vehicles`): business, customer (required), registration number (stored upper-case with
spaces and dashes removed, 4–12 letters/digits, unique per business among active vehicles; shown as
entered by format, e.g. MH12AB1234), make (≤40), model (≤40), fuel (`petrol`, `diesel`, `cng`, `electric`,
`other`, optional), year (optional, 1950–next year), last km (updated from job check-ins, never goes
down), next service on (date), next service km, reminded on (date), note (≤200), active. Archive only.
A vehicle can be added inline from the new-job form (customer picked or added inline too).

**Job card** (`job_cards`):
- Number `JC-<n>` per business (n zero-padded to 4, growing past 9999), from a counter row like
  invoices (not tied to a financial year; cancelled jobs keep their number).
- Vehicle (required, active, same business); customer copied from the vehicle at creation.
- **Check-in record, fixed after creation:** odometer km (0–9,999,999, required), fuel level
  (`0`, `25`, `50`, `75`, `100` meaning Empty/¼/½/¾/Full, required), complaint (1–500, required), existing
  damage / condition note (≤500), belongings left in the car (≤200).
- Editable until closed: promised date-time (optional), mechanics (0–5 active staff of the business),
  internal note (≤500), "prices include GST" (default true; hidden when GST is off).
- Re-work of (optional): an earlier **delivered** job of the **same vehicle**, delivered within the last
  365 days. Shown as "Re-work of JC-0042" on the board and history.
- Status: `open` → `in_progress` → `ready` → `delivered`; `cancelled`. Open, In progress and Ready can move
  to each other freely (a car goes back into work). Delivered and cancelled are final. Timestamps
  `started_at` (first time in progress), `ready_at` (last time ready), `delivered_at`, `cancelled_at`.
- Cancel: reason required, only before delivery. Nothing to reverse (no stock moved yet).

**Lines** (`job_card_lines`): kind `part` (an active inventory item, or free text when the part isn't
stocked) or `labour` (free text). Same fields and rules as invoice lines (Phase 3b: description, unit, HSN,
qty, rate, discount, GST rate, same limits and errors), at most 100. Each line has `approval_id` (null =
needs OK). Saving a line on a closed job → `JOB_CLOSED`. Editing an approved line → `LINE_APPROVED`.
Removing any line (approved or not) is allowed before delivery and audited — a removed line only lowers
the bill. Totals use `invoiceTotals` from `packages/shared` (same math as the invoice that delivery makes).

**Approvals** (`job_card_approvals`): "Customer approved" records method (`in_person`, `phone`,
`whatsapp`), who approved (name, default the customer's name, ≤80), the estimate grand total at that
moment, an optional note, the recording user and time. It approves every line that needs OK
(`NOTHING_TO_APPROVE` when none). Approvals are never edited or deleted. The job page shows "Approved
₹X on 25 Dec, 4:10 pm by Asha (phone)" for each, and a yellow "₹Y needs customer OK" when unapproved
lines exist.

**Photos** (`job_photos` + private bucket `job-photos`, path `{business_id}/{job_id}/{uuid}.jpg`, JPEG
only, ≤ 1 MB, resized to 1000 px at quality 0.6 like advance slips): stage `check_in` or `work` (during or
after the work, e.g. old part next to the new). At most 10 per job. Added by owner/manager, or by a
mechanic assigned to the job; read by the same people (signed URLs). Not removable in the app (a proof
photo that can be deleted proves little). **Expiry:** files are deleted 90 days after the job was
delivered or cancelled, and orphan files (upload whose row never arrived) after 90 days, by the existing
nightly `cleanup-selfies` Edge Function, extended to a second bucket; the row keeps `deleted_at`.

**Delivery** (one RPC, one transaction): allowed from open / in progress / ready; needs ≥ 1 line and **no
unapproved line** (`UNAPPROVED_LINES`); not twice (`JOB_CLOSED`). It calls Phase 3b `create_invoice` with
the job's customer, today's date, the job's prices-include-GST setting, note "JC-0042 · MH12AB1234", the
lines (part lines with an item → item lines, which take stock out; others → free-text lines), and the
payment chosen at delivery (Full / Part / None — None and Part need the customer, always present here).
Then it records `invoice_id`, status delivered, `parts_returned` (tick), and the vehicle's next service
date/km (optional; app suggests +6 months). Invoice rules (date order, limits, archived items) apply and
their errors pass through unchanged. Cancelling that invoice later doesn't reopen the job (the invoice page
says it came from a job card).

**Mechanic view** (`my_jobs(biz)`): the caller's assigned jobs that are open / in progress / ready: number,
status, promised time, registration, make/model, complaint, condition note, belongings, line descriptions
and quantities (no rates or totals), photo paths. `set_job_status(job, status)` for owner/manager or an
assigned mechanic, only among open / in progress / ready.

**Job board** (Workshop tab for owner/manager): search by registration or job number; chips Open / In
progress / Ready / Delivered / Cancelled / All (default: everything not closed); each row shows number,
registration, make/model, customer, mechanics, status, promised time (red "Overdue" when past and not
delivered), "needs OK" badge, re-work badge. Buttons: New job, Vehicles, Due for service (count).
Home screen card (owner/manager, `workshop` enabled): "In workshop N · Ready M · Overdue K".

**Job page:** check-in record and photos, mechanics and promised time (editable), lines with live totals,
approvals, status buttons, "Share job card PDF", "WhatsApp: car ready" (when ready), Deliver (sheet with
payment, parts returned, next service), Cancel. After delivery it links to the invoice.

**Job card PDF** (same pipeline as invoices: HTML → PDF on phone, download in the browser): business
header, job number and dates, customer and vehicle, check-in record, complaint, lines with GST like an
invoice, totals, approvals list, "Old parts returned: yes/no" once delivered, and the line "Work beyond
this estimate is done only with your approval." Titled "Estimate / Job card".

**WhatsApp** (`https://wa.me/91<phone>?text=…`, opened with the system's link handler; disabled when the
customer has no phone): "ready" ("Hello Asha, your car MH12AB1234 is ready at Liftweb. Amount: ₹4,500."),
estimate ("… estimate for MH12AB1234: ₹4,500. Reply YES to approve." — the PDF is shared separately with
Share), service reminder ("… MH12AB1234 is due for service on 12 Jan …"). Texts in the app's language.

**Due for service:** active vehicles whose next service date is within the next 7 days or past (up to 60
days past), not reminded in the last 7 days; tap WhatsApp, then "Mark reminded".

**Audit:** vehicle saved/archived/restored, job created/updated/cancelled/delivered, line saved/removed,
estimate approved, status changed, photo added, reminder marked.

**Errors (new codes):** `REG_NO_INVALID`, `REG_NO_TAKEN`, `VEHICLE_ARCHIVED`, `INVALID_KM`,
`INVALID_FUEL_LEVEL`, `COMPLAINT_REQUIRED`, `TOO_MANY_MECHANICS`, `INVALID_STATUS`, `JOB_CLOSED`,
`LINE_APPROVED`, `NOTHING_TO_APPROVE`, `UNAPPROVED_LINES`, `INVALID_APPROVAL_METHOD`,
`INVALID_REWORK`, `TOO_MANY_PHOTOS`, `INVALID_PHOTO_PATH`, plus existing billing codes passed through.

## Approaches considered

- **Job card as its own document, invoice made at delivery (chosen).** Matches the parent spec, reuses
  Phase 3b's invoice RPC unchanged (numbering, GST, stock, payments), keeps invoices immutable, and lets
  lines change freely before delivery while approvals lock what the customer agreed. Cost: a second set
  of lines (job lines, copied into invoice lines once).
- **Invoice drafts with a "job" flag.** One set of lines, but Phase 3b deliberately has no drafts; adding a
  draft state to every invoice touches numbering, reports and the immutability anti-goal. Rejected.
- **Stock out when a part is added to the job.** Catches leaks earlier, but needs reversals on every line
  edit/removal and on cancel, and contradicts the parent spec. Rejected; the board plus delivery-in-one-step
  covers the leak.
- **Approvals as a flag per line only** (no approval records). Simpler, but loses who/when/how — the part
  that matters in a dispute. Rejected.

## Left to the builder

Table/column names beyond those above, indexes, how the counter is stored, screen layouts, picker
details, PDF layout, exact WhatsApp texts, the home card's placement, test structure, and whether the
cleanup function lists job photos in the same or a separate query.
