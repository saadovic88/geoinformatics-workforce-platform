/** Skipping checkout notes preserves the existing daily note. */
export function checkoutNoteFields(note?: string): { employeeNote?: string } {
  if (note === undefined) return {};
  if (typeof note !== 'string' || note.length > 2000) throw new Error('Daily note must be 2000 characters or fewer.');
  return note.trim() ? { employeeNote: note.trim() } : {};
}
