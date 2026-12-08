import type { CharacterKind, Sphere, UnitKind } from './types';
import { validLocalDate } from './schedule.ts';

export const DRAFT_KEY = 'mewego-onboarding-draft-v3';
export interface OnboardingDraft {
  step: number; sphere: Sphere; habitName: string; minVal: string; goalVal: string;
  unitKind: UnitKind; customUnit: string; minimumText: string; goalText: string;
  days: number[]; reminderOn: boolean; reminderTime: string; startDate: string;
  timezone: string; anchorEvent: string; character: CharacterKind; heroName: string; heroEnabled: boolean;
}
export function defaultDraft(): OnboardingDraft {
  const date = new Date();
  return {
    step: 0, sphere: 'Дело', habitName: '', minVal: '5', goalVal: '20', unitKind: 'minutes', customUnit: '',
    minimumText: '', goalText: '', days: [1, 2, 3, 4, 5], reminderOn: false, reminderTime: '09:00',
    startDate: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, anchorEvent: '', character: 'robot', heroName: 'МиВиГо', heroEnabled: true,
  };
}
export function positiveDecimal(input: string): number | null {
  const value = input.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(value)) return null;
  const number = Number(value);
  return Number.isFinite(number) && number > 0 && number <= Number.MAX_SAFE_INTEGER ? number : null;
}
export function validZone(value: string): boolean {
  try { new Intl.DateTimeFormat('ru', { timeZone: value }); return true; } catch { return false; }
}
export function restoreDraft(input: unknown): OnboardingDraft {
  const base = defaultDraft();
  if (!input || typeof input !== 'object' || Array.isArray(input)) return base;
  const raw = input as Record<string, unknown>;
  const textKeys = ['habitName', 'minVal', 'goalVal', 'customUnit', 'minimumText', 'goalText', 'reminderTime', 'startDate', 'anchorEvent', 'heroName'] as const;
  for (const key of textKeys) if (typeof raw[key] === 'string') base[key] = raw[key].slice(0, 1000);
  if (Number.isInteger(raw.step) && Number(raw.step) >= 0 && Number(raw.step) <= 7) base.step = Number(raw.step);
  if (raw.sphere === 'Дело' || raw.sphere === 'Тело' || raw.sphere === 'Жизнь') base.sphere = raw.sphere;
  if (raw.character === 'robot' || raw.character === 'cat') base.character = raw.character;
  if (['minutes', 'hours', 'pages', 'km', 'reps', 'times', 'custom', 'none'].includes(String(raw.unitKind))) base.unitKind = raw.unitKind as UnitKind;
  if (Array.isArray(raw.days)) base.days = [...new Set(raw.days.filter((d): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6))];
  if (typeof raw.reminderOn === 'boolean') base.reminderOn = raw.reminderOn;
  if (typeof raw.heroEnabled === 'boolean') base.heroEnabled = raw.heroEnabled;
  if (typeof raw.timezone === 'string' && validZone(raw.timezone)) base.timezone = raw.timezone;
  return base;
}
export function draftError(d: OnboardingDraft, step: number): string | null {
  if (step === 2 && (!d.habitName.trim() || d.habitName.trim().length > 160)) return 'Напиши действие: от 1 до 160 символов.';
  if (step === 3) {
    if (d.unitKind === 'none') {
      if (!d.minimumText.trim() || !d.goalText.trim() || d.minimumText.trim().length > 500 || d.goalText.trim().length > 500) return 'Опиши минимум и обычный объём: каждое поле от 1 до 500 символов.';
    } else {
      const minimum = positiveDecimal(d.minVal), goal = positiveDecimal(d.goalVal);
      if (minimum === null || goal === null) return 'Обе планки должны быть положительными числами. Можно использовать дроби.';
      if (minimum > goal) return 'Минимум не должен быть больше обычного объёма.';
    }
  }
  if (step === 4 && d.unitKind === 'custom' && (!d.customUnit.trim() || d.customUnit.trim().length > 40)) return 'Укажи единицу измерения: от 1 до 40 символов.';
  if (step === 4 && d.unitKind === 'none') return draftError(d, 3);
  if (step === 5) {
    if (!d.days.length || d.days.some(day => !Number.isInteger(day) || day < 0 || day > 6)) return 'Выбери хотя бы один день недели.';
    if (!validLocalDate(d.startDate)) return 'Выбери действительную дату начала.';
    if (!validZone(d.timezone)) return 'Укажи часовой пояс IANA, например Europe/Moscow.';
    if (d.reminderOn && !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.reminderTime)) return 'Укажи время в формате ЧЧ:ММ.';
    if (d.anchorEvent.length > 300) return 'Описание опоры — не более 300 символов.';
  }
  if (step === 6 && d.heroName.trim().length > 60) return 'Имя героя — не более 60 символов.';
  if (step === 7) {
    for (const n of [2, 3, 4, 5, 6]) { const error = draftError(d, n); if (error) return error; }
  }
  return null;
}
