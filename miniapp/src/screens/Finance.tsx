import { cloneElement, useId, useState, type FormEvent, type ReactElement, type ReactNode } from 'react';
import { useStore } from '../store';
import { GhostButton } from '../components/ui';
import { downloadJson } from '../export';
import {
  CURRENCIES, TRANSACTION_LABELS, categoryNet, commitmentPaid, financeToday, goalBalance, money,
  monthSummary, parseMoney, planKey, validateFinance,
  type Commitment, type Currency, type FinanceCommand, type FinanceGoal, type FinanceState, type MonthPlan, type Transaction, type TransactionKind,
} from '../finance';

const TABS = { overview: 'Обзор', operations: 'Операции', plan: 'План', goals: 'Цели' };
const amountText = (value: number | null | undefined) => value == null ? '' : String(value / 100);
const id = () => crypto.randomUUID();
const fieldClass = 'mt-1 block w-full min-w-0 min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 text-base';
function Field({ label, children }: { label: string; children: ReactElement<{ id?: string }> }) {
  const fieldId = useId();
  return <div className="min-w-0"><label htmlFor={fieldId} className="block text-sm font-semibold text-ink/80">{label}</label>{cloneElement(children, { id: fieldId })}</div>;
}
function Submit({ children }: { children: ReactNode }) {
  return <button type="submit" className="min-h-12 w-full rounded-2xl bg-teal-700 px-4 py-3 font-bold text-white">{children}</button>;
}
function ErrorText({ text }: { text: string }) { return text ? <p role="alert" className="text-sm text-red-700">{text}</p> : null; }
function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split('-').map(Number);
  const date = new Date(y, m - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export default function Finance({ onBack }: { onBack: () => void }) {
  const { state, dispatch } = useStore();
  const finance = state.finance;
  const today = financeToday(finance.timezone);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [currency, setCurrency] = useState<Currency>('RUB');
  const [tab, setTab] = useState<keyof typeof TABS>('overview');
  const [editing, setEditing] = useState<Transaction | 'new' | null>(null);
  const [kindFilter, setKindFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [message, setMessage] = useState('');
  const summary = monthSummary(finance, month, currency);
  const plan = finance.plans[planKey(month, currency)];
  const future = month > today.slice(0, 7);
  const commit = (command: FinanceCommand): boolean => {
    const error = validateFinance(finance, command);
    setMessage(error ?? 'Сохранено на этом устройстве.');
    if (error) return false;
    dispatch({ type: 'FINANCE', command });
    return true;
  };
  const rows = summary.rows.filter(t => (!kindFilter || t.kind === kindFilter) && (!categoryFilter || t.categoryId === categoryFilter) && (!from || t.date >= from) && (!to || t.date <= to)).sort((a, b) => b.date.localeCompare(a.date));
  const commitments = finance.commitments.filter(c => c.dueDate.startsWith(`${month}-`) && c.currency === currency).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const exportMonth = () => downloadJson(`mewego-finance-${month}-${currency}.json`, {
    version: 1, timezone: finance.timezone, month, currency, filters: { fromInclusive: from || `${month}-01`, toInclusive: to || null, endExclusive: to ? null : shiftMonth(month, 1) + '-01', type: kindFilter || null, categoryId: categoryFilter || null },
    transactions: rows, transactionRevisions: finance.transactionRevisions.filter(t => rows.some(r => r.id === t.id)),
    goals: finance.goals.filter(g => g.currency === currency).map(g => ({ ...g, recordedBalance: goalBalance(finance, g.id) })),
    plan, planRevisions: finance.planRevisions.filter(p => p.month === month && p.currency === currency), commitments,
    allocations: finance.allocations.filter(a => rows.some(t => t.id === a.transactionId)),
  });

  return <section className="finance-screen px-4 pt-6 pb-8 space-y-5">
    <GhostButton onClick={onBack}>Назад в настройки</GhostButton>
    <header><h1 className="text-2xl font-black">Мои деньги</h1><p className="mt-2 text-sm text-ink/70">Добровольные записи, не банковский баланс. Данные хранятся только на этом устройстве и не влияют на XP.</p></header>
    {!finance.enabled ? <div className="space-y-3"><p>Учитывай только цели или добавляй операции и план — ежедневное заполнение не требуется.</p><GhostButton onClick={() => commit({ type: 'enable', enabled: true })}>Подключить мои деньги</GhostButton></div> : <>
      <div className="grid grid-cols-[44px_1fr_44px] gap-2 items-end">
        <button aria-label="Предыдущий месяц" className="min-h-11 rounded-xl border border-ink/20" onClick={() => { setMonth(shiftMonth(month, -1)); setEditing(null); }}>‹</button>
        <Field label="Месяц"><input aria-label="Месяц" className={fieldClass} type="month" value={month} onChange={e => { if (e.target.value) { setMonth(e.target.value); setEditing(null); } }} /></Field>
        <button aria-label="Следующий месяц" className="min-h-11 rounded-xl border border-ink/20" onClick={() => { setMonth(shiftMonth(month, 1)); setEditing(null); }}>›</button>
      </div>
      <div className="grid grid-cols-2 gap-3 items-end"><GhostButton onClick={() => { setMonth(today.slice(0, 7)); setEditing(null); }}>Текущий месяц</GhostButton><Field label="Валюта"><select className={fieldClass} value={currency} onChange={e => { setCurrency(e.target.value as Currency); setEditing(null); }}>{CURRENCIES.map(c => <option key={c}>{c}</option>)}</select></Field></div>
      <details><summary className="min-h-11 cursor-pointer py-3 text-sm">Часовой пояс: {finance.timezone}</summary><TimezoneForm current={finance.timezone} onSave={timezone => commit({ type: 'timezone', timezone })} /></details>
      <div className="grid grid-cols-2 min-[390px]:grid-cols-4 gap-1" role="group" aria-label="Раздел финансов">{Object.entries(TABS).map(([key, label]) => <button key={key} aria-pressed={tab === key} onClick={() => { setTab(key as keyof typeof TABS); setEditing(null); }} className={`min-h-11 rounded-xl px-2 py-2 text-sm font-bold ${tab === key ? 'bg-teal-700 text-white' : 'bg-white border border-ink/15'}`}>{label}</button>)}</div>
      {future && <p className="text-sm text-ink/70">Будущий месяц: доступен только план, фактов ещё нет.</p>}
      <p role="status" className="text-sm text-teal-800">{message}</p>
      {tab === 'overview' && !future && <>
        {!summary.rows.length ? <p className="py-5 text-ink/70">Записей пока нет.</p> : <dl className="divide-y divide-ink/10">
          {([['Записанные доходы', summary.income], ['Расходы до возвратов', summary.gross], ['Возвраты в этом месяце', summary.refunds], ['Расходы за вычетом возвратов', summary.net], ['Разница записей, не остаток счёта', summary.difference], ['Выделено из имевшихся денег', summary.allocated], ['Чистые пополнения целей', summary.netDeposits]] as [string, number][]).map(([label, amount]) => <div key={label} className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-sm text-ink/80">{label}</dt><dd className="font-bold break-words">{money(amount, currency)}</dd></div>)}
        </dl>}
        {summary.net < 0 && <p className="text-sm">Возвраты за этот месяц превышают расходы. Покупки могли быть записаны раньше.</p>}
        <h2 className="text-lg font-bold">План рядом с фактом</h2>
        <p className="text-sm">Доход: план {plan?.income == null ? 'не задан' : money(plan.income, currency)} · записано {summary.rows.length ? money(summary.income, currency) : 'нет записей'}.</p>
        <p className="text-sm">Расходы: план {summary.limit === null ? 'не задан' : money(summary.limit, currency)} · факт {summary.rows.length ? money(summary.net, currency) : 'нет записей'}.</p>
        {summary.remaining !== null && summary.rows.length > 0 && <p className="text-sm">{summary.remaining < 0 ? 'Превышение выбранного лимита, не долг' : 'Остаток выбранного лимита'}: {money(Math.abs(summary.remaining), currency)}{summary.percent !== null && ` · ${(summary.percent * 100).toFixed(1)}% плана`}.</p>}
        <ul className="space-y-2 text-sm">{Object.entries(plan?.limits ?? {}).map(([categoryId, limit]) => <li key={categoryId}>{finance.categories.find(c => c.id === categoryId)?.name ?? 'Архивная категория'}: план {money(limit, currency)} · факт {money(categoryNet(finance, month, currency, categoryId), currency)}</li>)}</ul>
        {Object.entries(plan?.goalTargets ?? {}).map(([goalId, target]) => <p key={goalId} className="text-sm">{finance.goals.find(g => g.id === goalId)?.name ?? 'Цель'}: план пополнения {money(target, currency)} · чистые пополнения {money(summary.rows.filter(t => t.goalId === goalId && ['deposit', 'withdrawal', 'goal_purchase'].includes(t.kind)).reduce((sum, t) => sum + (t.kind === 'deposit' ? t.amount : -t.amount), 0), currency)}. Выделение имевшихся денег и переносы не входят.</p>)}
        <h2 className="text-lg font-bold">Сравнение с прошлым месяцем</h2>
        {(() => { const prevMonth = shiftMonth(month, -1); const prev = monthSummary(finance, prevMonth, currency); if (!prev.rows.length) return <p className="text-sm text-ink/70">За {prevMonth} записей нет — сравнивать не с чем.</p>;
          const delta = (now: number, before: number) => { const d = now - before; return d === 0 ? 'без изменений' : `${d > 0 ? '+' : '−'}${money(Math.abs(d), currency)}`; };
          return <dl className="divide-y divide-ink/10">
            <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-sm text-ink/80">Доходы: {prevMonth} → {month}</dt><dd className="font-bold break-words">{money(prev.income, currency)} → {money(summary.income, currency)} ({delta(summary.income, prev.income)})</dd></div>
            <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-sm text-ink/80">Расходы за вычетом возвратов</dt><dd className="font-bold break-words">{money(prev.net, currency)} → {money(summary.net, currency)} ({delta(summary.net, prev.net)})</dd></div>
            <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-sm text-ink/80">Разница записей</dt><dd className="font-bold break-words">{money(prev.difference, currency)} → {money(summary.difference, currency)} ({delta(summary.difference, prev.difference)})</dd></div>
            <div className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-sm text-ink/80">Чистые пополнения целей</dt><dd className="font-bold break-words">{money(prev.netDeposits, currency)} → {money(summary.netDeposits, currency)} ({delta(summary.netDeposits, prev.netDeposits)})</dd></div>
          </dl>;
        })()}
        <h2 className="text-lg font-bold">Плановые платежи</h2>
        {!commitments.length && <p className="text-sm">На этот месяц платежи не запланированы.</p>}
        {commitments.map(c => <CommitmentRow key={c.id} finance={finance} commitment={c} />)}
        {summary.rows.length > 0 && <ReflectionForm key={month} initial={finance.reflections[month] ?? ''} onSave={text => commit({ type: 'reflection', month, text })} />}
      </>}
      {tab === 'operations' && !future && <>
        <GhostButton onClick={() => setEditing('new')}>Добавить операцию</GhostButton>
        {editing && <TransactionForm key={editing === 'new' ? 'new' : editing.id} finance={finance} initial={editing === 'new' ? undefined : editing} month={month} currency={currency} onCancel={() => setEditing(null)} onSave={transaction => { if (commit({ type: 'transaction', transaction })) setEditing(null); }} />}
        <details><summary className="min-h-11 cursor-pointer py-3 font-semibold">Фильтры</summary><div className="space-y-3">
          <Field label="Тип"><select className={fieldClass} value={kindFilter} onChange={e => setKindFilter(e.target.value)}><option value="">Все типы</option>{Object.entries(TRANSACTION_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="Категория"><select className={fieldClass} value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}><option value="">Все категории</option>{finance.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <div className="grid grid-cols-1 min-[390px]:grid-cols-2 gap-2"><Field label="С даты"><input className={fieldClass} type="date" value={from} onChange={e => setFrom(e.target.value)} /></Field><Field label="По дату включительно"><input className={fieldClass} type="date" value={to} onChange={e => setTo(e.target.value)} /></Field></div>
        </div></details>
        {!rows.length && <p>Записей пока нет.</p>}
        <ul className="divide-y divide-ink/15">{rows.map(t => <li key={t.id} className="py-4 space-y-2">
          <div className="flex flex-wrap justify-between gap-2"><b>{TRANSACTION_LABELS[t.kind]}</b><b>{money(t.amount, t.currency)}</b></div>
          <p className="text-sm text-ink/70">{t.date} · {finance.categories.find(c => c.id === t.categoryId)?.name ?? 'Без категории'} · версия {t.revision}</p>
          {t.note && <p className="break-words text-sm">{t.note}</p>}
          <div className="flex flex-wrap gap-2"><GhostButton onClick={() => setEditing(t)}>Изменить</GhostButton><GhostButton onClick={() => { if (confirm('Удалить эту операцию? Итоги будут пересчитаны, прежняя версия сохранится в истории.')) commit({ type: 'transaction', transaction: { ...t, deleted: true, revision: t.revision + 1, updatedAt: new Date().toISOString() } }); }}>Удалить</GhostButton></div>
          <details><summary className="min-h-11 cursor-pointer py-3 text-sm">История операции</summary>{finance.transactionRevisions.filter(r => r.id === t.id).map(r => <p className="text-sm" key={r.revision}>v{r.revision} · {r.date} · {TRANSACTION_LABELS[r.kind]} · {money(r.amount, r.currency)} · {r.note}</p>)}<p className="text-sm">Текущая версия: {t.revision}</p></details>
        </li>)}</ul>
        <details><summary className="min-h-11 cursor-pointer py-3">Удалённые операции</summary>{finance.transactions.filter(t => t.deleted && t.date.startsWith(month) && t.currency === currency).map(t => <div key={t.id} className="py-2 text-sm">{t.date} · {TRANSACTION_LABELS[t.kind]} · {money(t.amount, currency)} · удалена в v{t.revision}<details><summary className="min-h-11 py-3">Прежние версии</summary>{finance.transactionRevisions.filter(r => r.id === t.id).map(r => <p key={r.revision}>v{r.revision} · {r.date} · {money(r.amount, r.currency)} · {r.note}</p>)}</details></div>)}</details>
      </>}
      {tab === 'plan' && <>
        <PlanForm key={`${month}:${currency}:${plan?.revision ?? 0}`} finance={finance} month={month} currency={currency} onSave={p => commit({ type: 'plan', plan: p })} />
        <h2 className="text-lg font-bold">Обязательные платежи</h2><p className="text-sm text-ink/70">Дата срока не подтверждает оплату или долг. Факт связан только с записанным расходом.</p>
        {commitments.map(c => <div key={c.id} className="border-b border-ink/15 pb-4 space-y-2"><CommitmentRow finance={finance} commitment={c} /><details><summary className="min-h-11 cursor-pointer py-3">Изменить или распределить оплату</summary><CommitmentForm key={c.revision} initial={c} month={month} currency={currency} onSave={commitment => commit({ type: 'commitment', commitment })} />{!future && <AllocationForm finance={finance} commitment={c} onSave={command => commit(command)} />}</details></div>)}
        <details><summary className="min-h-11 cursor-pointer py-3 font-semibold">Добавить плановый платёж</summary><CommitmentForm month={month} currency={currency} onSave={commitment => commit({ type: 'commitment', commitment })} /></details>
        <CategoryEditor finance={finance} onSave={command => commit(command)} />
      </>}
      {tab === 'goals' && !future && <>
        <p className="text-sm text-ink/70">Выделение имеющихся денег — не новый доход. Перенос между целями не увеличивает общий остаток.</p>
        {finance.goals.filter(g => g.currency === currency).map(g => <div key={g.id} className="border-b border-ink/15 py-4 space-y-2"><h2 className="font-bold break-words">{g.name}{g.archived && ' · архив'}</h2><p>{money(goalBalance(finance, g.id), currency)} из {money(g.target, currency)}</p><p className="text-sm text-ink/70">Выделено по всем записям, не баланс банка.</p><details><summary className="min-h-11 cursor-pointer py-3 text-sm">Изменить цель</summary><GoalForm initial={g} currency={currency} onSave={goal => commit({ type: 'goal', goal })} /></details></div>)}
        <details><summary className="min-h-11 cursor-pointer py-3 font-semibold">Добавить цель</summary><GoalForm currency={currency} onSave={goal => commit({ type: 'goal', goal })} /></details>
      </>}
      <div className="border-t border-ink/15 pt-4 space-y-3"><GhostButton onClick={exportMonth}>Экспорт месяца и выбранных операций</GhostButton><p className="text-sm text-ink/70">Полный экспорт, включая ревизии и удалённые записи, доступен в настройках данных.</p><GhostButton onClick={() => commit({ type: 'enable', enabled: false })}>Скрыть модуль, сохранив записи</GhostButton></div>
    </>}
  </section>;
}

function TransactionForm({ finance, initial, month, currency, onSave, onCancel }: { finance: FinanceState; initial?: Transaction; month: string; currency: Currency; onSave: (t: Transaction) => void; onCancel: () => void }) {
  const today = financeToday(finance.timezone);
  const [draft, setDraft] = useState<Transaction>(() => initial ?? { id: id(), kind: 'expense', amount: 0, currency, date: month === today.slice(0, 7) ? today : '', categoryId: 'other', note: '', goalId: '', destinationGoalId: '', originalId: '', revision: 0, updatedAt: '' });
  const [amount, setAmount] = useState(amountText(initial?.amount));
  const [error, setError] = useState('');
  const patch = (value: Partial<Transaction>) => setDraft(d => ({ ...d, ...value }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = parseMoney(amount);
    if (value === null || value <= 0) return setError('Укажи положительную сумму, максимум два знака после запятой.');
    if (!initial && !draft.date.startsWith(`${month}-`)) return setError('Выбери дату внутри просматриваемого месяца.');
    const next = { ...draft, amount: value, revision: (initial?.revision ?? 0) + 1, updatedAt: new Date().toISOString() };
    const invalid = validateFinance(finance, { type: 'transaction', transaction: next });
    if (invalid) return setError(invalid);
    onSave(next);
  };
  const goals = finance.goals.filter(g => g.currency === draft.currency);
  return <form onSubmit={submit} className="rounded-2xl border border-ink/20 bg-white/60 p-4 space-y-3">
    <h2 className="font-bold">{initial ? 'Исправить операцию' : 'Новая операция'}</h2>
    <Field label="Тип операции"><select className={fieldClass} value={draft.kind} onChange={e => patch({ kind: e.target.value as TransactionKind })}>{Object.entries(TRANSACTION_LABELS).map(([k, v]) => <option value={k} key={k}>{v}</option>)}</select></Field>
    <Field label={`Сумма (${draft.currency})`}><input className={fieldClass} inputMode="decimal" required value={amount} onChange={e => setAmount(e.target.value)} /></Field>
    <Field label="Фактическая дата"><input className={fieldClass} type="date" required max={today} min={initial ? undefined : `${month}-01`} value={draft.date} onChange={e => patch({ date: e.target.value })} /></Field>
    <Field label="Категория (необязательно)"><select className={fieldClass} value={draft.categoryId} onChange={e => patch({ categoryId: e.target.value })}><option value="">Без категории</option>{finance.categories.filter(c => !c.archived || c.id === draft.categoryId).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
    {['allocation', 'deposit', 'withdrawal', 'reallocation', 'goal_purchase'].includes(draft.kind) && <Field label="Цель"><select className={fieldClass} required value={draft.goalId} onChange={e => patch({ goalId: e.target.value })}><option value="">Выбери цель</option>{goals.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>}
    {draft.kind === 'reallocation' && <Field label="Цель назначения"><select className={fieldClass} required value={draft.destinationGoalId} onChange={e => patch({ destinationGoalId: e.target.value })}><option value="">Выбери другую цель</option>{goals.filter(g => g.id !== draft.goalId).map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>}
    {draft.kind === 'refund' && <Field label="Исходный расход"><select className={fieldClass} required value={draft.originalId} onChange={e => patch({ originalId: e.target.value })}><option value="">Выбери покупку</option>{finance.transactions.filter(t => !t.deleted && ['expense', 'goal_purchase'].includes(t.kind) && t.currency === draft.currency).map(t => <option key={t.id} value={t.id}>{t.date} · {money(t.amount, t.currency)} · {t.note || 'Расход'}</option>)}</select></Field>}
    <Field label="Комментарий (необязательно)"><textarea className={fieldClass} maxLength={4000} value={draft.note} onChange={e => patch({ note: e.target.value })} /></Field>
    <ErrorText text={error} /><Submit>Сохранить операцию</Submit><GhostButton onClick={onCancel}>Отмена</GhostButton>
  </form>;
}

function PlanForm({ finance, month, currency, onSave }: { finance: FinanceState; month: string; currency: Currency; onSave: (p: MonthPlan) => boolean }) {
  const initial = finance.plans[planKey(month, currency)];
  const [income, setIncome] = useState(amountText(initial?.income));
  const [expense, setExpense] = useState(amountText(initial?.expense));
  const [limits, setLimits] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(initial?.limits ?? {}).map(([k, v]) => [k, amountText(v)])));
  const [targets, setTargets] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(initial?.goalTargets ?? {}).map(([k, v]) => [k, amountText(v)])));
  const [error, setError] = useState('');
  const previous = finance.plans[planKey(shiftMonth(month, -1), currency)];
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const all = [income, expense, ...Object.values(limits), ...Object.values(targets)];
    if (all.some(s => s.trim() && parseMoney(s) === null)) return setError('Проверь суммы: неотрицательные числа, максимум два знака после запятой.');
    const mapped = (values: Record<string, string>) => Object.fromEntries(Object.entries(values).filter(([, s]) => s.trim()).map(([k, v]) => [k, parseMoney(v)!]));
    onSave({ month, currency, income: income.trim() ? parseMoney(income) : null, expense: expense.trim() ? parseMoney(expense) : null, limits: mapped(limits), goalTargets: mapped(targets), revision: (initial?.revision ?? 0) + 1, updatedAt: new Date().toISOString() });
  };
  return <form className="space-y-3" onSubmit={submit}><h2 className="text-lg font-bold">План месяца</h2><p className="text-sm text-ink/70">Пусто — план не задан, это не ноль. Общий лимит имеет приоритет над суммой категорий. Изменения сохраняются с версией, в том числе для прошлого месяца.</p>
    {previous && <GhostButton onClick={() => { setIncome(amountText(previous.income)); setExpense(amountText(previous.expense)); setLimits(Object.fromEntries(Object.entries(previous.limits).map(([k, v]) => [k, amountText(v)]))); setTargets(Object.fromEntries(Object.entries(previous.goalTargets).map(([k, v]) => [k, amountText(v)]))); }}>Заполнить из прошлого плана (без операций)</GhostButton>}
    <Field label={`Ожидаемый доход (${currency})`}><input className={fieldClass} inputMode="decimal" value={income} onChange={e => setIncome(e.target.value)} /></Field>
    <Field label={`Общий лимит расходов (${currency})`}><input className={fieldClass} inputMode="decimal" value={expense} onChange={e => setExpense(e.target.value)} /></Field>
    {finance.categories.map(c => <Field key={c.id} label={`Лимит: ${c.name}${c.archived ? ' (архив)' : ''}`}><input className={fieldClass} inputMode="decimal" value={limits[c.id] ?? ''} onChange={e => setLimits({ ...limits, [c.id]: e.target.value })} /></Field>)}
    {finance.goals.filter(g => g.currency === currency).map(g => <Field key={g.id} label={`План пополнения: ${g.name}`}><input className={fieldClass} inputMode="decimal" value={targets[g.id] ?? ''} onChange={e => setTargets({ ...targets, [g.id]: e.target.value })} /></Field>)}
    <ErrorText text={error} /><Submit>Сохранить план</Submit>
    <details><summary className="min-h-11 cursor-pointer py-3">Версии плана ({initial?.revision ?? 0})</summary>{finance.planRevisions.filter(p => p.month === month && p.currency === currency).map(p => <p key={p.revision} className="text-sm">v{p.revision} · {p.updatedAt} · доход {p.income === null ? 'не задан' : money(p.income, currency)} · общий лимит {p.expense === null ? 'не задан' : money(p.expense, currency)}</p>)}</details>
  </form>;
}

function GoalForm({ initial, currency, onSave }: { initial?: FinanceGoal; currency: Currency; onSave: (g: FinanceGoal) => boolean }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [target, setTarget] = useState(amountText(initial?.target));
  const [balance, setBalance] = useState(amountText(initial?.initial ?? 0));
  const [goalId, setGoalId] = useState(initial?.id ?? id());
  const [error, setError] = useState('');
  return <form className="space-y-3" onSubmit={e => { e.preventDefault(); const t = parseMoney(target), b = parseMoney(balance); if (!t || b === null) return setError('Укажи положительную цель и неотрицательный исходный остаток.'); if (onSave({ id: goalId, name: name.trim(), target: t, initial: b, currency, archived: initial?.archived ?? false }) && !initial) { setGoalId(id()); setName(''); setTarget(''); setBalance('0'); setError(''); } }}>
    <Field label="Название цели"><input className={fieldClass} required maxLength={160} value={name} onChange={e => setName(e.target.value)} /></Field>
    <Field label={`Целевая сумма (${currency})`}><input className={fieldClass} inputMode="decimal" required value={target} onChange={e => setTarget(e.target.value)} /></Field>
    <Field label="Исходно выделено (не новый доход)"><input className={fieldClass} inputMode="decimal" required value={balance} onChange={e => setBalance(e.target.value)} /></Field>
    <ErrorText text={error} /><Submit>Сохранить цель</Submit>{initial && <GhostButton onClick={() => onSave({ ...initial, archived: !initial.archived })}>{initial.archived ? 'Вернуть из архива' : 'Архивировать цель'}</GhostButton>}
  </form>;
}

function CommitmentRow({ finance, commitment: c }: { finance: FinanceState; commitment: Commitment }) {
  const paid = commitmentPaid(finance, c.id);
  const status = c.state === 'cancelled' ? 'отменён' : paid >= c.amount ? 'оплачен' : paid > 0 ? 'частично оплачен' : c.state === 'unknown' ? 'неизвестно' : c.state === 'transferred' ? 'перенесён' : 'запланирован, оплата не подтверждена';
  return <div className="py-2 text-sm space-y-1"><b className="break-words">{c.name}</b><p>{c.dueDate} · {status}</p><p>План {money(c.amount, c.currency)} · подтверждено {money(paid, c.currency)} · осталось по плану {money(Math.max(0, c.amount - paid), c.currency)}</p></div>;
}

function CommitmentForm({ initial, month, currency, onSave }: { initial?: Commitment; month: string; currency: Currency; onSave: (c: Commitment) => boolean }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [amount, setAmount] = useState(amountText(initial?.amount));
  const [date, setDate] = useState(initial?.dueDate ?? `${month}-01`);
  const [status, setStatus] = useState<Commitment['state']>(initial?.state ?? 'planned');
  const [entryId, setEntryId] = useState(initial?.id ?? id());
  const [error, setError] = useState('');
  return <form className="space-y-3" onSubmit={e => { e.preventDefault(); const value = parseMoney(amount); if (!value) return setError('Нужна положительная сумма.'); if (onSave({ id: entryId, name: name.trim(), amount: value, currency, dueDate: date, state: status, revision: (initial?.revision ?? 0) + 1 }) && !initial) { setEntryId(id()); setName(''); setAmount(''); setError(''); } }}>
    <Field label="Название платежа"><input className={fieldClass} maxLength={160} required value={name} onChange={e => setName(e.target.value)} /></Field>
    <Field label={`Плановая сумма (${currency})`}><input className={fieldClass} inputMode="decimal" required value={amount} onChange={e => setAmount(e.target.value)} /></Field>
    <Field label="Срок платежа"><input className={fieldClass} type="date" required value={date} onChange={e => setDate(e.target.value)} /></Field>
    <Field label="Состояние"><select className={fieldClass} value={status} onChange={e => setStatus(e.target.value as Commitment['state'])}><option value="planned">Планируется</option><option value="cancelled">Отменён</option><option value="transferred">Перенесён (выбери новый срок)</option><option value="unknown">Неизвестно</option></select></Field><ErrorText text={error} /><Submit>Сохранить платёж</Submit>
  </form>;
}

function AllocationForm({ finance, commitment, onSave }: { finance: FinanceState; commitment: Commitment; onSave: (c: FinanceCommand) => boolean }) {
  const [transactionId, setTransactionId] = useState('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  return <div className="space-y-3 mt-4"><form className="space-y-3" onSubmit={e => { e.preventDefault(); const value = parseMoney(amount); if (!value) return setError('Укажи сумму распределения.'); if (onSave({ type: 'allocate', allocation: { id: id(), transactionId, commitmentId: commitment.id, amount: value } })) { setAmount(''); setError(''); } }}>
    <Field label="Записанный расход"><select className={fieldClass} required value={transactionId} onChange={e => setTransactionId(e.target.value)}><option value="">Выбери расход</option>{finance.transactions.filter(t => !t.deleted && ['expense', 'goal_purchase'].includes(t.kind) && t.currency === commitment.currency).map(t => <option value={t.id} key={t.id}>{t.date} · {money(t.amount, t.currency)} · {t.note || 'Расход'}</option>)}</select></Field>
    <Field label="Часть суммы на этот платёж"><input className={fieldClass} inputMode="decimal" required value={amount} onChange={e => setAmount(e.target.value)} /></Field><ErrorText text={error} /><Submit>Связать оплату</Submit>
  </form>{finance.allocations.filter(a => a.commitmentId === commitment.id).map(a => <div key={a.id} className="flex flex-wrap items-center gap-2 text-sm">{money(a.amount, commitment.currency)}<GhostButton onClick={() => onSave({ type: 'removeAllocation', id: a.id })}>Убрать связь оплаты</GhostButton></div>)}</div>;
}

function CategoryEditor({ finance, onSave }: { finance: FinanceState; onSave: (c: FinanceCommand) => boolean }) {
  const [name, setName] = useState('');
  return <details><summary className="min-h-11 cursor-pointer py-3 font-semibold">Категории</summary><form className="space-y-3" onSubmit={e => { e.preventDefault(); if (onSave({ type: 'category', category: { id: id(), name: name.trim(), archived: false } })) setName(''); }}><Field label="Новая категория"><input className={fieldClass} maxLength={100} required value={name} onChange={e => setName(e.target.value)} /></Field><Submit>Добавить категорию</Submit></form>{finance.categories.map(c => <div className="flex flex-wrap items-center gap-2 py-2 text-sm" key={c.id}><span className="break-words">{c.name}</span><GhostButton onClick={() => { const next = prompt('Название категории', c.name); if (next !== null) onSave({ type: 'category', category: { ...c, name: next.trim() } }); }}>Переименовать</GhostButton><GhostButton onClick={() => onSave({ type: 'category', category: { ...c, archived: !c.archived } })}>{c.archived ? 'Вернуть' : 'В архив'}</GhostButton></div>)}</details>;
}

function ReflectionForm({ initial, onSave }: { initial: string; onSave: (text: string) => boolean }) {
  const [text, setText] = useState(initial);
  return <form onSubmit={e => { e.preventDefault(); onSave(text.trim()); }} className="space-y-3"><Field label="Какое финансовое решение хочется сохранить на следующий месяц? (необязательно)"><textarea className={fieldClass} maxLength={4000} value={text} onChange={e => setText(e.target.value)} /></Field><Submit>Сохранить заметку</Submit></form>;
}
function TimezoneForm({ current, onSave }: { current: string; onSave: (text: string) => boolean }) {
  const [value, setValue] = useState(current);
  return <form className="space-y-3" onSubmit={e => { e.preventDefault(); onSave(value.trim()); }}><Field label="Часовой пояс IANA"><input className={fieldClass} value={value} onChange={e => setValue(e.target.value)} required /></Field><p className="text-sm text-ink/70">Например Europe/Moscow. Даты уже введённых операций не меняются.</p><Submit>Сохранить часовой пояс</Submit></form>;
}
