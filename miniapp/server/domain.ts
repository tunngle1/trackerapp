import { createHash } from 'node:crypto';
import { defaultState, migrateState, reducer, isScheduled, statusForValue, checkForStatus, todayStr, primaryHabit, type Action } from '../src/store';
import { validLocalDate, planAt } from '../src/schedule';
import { validZone } from '../src/onboarding';
import { validateFinance } from '../src/finance';
import { validateGoal, validateInstruction, validateLifeEvent, validateWish, type Goal, type LifeEvent, type PersonalInstruction, type Wish } from '../src/goals';
import type { AppState, Habit } from '../src/types';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export const fail = (message: string): never => { throw new ApiError(422, 'INVALID_DATA', message); };
export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail('Ожидался объект.');
  return value as Record<string, unknown>;
}
export function text(value: unknown, max: number, allowEmpty = true): string {
  if (typeof value !== 'string' || value.length > max || (!allowEmpty && !value.trim())) return fail('Проверь длину и формат текстового поля.');
  return value;
}
export function uuid(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) return fail('Нужен корректный идентификатор операции.');
  return value;
}
export function validDate(value: unknown): string {
  if (typeof value !== 'string' || !validLocalDate(value) || value < '1900-01-01' || value > '2200-12-31') return fail('Некорректная локальная дата.');
  return value;
}
export function stableJson(value: unknown): string {
  return JSON.stringify(value, (_, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
}
export function checksum(value: unknown): string { return createHash('sha256').update(stableJson(value)).digest('hex'); }
function finite(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) return fail('Некорректное числовое значение.');
  return value;
}
function bool(value: unknown) { if (typeof value !== 'boolean') fail('Ожидалось логическое значение.'); }
function optionalText(value: unknown, max: number) { if (value !== undefined) text(value, max); }
function shape(value: unknown, strings: string[], numbers: string[]) {
  const r = record(value);
  for (const key of strings) text(r[key], key === 'note' ? 4000 : 200);
  for (const key of numbers) finite(r[key]);
  return r;
}
export function validateHabit(input: unknown): Habit {
  const h = record(input);
  text(h.id, 100, false); text(h.name, 160, false);
  if (!['Дело', 'Тело', 'Жизнь'].includes(String(h.sphere))) fail('Выбери направление.');
  finite(h.targetMin, Number.MIN_VALUE, 1e12); finite(h.targetGoal, Number(h.targetMin), 1e12);
  text(h.unit, 40, false);
  if (!['minutes', 'hours', 'pages', 'km', 'reps', 'times', 'custom', 'none'].includes(String(h.unitKind))) fail('Некорректная единица.');
  bool(h.noQuantity); bool(h.reminderOn);
  if (!Array.isArray(h.days) || !h.days.length || h.days.length > 7 || h.days.some(d => !Number.isInteger(d) || d < 0 || d > 6)) fail('Выбери дни недели.');
  validDate(h.startDate); text(h.anchorEvent, 300);
  if (h.reminderTime !== null && (typeof h.reminderTime !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(h.reminderTime))) fail('Некорректное время напоминания.');
  if (h.timezone !== undefined && (typeof h.timezone !== 'string' || !validZone(h.timezone))) fail('Некорректный часовой пояс.');
  optionalText(h.minimumText, 500); optionalText(h.goalText, 500);
  return h as unknown as Habit;
}
function financeWire(value: unknown, state: AppState) {
  const c = record(value);
  switch (c.type) {
    case 'enable': bool(c.enabled); break;
    case 'timezone': text(c.timezone, 100, false); break;
    case 'transaction': {
      const t = shape(c.transaction, ['id', 'kind', 'currency', 'date', 'categoryId', 'note', 'goalId', 'destinationGoalId', 'originalId', 'updatedAt'], ['amount', 'revision']);
      if (t.deleted !== undefined) bool(t.deleted);
      break;
    }
    case 'goal': { const g = shape(c.goal, ['id', 'name', 'currency'], ['target', 'initial']); bool(g.archived); break; }
    case 'category': { const cat = shape(c.category, ['id', 'name'], []); bool(cat.archived); break; }
    case 'plan': {
      const p = shape(c.plan, ['month', 'currency', 'updatedAt'], ['revision']);
      if (p.income !== null) finite(p.income); if (p.expense !== null) finite(p.expense);
      for (const n of Object.values(record(p.limits))) finite(n);
      for (const n of Object.values(record(p.goalTargets))) finite(n);
      break;
    }
    case 'commitment': {
      const p = shape(c.commitment, ['id', 'name', 'currency', 'dueDate', 'state'], ['amount', 'revision']);
      if (!['planned', 'cancelled', 'transferred', 'unknown'].includes(String(p.state))) fail('Некорректный статус платежа.');
      break;
    }
    case 'allocate': shape(c.allocation, ['id', 'transactionId', 'commitmentId'], ['amount']); break;
    case 'removeAllocation': text(c.id, 100, false); break;
    case 'purchase': {
      const p = shape(c.purchase, ['id', 'name', 'currency', 'status', 'goalId', 'note', 'updatedAt'], []);
      if (p.amount !== null) finite(p.amount);
      break;
    }
    case 'deletePurchase': text(c.id, 100, false); break;
    case 'reflection': text(c.month, 7, false); text(c.text, 4000); break;
    default: fail('Неизвестная финансовая операция.');
  }
  const error = validateFinance(state.finance, c as never);
  if (error) fail(error);
}
export function applyAction(state: AppState, input: unknown): AppState {
  const a = record(input);
  switch (a.type) {
    case 'COMPLETE_ONBOARDING': {
      if (state.onboarded) fail('Профиль уже создан.');
      const ob = record(a.payload); validateHabit(ob.habit);
      text(ob.heroName, 60); text(ob.trackName, 160); bool(ob.heroEnabled);
      for (const key of ['referralCode', 'source', 'codeWord']) text(ob[key], 200);
      if (ob.character !== 'cat' && ob.character !== 'robot') fail('Некорректный герой.');
      break;
    }
    case 'ADD_HABIT': validateHabit(a.habit); break;
    case 'ARCHIVE_HABIT': text(a.habitId, 100, false); if (a.archived !== undefined) bool(a.archived); break;
    case 'SELECT_HABIT': text(a.habitId, 100, false); break;
    case 'LOG_ENTRY': case 'LOG_CHECK':
      if (a.habitId !== undefined) text(a.habitId, 100, false);
      validDate(a.date); if (a.value !== undefined) finite(a.value, 0, 1e12);
      if (a.type === 'LOG_ENTRY' && a.value === undefined) fail('Нужен фактический объём.');
      if (a.type === 'LOG_CHECK' && !['F', 'M', 'P', 'S'].includes(String(a.check))) fail('Неизвестный статус отметки.');
      optionalText(a.note, 4000);
      if (a.occurredAt !== undefined && (typeof a.occurredAt !== 'string' || !Number.isFinite(Date.parse(a.occurredAt)) || Date.parse(a.occurredAt) > Date.now())) fail('Некорректное фактическое время.');
      break;
    case 'CLEAR_ENTRY': if (a.habitId !== undefined) text(a.habitId, 100, false); validDate(a.date); break;
    case 'TRANSFER': if (a.habitId !== undefined) text(a.habitId, 100, false); validDate(a.from); validDate(a.to); break;
    case 'SAVE_REFLECTION': {
      validDate(a.date); const p = record(a.patch);
      if (Object.keys(p).some(k => !['gratitude', 'contribution', 'note', 'barrier'].includes(k))) fail('Неизвестное поле заметки.');
      for (const k of ['gratitude', 'contribution', 'note']) optionalText(p[k], 4000);
      if (p.barrier !== undefined && !['time', 'forget', 'start', 'conflict', 'energy', 'other'].includes(String(p.barrier))) fail('Неизвестное препятствие.');
      break;
    }
    case 'RECORD_BARRIER':
      validDate(a.date); if (!['time', 'forget', 'start', 'conflict', 'energy', 'other'].includes(String(a.barrier))) fail('Неизвестное препятствие.'); break;
    case 'UPDATE_HABIT': {
      const habit = typeof a.habitId === 'string' ? state.habits.find(h => h.id === a.habitId) : primaryHabit(state);
      if (!habit) fail('Привычка не найдена.');
      const patch = record(a.patch);
      const allowed = ['name', 'sphere', 'targetMin', 'targetGoal', 'unit', 'unitKind', 'noQuantity', 'days', 'reminderOn', 'reminderTime', 'anchorEvent', 'timezone', 'minimumText', 'goalText'];
      if (Object.keys(patch).some(key => !allowed.includes(key))) fail('Это поле плана нельзя изменять напрямую.');
      validateHabit({ ...habit, ...patch }); break;
    }
    case 'SET_SETTING':
      if (!['characterReplies', 'animations', 'telegramMessages', 'reflections', 'analytics'].includes(String(a.key))) fail('Неизвестная настройка.');
      bool(a.value); break;
    case 'PAUSE': if (a.habitId !== undefined) text(a.habitId, 100, false); if (a.until !== null) validDate(a.until); break;
    case 'PAUSE_RANGE': if (a.habitId !== undefined) text(a.habitId, 100, false); validDate(a.from); validDate(a.to); break;
    case 'SAVE_WISH': {
      const err = validateWish(record(a.wish) as unknown as Wish);
      if (err) fail(err);
      break;
    }
    case 'DELETE_WISH': text(a.id, 100, false); break;
    case 'SAVE_GOAL': {
      const err = validateGoal(record(a.goal) as unknown as Goal);
      if (err) fail(err);
      break;
    }
    case 'DELETE_GOAL': text(a.id, 100, false); break;
    case 'TOGGLE_GOAL_STEP':
      text(a.goalId, 100, false); text(a.stepId, 100, false);
      if (a.kind !== 'milestone' && a.kind !== 'action') fail('Некорректный тип шага.');
      break;
    case 'UPDATE_GOAL_ACTUAL':
      text(a.goalId, 100, false);
      if (typeof a.actual !== 'number' || !Number.isFinite(a.actual)) fail('Нужно числовое значение факта.');
      break;
    case 'SAVE_LIFE_EVENT': {
      const err = validateLifeEvent(record(a.event) as unknown as LifeEvent);
      if (err) fail(err);
      break;
    }
    case 'DELETE_LIFE_EVENT': text(a.id, 100, false); break;
    case 'SAVE_INSTRUCTION': {
      const err = validateInstruction(record(a.instruction) as unknown as PersonalInstruction);
      if (err) fail(err);
      break;
    }
    case 'DELETE_INSTRUCTION': text(a.id, 100, false); break;
    case 'FINANCE': financeWire(a.command, state); break;
    case 'READ_LETTER': case 'DISMISS_HELP': case 'RESET': case 'EVENING_OUTING': break;
    default: fail('Операция не разрешена сервером.');
  }
  const next = reducer(state, a as Action);
  if (next === state) fail('Операция недоступна для текущего плана. Обнови данные и проверь дату.');
  return next;
}
export function creditedDates(state: AppState): Set<string> {
  const keys = new Set<string>();
  for (const [habitId, map] of Object.entries(state.entries)) for (const e of Object.values(map)) if (e.done && e.planned !== false) keys.add(`${habitId}:${e.date}`);
  return keys;
}
export function importState(input: unknown): AppState {
  const raw = record(input);
  if (typeof raw.onboarded !== 'boolean') fail('Неизвестный формат локальной истории.');
  let state: AppState;
  try { state = migrateState(raw as Partial<AppState>); } catch { return fail('Локальная история повреждена. Сначала сохрани её экспорт.'); }
  const base = defaultState();
  state = Object.fromEntries(Object.keys(base).map(key => [key, state[key as keyof AppState]])) as unknown as AppState;
  if (state.onboarded && !state.onboarding) fail('В истории нет плана привычки.');
  if (state.onboarded && !state.habits.length) fail('В истории нет привычки.');
  for (const habit of state.habits) validateHabit(habit);
  const entryCount = Object.values(state.entries).reduce((n, map) => n + Object.keys(map).length, 0);
  if (entryCount > 20000 || state.finance.transactions.length > 20000) fail('Для этой истории нужен пакетный импорт.');
  for (const [habitId, map] of Object.entries(state.entries)) {
    const habit = state.habits.find(h => h.id === habitId);
    if (!habit) { if (Object.keys(map).length) return fail('В истории есть отметки неизвестной привычки.'); continue; }
    for (const [date, entry] of Object.entries(map)) {
      validDate(date); if (date > todayStr() || entry.habitId !== habit.id) fail('В истории есть недопустимая дата или неизвестная привычка.');
      finite(entry.value, 0, 1e12); optionalText(entry.note, 4000);
      const plan = planAt(habit, date);
      entry.check = plan.noQuantity ? entry.check : entry.value === 0 ? 'S' : checkForStatus(statusForValue(plan, entry.value));
      entry.done = entry.check === 'F' || entry.check === 'M'; entry.full = entry.check === 'F';
      entry.planned = isScheduled(habit, date, state.pausedUntil, state.transfers);
      entry.xpAwarded = entry.done && entry.planned ? 10 : 0;
      entry.coinsAwarded = entry.done && entry.planned ? 1 : 0;
    }
  }
  try {
    for (const g of state.finance.goals) financeWire({ type: 'goal', goal: g }, state);
    for (const c of state.finance.categories) financeWire({ type: 'category', category: c }, state);
    for (const t of state.finance.transactions) financeWire({ type: 'transaction', transaction: { ...t, revision: t.revision + 1 } }, state);
    for (const p of Object.values(state.finance.plans)) financeWire({ type: 'plan', plan: { ...p, revision: p.revision + 1 } }, state);
    for (const c of state.finance.commitments) financeWire({ type: 'commitment', commitment: { ...c, revision: c.revision + 1 } }, state);
    for (const p of state.finance.purchases ?? []) financeWire({ type: 'purchase', purchase: p }, state);
    for (const w of state.wishes ?? []) { const err = validateWish(w); if (err) fail(err); }
    for (const g of state.goals ?? []) { const err = validateGoal(g); if (err) fail(err); }
    for (const e of state.lifeEvents ?? []) { const err = validateLifeEvent(e); if (err) fail(err); }
    for (const i of state.instructions ?? []) { const err = validateInstruction(i); if (err) fail(err); }
  } catch { return fail('Проверь финансовые записи перед импортом. Локальные данные не изменены.'); }
  const days = creditedDates(state).size;
  return { ...state, xp: days * 10, coins: days, pro: true, lastResultMessage: null };
}
export { defaultState };
