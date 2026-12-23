/** Keep the stored business if the user still belongs to it, else fall back to their first one. */
export function pickActiveBusiness(stored: string | null, available: { id: string }[]): string | null {
  if (stored && available.some((b) => b.id === stored)) return stored;
  return available[0]?.id ?? null;
}
