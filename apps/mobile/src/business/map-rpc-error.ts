/** Turn a Supabase/PostgREST/network error into an i18n key. Raw database text never reaches the user. */
export function mapRpcError(e: { message?: string } | null | undefined): string {
  const message = e?.message ?? '';
  if (message.includes('PLAN_LIMIT_BUSINESSES')) return 'errors.planLimitBusinesses';
  if (message.includes('PLAN_LIMIT_MODULE')) return 'errors.planLimitModule';
  if (message.includes('Network request failed') || message.includes('Failed to fetch')) return 'errors.network';
  return 'errors.generic';
}
