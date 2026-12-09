import { validLocalDate } from './schedule.ts';

export const CURRENCIES = ['RUB', 'USD', 'EUR'] as const;
export type Currency = typeof CURRENCIES[number];
export const TRANSACTION_LABELS = {
  income: 'Доход', expense: 'Расход', refund: 'Возврат', transfer: 'Свой перевод',
  allocation: 'Выделить имеющиеся деньги', deposit: 'Пополнить цель', withdrawal: 'Снять с цели',
  reallocation: 'Между целями', goal_purchase: 'Покупка из цели', loan: 'Получен заём', repayment: 'Погашение тела долга',
} as const;
export type TransactionKind = keyof typeof TRANSACTION_LABELS;
export interface Transaction {
  id: string; kind: TransactionKind; amount: number; currency: Currency; date: string;
  categoryId: string; note: string; goalId: string; destinationGoalId: string; originalId: string;
  revision: number; updatedAt: string; deleted?: boolean;
}
export interface FinanceGoal { id: string; name: string; currency: Currency; target: number; initial: number; archived: boolean }
export interface FinanceCategory { id: string; name: string; archived: boolean }
export interface MonthPlan {
  month: string; currency: Currency; income: number | null; expense: number | null;
  limits: Record<string, number>; goalTargets: Record<string, number>; revision: number; updatedAt: string;
}
export interface Commitment {
  id: string; name: string; amount: number; currency: Currency; dueDate: string;
  state: 'planned' | 'cancelled' | 'transferred' | 'unknown'; revision: number;
}
export const PURCHASE_STATUS_LABELS = {
  want: 'Хочу',
  plan: 'Планирую',
  saving: 'Коплю',
  thinking: 'Думаю',
  bought: 'Куплено',
  irrelevant: 'Неактуально',
} as const;
export type PurchaseStatus = keyof typeof PURCHASE_STATUS_LABELS;
export interface FinancePurchase {
  id: string; name: string; amount: number | null; currency: Currency;
  status: PurchaseStatus; goalId: string; note: string; updatedAt: string;
}
export interface PaymentAllocation { id: string; transactionId: string; commitmentId: string; amount: number }
export interface FinanceState {
  enabled: boolean; timezone: string;
  transactions: Transaction[]; transactionRevisions: Transaction[]; goals: FinanceGoal[]; goalRevisions: FinanceGoal[];
  categories: FinanceCategory[]; plans: Record<string, MonthPlan>; planRevisions: MonthPlan[];
  commitments: Commitment[]; commitmentRevisions: Commitment[]; allocations: PaymentAllocation[];
  purchases: FinancePurchase[];
  reflections: Record<string, string>;
}
export type FinanceCommand =
  | { type: 'enable'; enabled: boolean }
  | { type: 'timezone'; timezone: string }
  | { type: 'transaction'; transaction: Transaction }
  | { type: 'goal'; goal: FinanceGoal }
  | { type: 'category'; category: FinanceCategory }
  | { type: 'plan'; plan: MonthPlan }
  | { type: 'commitment'; commitment: Commitment }
  | { type: 'allocate'; allocation: PaymentAllocation }
  | { type: 'removeAllocation'; id: string }
  | { type: 'purchase'; purchase: FinancePurchase }
  | { type: 'deletePurchase'; id: string }
  | { type: 'reflection'; month: string; text: string };

export function emptyFinance(): FinanceState {
  return {
    enabled: false, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    transactions: [], transactionRevisions: [], goals: [], goalRevisions: [], plans: {}, planRevisions: [],
    categories: [{ id: 'other', name: 'Без категории', archived: false }],
    commitments: [], commitmentRevisions: [], allocations: [], purchases: [], reflections: {},
  };
}

export function migrateFinance(input: unknown): FinanceState {
  const base = emptyFinance();
  if (!input || typeof input !== 'object' || Array.isArray(input)) return base;
  const raw = input as Partial<FinanceState>;
  return {
    ...base, ...raw, enabled: raw.enabled === true,
    timezone: validTimezone(raw.timezone ?? '') ? raw.timezone! : base.timezone,
    transactions: Array.isArray(raw.transactions) ? raw.transactions : [],
    transactionRevisions: Array.isArray(raw.transactionRevisions) ? raw.transactionRevisions : [],
    goalRevisions: Array.isArray(raw.goalRevisions) ? raw.goalRevisions : [],
    goals: Array.isArray(raw.goals) ? raw.goals : [], categories: Array.isArray(raw.categories) ? raw.categories : base.categories,
    commitments: Array.isArray(raw.commitments) ? raw.commitments : [],
    commitmentRevisions: Array.isArray(raw.commitmentRevisions) ? raw.commitmentRevisions : [],
    allocations: Array.isArray(raw.allocations) ? raw.allocations : [],
    purchases: Array.isArray(raw.purchases) ? raw.purchases : [],
    plans: raw.plans && typeof raw.plans === 'object' && !Array.isArray(raw.plans) ? raw.plans : {},
    planRevisions: Array.isArray(raw.planRevisions) ? raw.planRevisions : [],
    reflections: raw.reflections && typeof raw.reflections === 'object' ? raw.reflections : {},
  };
}

export function validTimezone(value: string): boolean {
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; }
}
export function financeToday(timezone: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const part = (type: string) => parts.find(p => p.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
export function parseMoney(input: string): number | null {
  const value = input.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(amount) ? amount : null;
}
export function money(amount: number, currency: Currency): string {
  return new Intl.NumberFormat('ru-RU', { style: 'currency', currency }).format(amount / 100);
}
export function planKey(month: string, currency: Currency) { return `${month}:${currency}`; }
const validAmount = (n: number) => Number.isSafeInteger(n) && n > 0;
const validNonnegative = (n: number) => Number.isSafeInteger(n) && n >= 0;
const currencyValid = (c: Currency) => CURRENCIES.includes(c);
const isExpense = (t: Transaction) => t.kind === 'expense' || t.kind === 'goal_purchase';

export function goalBalance(state: FinanceState, id: string, through = '9999-12-31'): number {
  const goal = state.goals.find(g => g.id === id);
  if (!goal) return 0;
  return state.transactions.filter(t => !t.deleted && t.date <= through && t.currency === goal.currency).reduce((sum, t) => {
    if (t.goalId === id && ['allocation', 'deposit'].includes(t.kind)) return sum + t.amount;
    if (t.goalId === id && ['withdrawal', 'reallocation', 'goal_purchase'].includes(t.kind)) return sum - t.amount;
    if (t.kind === 'reallocation' && t.destinationGoalId === id) return sum + t.amount;
    return sum;
  }, goal.initial);
}

export function commitmentPaid(state: FinanceState, id: string): number {
  return state.allocations.filter(a => a.commitmentId === id && state.transactions.some(t => t.id === a.transactionId && !t.deleted && isExpense(t))).reduce((sum, a) => sum + a.amount, 0);
}

export function validateFinance(state: FinanceState, command: FinanceCommand): string | null {
  if (command.type === 'timezone') return validTimezone(command.timezone) ? null : 'Укажи часовой пояс IANA, например Europe/Moscow.';
  if (command.type === 'transaction') {
    const t = command.transaction;
    const previous = state.transactions.find(x => x.id === t.id);
    if (previous && previous.revision === t.revision && JSON.stringify(previous) === JSON.stringify(t)) return null;
    if (!t.id || (previous ? t.revision !== previous.revision + 1 : t.revision !== 1)) return 'Запись уже изменилась. Открой её заново.';
    if (!(t.kind in TRANSACTION_LABELS) || !validAmount(t.amount) || !currencyValid(t.currency)) return 'Нужна положительная сумма с точностью до двух знаков.';
    if (!validLocalDate(t.date) || t.date > financeToday(state.timezone)) return 'Фактическая дата не может быть в будущем.';
    if (t.note.length > 4000) return 'Комментарий — не более 4000 символов.';
    if (t.categoryId && !state.categories.some(c => c.id === t.categoryId)) return 'Категория не найдена.';
    if (['allocation', 'deposit', 'withdrawal', 'reallocation', 'goal_purchase'].includes(t.kind)) {
      const goal = state.goals.find(g => g.id === t.goalId);
      if (!goal || goal.currency !== t.currency) return 'Выбери цель с той же валютой.';
      if (t.kind === 'reallocation' && (!state.goals.some(g => g.id === t.destinationGoalId && g.currency === t.currency) || t.goalId === t.destinationGoalId)) return 'Для переноса выбери другую цель в той же валюте.';
    }
    if (t.kind === 'refund') {
      const original = state.transactions.find(x => x.id === t.originalId && !x.deleted && isExpense(x));
      if (!original || original.currency !== t.currency || original.date > t.date) return 'Свяжи возврат с расходом в той же валюте, не позднее даты возврата.';
    }
    const transactions = [...state.transactions.filter(x => x.id !== t.id), t];
    for (const original of transactions.filter(x => !x.deleted && isExpense(x))) {
      const refunds = transactions.filter(x => !x.deleted && x.kind === 'refund' && x.originalId === original.id);
      const returned = refunds.reduce((sum, r) => sum + r.amount, 0);
      if (refunds.some(r => r.currency !== original.currency || r.date < original.date) || returned > original.amount) return 'Возвраты не могут превышать исходный расход или предшествовать ему.';
      const assigned = state.allocations.filter(a => a.transactionId === original.id).reduce((sum, a) => sum + a.amount, 0);
      if (assigned > original.amount - returned) return 'Сначала скорректируй распределения оплаты: после возврата доступная сумма расхода меньше.';
    }
    if (transactions.some(x => !x.deleted && x.kind === 'refund' && !transactions.some(o => !o.deleted && o.id === x.originalId && isExpense(o)))) return 'Сначала исправь связанные возвраты.';
    const allocated = state.allocations.filter(a => a.transactionId === t.id).reduce((sum, a) => sum + a.amount, 0);
    if (allocated && (t.deleted || !isExpense(t) || allocated > t.amount || previous?.currency !== t.currency)) return 'Сначала убери распределения этого платежа по обязательствам.';
    return null;
  }
  if (command.type === 'goal') {
    const g = command.goal;
    if (!g.id || !g.name.trim() || g.name.length > 160 || !validAmount(g.target) || !validNonnegative(g.initial) || !currencyValid(g.currency)) return 'Укажи название, положительную цель и неотрицательный исходный остаток.';
    if (state.goals.some(old => old.id === g.id && old.currency !== g.currency) && state.transactions.some(t => t.goalId === g.id || t.destinationGoalId === g.id)) return 'Валюту цели с операциями менять нельзя.';
  }
  if (command.type === 'category' && (!command.category.id || !command.category.name.trim() || command.category.name.length > 100)) return 'Название категории — от 1 до 100 символов.';
  if (command.type === 'plan') {
    const p = command.plan;
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(p.month) || !currencyValid(p.currency)) return 'Проверь месяц и валюту.';
    if ([p.income, p.expense].some(n => n !== null && !validNonnegative(n)) || Object.values(p.limits).some(n => !validNonnegative(n)) || Object.values(p.goalTargets).some(n => !validNonnegative(n))) return 'План — неотрицательные суммы; пустое поле означает отсутствие плана.';
    const previous = state.plans[planKey(p.month, p.currency)];
    if (p.revision !== (previous?.revision ?? 0) + 1) return 'План уже изменился. Открой его заново.';
  }
  if (command.type === 'commitment') {
    const c = command.commitment;
    if (!c.id || !c.name.trim() || c.name.length > 160 || !validAmount(c.amount) || !currencyValid(c.currency) || !validLocalDate(c.dueDate)) return 'Укажи название, сумму и действительную дату платежа.';
    const previous = state.commitments.find(x => x.id === c.id);
    if (c.revision !== (previous?.revision ?? 0) + 1) return 'Платёж уже изменился. Открой его заново.';
    if (commitmentPaid(state, c.id) && previous?.currency !== c.currency) return 'Валюту оплаченного обязательства менять нельзя.';
  }
  if (command.type === 'allocate') {
    const a = command.allocation;
    if (state.allocations.some(x => x.id === a.id)) return null;
    const t = state.transactions.find(x => x.id === a.transactionId && !x.deleted && isExpense(x));
    const c = state.commitments.find(x => x.id === a.commitmentId && x.state !== 'cancelled');
    if (!t || !c || t.currency !== c.currency || !validAmount(a.amount)) return 'Нужен расход и обязательство в одной валюте.';
    const total = state.allocations.filter(x => x.transactionId === t.id).reduce((sum, x) => sum + x.amount, 0);
    const refunded = state.transactions.filter(x => !x.deleted && x.kind === 'refund' && x.originalId === t.id).reduce((sum, r) => sum + r.amount, 0);
    if (total + a.amount > t.amount - refunded) return 'Сумма распределений превышает расход за вычетом возвратов.';
  }
  if (command.type === 'purchase') {
    const p = command.purchase;
    if (!p.id || !p.name.trim() || p.name.length > 160 || !currencyValid(p.currency) || !(p.status in PURCHASE_STATUS_LABELS) || p.note.length > 4000) return 'Укажи название покупки (1–160 символов), валюту и статус.';
    if (p.amount !== null && !validAmount(p.amount)) return 'Сумма покупки должна быть положительной или пустой.';
    if (p.goalId && !state.goals.some(g => g.id === p.goalId && g.currency === p.currency)) return 'Выбранная цель должна совпадать по валюте.';
  }
  if (command.type === 'deletePurchase' && !command.id) return 'Не указана покупка для удаления.';
  if (command.type === 'reflection' && command.text.length > 4000) return 'Не более 4000 символов.';
  return null;
}

export function reduceFinance(state: FinanceState, command: FinanceCommand): FinanceState {
  if (validateFinance(state, command)) return state;
  switch (command.type) {
    case 'enable': return { ...state, enabled: command.enabled };
    case 'timezone': return { ...state, timezone: command.timezone };
    case 'transaction': {
      const t = command.transaction;
      const old = state.transactions.find(x => x.id === t.id);
      if (old?.revision === t.revision) return state;
      return { ...state, transactions: [...state.transactions.filter(x => x.id !== t.id), t], transactionRevisions: old ? [...state.transactionRevisions, old] : state.transactionRevisions };
    }
    case 'goal': {
      const old = state.goals.find(g => g.id === command.goal.id);
      if (old && JSON.stringify(old) === JSON.stringify(command.goal)) return state;
      return { ...state, goals: [...state.goals.filter(x => x.id !== command.goal.id), command.goal], goalRevisions: old ? [...state.goalRevisions, old] : state.goalRevisions };
    }
    case 'category': return { ...state, categories: [...state.categories.filter(x => x.id !== command.category.id), command.category] };
    case 'plan': {
      const key = planKey(command.plan.month, command.plan.currency);
      const old = state.plans[key];
      return { ...state, plans: { ...state.plans, [key]: command.plan }, planRevisions: old ? [...state.planRevisions, old] : state.planRevisions };
    }
    case 'commitment': {
      const old = state.commitments.find(x => x.id === command.commitment.id);
      return { ...state, commitments: [...state.commitments.filter(x => x.id !== command.commitment.id), command.commitment], commitmentRevisions: old ? [...state.commitmentRevisions, old] : state.commitmentRevisions };
    }
    case 'allocate': return state.allocations.some(x => x.id === command.allocation.id) ? state : { ...state, allocations: [...state.allocations, command.allocation] };
    case 'removeAllocation': return { ...state, allocations: state.allocations.filter(x => x.id !== command.id) };
    case 'purchase': return { ...state, purchases: [...state.purchases.filter(x => x.id !== command.purchase.id), command.purchase] };
    case 'deletePurchase': return { ...state, purchases: state.purchases.filter(x => x.id !== command.id) };
    case 'reflection': return { ...state, reflections: { ...state.reflections, [command.month]: command.text } };
  }
}

export function monthSummary(state: FinanceState, month: string, currency: Currency) {
  const rows = state.transactions.filter(t => !t.deleted && t.date.startsWith(`${month}-`) && t.currency === currency);
  const sum = (...kinds: TransactionKind[]) => rows.filter(t => kinds.includes(t.kind)).reduce((s, t) => s + t.amount, 0);
  const income = sum('income'), gross = sum('expense', 'goal_purchase'), refunds = sum('refund');
  const net = gross - refunds;
  const plan = state.plans[planKey(month, currency)];
  const limit = plan?.expense ?? (Object.keys(plan?.limits ?? {}).length ? Object.values(plan!.limits).reduce((s, n) => s + n, 0) : null);
  return {
    rows, income, gross, refunds, net, difference: income - net, allocated: sum('allocation'),
    netDeposits: sum('deposit') - sum('withdrawal', 'goal_purchase'), limit,
    remaining: limit === null ? null : limit - net,
    percent: limit !== null && limit > 0 ? net / limit : null,
  };
}

export function categoryNet(state: FinanceState, month: string, currency: Currency, categoryId: string) {
  return state.transactions.filter(t => !t.deleted && t.date.startsWith(`${month}-`) && t.currency === currency).reduce((sum, t) => {
    if (isExpense(t) && t.categoryId === categoryId) return sum + t.amount;
    const original = t.kind === 'refund' ? state.transactions.find(x => x.id === t.originalId) : undefined;
    return original?.categoryId === categoryId ? sum - t.amount : sum;
  }, 0);
}
