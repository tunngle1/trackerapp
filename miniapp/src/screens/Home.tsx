import { useMemo, useState } from 'react';
import { useStore, formatUnit, entryFor, statusForValue, checkForStatus } from '../store';
import { useTelegram } from '../telegram';
import { homeScene, icons, stateImage } from '../data/assets';
import { Badge, Card, GhostButton, ModalSheet, PrimaryButton, ProgressBar, StatChip, StatusHelpGuide } from '../components/ui';
import DailyReflection from './DailyReflection';
import { characterLine, contextForBarrier } from '../data/content';
import type { BarrierKind, DayEntry, Habit } from '../types';
import { planAt, validLocalDate, nextScheduledDate } from '../schedule';
import { eventsOnDate, LIFE_EVENT_LABELS } from '../goals';

const REASONS: { key: BarrierKind; title: string; advice: string }[] = [
  { key: 'time', title: 'Не хватает времени', advice: 'Проверь реальное окно и при необходимости уменьши объём.' },
  { key: 'forget', title: 'Забываю', advice: 'Выбери напоминание или опору после знакомого события.' },
  { key: 'start', title: 'Сложно начать', advice: 'Сделай первый шаг настолько простым, чтобы он занял пару минут.' },
  { key: 'conflict', title: 'Конфликт планов', advice: 'Выбери приоритет или перенеси действие до наступления срока.' },
  { key: 'energy', title: 'Мало сил', advice: 'Можно оставить минимум, сделать паузу или пересмотреть план.' },
  { key: 'other', title: 'Другое', advice: 'Запиши, что именно мешает. Это поможет выбрать следующий шаг.' },
];

function addLocalDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, (m ?? 1) - 1, (d ?? 1) + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function formatRuDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m ?? 1) - 1, d ?? 1);
  return dt.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
}

function checkTone(check?: DayEntry['check']): 'orange' | 'teal' | 'amber' | 'stone' | 'neutral' {
  if (check === 'F') return 'orange';
  if (check === 'M') return 'teal';
  if (check === 'P') return 'amber';
  if (check === 'S') return 'stone';
  return 'neutral';
}

function CustomResultSheet({
  open,
  plan,
  initialValue,
  onClose,
  onSubmit,
}: {
  open: boolean;
  plan: Habit;
  initialValue?: number;
  onClose: () => void;
  onSubmit: (value: number) => void;
}) {
  const [raw, setRaw] = useState(() => String(initialValue ?? plan.targetMin));
  const [error, setError] = useState('');
  const parsed = Number(raw.trim().replace(',', '.'));
  const valid = raw.trim() !== '' && Number.isFinite(parsed) && parsed >= 0;
  const previewCheck = valid ? (parsed === 0 ? 'S' : checkForStatus(statusForValue(plan, parsed))) : null;

  const previewText =
    previewCheck === 'F'
      ? `F — полная цель (${formatUnit(parsed, plan)}, +10 XP и +1 монета)`
      : previewCheck === 'M'
        ? `M — минимум засчитан (${formatUnit(parsed, plan)}, +10 XP и +1 монета)`
        : previewCheck === 'P'
          ? `P — действие ниже минимума (${formatUnit(parsed, plan)}, сохранится как факт без XP)`
          : previewCheck === 'S'
            ? 'S — действия не было (честная отметка, без XP)'
            : '';

  const bump = (delta: number) => {
    const base = valid ? parsed : 0;
    const next = Math.max(0, Math.round((base + delta) * 100) / 100);
    setRaw(String(next));
    setError('');
  };

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title="Свой фактический результат"
      subtitle={`${plan.name} · единица: ${plan.unit}`}
    >
      <form
        className="space-y-4"
        onSubmit={e => {
          e.preventDefault();
          if (!valid) {
            setError('Укажи неотрицательное число (можно дробное, например 1,5).');
            return;
          }
          onSubmit(parsed);
        }}
      >
        <label className="block">
          <span className="text-sm font-semibold text-ink">Сколько получилось сегодня ({plan.unit})?</span>
          <input
            type="text"
            inputMode="decimal"
            autoFocus
            value={raw}
            onChange={e => { setRaw(e.target.value); setError(''); }}
            className="mt-1.5 w-full min-h-12 rounded-2xl border border-ink/20 bg-white px-4 py-3 text-lg font-bold tabular-nums outline-none focus:border-teal-700"
          />
        </label>

        <div className="flex flex-wrap gap-2">
          <GhostButton onClick={() => bump(-1)} className="!min-h-10 !py-1.5 !px-3 text-sm">−1</GhostButton>
          <GhostButton onClick={() => bump(1)} className="!min-h-10 !py-1.5 !px-3 text-sm">+1</GhostButton>
          <GhostButton onClick={() => bump(5)} className="!min-h-10 !py-1.5 !px-3 text-sm">+5</GhostButton>
          <GhostButton onClick={() => { setRaw(String(plan.targetMin)); setError(''); }} className="!min-h-10 !py-1.5 !px-3 text-sm">
            Минимум ({plan.targetMin})
          </GhostButton>
          <GhostButton onClick={() => { setRaw(String(plan.targetGoal)); setError(''); }} className="!min-h-10 !py-1.5 !px-3 text-sm">
            Цель ({plan.targetGoal})
          </GhostButton>
        </div>

        {previewCheck && (
          <div className="rounded-2xl border border-ink/10 bg-white/80 p-3 text-sm">
            <span className="text-xs font-bold text-ink/55 block mb-1">Как учтётся результат:</span>
            <Badge tone={checkTone(previewCheck)}>{previewText}</Badge>
          </div>
        )}

        {error && <p role="alert" className="text-sm text-red-700 font-semibold">{error}</p>}

        <div className="grid grid-cols-2 gap-2.5">
          <GhostButton onClick={onClose}>Отмена</GhostButton>
          <PrimaryButton type="submit">Сохранить факт</PrimaryButton>
        </div>
      </form>
    </ModalSheet>
  );
}

function TransferSheet({
  open,
  habitName,
  fromDate,
  isUnavailable,
  onClose,
  onSubmit,
}: {
  open: boolean;
  habitName: string;
  fromDate: string;
  isUnavailable: (date: string) => boolean;
  onClose: () => void;
  onSubmit: (toDate: string) => void;
}) {
  const tomorrow = addLocalDays(fromDate, 1);
  const afterTomorrow = addLocalDays(fromDate, 2);
  const [target, setTarget] = useState(tomorrow);
  const [error, setError] = useState('');

  const handleConfirm = (dateToUse: string) => {
    const clean = dateToUse.trim();
    if (!validLocalDate(clean) || clean <= fromDate) {
      setError('Выбери дату позже сегодняшней.');
      return;
    }
    if (isUnavailable(clean)) {
      setError('На эту дату уже есть отметка. Выбери другой день.');
      return;
    }
    onSubmit(clean);
  };

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title="Перенести действие"
      subtitle={`${habitName} · с ${fromDate}. Это останется тем же обязательством, а не пропуском.`}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <GhostButton onClick={() => handleConfirm(tomorrow)}>На завтра ({tomorrow.slice(5)})</GhostButton>
          <GhostButton onClick={() => handleConfirm(afterTomorrow)}>Через 2 дня ({afterTomorrow.slice(5)})</GhostButton>
        </div>

        <label className="block">
          <span className="text-sm font-semibold text-ink">Или выбери конкретную дату</span>
          <input
            type="date"
            min={tomorrow}
            value={target}
            onChange={e => { setTarget(e.target.value); setError(''); }}
            className="mt-1.5 w-full min-h-11 rounded-2xl border border-ink/20 bg-white px-4 py-2.5"
          />
        </label>

        {error && <p role="alert" className="text-sm text-red-700 font-semibold">{error}</p>}

        <div className="grid grid-cols-2 gap-2.5">
          <GhostButton onClick={onClose}>Отмена</GhostButton>
          <PrimaryButton onClick={() => handleConfirm(target)}>Перенести</PrimaryButton>
        </div>
      </div>
    </ModalSheet>
  );
}

function HabitToday({ habit, entry, date }: { habit: Habit; entry?: DayEntry; date: string }) {
  const { state, dispatch } = useStore();
  const { haptic } = useTelegram();
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState(entry?.note ?? '');
  const [helpOpen, setHelpOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);

  const plan = planAt(habit, date);
  const check = entry?.check;

  const logToday = (value: number, noteText?: string) => {
    haptic('medium');
    dispatch({ type: 'LOG_ENTRY', habitId: habit.id, date, value, note: noteText });
    setTimeout(() => dispatch({ type: 'SET_STATE', state: 'wait' }), 2200);
  };

  const logCheck = (c: 'F' | 'M' | 'P' | 'S') => {
    haptic(c === 'S' ? 'light' : 'medium');
    dispatch({ type: 'LOG_CHECK', habitId: habit.id, date, check: c, value: c === 'S' ? 0 : 1, note: note.trim() || undefined });
    if (c === 'F' || c === 'M') setTimeout(() => dispatch({ type: 'SET_STATE', state: 'wait' }), 2200);
  };

  const saveNoteOnly = () => {
    if (!entry) {
      setNoteOpen(false);
      return;
    }
    dispatch({
      type: 'LOG_CHECK',
      habitId: habit.id,
      date,
      check: entry.check,
      value: entry.value,
      note: note.trim() || undefined,
    });
    setNoteOpen(false);
  };

  return (
    <Card className="p-4 min-[390px]:p-5 animate-fade-up space-y-4">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="teal">{plan.sphere}</Badge>
            <span className="text-xs font-semibold text-ink/50">план v{plan.version}</span>
          </div>
          {check && (
            <Badge tone={checkTone(check)}>
              Сохранено: {check}
            </Badge>
          )}
        </div>
        <h2 className="text-xl min-[390px]:text-2xl font-black leading-tight mt-2 text-ink">{plan.name}</h2>
        {plan.anchorEvent && (
          <div className="mt-1.5 text-sm text-ink/65">
            Опора: <span className="font-medium text-ink/85">{plan.anchorEvent}</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2.5 max-[360px]:grid-cols-1">
        <div className={`rounded-2xl border p-3 transition ${check === 'M' ? 'bg-teal-50 border-teal-400 ring-2 ring-teal-500/20' : 'bg-teal-50/70 border-teal-100'}`}>
          <div className="text-xs font-bold text-teal-800">Минимум · M</div>
          <div className="text-base min-[390px]:text-lg font-black text-ink mt-0.5 leading-snug">
            {plan.noQuantity ? plan.minimumText || 'Минимальная версия' : formatUnit(plan.targetMin, plan)}
          </div>
        </div>
        <div className={`rounded-2xl border p-3 transition ${check === 'F' ? 'bg-orange-50 border-orange-400 ring-2 ring-orange-500/20' : 'bg-orange-50/70 border-orange-100'}`}>
          <div className="text-xs font-bold text-orange-700">Обычная цель · F</div>
          <div className="text-base min-[390px]:text-lg font-black text-ink mt-0.5 leading-snug">
            {plan.noQuantity ? plan.goalText || 'Обычная версия' : formatUnit(plan.targetGoal, plan)}
          </div>
        </div>
      </div>

      {entry && (
        <div className="rounded-2xl bg-cream-dark/55 border border-ink/10 p-3 text-sm space-y-1">
          <div>
            <b>Факт сегодня:</b>{' '}
            {entry.check === 'S'
              ? 'действия не было'
              : plan.noQuantity
                ? entry.check === 'F'
                  ? plan.goalText || 'обычная версия'
                  : entry.check === 'M'
                    ? plan.minimumText || 'минимальная версия'
                    : 'действие ниже минимума'
                : formatUnit(entry.value, plan)}
          </div>
          {entry.check === 'P' && (
            <div className="text-xs text-ink/65">Факт ниже минимума учтён в аналитике отдельно, без игрового зачёта.</div>
          )}
          {entry.note && <div className="text-xs text-ink/75 break-words">Заметка: {entry.note}</div>}
        </div>
      )}

      <div className="grid gap-2.5 grid-cols-2 max-[360px]:grid-cols-1">
        <button
          type="button"
          aria-label="M · минимум"
          onClick={() => (plan.noQuantity ? logCheck('M') : logToday(plan.targetMin, note.trim() || undefined))}
          className={`min-h-14 rounded-2xl bg-teal-700 hover:bg-teal-800 px-3 py-3 text-white active:scale-[0.98] transition shadow-md shadow-teal-900/15 flex flex-col items-center justify-center ${
            check === 'M' ? 'ring-3 ring-teal-300' : ''
          }`}
        >
          <span className="font-bold leading-tight">M · минимум</span>
          {!plan.noQuantity && <span className="text-[11px] text-white/80 font-medium mt-0.5">{formatUnit(plan.targetMin, plan)}</span>}
        </button>

        <button
          type="button"
          aria-label="F · полностью"
          onClick={() => (plan.noQuantity ? logCheck('F') : logToday(plan.targetGoal, note.trim() || undefined))}
          className={`min-h-14 rounded-2xl bg-orange-500 hover:bg-orange-600 px-3 py-3 text-white active:scale-[0.98] transition shadow-md shadow-orange-900/15 flex flex-col items-center justify-center ${
            check === 'F' ? 'ring-3 ring-orange-200' : ''
          }`}
        >
          <span className="font-bold leading-tight">F · полностью</span>
          {!plan.noQuantity && <span className="text-[11px] text-white/85 font-medium mt-0.5">{formatUnit(plan.targetGoal, plan)}</span>}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 max-[360px]:grid-cols-1">
        {plan.noQuantity ? (
          <button
            type="button"
            aria-label="P · действие ниже минимума"
            onClick={() => logCheck('P')}
            className="min-h-11 rounded-2xl border border-ink/15 bg-white px-3 py-2 text-xs min-[380px]:text-sm font-bold text-amber-900 hover:bg-amber-50 transition"
          >
            P · действие ниже минимума
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCustomOpen(true)}
            className="min-h-11 rounded-2xl border border-ink/15 bg-white px-3 py-2 text-xs min-[380px]:text-sm font-bold text-teal-800 hover:bg-teal-50 transition"
          >
            Свой результат / P
          </button>
        )}

        <button
          type="button"
          onClick={() => logCheck('S')}
          className="min-h-11 rounded-2xl border border-ink/15 bg-white px-3 py-2 text-xs min-[380px]:text-sm font-bold text-ink/75 hover:bg-stone-50 transition"
        >
          S · не было
        </button>

        {!entry && (
          <button
            type="button"
            onClick={() => setTransferOpen(true)}
            className="min-h-11 rounded-2xl border border-ink/15 bg-white px-3 py-2 text-xs min-[380px]:text-sm font-bold text-ink/75 hover:bg-violet-50 transition"
          >
            Перенести
          </button>
        )}

        <button
          type="button"
          onClick={() => setNoteOpen(v => !v)}
          className="min-h-11 rounded-2xl border border-ink/15 bg-white px-3 py-2 text-xs min-[380px]:text-sm font-bold text-ink/75 hover:bg-cream-dark/50 transition"
        >
          {noteOpen ? 'Скрыть заметку' : note.trim() ? 'Заметка (есть)' : 'Заметка'}
        </button>
      </div>

      {noteOpen && (
        <div className="space-y-2 rounded-2xl border border-ink/10 bg-cream-dark/40 p-3">
          <textarea
            value={note}
            onChange={e => setNote(e.target.value)}
            rows={2}
            maxLength={4000}
            className="w-full rounded-xl border border-ink/15 bg-white p-3 text-sm outline-none focus:border-teal-700"
            placeholder="Что важно сохранить об этом дне? Заметка сохранится вместе с отметкой."
          />
          {entry && (
            <GhostButton onClick={saveNoteOnly} className="w-full !min-h-10 text-sm">
              Сохранить заметку к отметке
            </GhostButton>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-ink/8">
        <button
          type="button"
          onClick={() => setHelpOpen(v => !v)}
          className="text-xs font-semibold text-teal-800 underline underline-offset-4 py-1"
        >
          {helpOpen ? 'Скрыть подсказку по статусам' : 'Что значат M, F, P, S?'}
        </button>
        {entry && (
          <button
            type="button"
            onClick={() => dispatch({ type: 'CLEAR_ENTRY', habitId: habit.id, date })}
            className="text-xs font-semibold text-ink/60 underline underline-offset-4 py-1"
          >
            Исправить отметку
          </button>
        )}
      </div>

      {helpOpen && <StatusHelpGuide />}

      <CustomResultSheet
        open={customOpen}
        plan={plan}
        initialValue={entry?.value}
        onClose={() => setCustomOpen(false)}
        onSubmit={value => {
          setCustomOpen(false);
          logToday(value, note.trim() || undefined);
        }}
      />

      <TransferSheet
        open={transferOpen}
        habitName={plan.name}
        fromDate={date}
        isUnavailable={to => Boolean(entryFor(state, habit.id, to))}
        onClose={() => setTransferOpen(false)}
        onSubmit={to => {
          setTransferOpen(false);
          dispatch({ type: 'TRANSFER', habitId: habit.id, from: date, to });
        }}
      />
    </Card>
  );
}

export default function Home() {
  const { state, todayObligations, stage, dayNumber, isPaused, dispatch, today, weekStats, misses, habit } = useStore();
  const { haptic } = useTelegram();
  const [reason, setReason] = useState<BarrierKind | null>(null);
  const ob = state.onboarding!;
  const kind = ob.character;
  const scheduledToday = todayObligations.length;
  const doneToday = todayObligations.filter(o => o.entry?.done).length;
  const status = isPaused
    ? 'Пауза. Прогресс сохранён.'
    : scheduledToday && doneToday === scheduledToday
      ? 'Сегодня получилось.'
      : todayObligations.some(o => o.entry?.check === 'P')
        ? 'Попытка сохранена.'
        : todayObligations.every(o => o.entry?.check === 'S') && scheduledToday
          ? 'Отсутствие отмечено честно.'
          : scheduledToday
            ? `Готово ${doneToday} из ${scheduledToday} действий.`
            : 'Сегодня день отдыха по расписанию.';

  const progressText = habit
    ? `День ${dayNumber}/90 · неделя: ${weekStats.done} из ${weekStats.elapsedPlanned || 0}`
    : '';
  const selectedReason = REASONS.find(r => r.key === reason);
  const context = reason ? contextForBarrier(reason) : null;
  const pausedHabits = state.habits.filter(h => !h.archived && h.pauseRanges?.some(p => p.from <= today && today <= p.to)).length;
  const todayEvents = useMemo(() => eventsOnDate(state.lifeEvents, today), [state.lifeEvents, today]);
  const nextDate = useMemo(
    () => (habit ? nextScheduledDate(habit, today, state.pausedUntil, state.transfers) : null),
    [habit, today, state.pausedUntil, state.transfers],
  );
  const outingAvailable =
    new Date().getHours() >= 18 &&
    state.lastOutingDate !== today &&
    state.energy > 0 &&
    !todayObligations.some(o => !o.entry?.done);

  return (
    <div className="relative pb-6">
      <div className="relative min-h-[144px] py-4 px-4 overflow-hidden flex items-center">
        <img src={homeScene(kind)} alt="" className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-b from-cream/75 via-cream/55 to-cream" />
        <div className="relative w-full flex items-center gap-3 rounded-3xl border border-white/80 bg-white/85 p-3 shadow-lg shadow-ink/10 backdrop-blur-md">
          {ob.heroEnabled && (
            <img
              src={stateImage(kind, state.characterState, stage)}
              alt={ob.heroName}
              className={`w-20 h-20 min-[390px]:w-24 min-[390px]:h-24 object-contain shrink-0 drop-shadow-md ${doneToday ? 'animate-pop' : 'animate-floaty'}`}
            />
          )}
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-bold text-teal-800">
              <span>{ob.heroEnabled ? ob.heroName : 'Сегодня'}</span>
              <span className="text-ink/40">·</span>
              <span className="capitalize text-ink/60 font-semibold">{formatRuDate(today)}</span>
            </div>
            <div className="font-black text-lg min-[390px]:text-xl leading-tight text-ink mt-0.5">{status}</div>
            {progressText && <div className="text-xs min-[390px]:text-sm font-semibold text-ink/65 mt-1 tabular-nums">{progressText}</div>}
          </div>
        </div>
      </div>

      <div className="px-4 min-[390px]:px-5 relative space-y-4">
        {todayEvents.length > 0 && (
          <Card className="p-3.5 bg-sky-50/85 border-sky-200 flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm text-sky-950">
              <span className="font-bold">Контекст дня:</span>{' '}
              {todayEvents.map(ev => `${ev.title} (${LIFE_EVENT_LABELS[ev.category]})`).join(', ')}
            </div>
          </Card>
        )}

        {isPaused ? (
          <Card className="p-4 animate-fade-up">
            <div className="font-bold text-ink">Действует пауза</div>
            <p className="text-sm text-ink/70 mt-1">
              {state.pausedUntil && state.pausedUntil.from <= today && today <= state.pausedUntil.to
                ? `Весь трекер на паузе до ${state.pausedUntil.to}.`
                : `Пауза активна для ${pausedHabits} привычки.`}{' '}
              Пауза исключается из действующего плана, а история сохраняется. Управление — во вкладке «Ещё».
            </p>
          </Card>
        ) : scheduledToday === 0 ? (
          <Card className="p-4 animate-fade-up space-y-1.5">
            <div className="font-bold text-ink">День отдыха по плану</div>
            <p className="text-sm text-ink/70">
              Сегодня нет запланированного действия. Отдых и перенос не считаются пропусками.
            </p>
            {nextDate && (
              <p className="text-xs font-semibold text-teal-800">
                Следующий запланированный день: {formatRuDate(nextDate)} ({nextDate}).
              </p>
            )}
          </Card>
        ) : (
          todayObligations.map(o => <HabitToday key={o.habit.id} habit={o.habit} entry={o.entry} date={o.date} />)
        )}

        {state.lastResultMessage && (
          <Card className="p-3.5 border-teal-200 bg-teal-50/90 animate-pop">
            <div className="text-sm font-bold text-teal-900">{state.lastResultMessage}</div>
          </Card>
        )}

        {(misses >= 2 || reason) && state.dismissedHelpAt !== today && (
          <Card className="p-4 animate-fade-up space-y-3">
            <div>
              <div className="font-bold text-ink">Что сейчас мешает?</div>
              <div className="text-xs text-ink/65 mt-0.5">Необязательный вопрос — только факт для подстройки плана, а не оценка тебя.</div>
            </div>
            <div className="flex flex-wrap gap-2">
              {REASONS.map(r => (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => { setReason(r.key); dispatch({ type: 'RECORD_BARRIER', date: today, barrier: r.key }); }}
                  className={`rounded-full px-3 py-1.5 text-xs min-[380px]:text-sm font-semibold border transition ${
                    reason === r.key ? 'bg-teal-700 text-white border-teal-700' : 'bg-white border-ink/15 hover:bg-cream-dark/50'
                  }`}
                >
                  {r.title}
                </button>
              ))}
            </div>
            {selectedReason && context && (
              <div className="rounded-2xl bg-cream-dark/50 border border-ink/10 p-3 text-sm text-ink/80">
                <b>{context.text}</b>
                <div className="mt-1">{selectedReason.advice}</div>
              </div>
            )}
            <GhostButton onClick={() => dispatch({ type: 'DISMISS_HELP' })} className="!min-h-10 text-xs">
              Не сейчас
            </GhostButton>
          </Card>
        )}

        <DailyReflection />

        <Card className="p-4 animate-fade-up space-y-2.5">
          <div className="flex justify-between items-center gap-2 text-sm font-semibold">
            <span className="truncate">Эта неделя{habit ? ` · ${habit.name}` : ''}</span>
            <span className="text-ink/60 tabular-nums shrink-0">{weekStats.done}/{weekStats.elapsedPlanned}</span>
          </div>
          <ProgressBar value={weekStats.done} max={Math.max(1, weekStats.elapsedPlanned)} barClass="bg-teal-600" />
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink/60 tabular-nums">
            <span>F: {weekStats.full}</span>
            <span>M: {weekStats.min}</span>
            <span>P: {weekStats.attempts}</span>
            <span>S: {weekStats.skipped}</span>
            <span>U: {weekStats.unknown}</span>
            <span>· будущие дни не считаются</span>
          </div>
        </Card>

        {outingAvailable && (
          <Card className="p-4 animate-fade-up border-amber-300 bg-amber-50/90 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="font-black text-amber-950">Вечерняя вылазка доступна</div>
              <Badge tone="amber">+10 XP · +2 монеты</Badge>
            </div>
            <p className="text-sm text-ink/75">
              Все сегодняшние обязательства закрыты. Можно потратить 1 энергию на прогулку или вылазку героя.
            </p>
            <button
              type="button"
              onClick={() => { haptic('medium'); dispatch({ type: 'EVENING_OUTING' }); }}
              className="w-full min-h-12 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-bold active:scale-[0.98] transition"
            >
              Отправиться на вылазку
            </button>
          </Card>
        )}

        <Card className="p-4 animate-fade-up space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <StatChip icon={icons.crystal} value={state.xp} label="XP" />
            <StatChip icon={icons.chip} value={state.coins} label="монет" />
            <StatChip icon={icons.battery} value={`${state.energy}/3`} label="энергия" />
          </div>
          <div className="text-xs text-ink/65 leading-relaxed">
            Зачёт: +10 XP и +1 монета за выполненное обязательство F или M. P, S и внеплановые действия сохраняются без игровой награды.
          </div>
          <div className="text-xs text-ink/65 leading-relaxed">
            Серия: <b className="tabular-nums">{state.streak} дн.</b> · заморозок: <b className="tabular-nums">{state.streakFreezes}</b> (защищают серию при пропуске; новая даётся за 7 дней серии).
          </div>
          {!outingAvailable && (
            <div className="text-xs text-ink/55">
              Энергия тратится на вечернюю вылазку (после 18:00, когда закрыты дела дня и есть ≥1 энергия).
            </div>
          )}
          {state.settings.characterReplies && characterLine(kind, today, 'today_opened') && (
            <div className="rounded-2xl bg-cream-dark/60 p-3 text-sm text-ink/80">
              <b>{ob.heroName}:</b> {characterLine(kind, today, 'today_opened')}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
