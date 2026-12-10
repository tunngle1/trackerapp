import type { FinanceState } from './finance';
import type { Goal, LifeEvent, PersonalInstruction, Wish } from './goals';
import type { PauseRange, PlanSnapshot } from './schedule';

export type CharacterKind = 'robot' | 'cat';
export type CharacterState = 'wait' | 'sleep' | 'celebrate' | 'return';
export type Sphere = 'Дело' | 'Тело' | 'Жизнь';
export type UnitKind = 'minutes' | 'hours' | 'pages' | 'km' | 'reps' | 'times' | 'custom' | 'none';
export type EntryStatus = 'attempt' | 'minimum' | 'full';
export type CheckStatus = 'F' | 'M' | 'P' | 'S';
export type BarrierKind = 'time' | 'forget' | 'start' | 'conflict' | 'energy' | 'other';

export interface Habit {
  id: string;
  name: string;
  sphere: Sphere;
  /** Архивная привычка скрыта из списка дня; её история сохраняется. */
  archived?: boolean;
  /** Обычная планка. Для качественной привычки без числа равна 1. */
  targetGoal: number;
  /** Минимальная зачитываемая планка. Для качественной привычки равна 1. */
  targetMin: number;
  unit: string;
  unitKind: UnitKind;
  noQuantity: boolean;
  /** Дни недели 0=Вс … 6=Сб, в которые привычка активна */
  days: number[];
  reminderTime: string | null;
  reminderOn: boolean;
  startDate: string; // YYYY-MM-DD
  anchorEvent: string;
  cycleDays: number;
  version: number;
  planHistory?: PlanSnapshot[];
  pauseRanges?: PauseRange[];
  timezone?: string;
  minimumText?: string;
  goalText?: string;
}

export interface OnboardingData {
  referralCode: string;
  source: string;
  codeWord: string;
  character: CharacterKind;
  heroName: string;
  heroEnabled: boolean;
  trackName: string;
}

export interface DayEntry {
  date: string; // YYYY-MM-DD — локальная дата обязательства
  habitId: string;
  obligationId: string;
  planVersion: number;
  value: number;
  status: EntryStatus;
  check: CheckStatus;
  done: boolean; // F или M
  full: boolean; // F
  xpAwarded: number;
  coinsAwarded: number;
  occurredAt?: string;
  recordedAt: string;
  note?: string;
  transferredTo?: string;
  linkedFrom?: string;
  planned?: boolean;
  updatedAt: string;
}

export interface ReflectionEntry {
  date: string;
  gratitude?: string;
  contribution?: string;
  barrier?: BarrierKind;
  note?: string;
  updatedAt: string;
}

/** Взнос участника круга в общую цель. */
export interface CircleContribution {
  id: string;
  member: string;
  amount: number;
  date: string; // YYYY-MM-DD
  note?: string;
  createdAt: string;
}

/** Локальный «круг» — группа до 10 участников с общей целью. При переносе на сервер станет общей комнатой. */
export interface Circle {
  id: string;
  name: string;
  goalTitle: string;
  targetAmount: number;
  unit: string;
  members: string[]; // до 10 имён участников
  contributions: CircleContribution[];
  /** true, если круг добавлен по коду приглашения, а не создан на этом устройстве. */
  joined?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserSettings {
  characterReplies: boolean;
  animations: boolean;
  telegramMessages: boolean;
  reflections: boolean;
  analytics: boolean;
}

export interface AppState {
  onboarded: boolean;
  onboarding: OnboardingData | null;
  /** Все привычки пользователя, включая архивные. */
  habits: Habit[];
  /** Привычка, выбранная в интерфейсе. */
  activeHabitId: string | null;
  characterState: CharacterState;
  xp: number;
  coins: number;
  streak: number;
  energy: number; // 0..3 энергия дня
  /** habitId → локальная дата → актуальная отметка. */
  entries: Record<string, Record<string, DayEntry>>;
  /** habitId → локальная дата → предыдущие версии отметок. */
  entryRevisions: Record<string, Record<string, DayEntry[]>>;
  finance: FinanceState;
  wishes: Wish[];
  goals: Goal[];
  lifeEvents: LifeEvent[];
  instructions: PersonalInstruction[];
  reflections: Record<string, ReflectionEntry>;
  /** Локальные круги — общие цели для групп до 10 человек. */
  circles: Circle[];
  /** "habitId:YYYY-MM-DD" → дата, на которую перенесено обязательство. */
  transfers: Record<string, string>;
  /** Общая пауза трекера как диапазон дат; не переписывает прошлые обязательства. */
  pausedUntil: PauseRange | null;
  /** Максимальная достигнутая стадия — не откатывается при просадках. */
  maxStageEver: number;
  /** Бюджет заморозок серии: сколько пропущенных дней можно пропустить без разрыва. */
  streakFreezes: number;
  /** Дата последней вечерней вылазки (локальная). */
  lastOutingDate: string | null;
  pro: boolean;
  founderLetterRead: boolean;
  lastResultMessage: string | null;
  dismissedHelpAt: string | null;
  settings: UserSettings;
}
