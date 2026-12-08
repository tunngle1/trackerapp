import type { Habit } from './types';

export type PlanSnapshot = Pick<Habit, 'version' | 'targetMin' | 'targetGoal' | 'days' | 'unit' | 'unitKind' | 'noQuantity' | 'reminderTime' | 'reminderOn' | 'anchorEvent' | 'timezone' | 'minimumText' | 'goalText'> & { effectiveFrom: string };
export type PauseRange = { from: string; to: string };

export function planAt(habit: Habit, date: string): Habit {
  const history = habit.planHistory ?? [];
  const plan = history.filter(p => p.effectiveFrom <= date).sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom) || b.version - a.version)[0];
  return plan ? { ...habit, ...plan } : habit;
}

export function scheduledOn(habit: Habit, date: string, pausedUntil?: string | null, transfers?: Record<string, string>): boolean {
  if (date < habit.startDate) return false;
  if (habit.pauseRanges ? habit.pauseRanges.some(p => p.from <= date && date <= p.to) : pausedUntil && date <= pausedUntil) return false;
  if (transfers?.[date]) return false;
  if (transfers && Object.values(transfers).includes(date)) return true;
  const [y, m, d] = date.split('-').map(Number);
  return planAt(habit, date).days.includes(new Date(y, m - 1, d).getDay());
}

export function validLocalDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}
