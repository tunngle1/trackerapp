import { cloneElement, useId, useState, type FormEvent, type ReactElement, type ReactNode } from 'react';
import { toast } from 'sonner';
import { ArrowLeft, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useStore } from '../store';
import { Badge, Card, Disclosure, GhostButton, InlineConfirm, ModalSheet, PrimaryButton, ProgressBar, SegmentedControl } from '../components/ui';
import { downloadJson } from '../export';
import { formatDateRu, formatMonthRu, timezoneLabel } from '../labels';

const CURRENCY_LABELS: Record<Currency, string> = {
  RUB: '₽ — Российский рубль',
  USD: '$ — Доллар США',
  EUR: '€ — Евро',
};
import {
  CURRENCIES, PURCHASE_STATUS_LABELS, TRANSACTION_LABELS, categoryNet, commitmentPaid, financeToday, goalBalance, money,
  monthSummary, parseMoney, planKey, validateFinance,
  type Commitment, type Currency, type FinanceCommand, type FinanceGoal, type FinancePurchase, type FinanceState, type MonthPlan, type PurchaseStatus, type Transaction, type TransactionKind,
} from '../finance';

const TABS = [
  { id: 'overview' as const, label: 'Обзор' },
  { id: 'operations' as const, label: 'Операции' },
  { id: 'plan' as const, label: 'План' },
  { id: 'goals' as const, label: 'Цели' },
];

const KIND_HINTS: Record<TransactionKind, string> = {
  income: 'Увеличивает записанный доход месяца.',
  expense: 'Увеличивает расходы месяца. Можно связать с обязательным платежом.',
  refund: 'Уменьшает чистые расходы в дату фактического возврата.',
  transfer: 'Перевод между своими счетами не влияет на доход и расход.',
  allocation: 'Выделение уже имеющихся денег на цель — не считается новым доходом.',
  deposit: 'Реальное пополнение цели за период.',
  withdrawal: 'Снятие средств с цели.',
  reallocation: 'Перенос между целями не меняет общий накопленный остаток.',
  goal_purchase: 'Создаёт один расход и одновременно списывает выделенные средства цели.',
  loan: 'Полученный заём не считается доходом.',
  repayment: 'Погашение тела долга учитывается отдельно; проценты и комиссии — как расход.',
};

const amountText = (value: number | null | undefined) => (value == null ? '' : String(value / 100));
const id = () => crypto.randomUUID();
const fieldClass = 'mt-1 block w-full min-w-0 min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 text-base font-normal';

function Field({ label, children }: { label: string; children: ReactElement<{ id?: string }> }) {
  const fieldId = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={fieldId} className="block text-sm font-semibold text-ink/85">
        {label}
      </label>
      {cloneElement(children, { id: fieldId })}
    </div>
  );
}

function Submit({ children }: { children: ReactNode }) {
  return (
    <button type="submit" className="min-h-12 w-full rounded-2xl bg-teal-700 hover:bg-teal-800 px-4 py-3 font-bold text-white transition">
      {children}
    </button>
  );
}

function ErrorText({ text }: { text: string }) {
  return text ? <p role="alert" className="text-sm text-red-700 font-semibold">{text}</p> : null;
}

function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split('-').map(Number);
  const date = new Date(y, m - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export default function Finance({ onBack }: { onBack?: () => void }) {
  const { state, cloud, dispatch } = useStore();
  const finance = state.finance;
  const today = financeToday(finance.timezone);
  const currentMonth = today.slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const [currency, setCurrency] = useState<Currency>('RUB');
  const [tab, setTab] = useState<'overview' | 'operations' | 'plan' | 'goals'>('overview');
  const [editing, setEditing] = useState<Transaction | 'new' | null>(null);
  const [prefillPurchase, setPrefillPurchase] = useState<FinancePurchase | null>(null);
  const [kindFilter, setKindFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [message, setMessage] = useState('');

  const summary = monthSummary(finance, month, currency);
  const plan = finance.plans[planKey(month, currency)];
  const future = month > currentMonth;
  const isCurrentIncomplete = month === currentMonth;

  const commit = (command: FinanceCommand): boolean => {
    const error = validateFinance(finance, command);
    const okMsg = cloud.phase === 'connected' ? 'Сохранено (ожидает синхронизации).' : 'Сохранено на этом устройстве.';
    setMessage(error ?? okMsg);
    if (error) {
      toast.error(error, { id: 'finance-status' });
      return false;
    }
    dispatch({ type: 'FINANCE', command });
    if (command.type !== 'enable') toast.success(okMsg, { id: 'finance-status', duration: 2200 });
    return true;
  };

  const rows = summary.rows
    .filter(
      t =>
        (!kindFilter || t.kind === kindFilter) &&
        (!categoryFilter || t.categoryId === categoryFilter) &&
        (!from || t.date >= from) &&
        (!to || t.date <= to),
    )
    .sort((a, b) => b.date.localeCompare(a.date));

  const commitments = finance.commitments
    .filter(c => c.dueDate.startsWith(`${month}-`) && c.currency === currency)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const exportMonth = () =>
    downloadJson(`mewego-finance-${month}-${currency}.json`, {
      version: 1,
      timezone: finance.timezone,
      month,
      currency,
      filters: {
        fromInclusive: from || `${month}-01`,
        toInclusive: to || null,
        endExclusive: to ? null : `${shiftMonth(month, 1)}-01`,
        type: kindFilter || null,
        categoryId: categoryFilter || null,
      },
      transactions: rows,
      transactionRevisions: finance.transactionRevisions.filter(t => rows.some(r => r.id === t.id)),
      goals: finance.goals.filter(g => g.currency === currency).map(g => ({ ...g, recordedBalance: goalBalance(finance, g.id) })),
      plan,
      planRevisions: finance.planRevisions.filter(p => p.month === month && p.currency === currency),
      commitments,
      allocations: finance.allocations.filter(a => rows.some(t => t.id === a.transactionId)),
      purchases: finance.purchases.filter(p => p.currency === currency),
    });

  const elapsedDay = Number(today.slice(8, 10));
  const [ymY, ymM] = month.split('-').map(Number);
  const totalDaysInMonth = new Date(ymY, ymM, 0).getDate();

  return (
    <section className="finance-screen px-4 pt-4 pb-6 space-y-3.5">
      {onBack && (
        <GhostButton onClick={onBack}>
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Назад в настройки</span>
        </GhostButton>
      )}

      {!finance.enabled ? (
        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-xl font-black text-ink">Мои деньги</h1>
            <Badge tone="neutral">По желанию</Badge>
          </div>
          <p className="text-sm text-ink/70">
            Учитывай только цели или добавляй операции, план и обязательные платежи. Разные валюты не суммируются, записи не влияют на XP.
          </p>
          <GhostButton className="w-full" onClick={() => commit({ type: 'enable', enabled: true })}>
            Подключить мои деньги
          </GhostButton>
        </Card>
      ) : (
        <>
          <Card className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h1 className="text-xl font-black text-ink">Мои деньги</h1>
            </div>
            <p className="text-xs text-ink/60">Добровольные записи, а не банковский баланс. Они не влияют на XP и игру.</p>

            <div className="grid grid-cols-[44px_1fr_44px] gap-2 items-end">
              <button
                type="button"
                aria-label="Предыдущий месяц"
                className="min-h-11 rounded-xl border border-ink/20 bg-white flex items-center justify-center"
                onClick={() => { setMonth(shiftMonth(month, -1)); setEditing(null); }}
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <div className="text-center font-black text-lg text-ink" aria-label="Месяц">
                {formatMonthRu(month)}
              </div>
              <button
                type="button"
                aria-label="Следующий месяц"
                className="min-h-11 rounded-xl border border-ink/20 bg-white flex items-center justify-center"
                onClick={() => { setMonth(shiftMonth(month, 1)); setEditing(null); }}
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 items-end">
              <GhostButton onClick={() => { setMonth(currentMonth); setEditing(null); }}>
                Текущий месяц
              </GhostButton>
              <Field label="Валюта">
                <select
                  className={fieldClass}
                  value={currency}
                  onChange={e => { setCurrency(e.target.value as Currency); setEditing(null); }}
                >
                  {CURRENCIES.map(c => <option key={c} value={c}>{CURRENCY_LABELS[c]}</option>)}
                </select>
              </Field>
            </div>
          </Card>

          <SegmentedControl
            ariaLabel="Раздел финансов"
            options={TABS}
            value={tab}
            onChange={v => { setTab(v); setEditing(null); }}
          />

          {future && (
            <Card className="p-3.5 bg-amber-50 border-amber-200 text-sm text-amber-950">
              Запланируй доходы, расходы и платежи на этот месяц.
            </Card>
          )}
          {message && (
            <p role="status" className="sr-only">
              {message}
            </p>
          )}

          {tab === 'overview' && !future && (
            <div className="space-y-3.5">
              <PrimaryButton
                onClick={() => { setPrefillPurchase(null); setEditing('new'); }}
                className="inline-flex items-center justify-center gap-2"
              >
                <Plus className="w-5 h-5 shrink-0" />
                <span>Добавить операцию</span>
              </PrimaryButton>
              {!summary.rows.length ? (
                <Card className="p-5 text-center text-sm text-ink/70">Добавь первый доход или расход.</Card>
              ) : (
                <Card className="p-4">
                  <dl className="divide-y divide-ink/8">
                    {(
                      [
                        ['Записанные доходы', summary.income, true],
                        ['Расходы за вычетом возвратов', summary.net, true],
                        ['Разница записей, не остаток счёта', summary.difference, true],
                        ['Расходы до возвратов', summary.gross, false],
                        ['Возвраты в этом месяце', summary.refunds, false],
                        ['Выделено из имевшихся денег', summary.allocated, false],
                        ['Чистые пополнения целей', summary.netDeposits, false],
                      ] as [string, number, boolean][]
                    ).map(([label, amount, primary]) => (
                      <div key={label} className="flex flex-wrap justify-between items-baseline gap-2 py-2.5">
                        <dt className={`text-xs min-[390px]:text-sm ${primary ? 'font-semibold text-ink' : 'text-ink/65'}`}>{label}</dt>
                        <dd className={`tabular-nums break-words ${primary ? 'font-black text-base text-teal-900' : 'font-semibold text-sm text-ink/80'}`}>
                          {money(amount, currency)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </Card>
              )}

              {summary.net < 0 && (
                <Card className="p-3.5 bg-sky-50 border-sky-200 text-sm text-sky-950">
                  Возвраты за этот месяц превышают расходы. Исходные покупки могли быть записаны раньше.
                </Card>
              )}

              <Card className="p-4 space-y-3">
                <h2 className="text-base font-black text-ink">План и факт</h2>
                <div className="text-sm space-y-1.5">
                  <div>
                    {plan?.income == null && 'План доходов ещё не задан. '}
                    {!summary.rows.length && 'Поступления пока не записаны.'}
                    {(plan?.income != null || summary.rows.length > 0) && (
                      <>
                        <span className="text-ink/65">Доход:</span> план{' '}
                        <b>{plan?.income == null ? 'не задан' : money(plan.income, currency)}</b>
                        {summary.rows.length > 0 && <> · записано <b>{money(summary.income, currency)}</b></>}.
                      </>
                    )}
                  </div>
                  <div>
                    {summary.limit === null && 'План расходов ещё не задан. '}
                    {!summary.rows.length && 'Расходы пока не записаны.'}
                    {(summary.limit !== null || summary.rows.length > 0) && (
                      <>
                        <span className="text-ink/65">Расходы:</span> план{' '}
                        <b>{summary.limit === null ? 'не задан' : money(summary.limit, currency)}</b>
                        {summary.rows.length > 0 && <> · факт <b>{money(summary.net, currency)}</b></>}.
                      </>
                    )}
                  </div>
                </div>
                {summary.limit !== null && summary.limit > 0 && summary.rows.length > 0 && (
                  <ProgressBar
                    value={Math.max(0, summary.net)}
                    max={summary.limit}
                    barClass={summary.remaining !== null && summary.remaining < 0 ? 'bg-orange-500' : 'bg-teal-600'}
                  />
                )}
                {summary.remaining !== null && summary.rows.length > 0 && (
                  <p className="text-sm font-medium">
                    {summary.remaining < 0 ? 'Превышение выбранного лимита, не долг' : 'Остаток выбранного лимита'}:{' '}
                    <b className="tabular-nums">{money(Math.abs(summary.remaining), currency)}</b>
                    {summary.percent !== null && ` · ${(summary.percent * 100).toFixed(1)}% плана`}.
                  </p>
                )}

                {Object.keys(plan?.limits ?? {}).length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-ink/8">
                    {Object.entries(plan?.limits ?? {}).map(([categoryId, limit]) => {
                      const fact = categoryNet(finance, month, currency, categoryId);
                      const catName = finance.categories.find(c => c.id === categoryId)?.name ?? 'Архивная категория';
                      return (
                        <div key={categoryId} className="text-xs space-y-1">
                          <div className="flex justify-between gap-2">
                            <span className="font-semibold text-ink/80">{catName}</span>
                            <span className="tabular-nums">
                              {money(fact, currency)} / {money(limit, currency)}
                            </span>
                          </div>
                          {limit > 0 && <ProgressBar value={Math.max(0, fact)} max={limit} barClass={fact > limit ? 'bg-orange-500' : 'bg-teal-600'} className="h-1.5" />}
                        </div>
                      );
                    })}
                  </div>
                )}

                {Object.entries(plan?.goalTargets ?? {}).map(([goalId, target]) => (
                  <p key={goalId} className="text-xs text-ink/75">
                    <b>{finance.goals.find(g => g.id === goalId)?.name ?? 'Цель'}:</b> план пополнения {money(target, currency)} · чистые пополнения{' '}
                    {money(
                      summary.rows
                        .filter(t => t.goalId === goalId && ['deposit', 'withdrawal', 'goal_purchase'].includes(t.kind))
                        .reduce((sum, t) => sum + (t.kind === 'deposit' ? t.amount : -t.amount), 0),
                      currency,
                    )}
                    . Выделение имевшихся денег и переносы не входят.
                  </p>
                ))}
              </Card>

              <Card className="p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-black text-ink">Сравнение с прошлым месяцем</h2>
                  {isCurrentIncomplete && <Badge tone="amber">Текущий месяц ещё не завершён</Badge>}
                </div>
                {(() => {
                  const prevMonth = shiftMonth(month, -1);
                  const prev = monthSummary(finance, prevMonth, currency);
                  if (!prev.rows.length) {
                    return <p className="text-sm text-ink/65">Пока недостаточно данных для сравнения с прошлым месяцем.</p>;
                  }
                  const delta = (now: number, before: number) => {
                    const d = now - before;
                    return d === 0 ? 'без изменений' : `${d > 0 ? '+' : '−'}${money(Math.abs(d), currency)}`;
                  };
                  return (
                    <>
                      {isCurrentIncomplete && (
                        <p className="text-xs text-ink/65">
                          Текущий месяц ещё идёт — его итог показан справочно и не равен полному прошлому месяцу.
                        </p>
                      )}
                      <div className="divide-y divide-ink/10 text-sm">
                        <div className="flex flex-wrap justify-between gap-2 py-2.5">
                          <span className="text-ink/75">Доходы: {formatMonthRu(prevMonth)} → {formatMonthRu(month)}</span>
                          <b className="tabular-nums">{money(prev.income, currency)} → {money(summary.income, currency)} ({delta(summary.income, prev.income)})</b>
                        </div>
                        <div className="flex flex-wrap justify-between gap-2 py-2.5">
                          <span className="text-ink/75">Расходы за вычетом возвратов</span>
                          <b className="tabular-nums">{money(prev.net, currency)} → {money(summary.net, currency)} ({delta(summary.net, prev.net)})</b>
                        </div>
                        <div className="flex flex-wrap justify-between gap-2 py-2.5">
                          <span className="text-ink/75">Разница записей</span>
                          <b className="tabular-nums">{money(prev.difference, currency)} → {money(summary.difference, currency)} ({delta(summary.difference, prev.difference)})</b>
                        </div>
                        <div className="flex flex-wrap justify-between gap-2 py-2.5">
                          <span className="text-ink/75">Чистые пополнения целей</span>
                          <b className="tabular-nums">{money(prev.netDeposits, currency)} → {money(summary.netDeposits, currency)} ({delta(summary.netDeposits, prev.netDeposits)})</b>
                        </div>
                      </div>
                    </>
                  );
                })()}
              </Card>

              <Card className="p-4 space-y-2.5">
                <h2 className="text-base font-black text-ink">Предстоящие платежи</h2>
                {!commitments.length && <p className="text-sm text-ink/65">Нет запланированных платежей на этот месяц.</p>}
                {commitments.map(c => <CommitmentRow key={c.id} finance={finance} commitment={c} />)}
              </Card>

              {summary.rows.length > 0 && (
                <Card className="p-4">
                  <ReflectionForm key={month} initial={finance.reflections[month] ?? ''} onSave={text => commit({ type: 'reflection', month, text })} />
                </Card>
              )}
            </div>
          )}

          {tab === 'operations' && !future && (
            <div className="space-y-4">
              <PrimaryButton onClick={() => { setPrefillPurchase(null); setEditing('new'); }}>
                Добавить операцию
              </PrimaryButton>

              <Disclosure summary="Фильтры">
                <div className="space-y-3 pt-2">
                  <Field label="Тип">
                    <select className={fieldClass} value={kindFilter} onChange={e => setKindFilter(e.target.value)}>
                      <option value="">Все типы</option>
                      {Object.entries(TRANSACTION_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </Field>
                  <Field label="Категория">
                    <select className={fieldClass} value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
                      <option value="">Все категории</option>
                      {finance.categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </Field>
                  <div className="grid grid-cols-1 min-[390px]:grid-cols-2 gap-2">
                    <Field label="С даты"><input className={fieldClass} type="date" value={from} onChange={e => setFrom(e.target.value)} /></Field>
                    <Field label="По дату включительно"><input className={fieldClass} type="date" value={to} onChange={e => setTo(e.target.value)} /></Field>
                  </div>
                </div>
              </Disclosure>

              {!rows.length ? (
                <Card className="p-4 text-sm text-ink/65">Добавь первый доход или расход.</Card>
              ) : (
                <ul className="space-y-3">
                  {rows.map(t => (
                    <li key={t.id}>
                      <Card className="p-4 space-y-2.5">
                        <div className="flex flex-wrap justify-between items-center gap-2">
                          <Badge tone={t.kind === 'income' ? 'teal' : t.kind === 'refund' ? 'sky' : 'neutral'}>
                            {TRANSACTION_LABELS[t.kind]}
                          </Badge>
                          <b className="text-base tabular-nums">{money(t.amount, t.currency)}</b>
                        </div>
                        <p className="text-xs text-ink/65 tabular-nums">
                          {formatDateRu(t.date)} · {finance.categories.find(c => c.id === t.categoryId)?.name ?? 'Без категории'} · версия {t.revision}
                        </p>
                        {t.note && <p className="break-words text-sm text-ink/85">{t.note}</p>}
                        <div className="flex flex-wrap gap-2 pt-1">
                          <GhostButton onClick={() => setEditing(t)} className="!min-h-10 text-xs">
                            Изменить
                          </GhostButton>
                          <InlineConfirm
                            label="Удалить"
                            confirmText="Итоги пересчитаются, версия останется в истории."
                            danger
                            onConfirm={() =>
                              commit({
                                type: 'transaction',
                                transaction: { ...t, deleted: true, revision: t.revision + 1, updatedAt: new Date().toISOString() },
                              })
                            }
                            className="text-xs"
                          />
                        </div>
                        <Disclosure summary="История операции">
                          <div className="space-y-1 pt-1 text-xs text-ink/75">
                            {finance.transactionRevisions.filter(r => r.id === t.id).map(r => (
                              <p key={r.revision}>
                                v{r.revision} · {formatDateRu(r.date)} · {TRANSACTION_LABELS[r.kind]} · {money(r.amount, r.currency)} · {r.note}
                              </p>
                            ))}
                            <p className="font-semibold">Текущая версия: {t.revision}</p>
                          </div>
                        </Disclosure>
                      </Card>
                    </li>
                  ))}
                </ul>
              )}

              <Disclosure summary="Удалённые операции">
                <div className="space-y-2 pt-2">
                  {finance.transactions
                    .filter(t => t.deleted && t.date.startsWith(month) && t.currency === currency)
                    .map(t => (
                      <div key={t.id} className="rounded-xl bg-cream-dark/40 p-2.5 text-xs space-y-1">
                        <div>{formatDateRu(t.date)} · {TRANSACTION_LABELS[t.kind]} · {money(t.amount, currency)} · удалена в v{t.revision}</div>
                        {finance.transactionRevisions.filter(r => r.id === t.id).map(r => (
                          <p key={r.revision} className="text-ink/65">
                            v{r.revision} · {formatDateRu(r.date)} · {money(r.amount, r.currency)} · {r.note}
                          </p>
                        ))}
                      </div>
                    ))}
                </div>
              </Disclosure>
            </div>
          )}

          {tab === 'plan' && (
            <div className="space-y-4">
              <Card className="p-4">
                <PlanForm
                  key={`${month}:${currency}:${plan?.revision ?? 0}`}
                  finance={finance}
                  month={month}
                  currency={currency}
                  onSave={p => commit({ type: 'plan', plan: p })}
                />
              </Card>

              <Card className="p-4 space-y-3">
                <div>
                  <h2 className="text-base font-black text-ink">Обязательные платежи</h2>
                  <p className="text-xs text-ink/65 mt-0.5">
                    Дата срока не подтверждает оплату или долг. Факт связан только с записанным расходом.
                  </p>
                </div>
                {commitments.map(c => (
                  <div key={c.id} className="border-b border-ink/10 pb-4 space-y-2.5 last:border-b-0 last:pb-0">
                    <CommitmentRow finance={finance} commitment={c} />
                    <Disclosure summary="Изменить или распределить оплату">
                      <div className="pt-2 space-y-4">
                        <CommitmentForm
                          key={c.revision}
                          initial={c}
                          month={month}
                          currency={currency}
                          onSave={commitment => commit({ type: 'commitment', commitment })}
                        />
                        {!future && <AllocationForm finance={finance} commitment={c} onSave={command => commit(command)} />}
                      </div>
                    </Disclosure>
                  </div>
                ))}
                <Disclosure summary="Добавить плановый платёж">
                  <div className="pt-2">
                    <CommitmentForm month={month} currency={currency} onSave={commitment => commit({ type: 'commitment', commitment })} />
                  </div>
                </Disclosure>
              </Card>

              <Card className="p-4">
                <CategoryEditor finance={finance} onSave={command => commit(command)} />
              </Card>
            </div>
          )}

          {tab === 'goals' && !future && (
            <div className="space-y-4">
              <Card className="p-3.5 bg-cream-dark/45 text-xs text-ink/75">
                Выделение имеющихся денег — не новый доход. Перенос между целями не увеличивает общий остаток.
              </Card>

              {finance.goals
                .filter(g => g.currency === currency)
                .map(g => {
                  const bal = goalBalance(finance, g.id);
                  const pct = g.target > 0 ? Math.min(100, Math.round((bal / g.target) * 100)) : 0;
                  return (
                    <Card key={g.id} className="p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="font-bold text-base break-words">
                          {g.name}
                          {g.archived && ' · архив'}
                        </h2>
                        <Badge tone="teal">{pct}%</Badge>
                      </div>
                      <p className="text-sm font-semibold tabular-nums">
                        {money(bal, currency)} из {money(g.target, currency)}
                      </p>
                      <ProgressBar value={Math.max(0, bal)} max={Math.max(1, g.target)} barClass="bg-teal-600" />
                      <p className="text-xs text-ink/60">Выделено по всем записям, не баланс банка.</p>
                      <Disclosure summary="Изменить цель">
                        <div className="pt-2">
                          <GoalForm initial={g} currency={currency} onSave={goal => commit({ type: 'goal', goal })} />
                        </div>
                      </Disclosure>
                    </Card>
                  );
                })}

              <Card className="p-4">
                <Disclosure summary="Добавить цель">
                  <div className="pt-2">
                    <GoalForm currency={currency} onSave={goal => commit({ type: 'goal', goal })} />
                  </div>
                </Disclosure>
              </Card>

              <Card className="p-4 space-y-3">
                <div>
                  <h2 className="text-base font-black text-ink">Список покупок</h2>
                  <p className="text-xs text-ink/65 mt-0.5">
                    Отказ от покупки («Неактуально») не создаёт новых денег. Покупку из накоплений можно оформить как «Покупка из цели».
                  </p>
                </div>
                {finance.purchases.filter(p => p.currency === currency).map(p => (
                  <div key={p.id} className="rounded-2xl border border-ink/10 bg-cream-dark/35 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <b className="text-sm break-words">{p.name}</b>
                      <Badge tone={p.status === 'bought' ? 'teal' : p.status === 'irrelevant' ? 'stone' : 'amber'}>
                        {PURCHASE_STATUS_LABELS[p.status]}
                      </Badge>
                    </div>
                    <div className="text-xs text-ink/70 tabular-nums">
                      {p.amount != null ? money(p.amount, p.currency) : 'Сумма не указана'}
                      {p.goalId && ` · цель: ${finance.goals.find(g => g.id === p.goalId)?.name ?? '—'}`}
                    </div>
                    {p.note && <p className="text-xs text-ink/70 break-words">{p.note}</p>}
                    <div className="flex flex-wrap gap-2 pt-1">
                      <select
                        aria-label={`Статус покупки ${p.name}`}
                        value={p.status}
                        onChange={e => commit({ type: 'purchase', purchase: { ...p, status: e.target.value as PurchaseStatus, updatedAt: new Date().toISOString() } })}
                        className="min-h-9 rounded-xl border border-ink/15 bg-white px-2.5 text-xs font-semibold"
                      >
                        {Object.entries(PURCHASE_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                      {p.goalId && p.amount != null && p.status !== 'bought' && (
                        <GhostButton
                          onClick={() => {
                            setPrefillPurchase(p);
                            setTab('operations');
                            setEditing('new');
                          }}
                          className="!min-h-9 text-xs text-teal-800"
                        >
                          Оформить покупку из цели
                        </GhostButton>
                      )}
                      <InlineConfirm
                        label="Удалить"
                        danger
                        onConfirm={() => commit({ type: 'deletePurchase', id: p.id })}
                        className="text-xs"
                      />
                    </div>
                  </div>
                ))}
                <Disclosure summary="Добавить запланированную покупку">
                  <div className="pt-2">
                    <PurchaseForm finance={finance} currency={currency} onSave={purchase => commit({ type: 'purchase', purchase })} />
                  </div>
                </Disclosure>
              </Card>
            </div>
          )}

          <Disclosure summary="Настройки и экспорт данных">
            <div className="space-y-3 pt-2">
              <Disclosure summary={`Часовой пояс: ${timezoneLabel(finance.timezone)}`}>
                <TimezoneForm current={finance.timezone} onSave={timezone => commit({ type: 'timezone', timezone })} />
              </Disclosure>
              <GhostButton onClick={exportMonth} className="w-full">
                Экспорт месяца и выбранных операций
              </GhostButton>
              <p className="text-xs text-ink/65">
                Полный экспорт, включая ревизии и удалённые записи, доступен в настройках данных.
              </p>
              <GhostButton onClick={() => commit({ type: 'enable', enabled: false })} className="w-full">
                Скрыть модуль, сохранив записи
              </GhostButton>
            </div>
          </Disclosure>
          <ModalSheet
            open={Boolean(editing)}
            onClose={() => { setEditing(null); setPrefillPurchase(null); }}
            title={editing && editing !== 'new' ? 'Исправить операцию' : 'Новая операция'}
            subtitle={`${formatMonthRu(month)} · ${CURRENCY_LABELS[currency]}`}
          >
            {editing && (
              <TransactionForm
                key={editing === 'new' ? `new-${prefillPurchase?.id ?? 'plain'}` : editing.id}
                finance={finance}
                initial={editing === 'new' ? undefined : editing}
                prefillPurchase={editing === 'new' ? prefillPurchase ?? undefined : undefined}
                month={month}
                currency={currency}
                onCancel={() => { setEditing(null); setPrefillPurchase(null); }}
                onSave={transaction => {
                  if (commit({ type: 'transaction', transaction })) {
                    setEditing(null);
                    setPrefillPurchase(null);
                  }
                }}
              />
            )}
          </ModalSheet>
        </>
      )}
    </section>
  );
}

function TransactionForm({
  finance,
  initial,
  prefillPurchase,
  month,
  currency,
  onSave,
  onCancel,
}: {
  finance: FinanceState;
  initial?: Transaction;
  prefillPurchase?: FinancePurchase;
  month: string;
  currency: Currency;
  onSave: (t: Transaction) => void;
  onCancel: () => void;
}) {
  const today = financeToday(finance.timezone);
  const [draft, setDraft] = useState<Transaction>(
    () =>
      initial ?? {
        id: id(),
        kind: prefillPurchase ? 'goal_purchase' : 'expense',
        amount: prefillPurchase?.amount ?? 0,
        currency,
        date: month === today.slice(0, 7) ? today : `${month}-01`,
        categoryId: 'other',
        note: prefillPurchase?.name ?? '',
        goalId: prefillPurchase?.goalId ?? '',
        destinationGoalId: '',
        originalId: '',
        revision: 0,
        updatedAt: '',
      },
  );
  const [amount, setAmount] = useState(amountText(initial?.amount ?? prefillPurchase?.amount));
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

  return (
    <form onSubmit={submit} className="space-y-3">
      <Field label="Тип операции">
        <select className={fieldClass} value={draft.kind} onChange={e => patch({ kind: e.target.value as TransactionKind })}>
          {Object.entries(TRANSACTION_LABELS).map(([k, v]) => <option value={k} key={k}>{v}</option>)}
        </select>
      </Field>
      <p className="text-xs text-ink/65 bg-cream-dark/45 rounded-xl px-3 py-2">{KIND_HINTS[draft.kind]}</p>
      <Field label={`Сумма (${draft.currency})`}>
        <input className={fieldClass} inputMode="decimal" required value={amount} onChange={e => setAmount(e.target.value)} />
      </Field>
      <Field label="Фактическая дата">
        <input className={fieldClass} type="date" required max={today} min={initial ? undefined : `${month}-01`} value={draft.date} onChange={e => patch({ date: e.target.value })} />
      </Field>
      <Field label="Категория (необязательно)">
        <select className={fieldClass} value={draft.categoryId} onChange={e => patch({ categoryId: e.target.value })}>
          <option value="">Без категории</option>
          {finance.categories.filter(c => !c.archived || c.id === draft.categoryId).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Field>
      {['allocation', 'deposit', 'withdrawal', 'reallocation', 'goal_purchase'].includes(draft.kind) && (
        <Field label="Цель">
          <select className={fieldClass} required value={draft.goalId} onChange={e => patch({ goalId: e.target.value })}>
            <option value="">Выбери цель</option>
            {goals.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </Field>
      )}
      {draft.kind === 'reallocation' && (
        <Field label="Цель назначения">
          <select className={fieldClass} required value={draft.destinationGoalId} onChange={e => patch({ destinationGoalId: e.target.value })}>
            <option value="">Выбери другую цель</option>
            {goals.filter(g => g.id !== draft.goalId).map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </Field>
      )}
      {draft.kind === 'refund' && (
        <Field label="Исходный расход">
          <select className={fieldClass} required value={draft.originalId} onChange={e => patch({ originalId: e.target.value })}>
            <option value="">Выбери покупку</option>
            {finance.transactions
              .filter(t => !t.deleted && ['expense', 'goal_purchase'].includes(t.kind) && t.currency === draft.currency)
              .map(t => (
                <option key={t.id} value={t.id}>
                  {formatDateRu(t.date)} · {money(t.amount, t.currency)} · {t.note || 'Расход'}
                </option>
              ))}
          </select>
        </Field>
      )}
      <Field label="Комментарий (необязательно)">
        <textarea className={fieldClass} maxLength={4000} value={draft.note} onChange={e => patch({ note: e.target.value })} />
      </Field>
      <ErrorText text={error} />
      <Submit>Сохранить операцию</Submit>
      <GhostButton onClick={onCancel} className="w-full">Отмена</GhostButton>
    </form>
  );
}

function PlanForm({
  finance,
  month,
  currency,
  onSave,
}: {
  finance: FinanceState;
  month: string;
  currency: Currency;
  onSave: (p: MonthPlan) => boolean;
}) {
  const initial = finance.plans[planKey(month, currency)];
  const [income, setIncome] = useState(amountText(initial?.income));
  const [expense, setExpense] = useState(amountText(initial?.expense));
  const [limits, setLimits] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(initial?.limits ?? {}).map(([k, v]) => [k, amountText(v)])),
  );
  const [targets, setTargets] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(initial?.goalTargets ?? {}).map(([k, v]) => [k, amountText(v)])),
  );
  const [error, setError] = useState('');
  const previous = finance.plans[planKey(shiftMonth(month, -1), currency)];

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const all = [income, expense, ...Object.values(limits), ...Object.values(targets)];
    if (all.some(s => s.trim() && parseMoney(s) === null)) {
      return setError('Проверь суммы: неотрицательные числа, максимум два знака после запятой.');
    }
    const mapped = (values: Record<string, string>) =>
      Object.fromEntries(Object.entries(values).filter(([, s]) => s.trim()).map(([k, v]) => [k, parseMoney(v)!]));
    onSave({
      month,
      currency,
      income: income.trim() ? parseMoney(income) : null,
      expense: expense.trim() ? parseMoney(expense) : null,
      limits: mapped(limits),
      goalTargets: mapped(targets),
      revision: (initial?.revision ?? 0) + 1,
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <form className="space-y-3" onSubmit={submit}>
      <h2 className="text-base font-black text-ink">План месяца</h2>
      <p className="text-xs text-ink/70">
        Пусто — план не задан, это не ноль. Общий лимит имеет приоритет над суммой категорий. Изменения сохраняются с версией.
      </p>
      {previous && (
        <GhostButton
          className="w-full text-xs"
          onClick={() => {
            setIncome(amountText(previous.income));
            setExpense(amountText(previous.expense));
            setLimits(Object.fromEntries(Object.entries(previous.limits).map(([k, v]) => [k, amountText(v)])));
            setTargets(Object.fromEntries(Object.entries(previous.goalTargets).map(([k, v]) => [k, amountText(v)])));
          }}
        >
          Заполнить из прошлого плана (без операций)
        </GhostButton>
      )}
      <Field label={`Ожидаемый доход (${currency})`}>
        <input className={fieldClass} inputMode="decimal" value={income} onChange={e => setIncome(e.target.value)} />
      </Field>
      <Field label={`Общий лимит расходов (${currency})`}>
        <input className={fieldClass} inputMode="decimal" value={expense} onChange={e => setExpense(e.target.value)} />
      </Field>
      {finance.categories.map(c => (
        <Field key={c.id} label={`Лимит: ${c.name}${c.archived ? ' (архив)' : ''}`}>
          <input className={fieldClass} inputMode="decimal" value={limits[c.id] ?? ''} onChange={e => setLimits({ ...limits, [c.id]: e.target.value })} />
        </Field>
      ))}
      {finance.goals
        .filter(g => g.currency === currency)
        .map(g => (
          <Field key={g.id} label={`План пополнения: ${g.name}`}>
            <input className={fieldClass} inputMode="decimal" value={targets[g.id] ?? ''} onChange={e => setTargets({ ...targets, [g.id]: e.target.value })} />
          </Field>
        ))}
      <ErrorText text={error} />
      <Submit>Сохранить план</Submit>
      <Disclosure summary={`Версии плана (${initial?.revision ?? 0})`}>
        <div className="space-y-1 pt-1 text-xs text-ink/75">
          {finance.planRevisions
            .filter(p => p.month === month && p.currency === currency)
            .map(p => (
              <p key={p.revision}>
                v{p.revision} · {p.updatedAt} · доход {p.income === null ? 'не задан' : money(p.income, currency)} · общий лимит{' '}
                {p.expense === null ? 'не задан' : money(p.expense, currency)}
              </p>
            ))}
        </div>
      </Disclosure>
    </form>
  );
}

function GoalForm({ initial, currency, onSave }: { initial?: FinanceGoal; currency: Currency; onSave: (g: FinanceGoal) => boolean }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [target, setTarget] = useState(amountText(initial?.target));
  const [balance, setBalance] = useState(amountText(initial?.initial ?? 0));
  const [goalId, setGoalId] = useState(initial?.id ?? id());
  const [error, setError] = useState('');

  return (
    <form
      className="space-y-3"
      onSubmit={e => {
        e.preventDefault();
        const t = parseMoney(target);
        const b = parseMoney(balance);
        if (!t || b === null) return setError('Укажи положительную цель и неотрицательный исходный остаток.');
        if (onSave({ id: goalId, name: name.trim(), target: t, initial: b, currency, archived: initial?.archived ?? false }) && !initial) {
          setGoalId(id());
          setName('');
          setTarget('');
          setBalance('0');
          setError('');
        }
      }}
    >
      <Field label="Название цели">
        <input className={fieldClass} required maxLength={160} value={name} onChange={e => setName(e.target.value)} />
      </Field>
      <Field label={`Целевая сумма (${currency})`}>
        <input className={fieldClass} inputMode="decimal" required value={target} onChange={e => setTarget(e.target.value)} />
      </Field>
      <Field label="Исходно выделено (не новый доход)">
        <input className={fieldClass} inputMode="decimal" required value={balance} onChange={e => setBalance(e.target.value)} />
      </Field>
      <ErrorText text={error} />
      <Submit>Сохранить цель</Submit>
      {initial && (
        <GhostButton className="w-full" onClick={() => onSave({ ...initial, archived: !initial.archived })}>
          {initial.archived ? 'Вернуть из архива' : 'Архивировать цель'}
        </GhostButton>
      )}
    </form>
  );
}

function PurchaseForm({ finance, currency, onSave }: { finance: FinanceState; currency: Currency; onSave: (p: FinancePurchase) => boolean }) {
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [status, setStatus] = useState<PurchaseStatus>('want');
  const [goalId, setGoalId] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const goals = finance.goals.filter(g => g.currency === currency && !g.archived);

  return (
    <form
      className="space-y-3"
      onSubmit={e => {
        e.preventDefault();
        const parsed = amount.trim() ? parseMoney(amount) : null;
        if (amount.trim() && !parsed) return setError('Укажи положительную сумму или оставь поле пустым.');
        if (onSave({ id: id(), name: name.trim(), amount: parsed, currency, status, goalId, note: note.trim(), updatedAt: new Date().toISOString() })) {
          setName('');
          setAmount('');
          setNote('');
          setError('');
        }
      }}
    >
      <Field label="Что хочется купить?"><input className={fieldClass} required maxLength={160} value={name} onChange={e => setName(e.target.value)} /></Field>
      <Field label={`Ориентировочная сумма (${currency})`}><input className={fieldClass} inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} /></Field>
      <Field label="Статус покупки">
        <select className={fieldClass} value={status} onChange={e => setStatus(e.target.value as PurchaseStatus)}>
          {Object.entries(PURCHASE_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>
      {goals.length > 0 && (
        <Field label="Связанная цель накопления">
          <select className={fieldClass} value={goalId} onChange={e => setGoalId(e.target.value)}>
            <option value="">Без привязки к цели</option>
            {goals.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </Field>
      )}
      <Field label="Заметка"><input className={fieldClass} maxLength={4000} value={note} onChange={e => setNote(e.target.value)} /></Field>
      <ErrorText text={error} />
      <Submit>Сохранить покупку</Submit>
    </form>
  );
}

function CommitmentRow({ finance, commitment: c }: { finance: FinanceState; commitment: Commitment }) {
  const paid = commitmentPaid(finance, c.id);
  const status =
    c.state === 'cancelled'
      ? 'отменён'
      : paid >= c.amount
        ? 'оплачен'
        : paid > 0
          ? 'частично оплачен'
          : c.state === 'unknown'
            ? 'неизвестно'
            : c.state === 'transferred'
              ? 'перенесён'
              : 'запланирован, оплата не подтверждена';
  const tone =
    paid >= c.amount ? 'teal' : paid > 0 ? 'amber' : c.state === 'cancelled' ? 'stone' : 'neutral';

  return (
    <div className="py-1.5 text-sm space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <b className="break-words">{c.name}</b>
        <Badge tone={tone}>{status}</Badge>
      </div>
      <p className="text-xs text-ink/65">Срок: {formatDateRu(c.dueDate)}</p>
      <p className="text-xs tabular-nums">
        План <b>{money(c.amount, c.currency)}</b> · подтверждено <b>{money(paid, c.currency)}</b> · осталось по плану{' '}
        <b>{money(Math.max(0, c.amount - paid), c.currency)}</b>
      </p>
      {c.amount > 0 && <ProgressBar value={Math.min(c.amount, paid)} max={c.amount} barClass="bg-teal-600" className="h-1.5" />}
    </div>
  );
}

function CommitmentForm({
  initial,
  month,
  currency,
  onSave,
}: {
  initial?: Commitment;
  month: string;
  currency: Currency;
  onSave: (c: Commitment) => boolean;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [amount, setAmount] = useState(amountText(initial?.amount));
  const [date, setDate] = useState(initial?.dueDate ?? `${month}-01`);
  const [status, setStatus] = useState<Commitment['state']>(initial?.state ?? 'planned');
  const [entryId, setEntryId] = useState(initial?.id ?? id());
  const [error, setError] = useState('');

  return (
    <form
      className="space-y-3"
      onSubmit={e => {
        e.preventDefault();
        const value = parseMoney(amount);
        if (!value) return setError('Нужна положительная сумма.');
        if (onSave({ id: entryId, name: name.trim(), amount: value, currency, dueDate: date, state: status, revision: (initial?.revision ?? 0) + 1 }) && !initial) {
          setEntryId(id());
          setName('');
          setAmount('');
          setError('');
        }
      }}
    >
      <Field label="Название платежа">
        <input className={fieldClass} maxLength={160} required value={name} onChange={e => setName(e.target.value)} />
      </Field>
      <Field label={`Плановая сумма (${currency})`}>
        <input className={fieldClass} inputMode="decimal" required value={amount} onChange={e => setAmount(e.target.value)} />
      </Field>
      <Field label="Срок платежа">
        <input className={fieldClass} type="date" required value={date} onChange={e => setDate(e.target.value)} />
      </Field>
      <Field label="Состояние">
        <select className={fieldClass} value={status} onChange={e => setStatus(e.target.value as Commitment['state'])}>
          <option value="planned">Планируется</option>
          <option value="cancelled">Отменён</option>
          <option value="transferred">Перенесён (выбери новый срок)</option>
          <option value="unknown">Неизвестно</option>
        </select>
      </Field>
      <ErrorText text={error} />
      <Submit>Сохранить платёж</Submit>
    </form>
  );
}

function AllocationForm({ finance, commitment, onSave }: { finance: FinanceState; commitment: Commitment; onSave: (c: FinanceCommand) => boolean }) {
  const [transactionId, setTransactionId] = useState('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');

  return (
    <div className="space-y-3 pt-2 border-t border-ink/10">
      <form
        className="space-y-3"
        onSubmit={e => {
          e.preventDefault();
          const value = parseMoney(amount);
          if (!value) return setError('Укажи сумму распределения.');
          if (onSave({ type: 'allocate', allocation: { id: id(), transactionId, commitmentId: commitment.id, amount: value } })) {
            setAmount('');
            setError('');
          }
        }}
      >
        <Field label="Записанный расход">
          <select className={fieldClass} required value={transactionId} onChange={e => setTransactionId(e.target.value)}>
            <option value="">Выбери расход</option>
            {finance.transactions
              .filter(t => !t.deleted && ['expense', 'goal_purchase'].includes(t.kind) && t.currency === commitment.currency)
              .map(t => (
                <option value={t.id} key={t.id}>
                  {formatDateRu(t.date)} · {money(t.amount, t.currency)} · {t.note || 'Расход'}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Часть суммы на этот платёж">
          <input className={fieldClass} inputMode="decimal" required value={amount} onChange={e => setAmount(e.target.value)} />
        </Field>
        <ErrorText text={error} />
        <Submit>Связать оплату</Submit>
      </form>
      {finance.allocations
        .filter(a => a.commitmentId === commitment.id)
        .map(a => (
          <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 text-sm bg-cream-dark/40 rounded-xl px-3 py-2">
            <span className="font-semibold tabular-nums">{money(a.amount, commitment.currency)}</span>
            <GhostButton onClick={() => onSave({ type: 'removeAllocation', id: a.id })} className="!min-h-9 text-xs">
              Убрать связь оплаты
            </GhostButton>
          </div>
        ))}
    </div>
  );
}

function CategoryEditor({ finance, onSave }: { finance: FinanceState; onSave: (c: FinanceCommand) => boolean }) {
  const [name, setName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  return (
    <Disclosure summary="Категории">
      <div className="space-y-3 pt-2">
        <form
          className="space-y-2.5"
          onSubmit={e => {
            e.preventDefault();
            if (onSave({ type: 'category', category: { id: id(), name: name.trim(), archived: false } })) setName('');
          }}
        >
          <Field label="Новая категория">
            <input className={fieldClass} maxLength={100} required value={name} onChange={e => setName(e.target.value)} />
          </Field>
          <Submit>Добавить категорию</Submit>
        </form>
        <div className="divide-y divide-ink/10">
          {finance.categories.map(c => (
            <div className="py-2.5 text-sm space-y-2" key={c.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="break-words font-semibold">
                  {c.name}
                  {c.archived ? ' (архив)' : ''}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <GhostButton
                    onClick={() => { setRenamingId(c.id); setRenameValue(c.name); }}
                    className="!min-h-9 text-xs"
                  >
                    Переименовать
                  </GhostButton>
                  <GhostButton
                    onClick={() => onSave({ type: 'category', category: { ...c, archived: !c.archived } })}
                    className="!min-h-9 text-xs"
                  >
                    {c.archived ? 'Вернуть' : 'В архив'}
                  </GhostButton>
                </div>
              </div>
              {renamingId === c.id && (
                <form
                  className="flex gap-2"
                  onSubmit={e => {
                    e.preventDefault();
                    if (renameValue.trim() && onSave({ type: 'category', category: { ...c, name: renameValue.trim() } })) {
                      setRenamingId(null);
                    }
                  }}
                >
                  <input
                    value={renameValue}
                    onChange={e => setRenameValue(e.target.value)}
                    maxLength={100}
                    required
                    className="flex-1 min-w-0 min-h-9 rounded-xl border border-ink/20 bg-white px-2.5 text-xs"
                  />
                  <button type="submit" className="min-h-9 rounded-xl bg-teal-700 text-white px-3 text-xs font-bold">
                    Ок
                  </button>
                  <button type="button" onClick={() => setRenamingId(null)} className="min-h-9 rounded-xl border border-ink/15 bg-white px-2.5 text-xs">
                    Отмена
                  </button>
                </form>
              )}
            </div>
          ))}
        </div>
      </div>
    </Disclosure>
  );
}

function ReflectionForm({ initial, onSave }: { initial: string; onSave: (text: string) => boolean }) {
  const [text, setText] = useState(initial);
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        onSave(text.trim());
      }}
      className="space-y-3"
    >
      <Field label="Какое финансовое решение хочется сохранить на следующий месяц? (необязательно)">
        <textarea className={fieldClass} maxLength={4000} value={text} onChange={e => setText(e.target.value)} />
      </Field>
      <Submit>Сохранить заметку</Submit>
    </form>
  );
}

const FINANCE_ZONES = [
  { label: 'Москва', zone: 'Europe/Moscow' },
  { label: 'Екатеринбург', zone: 'Asia/Yekaterinburg' },
  { label: 'Новосибирск', zone: 'Asia/Novosibirsk' },
  { label: 'Владивосток', zone: 'Asia/Vladivostok' },
];

function TimezoneForm({ current, onSave }: { current: string; onSave: (text: string) => boolean }) {
  const [value, setValue] = useState(current);
  return (
    <form
      className="space-y-3 pt-2"
      onSubmit={e => {
        e.preventDefault();
        onSave(value.trim());
      }}
    >
      <Field label="Часовой пояс">
        <input className={fieldClass} value={value} onChange={e => setValue(e.target.value)} required />
      </Field>
      {value.trim() && <p className="text-xs text-ink/65">{timezoneLabel(value.trim())}</p>}
      <div className="flex flex-wrap gap-1.5">
        {FINANCE_ZONES.map(z => (
          <button
            key={z.zone}
            type="button"
            onClick={() => setValue(z.zone)}
            className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
              value === z.zone ? 'bg-teal-700 text-white border-teal-700' : 'bg-white border-ink/15 text-ink/75'
            }`}
          >
            {timezoneLabel(z.zone)}
          </button>
        ))}
      </div>
      <p className="text-xs text-ink/65">Например Europe/Moscow. Даты уже введённых операций не меняются.</p>
      <Submit>Сохранить часовой пояс</Submit>
    </form>
  );
}
