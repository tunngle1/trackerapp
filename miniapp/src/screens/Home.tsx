import { useMemo, useState } from 'react';
import { CalendarArrowUp, Check, HelpCircle, SlidersHorizontal, StickyNote, XCircle, Zap } from 'lucide-react';
import { useStore, formatUnit, entryFor, statusForValue, checkForStatus } from '../store';
import { useTelegram } from '../telegram';
import { icons, stateImage } from '../data/assets';
import { Badge, Card, GhostButton, ModalSheet, PrimaryButton, ProgressBar, StatChip, StatusHelpGuide } from '../components/ui';
import DailyReflection from './DailyReflection';
import { HomeScreenPrompt } from '../components/HomeScreen';
import { characterLine, contextForBarrier } from '../data/content';
import type { BarrierKind, DayEntry, Habit } from '../types';
import { planAt, validLocalDate, nextScheduledDate } from '../schedule';
import { CHECK_LABELS, formatDateRu, formatDateShort } from '../labels';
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
  return dt.toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'short' });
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
      ? `Цель выполнена (${formatUnit(parsed, plan)}, +10 XP и +1 монета)`
      : previewCheck === 'M'
        ? `Минимум выполнен (${formatUnit(parsed, plan)}, +10 XP и +1 монета)`
        : previewCheck === 'P'
          ? `Выполнено частично (${formatUnit(parsed, plan)}, факт без XP)`
          : previewCheck === 'S'
            ? 'Не получилось (честная отметка, без XP)'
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
          <div className="rounded-2xl border border-ink/10 bg-white p-3 text-sm">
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
      subtitle={`${habitName} · с ${formatDateShort(fromDate)}. Это останется тем же обязательством, а не пропуском.`}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <GhostButton onClick={() => handleConfirm(tomorrow)}>На завтра ({formatDateShort(tomorrow)})</GhostButton>
          <GhostButton onClick={() => handleConfirm(afterTomorrow)}>Через 2 дня ({formatDateShort(afterTomorrow)})</GhostButton>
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
  const showFactBox = Boolean(
    entry &&
      (entry.check === 'P' ||
        entry.check === 'S' ||
        Boolean(entry.note) ||
        (!plan.noQuantity && entry.value !== plan.targetMin && entry.value !== plan.targetGoal)),
  );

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
    <Card className="p-4 min-[390px]:p-5 space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-xl font-black leading-tight text-ink">{plan.name}</h2>
          <div className="text-xs text-ink/55 mt-0.5">
            {plan.sphere}
            {plan.anchorEvent ? ` · ${plan.anchorEvent}` : ''}
          </div>
        </div>
        {check && <Badge tone={checkTone(check)} className="shrink-0">{CHECK_LABELS[check]}</Badge>}
      </div>

      {showFactBox && entry && (
        <div className="rounded-2xl bg-cream-dark/50 px-3.5 py-2.5 text-sm text-ink/85 space-y-0.5">
          <div>
            <b>Факт:</b>{' '}
            {entry.check === 'S'
              ? 'действия не было'
              : plan.noQuantity
                ? entry.check === 'F'
                  ? plan.goalText || 'обычная версия'
                  : entry.check === 'M'
                    ? plan.minimumText || 'минимальная версия'
                    : 'действие ниже минимума (без XP)'
                : formatUnit(entry.value, plan)}
          </div>
          {entry.note && <div className="text-xs text-ink/65 break-words">Заметка: {entry.note}</div>}
        </div>
      )}

      <div className="grid gap-2.5 grid-cols-2 max-[340px]:grid-cols-1">
        <button
          type="button"
          aria-label="Минимум выполнен"
          onClick={() => (plan.noQuantity ? logCheck('M') : logToday(plan.targetMin, note.trim() || undefined))}
          className={`min-h-[68px] rounded-2xl bg-teal-700 hover:bg-teal-800 px-3 py-3 text-white active:scale-[0.98] transition shadow-sm flex flex-col items-center justify-center text-center ${
            check === 'M' ? 'ring-3 ring-teal-300' : ''
          }`}
        >
          <span className="font-extrabold text-base leading-tight inline-flex items-center gap-1">
            {check === 'M' && <Check className="w-4 h-4 shrink-0" strokeWidth={2.75} />}
            Минимум
          </span>
          <span className="text-xs text-white/85 font-medium mt-1 line-clamp-2">
            {plan.noQuantity ? plan.minimumText || 'Минимальная версия' : formatUnit(plan.targetMin, plan)}
          </span>
        </button>

        <button
          type="button"
          aria-label="Цель выполнена"
          onClick={() => (plan.noQuantity ? logCheck('F') : logToday(plan.targetGoal, note.trim() || undefined))}
          className={`min-h-[68px] rounded-2xl bg-orange-500 hover:bg-orange-600 px-3 py-3 text-white active:scale-[0.98] transition shadow-sm flex flex-col items-center justify-center text-center ${
            check === 'F' ? 'ring-3 ring-orange-200' : ''
          }`}
        >
          <span className="font-extrabold text-base leading-tight inline-flex items-center gap-1">
            {check === 'F' && <Check className="w-4 h-4 shrink-0" strokeWidth={2.75} />}
            Полностью
          </span>
          <span className="text-xs text-white/90 font-medium mt-1 line-clamp-2">
            {plan.noQuantity ? plan.goalText || 'Обычная версия' : formatUnit(plan.targetGoal, plan)}
          </span>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {plan.noQuantity ? (
          <button
            type="button"
            aria-label="Выполнено частично"
            onClick={() => logCheck('P')}
            className="min-h-11 rounded-xl border border-ink/12 bg-cream-dark/35 px-2.5 py-2 text-xs font-semibold text-ink/80 hover:bg-cream-dark/60 transition inline-flex items-center justify-center gap-1.5"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0 text-amber-700" />
            <span>Выполнено частично</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCustomOpen(true)}
            className="min-h-11 rounded-xl border border-ink/12 bg-cream-dark/35 px-2.5 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-50 transition inline-flex items-center justify-center gap-1.5"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span>Свой результат</span>
          </button>
        )}

        <button
          type="button"
          aria-label="Не получилось"
          onClick={() => logCheck('S')}
          className="min-h-11 rounded-xl border border-ink/12 bg-cream-dark/35 px-2.5 py-2 text-xs font-semibold text-ink/75 hover:bg-stone-100 transition inline-flex items-center justify-center gap-1.5"
        >
          <XCircle className="w-3.5 h-3.5 shrink-0 text-stone-500" />
          <span>Не получилось</span>
        </button>

        {!entry && (
          <button
            type="button"
            onClick={() => setTransferOpen(true)}
            className="min-h-11 rounded-xl border border-ink/12 bg-cream-dark/35 px-2.5 py-2 text-xs font-semibold text-ink/75 hover:bg-violet-50 transition inline-flex items-center justify-center gap-1.5"
          >
            <CalendarArrowUp className="w-3.5 h-3.5 shrink-0 text-violet-700" />
            <span>Перенести</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setNoteOpen(v => !v)}
          className={`min-h-11 rounded-xl border border-ink/12 bg-cream-dark/35 px-2.5 py-2 text-xs font-semibold text-ink/75 hover:bg-cream-dark/60 transition inline-flex items-center justify-center gap-1.5 ${
            entry ? 'col-span-2' : ''
          }`}
        >
          <StickyNote className="w-3.5 h-3.5 shrink-0" />
          <span>{note.trim() ? 'Заметка •' : 'Заметка'}</span>
        </button>
      </div>

      {noteOpen && (
        <div className="space-y-2 rounded-2xl border border-ink/10 bg-cream-dark/35 p-3">
          <textarea
            value={note}
            onChange={e => setNote(e.target.value)}
            rows={2}
            maxLength={4000}
            className="w-full rounded-xl border border-ink/15 bg-white p-3 text-sm outline-none focus:border-teal-700"
            placeholder="Заметка об этом дне…"
          />
          {entry && (
            <GhostButton onClick={saveNoteOnly} className="w-full !min-h-10 text-sm">
              Сохранить заметку
            </GhostButton>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-2 text-xs text-ink/50 pt-1">
        <button type="button" onClick={() => setHelpOpen(true)} className="inline-flex items-center gap-1 underline underline-offset-4 py-1 hover:text-ink">
          <HelpCircle className="w-3.5 h-3.5" />
          <span>Что значат отметки?</span>
        </button>
        {entry && (
          <button
            type="button"
            onClick={() => dispatch({ type: 'CLEAR_ENTRY', habitId: habit.id, date })}
            className="underline underline-offset-4 py-1 hover:text-ink"
          >
            Исправить отметку
          </button>
        )}
      </div>

      <ModalSheet open={helpOpen} onClose={() => setHelpOpen(false)} title="Обозначения отметок">
        <StatusHelpGuide />
      </ModalSheet>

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
  const [statsOpen, setStatsOpen] = useState(false);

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
            ? `Осталось: ${scheduledToday - doneToday} из ${scheduledToday}`
            : 'День отдыха по расписанию';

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
    <div className="px-4 pt-4 pb-6 space-y-3.5">
      <div className="flex items-center gap-3">
        {ob.heroEnabled && (
          <img
            src={stateImage(kind, state.characterState, stage)}
            alt={ob.heroName}
            className={`w-16 h-16 object-contain shrink-0 drop-shadow-sm ${doneToday ? 'animate-pop' : 'animate-floaty'}`}
          />
        )}
        <div className="flex-1 min-w-0">
          <div className="text-xs font-semibold text-ink/55 capitalize">
            {formatRuDate(today)} · день {dayNumber}/90
          </div>
          <div className="font-black text-xl leading-tight text-ink truncate">{status}</div>
          <button
            type="button"
            onClick={() => setStatsOpen(true)}
            className="mt-1 inline-flex items-center gap-2 rounded-full bg-white border border-ink/10 px-2.5 py-1 text-xs font-bold text-ink/80 shadow-xs hover:bg-cream-dark/40 transition tabular-nums"
          >
            <span>{state.xp} XP</span>
            <span className="text-ink/30">·</span>
            <span>{state.coins} монет</span>
            <span className="text-ink/30">·</span>
            <span className="inline-flex items-center gap-0.5">
              <Zap className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
              {state.energy}/3
            </span>
          </button>
        </div>
      </div>

      <HomeScreenPrompt />

      {todayEvents.length > 0 && (
        <div className="rounded-2xl bg-sky-50 border border-sky-200 px-3.5 py-2.5 text-xs text-sky-950">
          <b>Контекст дня:</b> {todayEvents.map(ev => `${ev.title} (${LIFE_EVENT_LABELS[ev.category]})`).join(', ')}
        </div>
      )}

      {isPaused ? (
        <Card className="p-4 space-y-1">
          <div className="font-bold text-ink">Действует пауза</div>
          <p className="text-sm text-ink/70">
            {state.pausedUntil && state.pausedUntil.from <= today && today <= state.pausedUntil.to
              ? `Весь трекер на паузе до ${formatDateRu(state.pausedUntil.to)}.`
              : `Пауза активна для ${pausedHabits} привычки.`}{' '}
            История сохранена. Управление — во вкладке «Ещё».
          </p>
        </Card>
      ) : scheduledToday === 0 ? (
        <Card className="p-4 space-y-1.5">
          <div className="font-bold text-ink">День отдыха по плану</div>
          <p className="text-sm text-ink/70">
            Сегодня нет запланированного действия. Отдых не считается пропуском.
          </p>
          {nextDate && (
            <p className="text-xs font-semibold text-teal-800">
              Следующий день по плану: {formatRuDate(nextDate)}.
            </p>
          )}
        </Card>
      ) : (
        todayObligations.map(o => <HabitToday key={o.habit.id} habit={o.habit} entry={o.entry} date={o.date} />)
      )}

      {outingAvailable && (
        <Card className="p-4 border-amber-300 bg-amber-50 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="font-black text-amber-950">Вечерняя вылазка</div>
            <Badge tone="amber">+10 XP · +2 монеты</Badge>
          </div>
          <p className="text-xs text-ink/75">
            Все дела дня закрыты. Можно потратить 1 энергию на вылазку героя.
          </p>
          <button
            type="button"
            onClick={() => { haptic('medium'); dispatch({ type: 'EVENING_OUTING' }); }}
            className="w-full min-h-11 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-bold active:scale-[0.98] transition"
          >
            Отправиться на вылазку
          </button>
        </Card>
      )}

      {(misses >= 2 || reason) && state.dismissedHelpAt !== today && (
        <Card className="p-4 space-y-3">
          <div>
            <div className="font-bold text-ink">Что сейчас мешает?</div>
            <div className="text-xs text-ink/60 mt-0.5">Необязательный вопрос — только для подстройки плана.</div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {REASONS.map(r => (
              <button
                key={r.key}
                type="button"
                onClick={() => { setReason(r.key); dispatch({ type: 'RECORD_BARRIER', date: today, barrier: r.key }); }}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold border transition ${
                  reason === r.key ? 'bg-teal-700 text-white border-teal-700' : 'bg-white border-ink/15'
                }`}
              >
                {r.title}
              </button>
            ))}
          </div>
          {selectedReason && context && (
            <div className="rounded-2xl bg-cream-dark/50 p-3 text-xs text-ink/80">
              <b>{context.text}</b> {selectedReason.advice}
            </div>
          )}
          <GhostButton onClick={() => dispatch({ type: 'DISMISS_HELP' })} className="!min-h-9 text-xs">
            Не сейчас
          </GhostButton>
        </Card>
      )}

      <DailyReflection />

      <Card className="p-3.5 space-y-2">
        <div className="flex justify-between items-center gap-2 text-xs font-bold">
          <span className="text-ink/75 truncate">Эта неделя{habit ? ` · ${habit.name}` : ''}</span>
          <span className="text-ink/60 tabular-nums shrink-0">
            {weekStats.done} из {weekStats.elapsedPlanned}
          </span>
        </div>
        <ProgressBar value={weekStats.done} max={Math.max(1, weekStats.elapsedPlanned)} barClass="bg-teal-600" className="h-2" />
      </Card>

      {state.settings.characterReplies && characterLine(kind, today, 'today_opened') && (
        <div className="rounded-2xl bg-cream-dark/60 px-4 py-3 text-sm text-ink/80">
          <b>{ob.heroName}:</b> {characterLine(kind, today, 'today_opened')}
        </div>
      )}

      <ModalSheet open={statsOpen} onClose={() => setStatsOpen(false)} title="Ресурсы и серия">
        <div className="flex flex-wrap gap-2">
          <StatChip icon={icons.crystal} value={state.xp} label="XP" />
          <StatChip icon={icons.chip} value={state.coins} label="монет" />
          <StatChip icon={icons.battery} value={`${state.energy}/3`} label="энергия" />
        </div>
        <div className="text-sm text-ink/80 space-y-2 leading-relaxed">
          <p>
            <b>Серия:</b> {state.streak} дн. · <b>Заморозок:</b> {state.streakFreezes} (автоматически защищают серию при пропуске; новая начисляется за каждые 7 дней).
          </p>
          <p>
            <b>Награда за отметку:</b> +10 XP и +1 монета за выполненный минимум или цель. Частичные отметки, «не получилось» и внеплановые действия сохраняются без игровой награды.
          </p>
          <p>
            <b>Энергия:</b> тратится на вечернюю вылазку после 18:00, когда закрыты все дела дня (+10 XP и +2 монеты).
          </p>
        </div>
      </ModalSheet>
    </div>
  );
}
