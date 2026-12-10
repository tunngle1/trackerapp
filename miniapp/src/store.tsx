import { createContext, useContext, useEffect, useMemo, useReducer, useRef, useState, useCallback, type ReactNode } from 'react';
import type { AppState, BarrierKind, CheckStatus, Circle, CircleContribution, DayEntry, Habit, OnboardingData, ReflectionEntry, UserSettings } from './types';

import { emptyFinance, migrateFinance, reduceFinance, type FinanceCommand } from './finance';
import { validateGoal, validateInstruction, validateLifeEvent, validateWish, type Goal, type LifeEvent, type PersonalInstruction, type Wish } from './goals';
import { downloadJson } from './export';
import { CloudBridge, localCloudStatus, type CloudStatus } from './cloud';
import { validZone } from './onboarding';
import { planAt, scheduledOn, validLocalDate, localDateIn, type PauseRange, type PlanSnapshot } from './schedule';

const KEY = 'mewego-state-v1';
const XP_CREDIT = 10;
const COIN_CREDIT = 1;

export function todayStr(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDays(date: string, days: number): string {
  const d = parseDate(date);
  d.setDate(d.getDate() + days);
  return todayStr(d);
}

function parseDate(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

function diffDays(a: string, b: string): number {
  const one = 24 * 60 * 60 * 1000;
  return Math.floor((parseDate(a).getTime() - parseDate(b).getTime()) / one);
}

function nowIso() { return new Date().toISOString(); }

export const MAX_CIRCLE_MEMBERS = 10;

export function validateCircle(c: Circle): string | null {
  if (!c.name.trim()) return 'Укажи название круга.';
  if (!c.goalTitle.trim()) return 'Укажи общую цель круга.';
  if (!Number.isFinite(c.targetAmount) || c.targetAmount <= 0) return 'Цель должна быть больше нуля.';
  const members = c.members.map(m => m.trim()).filter(Boolean);
  if (!members.length) return 'Добавь хотя бы одного участника.';
  if (members.length > MAX_CIRCLE_MEMBERS) return `В круге не больше ${MAX_CIRCLE_MEMBERS} участников.`;
  if (new Set(members.map(m => m.toLowerCase())).size !== members.length) return 'Имена участников не должны повторяться.';
  return null;
}

function sanitizeCircles(raw: unknown): Circle[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((c): c is Circle => {
    if (!c || typeof c !== 'object') return false;
    const r = c as Record<string, unknown>;
    return typeof r.id === 'string' && typeof r.name === 'string' && typeof r.goalTitle === 'string'
      && Array.isArray(r.members) && r.members.every(m => typeof m === 'string')
      && Array.isArray(r.contributions);
  }).filter(c => !validateCircle(c)).map(c => ({
    ...c,
    contributions: c.contributions.filter(x =>
      x && typeof x.id === 'string' && typeof x.member === 'string' && c.members.includes(x.member)
        && Number.isFinite(x.amount) && x.amount > 0 && typeof x.date === 'string' && validLocalDate(x.date)),
  }));
}

export function formatUnit(value: number, habit: Habit): string {
  if (habit.noQuantity) return 'выполнено';
  return `${value} ${habit.unit}`;
}

export function isScheduled(habit: Habit, date: string, globalPause?: PauseRange | null, transfers?: Record<string, string>): boolean {
  return scheduledOn(habit, date, globalPause, transfers);
}

/** «Сегодня» конкретной привычки — в её часовом поясе, если он задан. */
export function habitToday(habit: Habit, d = new Date()): string {
  return localDateIn(habit.timezone, d);
}

export function entryFor(state: Pick<AppState, 'entries'>, habitId: string, date: string): DayEntry | undefined {
  return state.entries[habitId]?.[date];
}

export function habitEntryMap(state: Pick<AppState, 'entries'>, habitId: string): Record<string, DayEntry> {
  return state.entries[habitId] ?? {};
}

export function allEntries(state: Pick<AppState, 'entries'>): DayEntry[] {
  return Object.values(state.entries).flatMap(map => Object.values(map));
}

export function activeHabits(state: Pick<AppState, 'habits'>): Habit[] {
  return state.habits.filter(h => !h.archived);
}

export function primaryHabit(state: Pick<AppState, 'habits' | 'activeHabitId'>): Habit | undefined {
  const available = activeHabits(state);
  return available.find(h => h.id === state.activeHabitId) ?? available[0] ?? state.habits[0];
}

export function statusForValue(habit: Habit, value: number): DayEntry['status'] {
  if (value >= habit.targetGoal) return 'full';
  if (value >= habit.targetMin) return 'minimum';
  return 'attempt';
}

export function checkForStatus(status: DayEntry['status'], skipped = false): CheckStatus {
  if (skipped) return 'S';
  if (status === 'full') return 'F';
  if (status === 'minimum') return 'M';
  return 'P';
}

export function entryReward(check: CheckStatus) {
  return check === 'F' || check === 'M' ? { xp: XP_CREDIT, coins: COIN_CREDIT } : { xp: 0, coins: 0 };
}

function defaultSettings(): UserSettings {
  return { characterReplies: true, animations: true, telegramMessages: true, reflections: true, analytics: true };
}

function defaultHabit(): Habit {
  return {
    id: crypto.randomUUID?.() ?? `habit-${Date.now()}`,
    name: 'Моя привычка',
    sphere: 'Дело',
    targetMin: 1,
    targetGoal: 1,
    unit: 'раз',
    unitKind: 'none',
    noQuantity: true,
    days: [1, 2, 3, 4, 5],
    reminderOn: true,
    reminderTime: '09:00',
    startDate: todayStr(),
    anchorEvent: '',
    cycleDays: 90,
    version: 1,
  };
}

function defaultOnboarding(): OnboardingData {
  return {
    referralCode: '', source: '', codeWord: '', character: 'robot', heroName: 'МиВиГо', heroEnabled: true, trackName: 'Мой путь',
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function migrateEntry(date: string, input: unknown, habitId: string, planVersion: number): DayEntry {
  const raw = asRecord(input) as Partial<DayEntry>;
  const status = raw.status === 'full' || raw.status === 'minimum' || raw.status === 'attempt' ? raw.status : (raw.full ? 'full' : raw.done ? 'minimum' : 'attempt');
  const check = raw.check === 'F' || raw.check === 'M' || raw.check === 'P' || raw.check === 'S' ? raw.check : checkForStatus(status);
  const reward = entryReward(check);
  return {
    date,
    habitId: raw.habitId ?? habitId,
    obligationId: raw.obligationId ?? `${habitId}:${date}`,
    planVersion: raw.planVersion ?? planVersion,
    value: raw.value ?? 0,
    status,
    check,
    done: check === 'F' || check === 'M',
    full: check === 'F',
    xpAwarded: raw.xpAwarded ?? reward.xp,
    coinsAwarded: raw.coinsAwarded ?? reward.coins,
    occurredAt: raw.occurredAt,
    recordedAt: raw.recordedAt ?? raw.updatedAt ?? nowIso(),
    note: raw.note,
    transferredTo: raw.transferredTo,
    linkedFrom: raw.linkedFrom,
    planned: raw.planned !== false,
    updatedAt: raw.updatedAt ?? nowIso(),
  };
}

function migrateHabit(input: unknown, fallbackId: string, pausedUntil: PauseRange | null): Habit {
  const rawHabit = asRecord(input) as Partial<Habit>;
  const rawDays = Array.isArray(rawHabit.days) ? rawHabit.days : null;
  const days = rawDays?.map(Number).filter(d => d >= 0 && d <= 6) ?? defaultHabit().days;
  const startDate = typeof rawHabit.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawHabit.startDate) ? rawHabit.startDate : todayStr();
  const habit: Habit = {
    ...defaultHabit(),
    ...rawHabit,
    id: typeof rawHabit.id === 'string' && rawHabit.id ? rawHabit.id.slice(0, 100) : fallbackId,
    name: typeof rawHabit.name === 'string' && rawHabit.name.trim() ? rawHabit.name.slice(0, 160) : 'Моя привычка',
    sphere: rawHabit.sphere === 'Тело' || rawHabit.sphere === 'Жизнь' ? rawHabit.sphere : 'Дело',
    targetMin: Number.isFinite(rawHabit.targetMin) && Number(rawHabit.targetMin) > 0 ? Number(rawHabit.targetMin) : 1,
    targetGoal: Number.isFinite(rawHabit.targetGoal) && Number(rawHabit.targetGoal) > 0 ? Number(rawHabit.targetGoal) : Number(rawHabit.targetMin) || 1,
    unit: typeof rawHabit.unit === 'string' && rawHabit.unit ? rawHabit.unit : 'раз',
    unitKind: rawHabit.unitKind ?? 'none',
    noQuantity: Boolean(rawHabit.noQuantity),
    days: days.length ? days : defaultHabit().days,
    reminderOn: rawHabit.reminderOn !== false,
    reminderTime: typeof rawHabit.reminderTime === 'string' ? rawHabit.reminderTime : null,
    startDate,
    anchorEvent: typeof rawHabit.anchorEvent === 'string' ? rawHabit.anchorEvent : '',
    cycleDays: Number(rawHabit.cycleDays) || 90,
    version: Math.max(1, Number(rawHabit.version) || 1),
    timezone: typeof rawHabit.timezone === 'string' && validZone(rawHabit.timezone) ? rawHabit.timezone : Intl.DateTimeFormat().resolvedOptions().timeZone,
    minimumText: typeof rawHabit.minimumText === 'string' ? rawHabit.minimumText.slice(0, 500) : undefined,
    goalText: typeof rawHabit.goalText === 'string' ? rawHabit.goalText.slice(0, 500) : undefined,
    archived: rawHabit.archived === true,
  };
  habit.targetMin = Math.min(habit.targetMin, habit.targetGoal);
  habit.planHistory = Array.isArray(rawHabit.planHistory) && rawHabit.planHistory.length ? rawHabit.planHistory : [snapshot(habit, habit.startDate)];
  habit.pauseRanges = Array.isArray(rawHabit.pauseRanges) ? rawHabit.pauseRanges : pausedUntil ? [pausedUntil] : [];
  return habit;
}

export function migrateState(input: Partial<AppState>): AppState {
  const base = defaultState();
  const rawInput = asRecord(input) as Partial<AppState>;
  const rawOnboarding = asRecord(rawInput.onboarding) as Partial<OnboardingData & { habit?: unknown }>;
  const hasOnboarding = Boolean(rawInput.onboarding);
  const character = rawOnboarding.character === 'cat' ? 'cat' : 'robot';
  const onboarding = hasOnboarding ? {
    ...defaultOnboarding(),
    ...rawOnboarding,
    character,
    heroName: typeof rawOnboarding.heroName === 'string' && rawOnboarding.heroName ? rawOnboarding.heroName : (character === 'cat' ? 'Пушок' : 'МиВиГо'),
    heroEnabled: rawOnboarding.heroEnabled !== false,
    trackName: typeof rawOnboarding.trackName === 'string' && rawOnboarding.trackName ? rawOnboarding.trackName : 'Мой путь',
  } satisfies OnboardingData : null;

  const legacyHabit = asRecord(rawOnboarding.habit);
  const rawPaused = rawInput.pausedUntil as unknown;
  const rawPause = asRecord(rawPaused);
  const pausedUntil: PauseRange | null = typeof rawPaused === 'string' && validLocalDate(rawPaused) && rawPaused >= todayStr() ? { from: todayStr(), to: rawPaused }
    : validLocalDate(String(rawPause.from)) && validLocalDate(String(rawPause.to)) && String(rawPause.from) <= String(rawPause.to) ? { from: String(rawPause.from), to: String(rawPause.to) }
    : null;
  const rawHabits = Array.isArray(rawInput.habits) && rawInput.habits.length ? rawInput.habits : Object.keys(legacyHabit).length ? [legacyHabit] : [];
  const habits = rawHabits.map((h, i) => migrateHabit(h, i === 0 ? 'main-habit' : `habit-${i + 1}`, pausedUntil));
  const activeHabitId = typeof rawInput.activeHabitId === 'string' && habits.some(h => h.id === rawInput.activeHabitId) ? rawInput.activeHabitId : habits.find(h => !h.archived)?.id ?? habits[0]?.id ?? null;

  const rawEntries = asRecord(rawInput.entries);
  const legacyFlat = Object.keys(rawEntries).some(k => /^\d{4}-\d{2}-\d{2}$/.test(k));
  const entries: AppState['entries'] = {};
  const entryRevisions: AppState['entryRevisions'] = {};
  if (legacyFlat) {
    const habitId = habits[0]?.id ?? 'main-habit';
    const planVersion = habits[0]?.version ?? 1;
    entries[habitId] = Object.fromEntries(Object.entries(rawEntries).map(([date, raw]) => [date, migrateEntry(date, raw, habitId, planVersion)]));
    const rawRevisions = asRecord(rawInput.entryRevisions);
    entryRevisions[habitId] = Object.fromEntries(Object.entries(rawRevisions).filter((entry): entry is [string, DayEntry[]] => Array.isArray(entry[1])));
  } else {
    for (const [habitId, map] of Object.entries(rawEntries)) {
      const habit = habits.find(h => h.id === habitId) ?? habits[0];
      if (!habit) continue;
      const hid = habits.some(h => h.id === habitId) ? habitId : habit.id;
      entries[hid] = Object.fromEntries(Object.entries(asRecord(map)).map(([date, raw]) => [date, migrateEntry(date, raw, hid, habit.version)]));
    }
    const rawRevisions = asRecord(rawInput.entryRevisions);
    for (const [habitId, map] of Object.entries(rawRevisions)) {
      const hid = habits.some(h => h.id === habitId) ? habitId : habits[0]?.id;
      if (!hid) continue;
      entryRevisions[hid] = Object.fromEntries(Object.entries(asRecord(map)).filter((entry): entry is [string, DayEntry[]] => Array.isArray(entry[1])));
    }
  }
  const reflections = Object.fromEntries(Object.entries(asRecord(rawInput.reflections)).map(([date, value]) => {
    const raw = asRecord(value) as Partial<ReflectionEntry>;
    return [date, { ...raw, date, updatedAt: raw.updatedAt ?? nowIso() } satisfies ReflectionEntry];
  }));
  const firstHabitId = habits[0]?.id ?? 'main-habit';
  const transfers = Object.fromEntries(Object.entries(asRecord(rawInput.transfers)).filter((entry): entry is [string, string] => typeof entry[1] === 'string').map(([key, to]) => [key.includes(':') ? key : `${firstHabitId}:${key}`, to]));

  return {
    ...base,
    ...rawInput,
    onboarded: Boolean(rawInput.onboarded),
    onboarding,
    habits,
    activeHabitId,
    entries,
    entryRevisions,
    finance: migrateFinance(rawInput.finance),
    wishes: Array.isArray(rawInput.wishes) ? (rawInput.wishes as Wish[]).filter(w => !validateWish(w)) : [],
    goals: Array.isArray(rawInput.goals) ? (rawInput.goals as Goal[]).filter(g => !validateGoal(g)) : [],
    lifeEvents: Array.isArray(rawInput.lifeEvents) ? (rawInput.lifeEvents as LifeEvent[]).filter(e => !validateLifeEvent(e)) : [],
    instructions: Array.isArray(rawInput.instructions) ? (rawInput.instructions as PersonalInstruction[]).filter(i => !validateInstruction(i)) : [],
    reflections,
    circles: sanitizeCircles(rawInput.circles),
    transfers,
    pausedUntil,
    maxStageEver: Math.min(5, Math.max(0, Math.floor(Number(rawInput.maxStageEver) || 0))),
    streakFreezes: Math.min(3, Math.max(0, Math.floor(Number(rawInput.streakFreezes) || 0))),
    lastOutingDate: typeof rawInput.lastOutingDate === 'string' && validLocalDate(rawInput.lastOutingDate) ? rawInput.lastOutingDate : null,
    pro: true,
    energy: Math.min(3, Math.max(0, typeof rawInput.energy === 'number' && Number.isFinite(rawInput.energy) ? rawInput.energy : base.energy)),
    settings: { ...defaultSettings(), ...asRecord(rawInput.settings) },
    lastResultMessage: typeof rawInput.lastResultMessage === 'string' ? rawInput.lastResultMessage : null,
    dismissedHelpAt: typeof rawInput.dismissedHelpAt === 'string' ? rawInput.dismissedHelpAt : null,
  };
}

function initialState(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return migrateState(JSON.parse(raw));
  } catch { /* ignore */ }
  return defaultState();
}

export function defaultState(): AppState {
  return {
    onboarded: false,
    onboarding: null,
    habits: [],
    activeHabitId: null,
    characterState: 'wait',
    xp: 0,
    coins: 0,
    streak: 0,
    energy: 1,
    entries: {},
    entryRevisions: {},
    finance: emptyFinance(),
    wishes: [],
    goals: [],
    lifeEvents: [],
    instructions: [],
    reflections: {},
    circles: [],
    transfers: {},
    pausedUntil: null,
    maxStageEver: 0,
    streakFreezes: 1,
    lastOutingDate: null,
    pro: true,
    founderLetterRead: false,
    lastResultMessage: null,
    dismissedHelpAt: null,
    settings: defaultSettings(),
  };
}

export type Action =
  | { type: 'COMPLETE_ONBOARDING'; payload: OnboardingData & { habit: Habit } }
  | { type: 'ADD_HABIT'; habit: Habit }
  | { type: 'ARCHIVE_HABIT'; habitId: string; archived?: boolean }
  | { type: 'SELECT_HABIT'; habitId: string }
  | { type: 'LOG_ENTRY'; habitId?: string; date: string; value: number; note?: string }
  | { type: 'LOG_CHECK'; habitId?: string; date: string; check: CheckStatus; value?: number; note?: string; occurredAt?: string }
  | { type: 'CLEAR_ENTRY'; habitId?: string; date: string }
  | { type: 'TRANSFER'; habitId?: string; from: string; to: string }
  | { type: 'SAVE_REFLECTION'; date: string; patch: Partial<Omit<ReflectionEntry, 'date' | 'updatedAt'>> }
  | { type: 'RECORD_BARRIER'; date: string; barrier: BarrierKind }
  | { type: 'UPDATE_HABIT'; habitId?: string; patch: Partial<Habit> }
  | { type: 'SET_SETTING'; key: keyof UserSettings; value: boolean }
  | { type: 'SET_STATE'; state: AppState['characterState'] }
  | { type: 'CONSUME_ENERGY'; amount: number }
  | { type: 'ADD_XP'; amount: number }
  | { type: 'ADD_COINS'; amount: number }
  | { type: 'SET_PRO'; pro: boolean }
  | { type: 'READ_LETTER' }
  | { type: 'EVENING_OUTING' }
  | { type: 'PAUSE'; habitId?: string; until: string | null }
  | { type: 'PAUSE_RANGE'; habitId?: string; from: string; to: string }
  | { type: 'SAVE_WISH'; wish: Wish }
  | { type: 'DELETE_WISH'; id: string }
  | { type: 'SAVE_GOAL'; goal: Goal }
  | { type: 'DELETE_GOAL'; id: string }
  | { type: 'TOGGLE_GOAL_STEP'; goalId: string; stepId: string; kind: 'milestone' | 'action' }
  | { type: 'UPDATE_GOAL_ACTUAL'; goalId: string; actual: number }
  | { type: 'SAVE_LIFE_EVENT'; event: LifeEvent }
  | { type: 'DELETE_LIFE_EVENT'; id: string }
  | { type: 'SAVE_INSTRUCTION'; instruction: PersonalInstruction }
  | { type: 'DELETE_INSTRUCTION'; id: string }
  | { type: 'SAVE_CIRCLE'; circle: Circle }
  | { type: 'DELETE_CIRCLE'; id: string }
  | { type: 'SAVE_CIRCLE_CONTRIBUTION'; circleId: string; contribution: CircleContribution }
  | { type: 'DELETE_CIRCLE_CONTRIBUTION'; circleId: string; contributionId: string }
  | { type: 'DISMISS_HELP' }
  | { type: 'FINANCE'; command: FinanceCommand }
  | { type: 'RESET' };

export function cycleDay(habit: Habit, date = todayStr()): number {
  return Math.min(habit.cycleDays, Math.max(1, diffDays(date, habit.startDate) + 1));
}

export function entriesForHabit(entries: AppState['entries'], habitId: string) {
  return Object.values(entries[habitId] ?? {});
}

export function planStats(habit: Habit, entries: Record<string, DayEntry>, from: string, to: string, globalPause?: PauseRange | null, transfers?: Record<string, string>) {
  let planned = 0;
  let elapsedPlanned = 0;
  let done = 0;
  let min = 0;
  let full = 0;
  let attempts = 0;
  let skipped = 0;
  let unknown = 0;
  const today = todayStr();
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const scheduled = isScheduled(habit, d, globalPause, transfers);
    if (!scheduled) continue;
    planned++;
    const e = entries[d];
    if (d > today || (!e && d === today)) continue;
    elapsedPlanned++;
    if (e?.check === 'P') attempts++;
    else if (e?.check === 'S') skipped++;
    else if (!e) unknown++;
    if (e?.done) done++;
    if (e?.check === 'M') min++;
    if (e?.check === 'F') full++;
  }
  const n = full + min + attempts + skipped + unknown;
  return { planned, elapsedPlanned, done, min, full, attempts, skipped, unknown, n, percent: planned ? Math.round((done / planned) * 100) : 0 };
}

export function currentWeekBounds() {
  const now = new Date();
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return { from: todayStr(monday), to: todayStr(sunday) };
}

function computeStreak(habit: Habit, entries: Record<string, DayEntry>, today: string, globalPause?: PauseRange | null, transfers?: Record<string, string>, freezes = 0): number {
  let streak = 0;
  let frozen = 0;
  for (let d = today; d >= habit.startDate; d = addDays(d, -1)) {
    if (!isScheduled(habit, d, globalPause, transfers)) continue;
    const e = entries[d];
    if (!e?.done) {
      if (frozen < freezes && d < today) { frozen++; continue; }
      break;
    }
    streak++;
  }
  return streak;
}

export function missedScheduledCount(habit: Habit, entries: Record<string, DayEntry>, globalPause?: PauseRange | null, transfers?: Record<string, string>): number {
  let misses = 0;
  const today = todayStr();
  for (let d = habit.startDate; d < today; d = addDays(d, 1)) {
    if (isScheduled(habit, d, globalPause, transfers) && !entries[d]?.done) misses++;
  }
  return misses;
}

export function activeDays(entries: AppState['entries'], habitId: string): number {
  return new Set(entriesForHabit(entries, habitId).filter(e => e.done && e.planned !== false).map(e => e.date)).size;
}

export function stageFromPlan(habit: Habit, entries: AppState['entries'], date = todayStr(), globalPause?: PauseRange | null, transfers?: Record<string, string>): number {
  const days = activeDays(entries, habit.id);
  if (days >= 90) return 5;
  if (days >= 60) return 4;
  if (days >= 30) return 3;
  if (days >= 15) return 2;
  return 1;
}

function resultMessage(habit: Habit, entries: AppState['entries'], date: string, entry: DayEntry): string {
  const completed = entriesForHabit(entries, habit.id).filter(e => e.done).length;
  const { from, to } = currentWeekBounds();
  const week = planStats(habit, entries[habit.id] ?? {}, from, to);
  if (entry.check === 'S') return 'Отсутствие действия сохранено как честная отметка. Завтра можно выбрать минимум или изменить план.';
  if (entry.check === 'P') return habit.noQuantity ? 'Действие ниже минимальной версии сохранено как частичное выполнение, без игрового зачёта.' : `Сегодня записано ${formatUnit(entry.value, habit)}. Объём сохранён, но минимум не засчитан.`;
  if (entry.check === 'F') return `Полная цель готова. Это ${completed}-й зачётный день в твоём маршруте.`;
  return `Минимум готов. На этой неделе выполнено ${week.done} из ${week.elapsedPlanned} наступивших запланированных дней.`;
}

function upsertEntry(state: AppState, habit: Habit, action: { date: string; check: CheckStatus; value: number; note?: string; occurredAt?: string }): AppState {
  if (!validLocalDate(action.date) || action.date > habitToday(habit) || !Number.isFinite(action.value) || action.value < 0) return state;
  habit = planAt(habit, action.date);
  const status = action.check === 'F' ? 'full' : action.check === 'M' ? 'minimum' : 'attempt';
  const planned = isScheduled(habit, action.date, state.pausedUntil, state.transfers);
  const reward = planned ? entryReward(action.check) : { xp: 0, coins: 0 };
  const habitEntries = state.entries[habit.id] ?? {};
  const habitRevisions = state.entryRevisions[habit.id] ?? {};
  const prev = habitEntries[action.date];
  const prefix = `${habit.id}:`;
  let rootDate = action.date;
  const visited = new Set<string>();
  const findSource = (target: string) => Object.entries(state.transfers).find(([key, to]) => to === target && key.startsWith(prefix))?.[0]?.slice(prefix.length);
  for (let source = findSource(rootDate); source && !visited.has(source); source = findSource(rootDate)) {
    visited.add(source);
    rootDate = source;
  }
  const sourceDate = rootDate === action.date ? undefined : rootDate;
  const energyAlreadyGranted = prev?.done || (habitRevisions[action.date] ?? []).some(e => e.done && e.planned !== false);
  const entry: DayEntry = {
    date: action.date,
    habitId: habit.id,
    obligationId: prev?.obligationId ?? `${habit.id}:${sourceDate ?? action.date}`,
    planVersion: habit.version,
    value: action.value,
    status,
    check: action.check,
    done: action.check === 'F' || action.check === 'M',
    full: action.check === 'F',
    xpAwarded: reward.xp,
    coinsAwarded: reward.coins,
    occurredAt: action.occurredAt,
    recordedAt: nowIso(),
    note: action.note,
    linkedFrom: sourceDate,
    planned,
    updatedAt: nowIso(),
  };
  const entries = { ...state.entries, [habit.id]: { ...habitEntries, [action.date]: entry } };
  return {
    ...state,
    entries,
    entryRevisions: prev ? { ...state.entryRevisions, [habit.id]: { ...habitRevisions, [action.date]: [...(habitRevisions[action.date] ?? []), prev] } } : state.entryRevisions,
    xp: Math.max(0, state.xp - (prev?.xpAwarded ?? 0) + reward.xp),
    coins: Math.max(0, state.coins - (prev?.coinsAwarded ?? 0) + reward.coins),
    streak: computeStreak(habit, entries[habit.id], todayStr(), state.pausedUntil, state.transfers, state.streakFreezes),
    streakFreezes: (() => { const next = computeStreak(habit, entries[habit.id], todayStr(), state.pausedUntil, state.transfers, state.streakFreezes); return Math.min(3, state.streakFreezes + (entry.done && next > state.streak && next % 7 === 0 ? 1 : 0)); })(),
    maxStageEver: Math.max(state.maxStageEver, stageFromPlan(habit, entries, todayStr(), state.pausedUntil, state.transfers)),
    energy: Math.min(3, state.energy + (planned && entry.done && !energyAlreadyGranted && state.energy < 3 ? 1 : 0)),
    characterState: entry.done ? 'celebrate' : 'wait',
    lastResultMessage: resultMessage(habit, entries, action.date, entry),
  };
}

function snapshot(habit: Habit, effectiveFrom: string): PlanSnapshot {
  const { version, targetMin, targetGoal, days, unit, unitKind, noQuantity, reminderTime, reminderOn, anchorEvent, timezone, minimumText, goalText } = habit;
  return { version, targetMin, targetGoal, days: [...days], unit, unitKind, noQuantity, reminderTime, reminderOn, anchorEvent, timezone, minimumText, goalText, effectiveFrom };
}

function resolveHabit(state: AppState, habitId?: string): Habit | undefined {
  if (!habitId) return primaryHabit(state);
  return state.habits.find(h => h.id === habitId);
}

export function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'COMPLETE_ONBOARDING': {
      const { habit: rawHabit, ...payload } = action.payload;
      const habit = { ...rawHabit, planHistory: [snapshot(rawHabit, rawHabit.startDate)], pauseRanges: [], archived: false };
      return { ...state, onboarded: true, onboarding: payload, habits: [habit], activeHabitId: habit.id, characterState: action.payload.heroEnabled ? 'wait' : 'sleep', lastResultMessage: null };
    }
    case 'ADD_HABIT': {
      const raw = action.habit;
      if (!raw || typeof raw.id !== 'string' || !raw.id || !/^[A-Za-z0-9_-]{1,100}$/.test(raw.id) || state.habits.some(h => h.id === raw.id) || state.habits.length >= 20) return state;
      if (!raw.name.trim() || raw.name.trim().length > 160 || !raw.days.length || raw.days.some(d => !Number.isInteger(d) || d < 0 || d > 6) || !Number.isFinite(raw.targetMin) || !Number.isFinite(raw.targetGoal) || raw.targetMin <= 0 || raw.targetGoal < raw.targetMin || !validLocalDate(raw.startDate) || raw.startDate > todayStr()) return state;
      const habit = { ...raw, planHistory: [snapshot(raw, raw.startDate)], pauseRanges: Array.isArray(raw.pauseRanges) ? raw.pauseRanges : [], archived: false };
      return { ...state, habits: [...state.habits, habit], activeHabitId: habit.id, lastResultMessage: 'Новая привычка добавлена в план.' };
    }
    case 'ARCHIVE_HABIT': {
      const habit = state.habits.find(h => h.id === action.habitId);
      if (!habit) return state;
      const archived = action.archived !== false;
      const habits = state.habits.map(h => h.id === habit.id ? { ...h, archived } : h);
      const activeHabitId = archived && state.activeHabitId === habit.id ? habits.find(h => !h.archived)?.id ?? null : state.activeHabitId;
      return { ...state, habits, activeHabitId, lastResultMessage: archived ? 'Привычка перенесена в архив. Её история сохранена.' : 'Привычка восстановлена из архива.' };
    }
    case 'SELECT_HABIT': {
      if (!state.habits.some(h => h.id === action.habitId)) return state;
      return { ...state, activeHabitId: action.habitId };
    }
    case 'LOG_ENTRY': {
      const habit = resolveHabit(state, action.habitId);
      if (!habit || habit.archived) return state;
      const plan = planAt(habit, action.date);
      return upsertEntry(state, habit, { date: action.date, value: Math.max(0, action.value), check: action.value === 0 ? 'S' : checkForStatus(statusForValue(plan, action.value)), note: action.note });
    }
    case 'LOG_CHECK': {
      const habit = resolveHabit(state, action.habitId);
      if (!habit || habit.archived) return state;
      const plan = planAt(habit, action.date);
      const value = action.check === 'S' ? 0 : Math.max(0, action.value ?? (action.check === 'F' ? plan.targetGoal : action.check === 'M' ? plan.targetMin : 0));
      const check = plan.noQuantity ? action.check : value === 0 ? 'S' : checkForStatus(statusForValue(plan, value));
      return upsertEntry(state, habit, { date: action.date, value, check, note: action.note, occurredAt: action.occurredAt });
    }
    case 'CLEAR_ENTRY': {
      const habit = resolveHabit(state, action.habitId);
      if (!habit) return state;
      const habitEntries = state.entries[habit.id] ?? {};
      const habitRevisions = state.entryRevisions[habit.id] ?? {};
      const prev = habitEntries[action.date];
      if (!prev) return state;
      const { [action.date]: _, ...rest } = habitEntries;
      const entries = { ...state.entries, [habit.id]: rest };
      return {
        ...state,
        entries,
        entryRevisions: { ...state.entryRevisions, [habit.id]: { ...habitRevisions, [action.date]: [...(habitRevisions[action.date] ?? []), prev] } },
        xp: Math.max(0, state.xp - (prev.xpAwarded ?? 0)),
        coins: Math.max(0, state.coins - (prev.coinsAwarded ?? 0)),
        streak: computeStreak(habit, rest, todayStr(), state.pausedUntil, state.transfers, state.streakFreezes),
        lastResultMessage: 'Отметка исправлена. Статистика пересчитана.',
      };
    }
    case 'TRANSFER': {
      const habit = resolveHabit(state, action.habitId);
      if (!habit || habit.archived) return state;
      const habitEntries = state.entries[habit.id] ?? {};
      const fromKey = `${habit.id}:${action.from}`;
      const hToday = habitToday(habit);
      // Поздний перенос: источник может быть прошедшим днём без отметки.
      // На одну дату допускается несколько обязательств одной привычки.
      if (habitEntries[action.from] || !validLocalDate(action.from) || !validLocalDate(action.to) || action.to < hToday || habitEntries[action.to] || !isScheduled(habit, action.from, state.pausedUntil, state.transfers) || action.to <= action.from) return state;
      const entries = { ...state.entries, [habit.id]: { ...habitEntries } };
      if (entries[habit.id][action.from]) {
        entries[habit.id][action.from] = { ...entries[habit.id][action.from], transferredTo: action.to, updatedAt: nowIso() };
      }
      return { ...state, entries, transfers: { ...state.transfers, [fromKey]: action.to }, lastResultMessage: `Действие перенесено на ${action.to}. Это то же обязательство, а не пропуск.` };
    }
    case 'SAVE_REFLECTION': {
      const current = state.reflections[action.date] ?? { date: action.date, updatedAt: nowIso() };
      return { ...state, reflections: { ...state.reflections, [action.date]: { ...current, ...action.patch, updatedAt: nowIso() } } };
    }
    case 'RECORD_BARRIER': {
      const current = state.reflections[action.date] ?? { date: action.date, updatedAt: nowIso() };
      return { ...state, reflections: { ...state.reflections, [action.date]: { ...current, barrier: action.barrier, updatedAt: nowIso() } } };
    }
    case 'UPDATE_HABIT': {
      const current = resolveHabit(state, action.habitId);
      if (!current) return state;
      const habit = { ...current, ...action.patch, id: current.id, version: current.version + 1 };
      if (!habit.name.trim() || habit.name.trim().length > 160 || !habit.days.length || habit.days.some(d => !Number.isInteger(d) || d < 0 || d > 6) || !Number.isFinite(habit.targetMin) || !Number.isFinite(habit.targetGoal) || habit.targetMin <= 0 || habit.targetGoal < habit.targetMin) return state;
      habit.planHistory = [...(current.planHistory ?? [snapshot(current, current.startDate)]), snapshot(habit, addDays(todayStr(), 1))];
      return { ...state, habits: state.habits.map(h => h.id === current.id ? habit : h), lastResultMessage: 'Новый план действует с завтрашнего дня. История и сегодняшний план сохранены.' };
    }
    case 'SET_SETTING':
      return { ...state, settings: { ...state.settings, [action.key]: action.value } };
    case 'SET_STATE':
      return { ...state, characterState: action.state };
    case 'CONSUME_ENERGY':
      return { ...state, energy: Math.max(0, state.energy - action.amount) };
    case 'ADD_XP':
      return { ...state, xp: Math.max(0, state.xp + action.amount) };
    case 'ADD_COINS':
      return { ...state, coins: Math.max(0, state.coins + action.amount) };
    case 'SET_PRO':
      return { ...state, pro: action.pro };
    case 'READ_LETTER':
      return { ...state, founderLetterRead: true };
    case 'EVENING_OUTING': {
      const today = todayStr();
      if (new Date().getHours() < 18 || state.lastOutingDate === today || state.energy < 1) return state;
      const pending = activeHabits(state).some(h => { const d = habitToday(h); return isScheduled(h, d, state.pausedUntil, state.transfers) && !habitEntryMap(state, h.id)[d]?.done; });
      if (pending) return state;
      return { ...state, energy: state.energy - 1, xp: state.xp + 10, coins: state.coins + 2, lastOutingDate: today, lastResultMessage: 'Вечерняя вылазка завершена. +10 XP, +2 монеты.' };
    }
    case 'PAUSE': {
      if (action.until && (!validLocalDate(action.until) || action.until < todayStr())) return state;
      const today = todayStr();
      if (!action.habitId) {
        if (!state.habits.length) return state;
        if (!action.until) {
          const old = state.pausedUntil;
          const closed = old && old.from <= addDays(today, -1) ? { ...old, to: addDays(today, -1) } : null;
          return { ...state, pausedUntil: closed };
        }
        const from = allEntries(state).some(e => e.date === today) ? addDays(today, 1) : today;
        return { ...state, pausedUntil: from <= action.until ? { from, to: action.until } : null };
      }
      const habit = state.habits.find(h => h.id === action.habitId);
      if (!habit) return state;
      const hToday = habitToday(habit);
      const pauseRanges = (habit.pauseRanges ?? []).map(p => p.from <= hToday && p.to >= hToday ? { ...p, to: addDays(hToday, -1) } : p).filter(p => p.to >= p.from);
      if (action.until) { const from = entryFor(state, habit.id, hToday) ? addDays(hToday, 1) : hToday; if (from <= action.until) pauseRanges.push({ from, to: action.until }); }
      return { ...state, habits: state.habits.map(h => h.id === habit.id ? { ...habit, pauseRanges } : h) };
    }
    case 'PAUSE_RANGE': {
      if (!validLocalDate(action.from) || !validLocalDate(action.to) || action.to < action.from) return state;
      const targets = action.habitId ? state.habits.filter(h => h.id === action.habitId) : activeHabits(state);
      if (!targets.length) return state;
      const targetIds = new Set(targets.map(h => h.id));
      const habits = state.habits.map(h => {
        if (!targetIds.has(h.id)) return h;
        const nextRanges = [...(h.pauseRanges ?? []), { from: action.from, to: action.to }];
        return { ...h, pauseRanges: nextRanges };
      });
      return { ...state, habits, lastResultMessage: `Пауза на даты ${action.from} — ${action.to} добавлена. История сохранена.` };
    }
    case 'SAVE_WISH': {
      if (validateWish(action.wish)) return state;
      const wish: Wish = { ...action.wish, title: action.wish.title.trim(), updatedAt: nowIso() };
      return { ...state, wishes: [...state.wishes.filter(w => w.id !== wish.id), wish] };
    }
    case 'DELETE_WISH': {
      if (!state.wishes.some(w => w.id === action.id)) return state;
      return { ...state, wishes: state.wishes.filter(w => w.id !== action.id) };
    }
    case 'SAVE_GOAL': {
      if (validateGoal(action.goal)) return state;
      const goal: Goal = { ...action.goal, title: action.goal.title.trim(), updatedAt: nowIso() };
      return { ...state, goals: [...state.goals.filter(g => g.id !== goal.id), goal] };
    }
    case 'DELETE_GOAL': {
      if (!state.goals.some(g => g.id === action.id)) return state;
      return { ...state, goals: state.goals.filter(g => g.id !== action.id) };
    }
    case 'TOGGLE_GOAL_STEP': {
      const target = state.goals.find(g => g.id === action.goalId);
      if (!target) return state;
      const key = action.kind === 'milestone' ? 'milestones' : 'oneOffActions';
      if (!target[key].some(s => s.id === action.stepId)) return state;
      const updated: Goal = {
        ...target,
        [key]: target[key].map(s => s.id === action.stepId ? { ...s, done: !s.done } : s),
        updatedAt: nowIso(),
      };
      return { ...state, goals: state.goals.map(g => g.id === target.id ? updated : g) };
    }
    case 'UPDATE_GOAL_ACTUAL': {
      const target = state.goals.find(g => g.id === action.goalId);
      if (!target?.criterion || !Number.isFinite(action.actual)) return state;
      const updated: Goal = {
        ...target,
        criterion: { ...target.criterion, actual: action.actual },
        updatedAt: nowIso(),
      };
      return { ...state, goals: state.goals.map(g => g.id === target.id ? updated : g) };
    }
    case 'SAVE_LIFE_EVENT': {
      if (validateLifeEvent(action.event)) return state;
      const event: LifeEvent = { ...action.event, title: action.event.title.trim(), updatedAt: nowIso() };
      return { ...state, lifeEvents: [...state.lifeEvents.filter(e => e.id !== event.id), event] };
    }
    case 'DELETE_LIFE_EVENT': {
      if (!state.lifeEvents.some(e => e.id === action.id)) return state;
      return { ...state, lifeEvents: state.lifeEvents.filter(e => e.id !== action.id) };
    }
    case 'SAVE_INSTRUCTION': {
      if (validateInstruction(action.instruction)) return state;
      const instruction: PersonalInstruction = { ...action.instruction, text: action.instruction.text.trim(), updatedAt: nowIso() };
      return { ...state, instructions: [...state.instructions.filter(i => i.id !== instruction.id), instruction] };
    }
    case 'DELETE_INSTRUCTION': {
      if (!state.instructions.some(i => i.id === action.id)) return state;
      return { ...state, instructions: state.instructions.filter(i => i.id !== action.id) };
    }
    case 'SAVE_CIRCLE': {
      const err = validateCircle(action.circle);
      if (err) return { ...state, lastResultMessage: err };
      const circle: Circle = {
        ...action.circle,
        name: action.circle.name.trim(),
        goalTitle: action.circle.goalTitle.trim(),
        members: action.circle.members.map(m => m.trim()).filter(Boolean).slice(0, MAX_CIRCLE_MEMBERS),
        updatedAt: nowIso(),
      };
      return { ...state, circles: [...state.circles.filter(c => c.id !== circle.id), circle] };
    }
    case 'DELETE_CIRCLE': {
      if (!state.circles.some(c => c.id === action.id)) return state;
      return { ...state, circles: state.circles.filter(c => c.id !== action.id) };
    }
    case 'SAVE_CIRCLE_CONTRIBUTION': {
      const circle = state.circles.find(c => c.id === action.circleId);
      if (!circle) return state;
      const c = action.contribution;
      if (!c.member.trim() || !circle.members.includes(c.member) || !Number.isFinite(c.amount) || c.amount <= 0 || !validLocalDate(c.date)) return state;
      const contribution: CircleContribution = { ...c, member: c.member.trim(), createdAt: c.createdAt || nowIso() };
      const updated: Circle = { ...circle, contributions: [...circle.contributions.filter(x => x.id !== contribution.id), contribution], updatedAt: nowIso() };
      return { ...state, circles: state.circles.map(x => x.id === updated.id ? updated : x) };
    }
    case 'DELETE_CIRCLE_CONTRIBUTION': {
      const circle = state.circles.find(c => c.id === action.circleId);
      if (!circle || !circle.contributions.some(x => x.id === action.contributionId)) return state;
      const updated: Circle = { ...circle, contributions: circle.contributions.filter(x => x.id !== action.contributionId), updatedAt: nowIso() };
      return { ...state, circles: state.circles.map(x => x.id === updated.id ? updated : x) };
    }
    case 'FINANCE':
      return { ...state, finance: reduceFinance(state.finance, action.command) };
    case 'DISMISS_HELP':
      return { ...state, dismissedHelpAt: todayStr() };
    case 'RESET':
      return defaultState();
    default:
      return state;
  }
}

interface StoreCtx {
  state: AppState;
  dispatch: React.Dispatch<Action>;
  today: string;
  habit?: Habit;
  todayEntry?: DayEntry;
  todayObligations: { habit: Habit; entry?: DayEntry; date: string }[];
  stage: number;
  dayNumber: number;
  isPaused: boolean;
  habitActiveToday: boolean;
  weekStats: ReturnType<typeof planStats>;
  misses: number;
  cloud: CloudStatus;
  cloudBridge: React.RefObject<CloudBridge | null>;
}

const Ctx = createContext<StoreCtx | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, rawDispatch] = useReducer((current: AppState, action: Action | { type: 'SERVER_STATE'; state: AppState }) => action.type === 'SERVER_STATE' ? migrateState(action.state) : reducer(current, action), undefined, initialState);
  const [storageError, setStorageError] = useState(false);
  const [cloud, setCloud] = useState<CloudStatus>(localCloudStatus);
  const stateRef = useRef(state);
  stateRef.current = state;
  const cloudBridge = useRef<CloudBridge | null>(null);
  const dispatch = useCallback((action: Action) => {
    if (cloudBridge.current && !cloudBridge.current.enqueue(action)) return;
    rawDispatch(action);
  }, []);
  useEffect(() => {
    const bridge = new CloudBridge({ getState: () => stateRef.current, replace: next => rawDispatch({ type: 'SERVER_STATE', state: next }), reduce: reducer, notify: setCloud });
    cloudBridge.current = bridge;
    bridge.start();
    return () => { bridge.close(); if (cloudBridge.current === bridge) cloudBridge.current = null; };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, [state]);

  const today = todayStr();
  const habit = primaryHabit(state);
  const habitEntries = habit ? habitEntryMap(state, habit.id) : {};
  const todayEntry = habit ? habitEntries[today] : undefined;
  const todayObligations = activeHabits(state).map(h => { const date = habitToday(h); return { habit: h, date, entry: habitEntryMap(state, h.id)[date] }; }).filter(o => isScheduled(o.habit, o.date, state.pausedUntil, state.transfers));
  const stage = habit ? Math.max(stageFromPlan(habit, state.entries, today, state.pausedUntil, state.transfers), state.maxStageEver) : 1;
  const dayNumber = habit ? cycleDay(habit, today) : 1;
  const habitPaused = habit?.pauseRanges?.some(p => p.from <= today && p.to >= today) ?? false;
  const isPaused = (state.pausedUntil ? state.pausedUntil.from <= today && today <= state.pausedUntil.to : false) || habitPaused;
  const habitActiveToday = habit ? isScheduled(habit, today, state.pausedUntil, state.transfers) : true;
  const bounds = currentWeekBounds();
  const weekStats = habit ? planStats(habit, habitEntries, bounds.from, bounds.to, state.pausedUntil, state.transfers) : { planned: 0, elapsedPlanned: 0, done: 0, min: 0, full: 0, attempts: 0, skipped: 0, unknown: 0, n: 0, percent: 0 };
  const misses = habit ? missedScheduledCount(habit, habitEntries, state.pausedUntil, state.transfers) : 0;

  const value = useMemo<StoreCtx>(() => ({ state, dispatch, today, habit, todayEntry, todayObligations, stage, dayNumber, isPaused, habitActiveToday, weekStats, misses, cloud, cloudBridge }), [state, dispatch, today, habit, todayEntry, todayObligations, stage, dayNumber, isPaused, habitActiveToday, weekStats, misses, cloud]);
  return <Ctx.Provider value={value}>{storageError && <div role="alert" className="mx-auto max-w-[480px] bg-red-50 p-4 text-red-900"><p>Не удалось сохранить изменения на устройстве. Не закрывай приложение: сначала экспортируй данные.</p><button className="mt-2 min-h-11 rounded-xl border border-red-800 px-3 py-2 font-semibold" onClick={() => downloadJson('mewego-recovery.json', { formatVersion: 3, state })}>Экспортировать для сохранения</button></div>}{children}</Ctx.Provider>;
}

export function useStore(): StoreCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useStore outside provider');
  return ctx;
}
