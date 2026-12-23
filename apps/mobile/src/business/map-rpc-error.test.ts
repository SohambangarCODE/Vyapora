import { mapRpcError } from './map-rpc-error';

describe('mapRpcError', () => {
  it('maps plan limit errors to friendly keys', () => {
    expect(mapRpcError({ message: 'PLAN_LIMIT_BUSINESSES' })).toBe('errors.planLimitBusinesses');
    expect(mapRpcError({ message: 'PLAN_LIMIT_MODULE' })).toBe('errors.planLimitModule');
  });

  it('maps network failures', () => {
    expect(mapRpcError({ message: 'TypeError: Network request failed' })).toBe('errors.network');
    expect(mapRpcError({ message: 'Failed to fetch' })).toBe('errors.network');
  });

  it('never exposes raw database text', () => {
    expect(mapRpcError({ message: 'duplicate key value violates unique constraint' })).toBe('errors.generic');
    expect(mapRpcError(null)).toBe('errors.generic');
    expect(mapRpcError(undefined)).toBe('errors.generic');
    expect(mapRpcError({})).toBe('errors.generic');
  });
});

describe('mapRpcError — Phase 1 codes', () => {
  it.each([
    ['NOT_ALLOWED', 'errors.notAllowed'],
    ['MODULE_DISABLED', 'errors.moduleDisabled'],
    ['PLAN_LIMIT_STAFF', 'errors.planLimitStaff'],
    ['STAFF_ALREADY_JOINED', 'errors.staffAlreadyJoined'],
    ['INVITE_TOO_MANY_ATTEMPTS', 'errors.inviteTooManyAttempts'],
    ['ALREADY_MEMBER', 'errors.alreadyMember'],
    ['NOT_A_STAFF_MEMBER', 'errors.notAStaffMember'],
    ['NOTE_REQUIRED', 'errors.noteRequired'],
    ['LEAVE_OVERLAP', 'errors.leaveOverlap'],
    ['LEAVE_INVALID_RANGE', 'errors.leaveInvalidRange'],
    ['LEAVE_NOT_PENDING', 'errors.leaveNotPending'],
  ])('maps %s to %s', (code, key) => {
    expect(mapRpcError({ message: code })).toBe(key);
  });
});

describe('mapRpcError — Phase 2a codes', () => {
  it.each([
    ['PAYROLL_MONTH_NOT_OVER', 'errors.payrollMonthNotOver'],
    ['PAYROLL_FINALIZED', 'errors.payrollFinalized'],
    ['PAYROLL_NOT_FINALIZED', 'errors.payrollNotFinalized'],
    ['PAYROLL_STALE', 'errors.payrollStale'],
    ['PAYROLL_LOCKED', 'errors.payrollLocked'],
    ['PAYSLIP_NEGATIVE', 'errors.payslipNegative'],
    ['ADVANCE_RECOVERY_TOO_HIGH', 'errors.advanceRecoveryTooHigh'],
    ['ADVANCE_HAS_RECOVERIES', 'errors.advanceHasRecoveries'],
    ['REPAYMENT_TOO_HIGH', 'errors.repaymentTooHigh'],
    ['INSTALMENT_REQUIRED', 'errors.instalmentRequired'],
    ['PERIOD_DAYS_INVALID', 'errors.periodDaysInvalid'],
  ])('maps %s to %s', (code, key) => {
    expect(mapRpcError({ message: code })).toBe(key);
  });
});
