import type { Habit } from './types';

export type PlanSnapshot = Pick<Habit, 'version' | 'targetMin' | 'targetGoal' | 'days' | 'unit' | 'unitKind' | 'noQuantity' | 'reminderTime' | 'reminderOn' | 'anchorEvent' | 'timezone' | 'minimumText' | 'goalText'> & { effectiveFrom: string };
export type PauseRange = { from: string; to: string };

export function planAt(habit: Habit, date: string): Habit {
  const history = habit.planHistory ?? [];
  const plan = history.filter(p => p.effectiveFrom <= date).sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom) || b.version - a.version)[0];
  return plan ? { ...habit, ...plan } : habit;
}

export function scheduledOn(habit: Habit, date: string, globalPause?: PauseRange | null, transfers?: Record<string, string>): boolean {
  if (date < habit.startDate) return false;
  if (habit.pauseRanges?.some(p => p.from <= date && date <= p.to)) return false;
  if (globalPause && globalPause.from <= date && date <= globalPause.to) return false;
  const key = `${habit.id}:${date}`;
  if (transfers?.[key]) return false;
  if (transfers && Object.keys(transfers).some(k => k.startsWith(`${habit.id}:`) && transfers[k] === date)) return true;
  const [y, m, d] = date.split('-').map(Number);
  return planAt(habit, date).days.includes(new Date(y, m - 1, d).getDay());
}

export function localDateIn(timezone: string | undefined, d = new Date()): string {
  const fallback = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (!timezone) return fallback;
  try {
    const value = new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(d);
    return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : fallback;
  } catch { return fallback; }
}

export function validLocalDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

export function nextScheduledDate(habit: Habit, fromDate: string, globalPause?: PauseRange | null, transfers?: Record<string, string>, maxLookaheadDays = 31): string | null {
  if (!validLocalDate(fromDate)) return null;
  const [y, m, d] = fromDate.split('-').map(Number);
  for (let offset = 1; offset <= maxLookaheadDays; offset++) {
    const dt = new Date(y, m - 1, d + offset);
    const candidate = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    if (scheduledOn(habit, candidate, globalPause, transfers)) return candidate;
  }
  return null;
}
