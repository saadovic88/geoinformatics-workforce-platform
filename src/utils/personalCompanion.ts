export type CompanionTone = 'friendly' | 'professional';
export type CompanionOutfit = 'office' | 'casual';
export interface CompanionSettings { tone: CompanionTone; outfit: CompanionOutfit; quiet: boolean }
export const defaultCompanionSettings: CompanionSettings = { tone: 'friendly', outfit: 'office', quiet: false };
export function companionKey(userId: string, item: string) { return `gi:companion:${encodeURIComponent(userId)}:${item}`; }
export function readCompanionSettings(value: string | null): CompanionSettings {
  try { const input = JSON.parse(value || '{}'); return { tone: input?.tone === 'professional' ? 'professional' : 'friendly', outfit: input?.outfit === 'casual' ? 'casual' : 'office', quiet: input?.quiet === true }; } catch { return { ...defaultCompanionSettings }; }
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
