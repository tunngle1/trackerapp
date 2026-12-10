import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { currentWeekBounds, isScheduled, planStats, todayStr } from '../store';
import { useStore } from '../store';
import { Badge, Card, Disclosure, GhostButton, InlineConfirm, ModalSheet, PrimaryButton } from '../components/ui';
import { planAt, validLocalDate } from '../schedule';
import { eventsOnDate, LIFE_EVENT_LABELS } from '../goals';
import { icons } from '../data/assets';
import { checkLabel, formatDateRu, formatDateShort } from '../labels';
import type { CheckStatus } from '../types';

const CHECK_MARKS: Record<CheckStatus, string> = { F: '✓', M: '✓', P: '±', S: '✕' };

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

function daysInMonth(y: number, m: number) {
  return new Date(y, m + 1, 0).getDate();
}

function prevWeek(from: string) {
  const d = new Date(from);
  d.setDate(d.getDate() - 7);
  const to = new Date(d);
  to.setDate(d.getDate() + 6);
  return { from: todayStr(d), to: todayStr(to) };
}

function addLocalDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, (m ?? 1) - 1, (d ?? 1) + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export default function CalendarScreen({ hideHabitSelector = false }: { hideHabitSelector?: boolean }) {
  const { state, dispatch, habit } = useStore();
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferTarget, setTransferTarget] = useState('');
  const [transferError, setTransferError] = useState('');

  const now = new Date();
  const today = todayStr(now);
  const [offset, setOffset] = useState(0);
  const view = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const y = view.getFullYear();
  const m = view.getMonth();

  const days = useMemo(() => {
    const total = daysInMonth(y, m);
    const firstDow = (new Date(y, m, 1).getDay() + 6) % 7;
    const cells: (string | null)[] = Array(firstDow).fill(null);
    for (let d = 1; d <= total; d++) cells.push(`${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    return cells;
  }, [y, m]);

  if (!habit) return null;

  const habitEntries = state.entries[habit.id] ?? {};
  const habitRevisions = state.entryRevisions[habit.id] ?? {};
  const habitTransfers = (date: string) => state.transfers[`${habit.id}:${date}`];
  const habitHasTarget = (date: string) =>
    Object.entries(state.transfers).some(([k, to]) => to === date && k.startsWith(`${habit.id}:`));

  const monthName = view.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }).replace(/\s*г\.$/i, '');
  const monthFrom = `${y}-${String(m + 1).padStart(2, '0')}-01`;
  const monthTo = `${y}-${String(m + 1).padStart(2, '0')}-${String(daysInMonth(y, m)).padStart(2, '0')}`;
  const monthStats = planStats(habit, habitEntries, monthFrom, monthTo, state.pausedUntil, state.transfers);
  const week = currentWeekBounds();
  const last = prevWeek(week.from);
  const lastStats = planStats(habit, habitEntries, last.from, last.to, state.pausedUntil, state.transfers);
  const selectedPlan = selectedDate ? planAt(habit, selectedDate) : null;
  const selectedEvents = selectedDate ? eventsOnDate(state.lifeEvents, selectedDate) : [];

  const dayClass = (date: string) => {
    const e = habitEntries[date];
    const scheduled = isScheduled(habit, date, state.pausedUntil, state.transfers);
    const future = date >= today;
    const paused =
      habit.pauseRanges?.some(p => p.from <= date && date <= p.to) ||
      Boolean(state.pausedUntil && state.pausedUntil.from <= date && date <= state.pausedUntil.to);
    const transferred = Boolean(habitTransfers(date));
    const transferredTo = habitHasTarget(date);
    if (e?.check === 'F') return 'bg-orange-500 text-white';
    if (e?.check === 'M') return 'bg-teal-700 text-white';
    if (e?.check === 'P') return 'bg-amber-100 text-amber-900';
    if (e?.check === 'S') return 'bg-stone-200 text-stone-800';
    if (transferred || transferredTo) return 'bg-violet-100 text-violet-900';
    if (paused) return 'bg-sky-100 text-sky-900';
    if (!scheduled) return 'bg-ink/5 text-ink/35';
    if (future) return 'bg-white text-ink/70 border border-ink/15';
    return 'bg-white text-ink/80 border border-dashed border-ink/35';
  };

  const openTransfer = (fromDate: string) => {
    const minTarget = fromDate >= today ? addLocalDays(fromDate, 1) : today;
    setTransferTarget(minTarget);
    setTransferError('');
    setTransferOpen(true);
  };

  const confirmTransfer = (toDate: string) => {
    if (!selectedDate) return;
    const to = toDate.trim();
    if (!validLocalDate(to) || to <= selectedDate || to < today) {
      setTransferError('Выбери дату не раньше сегодня и позже переносимого дня.');
      return;
    }
    if (habitEntries[to]) {
      setTransferError('На эту дату уже есть отметка. Выбери другой день.');
      return;
    }
    dispatch({ type: 'TRANSFER', habitId: habit.id, from: selectedDate, to });
    setTransferOpen(false);
  };

  return (
    <div className="px-4 min-[390px]:px-5 pt-4 pb-2 space-y-4">
      {!hideHabitSelector && state.habits.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {state.habits.map(h => (
            <button
              key={h.id}
              type="button"
              onClick={() => dispatch({ type: 'SELECT_HABIT', habitId: h.id })}
              className={`min-h-10 rounded-full px-4 py-2 text-sm font-bold border ${
                h.id === habit.id ? 'bg-teal-700 text-white border-teal-700' : 'bg-white/85 border-ink/10 text-ink/70'
              } ${h.archived ? 'opacity-60' : ''}`}
            >
              {h.name}
              {h.archived ? ' · архив' : ''}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label="Предыдущий месяц привычки"
            onClick={() => setOffset(o => o - 1)}
            className="w-10 h-10 rounded-full bg-white border border-ink/15 flex items-center justify-center hover:bg-cream-dark/40 shrink-0"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="font-black text-lg capitalize text-ink text-center">{monthName}</div>
          <button
            type="button"
            aria-label="Следующий месяц привычки"
            onClick={() => setOffset(o => o + 1)}
            className="w-10 h-10 rounded-full bg-white border border-ink/15 flex items-center justify-center hover:bg-cream-dark/40 shrink-0"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
        {offset !== 0 && (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setOffset(0)}
              className="rounded-full border border-ink/15 bg-white px-3 py-1 text-xs font-semibold text-teal-800 whitespace-nowrap"
            >
              Вернуться к текущему месяцу
            </button>
          </div>
        )}
      </div>

      <Card className="p-3.5 min-[390px]:p-4">
        <div className="grid grid-cols-7 gap-1 text-center text-xs font-bold text-ink/45 mb-2">
          {WEEKDAYS.map(d => <div key={d}>{d}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {days.map((date, i) => {
            if (!date) return <div key={i} />;
            const hasEvent = eventsOnDate(state.lifeEvents, date).length > 0;
            const entryCheck = habitEntries[date]?.check;
            return (
              <button
                key={date}
                type="button"
                aria-label={`${formatDateRu(date)}: ${entryCheck ? checkLabel(entryCheck) : date >= today ? 'план или отдых' : isScheduled(habit, date, state.pausedUntil, state.transfers) ? 'нет отметки' : 'нет обязательства'}`}
                aria-pressed={selectedDate === date}
                onClick={() => {
                  setSelectedDate(date);
                  setResult(String(habitEntries[date]?.value ?? ''));
                  setError('');
                }}
                className={`min-h-11 rounded-xl flex flex-col items-center justify-center text-sm relative transition ${dayClass(date)} ${
                  date === today ? 'ring-2 ring-teal-900' : ''
                } ${selectedDate === date ? 'ring-2 ring-orange-500 ring-offset-1' : ''}`}
              >
                <span className="font-bold tabular-nums leading-none">{parseInt(date.slice(-2), 10)}</span>
                <span className="text-[10px] leading-none mt-0.5 font-semibold">
                  {entryCheck ? CHECK_MARKS[entryCheck] : habitTransfers(date) ? '→' : '\u00A0'}
                </span>
                {hasEvent && (
                  <span
                    aria-hidden="true"
                    className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ${
                      entryCheck === 'F' || entryCheck === 'M' ? 'bg-white' : 'bg-sky-600'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-3 pt-2 border-t border-ink/8">
          <Disclosure summary="Обозначения цветов" className="!border-0 !bg-transparent">
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-1 text-[11px] text-ink/70">
              <Legend color="bg-teal-700" text="минимум выполнен" />
              <Legend color="bg-orange-500" text="цель выполнена" />
              <Legend color="bg-amber-100 border border-amber-300" text="выполнено частично" />
              <Legend color="bg-stone-200" text="не получилось" />
              <Legend color="bg-violet-100" text="перенос" />
              <Legend color="bg-ink/8" text="отдых по плану" />
              <Legend color="bg-white border border-dashed border-ink/35" text="нет отметки" />
              <Legend color="bg-sky-100" text="пауза" />
            </div>
          </Disclosure>
        </div>
      </Card>

      {selectedDate && selectedPlan && (
        <Card className="p-4 space-y-3 animate-fade-up">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-black text-base text-ink">{formatDateRu(selectedDate)}</h2>
            <Badge tone="neutral">План на этот день</Badge>
          </div>

          <p className="text-xs text-ink/70">
            Минимум: <b>{selectedPlan.noQuantity ? selectedPlan.minimumText || 'минимальная версия' : `${selectedPlan.targetMin} ${selectedPlan.unit}`}</b> · Цель:{' '}
            <b>{selectedPlan.noQuantity ? selectedPlan.goalText || 'обычная версия' : `${selectedPlan.targetGoal} ${selectedPlan.unit}`}</b>.
          </p>

          {selectedEvents.length > 0 && (
            <div className="rounded-xl bg-sky-50 border border-sky-200 px-3 py-2 text-xs text-sky-950">
              <b>Событие дня:</b> {selectedEvents.map(ev => `${ev.title} (${LIFE_EVENT_LABELS[ev.category]})`).join(', ')}
            </div>
          )}

          <p className="text-sm font-medium text-ink">
            {habitEntries[selectedDate]
              ? `Сохранено: ${checkLabel(habitEntries[selectedDate].check)} · ${selectedPlan.noQuantity ? (habitEntries[selectedDate].check === 'F' ? selectedPlan.goalText || 'обычная версия' : habitEntries[selectedDate].check === 'M' ? selectedPlan.minimumText || 'минимальная версия' : habitEntries[selectedDate].check === 'P' ? 'ниже минимума' : 'действия не было') : `${habitEntries[selectedDate].value} ${selectedPlan.unit}`}`
              : habitTransfers(selectedDate)
                ? `Перенесено на ${formatDateRu(habitTransfers(selectedDate))}`
                : !isScheduled(habit, selectedDate, state.pausedUntil, state.transfers)
                  ? 'Нет обязательства: отдых или пауза.'
                  : selectedDate >= today
                    ? 'День ещё не закрыт, отметки пока нет.'
                    : 'Нет отметки: результат неизвестен — это не ноль и не пропуск.'}
          </p>

          {habitEntries[selectedDate]?.note && (
            <p className="text-xs text-ink/75 rounded-xl bg-cream-dark/50 p-2.5 break-words">
              Заметка: {habitEntries[selectedDate].note}
            </p>
          )}

          {!habit.archived && selectedDate <= today && (habitEntries[selectedDate] || isScheduled(habit, selectedDate, state.pausedUntil, state.transfers)) && (
            <div className="space-y-2.5 pt-2 border-t border-ink/8">
              {selectedPlan.noQuantity ? (
                <div className="flex flex-wrap gap-2">
                  <GhostButton onClick={() => dispatch({ type: 'LOG_CHECK', habitId: habit.id, date: selectedDate, check: 'M' })}>
                    Минимум выполнен
                  </GhostButton>
                  <GhostButton onClick={() => dispatch({ type: 'LOG_CHECK', habitId: habit.id, date: selectedDate, check: 'F' })}>
                    Цель выполнена
                  </GhostButton>
                  <GhostButton onClick={() => dispatch({ type: 'LOG_CHECK', habitId: habit.id, date: selectedDate, check: 'P' })}>
                    Выполнено частично
                  </GhostButton>
                </div>
              ) : (
                <form
                  className="space-y-2"
                  onSubmit={e => {
                    e.preventDefault();
                    const value = Number(result.trim().replace(',', '.'));
                    if (!result.trim() || !Number.isFinite(value) || value < 0) return setError('Укажи неотрицательное число.');
                    dispatch({ type: 'LOG_ENTRY', habitId: habit.id, date: selectedDate, value, note: habitEntries[selectedDate]?.note });
                    setError('');
                  }}
                >
                  <label className="block text-sm font-semibold">
                    Фактический объём
                    <input
                      className="mt-1 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 tabular-nums"
                      inputMode="decimal"
                      value={result}
                      onChange={e => setResult(e.target.value)}
                    />
                  </label>
                  <button className="min-h-11 w-full rounded-xl bg-teal-700 hover:bg-teal-800 text-white px-4 py-2 font-bold" type="submit">
                    Сохранить исправление
                  </button>
                </form>
              )}

              <div className="flex flex-wrap gap-2">
                <GhostButton onClick={() => dispatch({ type: 'LOG_CHECK', habitId: habit.id, date: selectedDate, check: 'S' })}>
                  Не получилось
                </GhostButton>
                {habitEntries[selectedDate] && (
                  <InlineConfirm
                    label="Убрать отметку"
                    confirmText="Вернуть к неизвестному? Предыдущая версия останется в истории."
                    onConfirm={() => dispatch({ type: 'CLEAR_ENTRY', habitId: habit.id, date: selectedDate })}
                  />
                )}
              </div>
            </div>
          )}

          {!habit.archived && !habitEntries[selectedDate] && isScheduled(habit, selectedDate, state.pausedUntil, state.transfers) && (
            <GhostButton className="w-full" onClick={() => openTransfer(selectedDate)}>
              Перенести обязательство
            </GhostButton>
          )}

          {error && <p role="alert" className="text-sm text-red-700 font-semibold">{error}</p>}

          <Disclosure summary={`История исправлений (${(habitRevisions[selectedDate] ?? []).length})`}>
            {(habitRevisions[selectedDate] ?? []).length === 0 ? (
              <p className="text-xs text-ink/60 pt-1">Исправлений этой даты ещё не было.</p>
            ) : (
              <div className="space-y-1.5 pt-1">
                {(habitRevisions[selectedDate] ?? []).map((entry, i) => (
                  <p className="text-xs text-ink/75 tabular-nums" key={i}>
                    <b>{checkLabel(entry.check)}</b> · {entry.value} · {entry.recordedAt.slice(0, 16).replace('T', ' ')}
                  </p>
                ))}
              </div>
            )}
          </Disclosure>
        </Card>
      )}

      <Card className="p-4 flex items-center gap-3.5">
        <img src={icons.cone} alt="" className="w-12 h-12 object-contain shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="font-bold text-ink truncate">{habit.name}</div>
          <div className="text-xs text-ink/65 mt-0.5 tabular-nums">
            За месяц: <b>{monthStats.done}</b> из <b>{monthStats.planned}</b> запланированных дней
            (цель {monthStats.full}, минимум {monthStats.min}, частично {monthStats.attempts}, не получилось {monthStats.skipped}, без отметки {monthStats.unknown}).
          </div>
          <div className="text-xs text-ink/55 mt-0.5 tabular-nums">
            {lastStats.planned ? `Прошлая неделя: ${lastStats.done}/${lastStats.planned}.` : 'За прошлую неделю пока нет данных.'}
          </div>
        </div>
      </Card>

      <ModalSheet
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        title="Перенести обязательство"
        subtitle={selectedDate ? `С ${formatDateShort(selectedDate)} на дату не раньше сегодня` : undefined}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <GhostButton onClick={() => confirmTransfer(today)}>На сегодня ({formatDateShort(today)})</GhostButton>
            <GhostButton onClick={() => confirmTransfer(addLocalDays(today, 1))}>На завтра ({formatDateShort(addLocalDays(today, 1))})</GhostButton>
          </div>
          <label className="block">
            <span className="text-sm font-semibold text-ink">Целевая дата</span>
            <input
              type="date"
              min={selectedDate && selectedDate >= today ? addLocalDays(selectedDate, 1) : today}
              value={transferTarget}
              onChange={e => { setTransferTarget(e.target.value); setTransferError(''); }}
              className="mt-1.5 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2"
            />
          </label>
          {transferError && <p role="alert" className="text-sm text-red-700 font-semibold">{transferError}</p>}
          <div className="grid grid-cols-2 gap-2">
            <GhostButton onClick={() => setTransferOpen(false)}>Отмена</GhostButton>
            <PrimaryButton onClick={() => confirmTransfer(transferTarget)}>Перенести</PrimaryButton>
          </div>
        </div>
      </ModalSheet>
    </div>
  );
}

function Legend({ color, text }: { color: string; text: string }) {
  return (
    <span className="flex items-center gap-2">
      <span className={`w-3 h-3 rounded-full shrink-0 ${color}`} />
      <span className="truncate">{text}</span>
    </span>
  );
}
