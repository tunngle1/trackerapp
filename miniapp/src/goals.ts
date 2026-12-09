import { validLocalDate } from './schedule.ts';
import type { Sphere } from './types';

export type WishStatus = 'saved' | 'in_progress' | 'paused' | 'achieved' | 'irrelevant';

export const WISH_STATUS_LABELS: Record<WishStatus, string> = {
  saved: 'Сохранено',
  in_progress: 'В процессе',
  paused: 'Пауза',
  achieved: 'Осуществлено',
  irrelevant: 'Неактуально',
};

export interface Wish {
  id: string;
  title: string;
  description?: string;
  cost?: string;
  targetDate?: string;
  status: WishStatus;
  createdAt: string;
  updatedAt: string;
}

export type GoalHorizon = 'week' | 'month' | 'quarter' | 'year';

export const GOAL_HORIZON_LABELS: Record<GoalHorizon, string> = {
  week: 'Неделя',
  month: 'Месяц',
  quarter: 'Квартал',
  year: 'Год',
};

export type GoalStatus = 'active' | 'paused' | 'achieved' | 'completed_without' | 'irrelevant';

export const GOAL_STATUS_LABELS: Record<GoalStatus, string> = {
  active: 'Активна',
  paused: 'Пауза',
  achieved: 'Достигнута',
  completed_without: 'Завершена без достижения',
  irrelevant: 'Неактуальна',
};

export interface GoalCriterion {
  unit: string;
  baseline: number;
  target: number;
  actual: number;
  version: number;
}

export interface GoalStep {
  id: string;
  title: string;
  done: boolean;
}

export interface Goal {
  id: string;
  title: string;
  sphere: Sphere;
  horizon: GoalHorizon;
  status: GoalStatus;
  targetDate?: string;
  linkedHabitIds: string[];
  criterion?: GoalCriterion;
  milestones: GoalStep[];
  oneOffActions: GoalStep[];
  createdAt: string;
  updatedAt: string;
}

export type LifeEventCategory =
  | 'trip'
  | 'vacation'
  | 'work_trip'
  | 'work'
  | 'family'
  | 'recovery'
  | 'moving'
  | 'personal'
  | 'custom';

export const LIFE_EVENT_LABELS: Record<LifeEventCategory, string> = {
  trip: 'Поездка',
  vacation: 'Отпуск',
  work_trip: 'Командировка',
  work: 'Работа',
  family: 'Семья',
  recovery: 'Восстановление',
  moving: 'Переезд',
  personal: 'Личное событие',
  custom: 'Своё название',
};

export interface LifeEvent {
  id: string;
  title: string;
  startDate: string;
  endDate?: string;
  category: LifeEventCategory;
  note?: string;
  planChoice?: 'keep' | 'paused' | 'later';
  createdAt: string;
  updatedAt: string;
}

export type InstructionStatus = 'hypothesis' | 'testing' | 'confirmed' | 'archived';

export const INSTRUCTION_STATUS_LABELS: Record<InstructionStatus, string> = {
  hypothesis: 'Гипотеза',
  testing: 'Проверяю',
  confirmed: 'Подтверждено',
  archived: 'Неактуально',
};

export interface PersonalInstruction {
  id: string;
  text: string;
  sourceFact?: string;
  status: InstructionStatus;
  reviewDate?: string;
  createdAt: string;
  updatedAt: string;
}

export function goalCriterionProgress(c?: GoalCriterion): { raw: number | null; clamped: number | null } {
  if (!c) return { raw: null, clamped: null };
  if (!Number.isFinite(c.baseline) || !Number.isFinite(c.target) || !Number.isFinite(c.actual)) {
    return { raw: null, clamped: null };
  }
  const span = c.target - c.baseline;
  if (span === 0) return { raw: null, clamped: null };
  const raw = (c.actual - c.baseline) / span;
  return { raw, clamped: Math.max(0, Math.min(1, raw)) };
}

export function eventsOnDate(events: LifeEvent[], date: string): LifeEvent[] {
  return events.filter(e => e.startDate <= date && date <= (e.endDate || e.startDate));
}

export function validateWish(w: Wish): string | null {
  if (!w || typeof w !== 'object') return 'Некорректные данные желания.';
  if (!w.id || typeof w.id !== 'string' || w.id.length > 100) return 'Некорректный идентификатор желания.';
  if (typeof w.title !== 'string' || !w.title.trim() || w.title.trim().length > 160) return 'Название желания: от 1 до 160 символов.';
  if (w.description !== undefined && (typeof w.description !== 'string' || w.description.length > 4000)) return 'Описание — до 4000 символов.';
  if (w.cost !== undefined && (typeof w.cost !== 'string' || w.cost.length > 120)) return 'Стоимость — до 120 символов.';
  if (w.targetDate !== undefined && w.targetDate !== '' && !validLocalDate(w.targetDate)) return 'Укажи действительную дату.';
  if (!(w.status in WISH_STATUS_LABELS)) return 'Неизвестный статус желания.';
  return null;
}

export function validateGoal(g: Goal): string | null {
  if (!g || typeof g !== 'object') return 'Некорректные данные цели.';
  if (!g.id || typeof g.id !== 'string' || g.id.length > 100) return 'Некорректный идентификатор цели.';
  if (typeof g.title !== 'string' || !g.title.trim() || g.title.trim().length > 160) return 'Название цели: от 1 до 160 символов.';
  if (!['Дело', 'Тело', 'Жизнь'].includes(g.sphere)) return 'Выбери направление цели.';
  if (!(g.horizon in GOAL_HORIZON_LABELS)) return 'Выбери горизонт цели.';
  if (!(g.status in GOAL_STATUS_LABELS)) return 'Неизвестный статус цели.';
  if (g.targetDate !== undefined && g.targetDate !== '' && !validLocalDate(g.targetDate)) return 'Укажи действительную дату цели.';
  if (!Array.isArray(g.linkedHabitIds) || g.linkedHabitIds.length > 30) return 'Некорректный список связанных привычек.';
  if (g.criterion) {
    const c = g.criterion;
    if (typeof c.unit !== 'string' || !c.unit.trim() || c.unit.trim().length > 40) return 'Укажи единицу измерения цели (1–40 символов).';
    if (!Number.isFinite(c.baseline) || !Number.isFinite(c.target) || !Number.isFinite(c.actual)) return 'Числовые показатели цели должны быть конечными числами.';
    if (!Number.isInteger(c.version) || c.version < 1) return 'Некорректная версия критерия.';
  }
  for (const list of [g.milestones, g.oneOffActions]) {
    if (!Array.isArray(list) || list.length > 50) return 'Некорректный список шагов цели.';
    for (const s of list) {
      if (!s.id || typeof s.id !== 'string' || s.id.length > 100 || typeof s.title !== 'string' || !s.title.trim() || s.title.trim().length > 160 || typeof s.done !== 'boolean') {
        return 'Каждый шаг цели должен иметь название (1–160 символов).';
      }
    }
  }
  return null;
}

export function validateLifeEvent(e: LifeEvent): string | null {
  if (!e || typeof e !== 'object') return 'Некорректные данные события.';
  if (!e.id || typeof e.id !== 'string' || e.id.length > 100) return 'Некорректный идентификатор события.';
  if (typeof e.title !== 'string' || !e.title.trim() || e.title.trim().length > 160) return 'Название события: от 1 до 160 символов.';
  if (!(e.category in LIFE_EVENT_LABELS)) return 'Выбери категорию события.';
  if (!validLocalDate(e.startDate)) return 'Укажи действительную дату начала.';
  if (e.endDate !== undefined && e.endDate !== '') {
    if (!validLocalDate(e.endDate)) return 'Укажи действительную дату окончания.';
    if (e.endDate < e.startDate) return 'Дата окончания не может быть раньше начала.';
  }
  if (e.note !== undefined && (typeof e.note !== 'string' || e.note.length > 4000)) return 'Заметка — до 4000 символов.';
  if (e.planChoice !== undefined && !['keep', 'paused', 'later'].includes(e.planChoice)) return 'Некорректный выбор по плану.';
  return null;
}

export function validateInstruction(i: PersonalInstruction): string | null {
  if (!i || typeof i !== 'object') return 'Некорректная запись инструкции.';
  if (!i.id || typeof i.id !== 'string' || i.id.length > 100) return 'Некорректный идентификатор записи.';
  if (typeof i.text !== 'string' || !i.text.trim() || i.text.trim().length > 4000) return 'Наблюдение или решение: от 1 до 4000 символов.';
  if (i.sourceFact !== undefined && (typeof i.sourceFact !== 'string' || i.sourceFact.length > 4000)) return 'Факт-основание — до 4000 символов.';
  if (!(i.status in INSTRUCTION_STATUS_LABELS)) return 'Неизвестный статус записи.';
  if (i.reviewDate !== undefined && i.reviewDate !== '' && !validLocalDate(i.reviewDate)) return 'Укажи действительную дату проверки.';
  return null;
}
