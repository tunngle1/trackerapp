import type { Habit } from './types';
import { scheduledOn, type PauseRange } from './schedule';

export function todayStr(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function addDaysLocal(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const value = new Date(y, (m ?? 1) - 1, d ?? 1);
  value.setDate(value.getDate() + days);
  return todayStr(value);
}

export function countScheduled(habit: Habit, date: string, globalPause?: PauseRange | null, transfers?: Record<string, string>): boolean {
  return scheduledOn(habit, date, globalPause, transfers);
}
