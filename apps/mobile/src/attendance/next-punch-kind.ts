/** Which button the worker sees: after an "in" comes an "out", otherwise an "in". */
export function nextPunchKind(lastToday: 'in' | 'out' | null): 'in' | 'out' {
  return lastToday === 'in' ? 'out' : 'in';
}
