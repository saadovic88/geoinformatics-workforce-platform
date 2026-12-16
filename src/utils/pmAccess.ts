/** Navigation visibility only; database RLS is the authority. */
const PM_MEMBERS = new Set([
  'm.badawy@geoinformatics.com', 'amr.soghayar@geoinformatics.com',
  'badr.ibrahim@geoinformatics.com', 'ahmed.salah@geoinformatics.com',
  'sherif.younes@geoinformatics.com', 'saad.barghouth@geoinformatics.com',
  'platform.admin@geoinformatics.invalid',
]);
export const canAccessPM = (email?: string) => PM_MEMBERS.has((email || '').trim().toLowerCase());
