/** Database error codes (raised by our RPCs) → i18n keys. */
const CODES: [code: string, key: string][] = [
  ['PLAN_LIMIT_BUSINESSES', 'errors.planLimitBusinesses'],
  ['PLAN_LIMIT_MODULE', 'errors.planLimitModule'],
  ['PLAN_LIMIT_STAFF', 'errors.planLimitStaff'],
  ['NOT_A_STAFF_MEMBER', 'errors.notAStaffMember'],
  ['NOT_ALLOWED', 'errors.notAllowed'],
  ['MODULE_DISABLED', 'errors.moduleDisabled'],
  ['STAFF_ALREADY_JOINED', 'errors.staffAlreadyJoined'],
  ['INVITE_TOO_MANY_ATTEMPTS', 'errors.inviteTooManyAttempts'],
  ['ALREADY_MEMBER', 'errors.alreadyMember'],
  ['NOTE_REQUIRED', 'errors.noteRequired'],
  ['LEAVE_OVERLAP', 'errors.leaveOverlap'],
  ['LEAVE_INVALID_RANGE', 'errors.leaveInvalidRange'],
  ['LEAVE_NOT_PENDING', 'errors.leaveNotPending'],
  ['PAYROLL_MONTH_NOT_OVER', 'errors.payrollMonthNotOver'],
  ['PAYROLL_NOT_FINALIZED', 'errors.payrollNotFinalized'],
  ['PAYROLL_FINALIZED', 'errors.payrollFinalized'],
  ['PAYROLL_STALE', 'errors.payrollStale'],
  ['PAYROLL_LOCKED', 'errors.payrollLocked'],
  ['PAYSLIP_NEGATIVE', 'errors.payslipNegative'],
  ['ADVANCE_RECOVERY_TOO_HIGH', 'errors.advanceRecoveryTooHigh'],
  ['ADVANCE_HAS_RECOVERIES', 'errors.advanceHasRecoveries'],
  ['REPAYMENT_TOO_HIGH', 'errors.repaymentTooHigh'],
  ['INSTALMENT_REQUIRED', 'errors.instalmentRequired'],
  ['PERIOD_DAYS_INVALID', 'errors.periodDaysInvalid'],
  ['ITEM_NAME_TAKEN', 'errors.itemNameTaken'],
  ['SKU_TAKEN', 'errors.skuTaken'],
  ['UNIT_LOCKED', 'errors.unitLocked'],
  ['CATEGORY_NAME_TAKEN', 'errors.categoryNameTaken'],
  ['CATEGORY_IN_USE', 'errors.categoryInUse'],
  ['SUPPLIER_NAME_TAKEN', 'errors.supplierNameTaken'],
  ['GSTIN_INVALID', 'errors.gstinInvalid'],
  ['INVALID_QTY', 'errors.invalidQty'],
  ['INVALID_AMOUNT', 'errors.invalidAmount'],
  ['INVALID_NAME', 'errors.invalidName'],
  ['ITEM_ARCHIVED', 'errors.itemArchived'],
  ['CANNOT_UNDO', 'errors.cannotUndo'],
  ['ALREADY_UNDONE', 'errors.alreadyUndone'],
  ['ALREADY_CANCELLED', 'errors.alreadyCancelled'],
  ['NO_LINES', 'errors.noLines'],
  ['DATE_IN_FUTURE', 'errors.dateInFuture'],
];

/** Turn a Supabase/PostgREST/network error into an i18n key. Raw database text never reaches the user. */
export function mapRpcError(e: { message?: string } | null | undefined): string {
  const message = e?.message ?? '';
  for (const [code, key] of CODES) if (message.includes(code)) return key;
  if (message.includes('Network request failed') || message.includes('Failed to fetch'))
    return 'errors.network';
  return 'errors.generic';
}
