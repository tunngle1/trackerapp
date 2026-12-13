import { lazy, Suspense, useState, type FormEvent } from 'react';
import { Download, Pause, Pencil, Plus, Users, Wallet } from 'lucide-react';
import { downloadJson, localExport } from '../export';
import CloudPanel from '../components/CloudPanel';
import { AddToHomeScreenButton } from '../components/HomeScreen';

const Finance = lazy(() => import('./Finance'));
const CirclesSection = lazy(() => import('../components/CirclesSection'));
const SubscriptionCard = lazy(() => import('../components/SubscriptionCard'));
import { todayStr, useStore } from '../store';
import { validLocalDate } from '../schedule';
import { validZone } from '../onboarding';
import { botImgs, stageImage } from '../data/assets';
import { Badge, Card, Disclosure, GhostButton, InlineConfirm, ModalSheet, PrimaryButton } from '../components/ui';
import { useTelegram } from '../telegram';
import type { Habit, Sphere, UserSettings } from '../types';
import { detectedZone, formatDateRu, formatDateShort, testToolsEnabled, timezoneLabel, ZONE_PRESETS } from '../labels';

const SETTING_LABELS: { key: keyof UserSettings; label: string; hint: string }[] = [
  { key: 'characterReplies', label: 'Общение с героем', hint: 'Получай сообщения и реакции своего героя.' },
  { key: 'animations', label: 'Анимации', hint: 'Включай или отключай движение персонажей.' },
  { key: 'reflections', label: 'Вопросы дня', hint: 'Подводи итоги дня и замечай свои достижения.' },
  { key: 'analytics', label: 'Персональные наблюдения', hint: 'Узнавай больше о своих привычках на основе ежедневных отметок.' },
];

const WEEKDAY_NAMES = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const SPHERES: Sphere[] = ['Дело', 'Тело', 'Жизнь'];

function addDaysFrom(date: string, delta: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, (m ?? 1) - 1, (d ?? 1) + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function AddHabitForm({ onDone }: { onDone: () => void }) {
  const { dispatch } = useStore();
  const [name, setName] = useState('');
  const [sphere, setSphere] = useState(SPHERES[0]);
  const [noQuantity, setNoQuantity] = useState(false);
  const [min, setMin] = useState('');
  const [goal, setGoal] = useState('');
  const [unit, setUnit] = useState('');
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [anchor, setAnchor] = useState('');
  const [error, setError] = useState('');

  const toggleDay = (d: number) => setDays(prev => (prev.includes(d) ? prev.filter(x => x !== d) : [...prev, d].sort()));

  const submit = () => {
    const minValue = noQuantity ? 1 : Number(min.trim().replace(',', '.'));
    const goalValue = noQuantity ? 1 : Number(goal.trim().replace(',', '.'));
    if (!name.trim() || name.trim().length > 160) return setError('Название: от 1 до 160 символов.');
    if (noQuantity ? !min.trim() || !goal.trim() : !Number.isFinite(minValue) || minValue <= 0 || !Number.isFinite(goalValue) || goalValue < minValue) {
      return setError('Проверь обе версии: минимум не должен быть больше цели.');
    }
    if (!days.length) return setError('Выбери хотя бы один день.');
    const habit: Habit = {
      id: crypto.randomUUID?.() ?? `habit-${Date.now()}`,
      name: name.trim(),
      sphere,
      unit: noQuantity ? 'раз' : unit.trim() || 'раз',
      unitKind: noQuantity ? 'none' : 'custom',
      noQuantity,
      targetMin: minValue,
      targetGoal: goalValue,
      days,
      startDate: todayStr(),
      anchorEvent: anchor.trim(),
      reminderOn: false,
      reminderTime: null,
      cycleDays: 90,
      version: 1,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      pauseRanges: [],
      ...(noQuantity ? { minimumText: min.trim(), goalText: goal.trim() } : {}),
    };
    dispatch({ type: 'ADD_HABIT', habit });
    onDone();
  };

  return (
    <div className="mt-3 rounded-2xl border border-teal-200 bg-teal-50/70 p-3.5 space-y-3">
      <label className="block text-sm font-semibold">
        Название
        <input value={name} onChange={e => setName(e.target.value)} className="mt-1 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal" placeholder="Например, прогулка" />
      </label>
      <label className="block text-sm font-semibold">
        Направление
        <select value={sphere} onChange={e => setSphere(e.target.value as Sphere)} className="mt-1 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal">
          {SPHERES.map(s => <option key={s}>{s}</option>)}
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
        <input type="checkbox" checked={noQuantity} onChange={e => setNoQuantity(e.target.checked)} className="w-5 h-5 accent-teal-700" />
        Без числового объёма (текстовые версии)
      </label>
      {noQuantity ? (
        <>
          <label className="block text-sm font-semibold">
            Минимальная версия
            <input value={min} onChange={e => setMin(e.target.value)} className="mt-1 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal" placeholder="Например, встать и выйти из комнаты" />
          </label>
          <label className="block text-sm font-semibold">
            Обычная версия
            <input value={goal} onChange={e => setGoal(e.target.value)} className="mt-1 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal" placeholder="Например, пройти весь круг" />
          </label>
        </>
      ) : (
        <div className="grid grid-cols-3 gap-2 max-[340px]:grid-cols-1">
          <label className="block text-sm font-semibold">
            Минимум
            <input value={min} onChange={e => setMin(e.target.value)} inputMode="decimal" className="mt-1 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal tabular-nums" />
          </label>
          <label className="block text-sm font-semibold">
            Цель
            <input value={goal} onChange={e => setGoal(e.target.value)} inputMode="decimal" className="mt-1 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal tabular-nums" />
          </label>
          <label className="block text-sm font-semibold">
            Единица
            <input value={unit} onChange={e => setUnit(e.target.value)} placeholder="раз" className="mt-1 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal" />
          </label>
        </div>
      )}
      <div>
        <div className="text-sm font-semibold mb-1.5">Дни недели</div>
        <div className="flex flex-wrap gap-1.5">
          {WEEKDAY_NAMES.map((n, d) => (
            <button
              key={d}
              type="button"
              onClick={() => toggleDay(d)}
              className={`min-h-10 rounded-full px-3 py-1.5 text-sm font-bold border transition ${
                days.includes(d) ? 'bg-teal-700 text-white border-teal-700' : 'bg-white border-ink/15 text-ink/75'
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      <label className="block text-sm font-semibold">
        Опора (необязательно)
        <input value={anchor} onChange={e => setAnchor(e.target.value)} className="mt-1 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal" placeholder="После завтрака" />
      </label>
      {error && <p role="alert" className="text-sm text-red-700 font-semibold">{error}</p>}
      <PrimaryButton onClick={submit}>Сохранить привычку</PrimaryButton>
    </div>
  );
}

function EditHabitModal({ habit, onClose }: { habit: Habit; onClose: () => void }) {
  const { dispatch } = useStore();
  const [name, setName] = useState(habit.name);
  const [sphere, setSphere] = useState<Sphere>(habit.sphere);
  const [min, setMin] = useState(habit.noQuantity ? habit.minimumText ?? '' : String(habit.targetMin));
  const [goal, setGoal] = useState(habit.noQuantity ? habit.goalText ?? '' : String(habit.targetGoal));
  const [unit, setUnit] = useState(habit.unit);
  const [days, setDays] = useState<number[]>(habit.days);
  const [anchor, setAnchor] = useState(habit.anchorEvent);
  const [reminderOn, setReminderOn] = useState(habit.reminderOn);
  const [reminderTime, setReminderTime] = useState(habit.reminderTime ?? '09:00');
  const [timezone, setTimezone] = useState(habit.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [error, setError] = useState('');

  const toggleDay = (d: number) => setDays(prev => (prev.includes(d) ? prev.filter(x => x !== d) : [...prev, d].sort()));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || name.trim().length > 160) return setError('Название: от 1 до 160 символов.');
    if (habit.noQuantity) {
      if (!min.trim() || !goal.trim() || min.trim().length > 500 || goal.trim().length > 500) {
        return setError('Каждая текстовая версия должна содержать от 1 до 500 символов.');
      }
    }
    const minValue = habit.noQuantity ? 1 : Number(min.trim().replace(',', '.'));
    const goalValue = habit.noQuantity ? 1 : Number(goal.trim().replace(',', '.'));
    if (!habit.noQuantity && (!Number.isFinite(minValue) || minValue <= 0 || !Number.isFinite(goalValue) || goalValue < minValue)) {
      return setError('Минимум и цель должны быть положительными, и минимум не больше цели.');
    }
    if (!days.length) return setError('Выбери хотя бы один день недели.');
    if (reminderOn && !/^([01]\d|2[0-3]):[0-5]\d$/.test(reminderTime.trim())) return setError('Время напоминания: формат ЧЧ:ММ.');
    if (!validZone(timezone.trim())) return setError('Укажи действительный часовой пояс IANA (например, Europe/Moscow).');

    dispatch({
      type: 'UPDATE_HABIT',
      habitId: habit.id,
      patch: {
        name: name.trim(),
        sphere,
        targetMin: minValue,
        targetGoal: goalValue,
        unit: habit.noQuantity ? habit.unit : unit.trim() || habit.unit,
        minimumText: habit.noQuantity ? min.trim() : undefined,
        goalText: habit.noQuantity ? goal.trim() : undefined,
        days,
        anchorEvent: anchor.trim(),
        reminderOn,
        reminderTime: reminderOn ? reminderTime.trim() : null,
        timezone: timezone.trim(),
      },
    });
    onClose();
  };

  return (
    <ModalSheet
      open
      onClose={onClose}
      title="Изменить привычку"
      subtitle="Изменения вступят в силу завтра. Твой прошлый прогресс сохранится."
    >
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-semibold">
          Название привычки
          <input value={name} onChange={e => setName(e.target.value)} maxLength={160} className="mt-1.5 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal" />
        </label>
        <label className="block text-sm font-semibold">
          Направление
          <select value={sphere} onChange={e => setSphere(e.target.value as Sphere)} className="mt-1.5 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal">
            {SPHERES.map(s => <option key={s}>{s}</option>)}
          </select>
        </label>
        {habit.noQuantity ? (
          <>
            <label className="block text-sm font-semibold">
              Минимальная версия
              <textarea value={min} onChange={e => setMin(e.target.value)} maxLength={500} rows={2} className="mt-1.5 w-full rounded-xl border border-ink/20 bg-white p-3 font-normal text-sm" />
            </label>
            <label className="block text-sm font-semibold">
              Обычная версия
              <textarea value={goal} onChange={e => setGoal(e.target.value)} maxLength={500} rows={2} className="mt-1.5 w-full rounded-xl border border-ink/20 bg-white p-3 font-normal text-sm" />
            </label>
          </>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            <label className="block text-xs font-semibold">
              Минимум
              <input value={min} onChange={e => setMin(e.target.value)} inputMode="decimal" className="mt-1 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-2.5 py-2 font-normal tabular-nums" />
            </label>
            <label className="block text-xs font-semibold">
              Цель
              <input value={goal} onChange={e => setGoal(e.target.value)} inputMode="decimal" className="mt-1 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-2.5 py-2 font-normal tabular-nums" />
            </label>
            <label className="block text-xs font-semibold">
              Единица
              <input value={unit} onChange={e => setUnit(e.target.value)} maxLength={40} className="mt-1 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-2.5 py-2 font-normal" />
            </label>
          </div>
        )}
        <div>
          <div className="text-sm font-semibold mb-1.5">Дни недели</div>
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAY_NAMES.map((n, d) => (
              <button
                key={d}
                type="button"
                onClick={() => toggleDay(d)}
                className={`min-h-10 rounded-full px-3 py-1.5 text-sm font-bold border ${
                  days.includes(d) ? 'bg-teal-700 text-white border-teal-700' : 'bg-white border-ink/15 text-ink/75'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
        <label className="block text-sm font-semibold">
          Опора (после какого события делать)
          <input value={anchor} onChange={e => setAnchor(e.target.value)} maxLength={300} className="mt-1.5 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal" />
        </label>
        <div className="rounded-2xl border border-ink/10 bg-white/80 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold">Напоминание</span>
            <button
              type="button"
              role="switch"
              aria-checked={reminderOn}
              onClick={() => setReminderOn(v => !v)}
              className={`w-12 h-7 rounded-full transition relative ${reminderOn ? 'bg-teal-700' : 'bg-ink/20'}`}
            >
              <span className={`absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-all ${reminderOn ? 'left-6' : 'left-1'}`} />
            </button>
          </div>
          {reminderOn && (
            <input type="time" value={reminderTime} onChange={e => setReminderTime(e.target.value)} className="w-full min-h-10 rounded-xl border border-ink/20 bg-white px-3" />
          )}
          <p className="text-xs text-ink/55">
            Время сохранится в плане. Отправка в Telegram заработает после подключения бота.
          </p>
        </div>
        <div>
          <div className="text-sm font-semibold">Часовой пояс</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {[...new Set([timezone, detectedZone(), ...ZONE_PRESETS].filter((z): z is string => Boolean(z)))].map(z => (
              <button
                key={z}
                type="button"
                onClick={() => setTimezone(z)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold min-h-9 ${
                  timezone === z ? 'bg-teal-700 text-white border-teal-700' : 'bg-white/80 border-ink/15 text-ink/75'
                }`}
              >
                {timezoneLabel(z)}
              </button>
            ))}
          </div>
        </div>
        {error && <p role="alert" className="text-sm text-red-700 font-semibold">{error}</p>}
        <div className="grid grid-cols-2 gap-2.5">
          <GhostButton onClick={onClose}>Отмена</GhostButton>
          <PrimaryButton type="submit">Сохранить план</PrimaryButton>
        </div>
      </form>
    </ModalSheet>
  );
}

function PauseModal({
  targetHabit,
  currentUntil,
  onClose,
}: {
  targetHabit?: Habit;
  currentUntil: string | null;
  onClose: () => void;
}) {
  const { dispatch } = useStore();
  const { haptic } = useTelegram();
  const today = todayStr();
  const [until, setUntil] = useState(currentUntil ?? addDaysFrom(today, 3));
  const [error, setError] = useState('');

  const applyPause = (dateValue: string | null) => {
    if (dateValue && (!validLocalDate(dateValue) || dateValue < today)) {
      setError('Нужна действительная дата не раньше сегодняшней.');
      return;
    }
    dispatch({ type: 'PAUSE', habitId: targetHabit?.id, until: dateValue });
    haptic('light');
    onClose();
  };

  return (
    <ModalSheet
      open
      onClose={onClose}
      title={targetHabit ? `Пауза: ${targetHabit.name}` : 'Пауза'}
      subtitle="Дни паузы исключаются из расчёта, а прежние отметки сохраняются."
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <GhostButton onClick={() => applyPause(addDaysFrom(today, 2))}>На 3 дня (по {formatDateShort(addDaysFrom(today, 2))})</GhostButton>
          <GhostButton onClick={() => applyPause(addDaysFrom(today, 6))}>На 7 дней (по {formatDateShort(addDaysFrom(today, 6))})</GhostButton>
        </div>
        <label className="block text-sm font-semibold">
          Или до конкретной даты включительно
          <input type="date" min={today} value={until} onChange={e => { setUntil(e.target.value); setError(''); }} className="mt-1.5 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal" />
        </label>
        {error && <p role="alert" className="text-sm text-red-700 font-semibold">{error}</p>}
        <div className="grid grid-cols-2 gap-2.5">
          {currentUntil ? (
            <GhostButton onClick={() => applyPause(null)}>Снять паузу</GhostButton>
          ) : (
            <GhostButton onClick={onClose}>Отмена</GhostButton>
          )}
          <PrimaryButton onClick={() => applyPause(until)}>Включить паузу</PrimaryButton>
        </div>
      </div>
    </ModalSheet>
  );
}

export default function Profile() {
  const { state, dispatch, stage, cloud } = useStore();
  const ob = state.onboarding!;
  const [showLetter, setShowLetter] = useState(!state.founderLetterRead);
  const [financeOpen, setFinanceOpen] = useState(false);
  const [circlesOpen, setCirclesOpen] = useState(false);
  const [addingHabit, setAddingHabit] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [pauseTarget, setPauseTarget] = useState<{ habit?: Habit; currentUntil: string | null } | null>(null);

  if (financeOpen) {
    return (
      <Suspense fallback={<p role="status" className="p-5">Открываем записи…</p>}>
        <Finance onBack={() => setFinanceOpen(false)} />
      </Suspense>
    );
  }

  if (circlesOpen) {
    return (
      <Suspense fallback={<p role="status" className="p-5">Открываем круги…</p>}>
        <CirclesSection onBack={() => setCirclesOpen(false)} />
      </Suspense>
    );
  }

  return (
    <div className="px-4 min-[390px]:px-5 pt-6 pb-6 space-y-4">
      <Card className="p-4 min-[390px]:p-5 flex items-center gap-3 min-[390px]:gap-4">
        <img src={stageImage(ob.character, stage)} alt="" className="w-16 h-16 min-[390px]:w-20 min-[390px]:h-20 object-contain shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="font-black text-lg text-ink truncate">{ob.heroName} · стадия {stage}</div>
          <div className="text-sm text-ink/65">Трек «{ob.trackName}»</div>
          {(ob.source || ob.codeWord) && (
            <div className="text-xs text-ink/45 mt-1">
              {ob.source && `Источник: ${ob.source}`}
              {ob.codeWord && ` · код: ${ob.codeWord}`}
            </div>
          )}
        </div>
        <div className="text-right shrink-0 tabular-nums">
          <div className="font-black text-teal-800">{state.xp} XP</div>
          <div className="text-xs text-ink/55">{state.coins} монет</div>
        </div>
      </Card>

      <Card className="p-4 min-[390px]:p-5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-bold text-lg text-ink">Мои деньги</h2>
          <Badge tone={state.finance.enabled ? 'teal' : 'neutral'}>{state.finance.enabled ? 'Подключено' : 'По желанию'}</Badge>
        </div>
        <p className="text-sm text-ink/70">
          Месячный учёт, план/факт, обязательные платежи, накопления и цели — отдельно от привычек и XP.
        </p>
        <GhostButton onClick={() => setFinanceOpen(true)} className="w-full">
          <Wallet className="w-4 h-4 shrink-0 text-teal-700" />
          <span>{state.finance.enabled ? 'Открыть мои деньги' : 'Посмотреть финансовый модуль'}</span>
        </GhostButton>
      </Card>

      <Card className="p-4 min-[390px]:p-5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-bold text-lg text-ink">Мои круги</h2>
          <Badge tone="neutral">{state.circles.length ? `Кругов: ${state.circles.length}` : 'По желанию'}</Badge>
        </div>
        <p className="text-sm text-ink/70">
          Общие цели для группы до 10 человек — ведите общие накопления и отмечайте вклад каждого.
        </p>
        <GhostButton onClick={() => setCirclesOpen(true)} className="w-full">
          <Users className="w-4 h-4 shrink-0 text-teal-700" />
          <span>Открыть мои круги</span>
        </GhostButton>
      </Card>

      <Suspense fallback={null}>
        <SubscriptionCard />
      </Suspense>

      <Card className="p-4 min-[390px]:p-5 space-y-3">
        <div>
          <div className="font-bold text-lg text-ink">Мои привычки</div>
          <p className="text-xs text-ink/65 mt-1">
            Меняй привычки в удобном для себя ритме. Твой прошлый прогресс сохранится. Изменения вступят в силу завтра.
          </p>
        </div>
        <div className="space-y-3">
          {state.habits.map(habit => {
            const activePause = habit.pauseRanges?.find(p => p.from <= todayStr() && todayStr() <= p.to);
            return (
              <div key={habit.id} className={`rounded-2xl border border-ink/10 p-3.5 ${habit.archived ? 'opacity-65 bg-ink/5' : 'bg-cream-dark/35'}`}>
                <div className="flex flex-wrap justify-between items-center gap-x-3 gap-y-1">
                  <span className="font-bold text-ink break-words">
                    {habit.name}
                    {habit.archived ? ' · архив' : ''}
                  </span>
                  <Badge tone="neutral">{habit.sphere.toUpperCase()}</Badge>
                </div>
                <div className="text-xs text-ink/70 mt-1.5">
                  {habit.noQuantity
                    ? `Минимум: ${habit.minimumText || 'Минимальная версия'}. Цель: ${habit.goalText || 'Обычная версия'}.`
                    : `Минимум: ${habit.targetMin} ${habit.unit}. Цель: ${habit.targetGoal} ${habit.unit}.`}{' '}
                  · {habit.days.map(d => WEEKDAY_NAMES[d]).join(', ')}
                </div>
                {habit.anchorEvent && <div className="text-xs text-ink/55 mt-1">Опора: {habit.anchorEvent}</div>}
                <div className="flex flex-wrap gap-2 mt-3">
                  {!habit.archived && (
                    <>
                      <GhostButton onClick={() => setEditingHabit(habit)} className="!min-h-10 text-xs">
                        <Pencil className="w-3.5 h-3.5 shrink-0" />
                        <span>Изменить привычку</span>
                      </GhostButton>
                      <GhostButton
                        onClick={() => setPauseTarget({ habit, currentUntil: activePause?.to ?? null })}
                        className="!min-h-10 text-xs"
                      >
                        <Pause className="w-3.5 h-3.5 shrink-0" />
                        <span>{activePause ? `Пауза до ${formatDateShort(activePause.to)}` : 'Пауза'}</span>
                      </GhostButton>
                      <InlineConfirm
                        label="Архивировать"
                        confirmText="Скрыть из «Сегодня»? История сохранится."
                        onConfirm={() => dispatch({ type: 'ARCHIVE_HABIT', habitId: habit.id, archived: true })}
                        className="text-xs"
                      />
                    </>
                  )}
                  {habit.archived && (
                    <GhostButton onClick={() => dispatch({ type: 'ARCHIVE_HABIT', habitId: habit.id, archived: false })} className="!min-h-10 text-xs">
                      Восстановить
                    </GhostButton>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {state.habits.filter(h => !h.archived).length < 20 && (
          <GhostButton className="w-full" onClick={() => setAddingHabit(v => !v)}>
            {!addingHabit && <Plus className="w-4 h-4 shrink-0" />}
            <span>{addingHabit ? 'Скрыть форму' : 'Добавить привычку'}</span>
          </GhostButton>
        )}
        {addingHabit && <AddHabitForm onDone={() => setAddingHabit(false)} />}
        <div className="pt-3 border-t border-ink/10">
          <GhostButton
            className="w-full"
            onClick={() => setPauseTarget({ currentUntil: state.pausedUntil?.to ?? null })}
          >
            {state.pausedUntil ? `Пауза до ${formatDateRu(state.pausedUntil.to)}` : 'Взять паузу'}
          </GhostButton>
        </div>
      </Card>

      <Card className="p-4 space-y-1">
        <div className="font-bold text-ink px-1">Настройки приложения</div>
        <div className="text-xs text-ink/60 px-1 pb-2">Настрой приложение под себя.</div>
        <div className="divide-y divide-ink/8">
          {SETTING_LABELS.map(s => (
            <button
              key={s.key}
              type="button"
              role="switch"
              aria-checked={state.settings[s.key]}
              onClick={() => dispatch({ type: 'SET_SETTING', key: s.key, value: !state.settings[s.key] })}
              className="w-full py-3 px-1 text-left flex items-center justify-between gap-3 transition"
            >
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-ink">{s.label}</span>
                <span className="block text-xs text-ink/55">{s.hint}</span>
              </span>
              <span className={`w-12 h-7 rounded-full p-1 transition shrink-0 ${state.settings[s.key] ? 'bg-teal-700' : 'bg-ink/20'}`}>
                <span className={`block w-5 h-5 rounded-full bg-white shadow transition ${state.settings[s.key] ? 'translate-x-5' : ''}`} />
              </span>
            </button>
          ))}
        </div>
      </Card>

      {(testToolsEnabled() || cloud.phase !== 'local') && <CloudPanel />}

      <Card className="p-4 min-[390px]:p-5 space-y-3">
        <div className="flex items-center gap-3">
          <img src={botImgs.duo} alt="" className="w-12 h-12 object-contain" />
          <div className="font-bold text-ink">О приложении</div>
        </div>
        {showLetter ? (
          <div className="text-sm text-ink/80 space-y-2 leading-relaxed">
            <p className="font-bold text-ink">WeMeGo Treker</p>
            <p>Не откладывай свою жизнь.</p>
            <p>Создавай привычки, ставь цели, планируй свои финансы и наблюдай за собственным прогрессом.</p>
            <p>Не обязательно каждый день делать максимум. Важно продолжать движение в комфортном для тебя ритме.</p>
            <p>Маленькие действия сегодня складываются в большие изменения завтра.</p>
            <p>Держи слово себе.</p>
            <GhostButton onClick={() => { setShowLetter(false); dispatch({ type: 'READ_LETTER' }); }} className="mt-2 w-full">
              Продолжить
            </GhostButton>
          </div>
        ) : (
          <GhostButton onClick={() => setShowLetter(true)} className="w-full">
            Прочитать памятку снова
          </GhostButton>
        )}
      </Card>

      <Card className="p-4 min-[390px]:p-5 space-y-3">
        <div className="font-bold text-ink">Мои данные и поддержка</div>
        <div className="text-xs text-ink/70 leading-relaxed">
          Ты можешь скачать свои данные: историю привычек, цели, заметки, события жизни и финансовые записи. Храни файл в безопасном месте.
        </div>
        <GhostButton onClick={() => downloadJson('mewego-local-export.json', localExport(state))} className="w-full">
          <Download className="w-4 h-4 shrink-0" />
          <span>Скачать мои данные</span>
        </GhostButton>
        <AddToHomeScreenButton />
        <p className="text-xs text-ink/70 break-words">
          Поддержка: <a className="underline font-semibold" href="mailto:Natochka1987@yandex.ru">Natochka1987@yandex.ru</a>. Не отправляй пароли, коды или реквизиты карты.
        </p>

        <Disclosure summary="Документы и готовность версии 3.0">
          <div className="space-y-2 text-xs text-ink/75 pt-2 leading-relaxed">
            <p>Юридический комплект 3.0 — проект на согласовании, не действующая оферта. Приём юридических согласий и сбор необязательной анкеты пока не включены.</p>
            <p>Публичная продажа и автосписания выключены. Для веб-версии в ТЗ указаны 499 ₽; срок 30 суток требует подтверждения. В Telegram нужна отдельная утверждённая цена Stars.</p>
            <p>Здесь нет платёжных методов и будущих списаний. Подтверждение оплаты и права доступа требуют серверной интеграции.</p>
            <p>Старая библиотека контента 2.0 отключена. Файлы библиотеки 3.0 и контракт событий ожидаются отдельно. Чувствительные модули здоровья не подключены.</p>
            <a href="https://telegram.org/tos/mini-apps" target="_blank" rel="noreferrer" className="underline font-semibold inline-block py-1">
              Условия Telegram Mini Apps
            </a>
          </div>
        </Disclosure>

        <div className="pt-2 border-t border-ink/10">
          <InlineConfirm
            label="Сбросить локальные данные"
            confirmText="Удалить всё с этого устройства?"
            danger
            onConfirm={() => dispatch({ type: 'RESET' })}
            className="w-full"
          />
        </div>
      </Card>

      {editingHabit && <EditHabitModal habit={editingHabit} onClose={() => setEditingHabit(null)} />}
      {pauseTarget && (
        <PauseModal
          targetHabit={pauseTarget.habit}
          currentUntil={pauseTarget.currentUntil}
          onClose={() => setPauseTarget(null)}
        />
      )}
    </div>
  );
}
