/** Creation order is stable across devices; editing an old item does not move it up. */
export function newestFirst(first: { createdAt?: string; id?: string }, second: { createdAt?: string; id?: string }) {
  const time = (value?: string) => { const parsed = Date.parse(value || ''); return Number.isFinite(parsed) ? parsed : 0; };
  return time(second.createdAt) - time(first.createdAt) || (second.id || '').localeCompare(first.id || '');
}
