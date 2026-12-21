export type CompanionTone = 'friendly' | 'professional';
export type CompanionOutfit = 'office' | 'casual';
export const companionPoses = ['automatic', 'standing', 'wave', 'working', 'coffee', 'phone'] as const;
export type CompanionPose = typeof companionPoses[number];
export function companionFrame(outfit: CompanionOutfit, pose: CompanionPose = 'automatic', wave = false) {
  if (pose === 'working') return 6;
  if (pose === 'coffee') return 7;
  if (pose === 'phone') return 8;
  return (outfit === 'casual' ? 3 : 0) + (pose === 'wave' || (pose === 'automatic' && wave) ? 1 : 0);
}
export interface CompanionSettings { pose?: CompanionPose; tone: CompanionTone; outfit: CompanionOutfit; quiet: boolean }
export const defaultCompanionSettings: CompanionSettings = { tone: 'friendly', outfit: 'office', quiet: false, pose: 'automatic' };
export function companionKey(userId: string, item: string) { return `gi:companion:${encodeURIComponent(userId)}:${item}`; }
export function readCompanionSettings(value: string | null): CompanionSettings {
  try { const input = JSON.parse(value || '{}'); return { pose: companionPoses.includes(input?.pose) ? input.pose : 'automatic', tone: input?.tone === 'professional' ? 'professional' : 'friendly', outfit: input?.outfit === 'casual' ? 'casual' : 'office', quiet: input?.quiet === true }; } catch { return { ...defaultCompanionSettings }; }
}
export function cairoCompanionClock(now: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const get = (type: string) => parts.find(p => p.type === type)?.value || '';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) };
}
export function shouldCheckIn({ now, visible, quiet, exempt, checkedIn, checkedOut, onLeave, lastDay }: { now: Date; visible: boolean; quiet: boolean; exempt: boolean; checkedIn: boolean; checkedOut: boolean; onLeave: boolean; lastDay: string | null }) {
  const clock = cairoCompanionClock(now);
  return visible && !quiet && !exempt && checkedIn && !checkedOut && !onLeave && clock.hour >= 12 && clock.hour < 15 && lastDay !== clock.date;
}
