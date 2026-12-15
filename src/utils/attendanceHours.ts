export function calculateAttendanceHours(durationMinutes: number, inMinutes: number, outMinutes: number, requiredHours = 8) {
  const actualMinutes = Math.max(0, Math.floor(durationMinutes));
  const fullDay = inMinutes <= 570 && outMinutes >= 1020;
  const actualHours = actualMinutes / 60;
  const regularHours = fullDay ? requiredHours : Math.min(actualHours, requiredHours);
  const overtimeHours = fullDay ? Math.max(0, outMinutes - 1020) / 60 : Math.max(0, actualHours - requiredHours);
  const round = (value: number) => Number(value.toFixed(2));
  return { breakDurationMinutes: 0, regularHours: round(regularHours), overtimeHours: round(overtimeHours), netWorkedHours: round(fullDay ? regularHours + overtimeHours : actualHours) };
}
