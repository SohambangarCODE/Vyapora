# Phase 4b: business dashboards and Tuition — design

Parent spec: `docs/superpowers/specs/2026-12-23-vyapora-saas-design.md` §8.7 (Tuition), §12 (Phase 4).
Builds on Phase 4a (`2026-12-25-phase-4a-workshop-design.md`) and core staff/attendance/holidays.

## Intent and why

On 2026-12-26 the owner said: "we have different businesses and we have to give them different dashboards
first user log in to there particular business like workshop or tution or salon then they feel there
particular details and then start using there personalised platform". Earlier the same day: build all
features and the core system first, visual design later (so screens stay plain, existing components).

So this phase does two things:

1. **A Home made for each business type.** Today every business sees the same Home: a switcher, a few cards
   and a module list. After sign-in a workshop owner should land on a workshop dashboard, a tuition owner on a
   tuition dashboard, and so on; their workers likewise land on their own day (mechanic: my jobs; teacher:
   my batches today).
2. **The Tuition module**, so tuition businesses have something real behind their dashboard.

Salon gets its dashboard with its module in Phase 4c; until then salon and generic businesses get the
general dashboard.

### Real problems the Tuition module fixes

| # | Problem | What Tuition does |
|---|---|---|
| T1 | Fee dues slip; owner can't see who hasn't paid; chasing parents is awkward. | Dues are created automatically (monthly, or course fee in instalments). A **dues list** shows who owes what and since when, with a one-tap polite WhatsApp reminder to the parent and a "reminded" mark. |
| T2 | "We already paid." | Every payment gets a **numbered fee receipt** (PDF / WhatsApp); per-student payment history. Receipts can be cancelled with a reason, never deleted. |
| T3 | Parents don't know the child skipped class. | Teacher marks **batch attendance** on their phone in seconds (all present, tap absentees), then one tap sends **absent alerts** to those parents on WhatsApp. |
| T4 | Mid-month joins, leavers, sibling/scholarship discounts. | Enrolment has a start date and fee set per student (pre-filled from the batch fee, edit for a discount). A due can be reduced or waived with a reason. Leaving a batch stops new dues and drops unpaid future instalments. |
| T5 | Who teaches what, when, how full. | **Batches** with subject, days, time, teacher, capacity, fee. Teachers see only their own batches and students, never fees. |

Non-goals now: tests/marks and progress reports (owner was told these come later), online fee payment,
SMS, timetable clash detection, GST on fees (receipts are not tax invoices), student self-login.

## Part A — dashboards

`Home` picks a dashboard by `active.type` and `active.role`:

- **Owner/manager, workshop:** header (business name · "Car workshop", switcher), workshop today card,
  quick actions (New job card, Job board, Service due), billing today, low stock, staff today, all tools.
- **Owner/manager, tuition:** header (name · "Tuition classes"), tuition today card (batches today, not yet
  marked, fees due ₹ from N students, collected this month), quick actions (Mark attendance, Collect fee,
  Add student, Fee dues), staff today, all tools.
- **Owner/manager, salon/generic:** header, billing today, low stock, staff today, all tools.
- **Staff (any type):** clock card when they have a staff record, then their trade's card: mechanic → "My
  jobs: N open" opening My jobs; teacher → "My batches today" with a mark-attendance button per batch.
- **Staff today card** (all owner dashboards with attendance on): "Present N · Late N · Absent N" today,
  opening the attendance board. Uses the existing board query.
- "All tools" is the existing module card list. Sign out stays.

The tab bar is already module-driven with the business's own module first; `tuition` gets a real route and
becomes visible to staff (teachers).

## Part B — Tuition data

- `tuition_settings` (per business): `fee_due_day` 1–28 (default 10), receipt counter per financial year.
- `students`: name 2–80, `class_label` ≤30 ("10th CBSE"), guardian name ≤80, guardian phone (10 digits,
  optional), student phone optional, `joined_on`, note ≤200, active.
- `batches`: name 1–60, subject ≤40, `teacher_staff_id` (active staff of the business, optional), `days`
  (0–6, Sunday = 0, at least one), start/end time (end after start), capacity 1–500 optional, `monthly_fee`
  0–1,000,000 optional (default for new enrolments), active.
- `enrollments`: student, batch, `starts_on`, `ends_on` (null = still enrolled), `fee_plan`
  (`monthly` | `course` | `free`), `fee_amount` (monthly amount, or the whole course fee), `instalments`
  1–24 (course only). One open enrolment per student per batch. Capacity is enforced on enrol.
- `fee_dues`: enrolment, student, `period` (first of a month), `due_on`, `amount`, `paid`,
  `adjust_reason`; unique (enrolment, period). Balance = amount − paid.
  - Monthly plan: dues are created idempotently by `tu_sync_dues(business)` for every month from the
    enrolment's start month through the current month (and not past `ends_on`). Called by the dues/today
    RPCs, so no cron is needed. `due_on` = that month's `fee_due_day` (or the start date if later).
  - Course plan: all instalments are created at enrolment, one per month from the start month, equal
    amounts, the last one absorbing rounding.
  - Free plan: no dues.
  - `adjust_fee_due(due, amount, reason)`: new amount ≥ paid; 0 waives. Reason required.
  - Leaving (`end_enrollment(enrolment, on)`): sets `ends_on`; deletes unpaid dues with period after the
    leaving month.
- `fee_receipts`: number `REC/<fy>/<seq 4 digits>` (financial year Apr–Mar, like invoices), student and
  guardian snapshot, `paid_on`, `amount`, `method` cash/upi/bank, note, status active/cancelled with reason.
  `fee_receipt_lines` link a receipt to the dues it paid.
  - `collect_fee(business, student, amount, method, paid_on, note, due_ids)`: pays the chosen dues (or all
    open dues) oldest first; amount must be > 0 and ≤ their total balance. `paid_on` not in the future.
  - `cancel_fee_receipt(receipt, reason)` reverses what it paid.
- `class_sessions` (batch, date, marked_by, marked_at; unique batch+date) and `student_attendance`
  (session, student, present boolean).
  - `mark_batch_attendance(batch, date, absent_ids)`: everyone enrolled in that batch on that date is
    present except `absent_ids`; re-marking replaces. Date ≤ today. The batch's teacher may mark today or
    yesterday only; owner/manager any past date.
- Read RPCs (security definer, role-checked): `tuition_today(business, date)`, `my_batches(business,
  date)` and `batch_roster(batch, date)` for teachers (no money), `fee_dues_list(business)` (open dues per
  student with oldest due date, total, reminded date), `student_fee_summary`.
- Owners/managers read tables directly under RLS; staff get no direct table access, only the teacher RPCs.
- Every write goes through a security-definer RPC with `assert_access(..., 'tuition')` and an audit row.

## Part C — Tuition screens

Tuition tab (`/m/tuition`): owner/manager see a hub (Batches, Students, Fee dues, Receipts) with today's
batches on top; staff see My batches today.

- Students list (search name/parent phone, active/archived) → student form → student screen (batches with
  enrol/leave, dues with adjust, receipts, attendance % last 30 days, Collect fee, WhatsApp parent).
- Batches list → batch form → batch screen (schedule, teacher, students enrolled, add student, Mark
  attendance).
- Enrol sheet: batch, start date, plan, amount (pre-filled), instalments.
- Mark attendance screen: date, roster with present/absent toggles, Save, then "Send absent alerts" listing
  each absent student's parent with a WhatsApp button.
- Fee dues screen: students with balance, oldest due, reminded date, "Remind on WhatsApp" (marks reminded).
- Collect fee sheet: open dues with ticks, amount (defaults to selected balance), method, date, note →
  opens the receipt.
- Receipt screen: details, Share/Download PDF, WhatsApp text, Cancel with reason. Receipts list by month
  with the month's total.

WhatsApp texts (en/hi/mr): fee reminder, absent alert, receipt confirmation. They open `wa.me` on the
owner's or teacher's own phone, as in Workshop.

## Left to the builder

Exact layouts, copy wording, query shapes, test fixtures.
