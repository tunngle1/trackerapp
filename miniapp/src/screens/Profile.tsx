import { lazy, Suspense, useState } from 'react';
import { downloadJson, localExport } from '../export';
import CloudPanel from '../components/CloudPanel';

const Finance = lazy(() => import('./Finance'));
import { todayStr, useStore } from '../store';
import { validLocalDate } from '../schedule';
import { botImgs, icons, stageImage } from '../data/assets';
import { Card, GhostButton } from '../components/ui';
import { useTelegram } from '../telegram';
import type { Habit, Sphere, UserSettings } from '../types';

const SETTING_LABELS: { key: keyof UserSettings; label: string; hint: string }[] = [
  { key: 'characterReplies', label: 'Реплики героя', hint: 'Можно выключить, трекер продолжит работать.' },
  { key: 'animations', label: 'Анимации', hint: 'Отдельная настройка движения.' },
  { key: 'telegramMessages', label: 'Telegram-напоминания', hint: 'Локальный флаг до подключения бота.' },
  { key: 'reflections', label: 'Вопросы дня', hint: 'Благодарность и вклад остаются добровольными.' },
  { key: 'analytics', label: 'Наблюдения', hint: 'Показывать только осторожные факты по записям.' },
];

const WEEKDAY_NAMES = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const SPHERES: Sphere[] = ['Дело', 'Тело', 'Жизнь'];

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

  const toggleDay = (d: number) => setDays(prev => prev.includes(d) ? prev.filter(x => x !== d) : [...prev, d].sort());

  const submit = () => {
    const minValue = noQuantity ? 1 : Number(min.trim().replace(',', '.'));
    const goalValue = noQuantity ? 1 : Number(goal.trim().replace(',', '.'));
    if (!name.trim() || name.trim().length > 160) return setError('Название: от 1 до 160 символов.');
    if (noQuantity ? !min.trim() || !goal.trim() : !Number.isFinite(minValue) || minValue <= 0 || !Number.isFinite(goalValue) || goalValue < minValue) return setError('Проверь обе версии: минимум и цель обязательны.');
    if (!days.length) return setError('Выбери хотя бы один день.');
    const habit: Habit = { id: crypto.randomUUID?.() ?? `habit-${Date.now()}`, name: name.trim(), sphere, unit: noQuantity ? 'раз' : unit.trim() || 'раз', unitKind: noQuantity ? 'none' : 'custom', noQuantity, targetMin: minValue, targetGoal: goalValue, days, startDate: todayStr(), anchorEvent: anchor.trim(), reminderOn: false, reminderTime: null, cycleDays: 90, version: 1, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, pauseRanges: [], ...(noQuantity ? { minimumText: min.trim(), goalText: goal.trim() } : {}) };
    dispatch({ type: 'ADD_HABIT', habit });
    onDone();
  };

  return (
    <div className="mt-3 rounded-2xl border border-teal-200 bg-teal-50/60 p-3 space-y-3">
      <label className="block text-sm font-semibold">Название<input value={name} onChange={e => setName(e.target.value)} className="mt-1 w-full min-h-11 rounded-xl border border-ink/20 bg-white p-3" placeholder="Например, прогулка" /></label>
      <label className="block text-sm font-semibold">Направление<select value={sphere} onChange={e => setSphere(e.target.value as Sphere)} className="mt-1 w-full min-h-11 rounded-xl border border-ink/20 bg-white p-3">{SPHERES.map(s => <option key={s}>{s}</option>)}</select></label>
      <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={noQuantity} onChange={e => setNoQuantity(e.target.checked)} className="w-5 h-5" />Без числового объёма (текстовые версии)</label>
      {noQuantity ? <>
        <label className="block text-sm font-semibold">Минимальная версия<input value={min} onChange={e => setMin(e.target.value)} className="mt-1 w-full min-h-11 rounded-xl border border-ink/20 bg-white p-3" placeholder="Например, встать и выйти из комнаты" /></label>
        <label className="block text-sm font-semibold">Обычная версия<input value={goal} onChange={e => setGoal(e.target.value)} className="mt-1 w-full min-h-11 rounded-xl border border-ink/20 bg-white p-3" placeholder="Например, пройти весь круг" /></label>
      </> : <div className="grid grid-cols-3 gap-2 max-[340px]:grid-cols-1">
        <label className="block text-sm font-semibold">Минимум<input value={min} onChange={e => setMin(e.target.value)} inputMode="decimal" className="mt-1 w-full min-h-11 rounded-xl border border-ink/20 bg-white p-3" /></label>
        <label className="block text-sm font-semibold">Цель<input value={goal} onChange={e => setGoal(e.target.value)} inputMode="decimal" className="mt-1 w-full min-h-11 rounded-xl border border-ink/20 bg-white p-3" /></label>
        <label className="block text-sm font-semibold">Единица<input value={unit} onChange={e => setUnit(e.target.value)} placeholder="раз" className="mt-1 w-full min-h-11 rounded-xl border border-ink/20 bg-white p-3" /></label>
      </div>}
      <div><div className="text-sm font-semibold mb-1">Дни</div><div className="flex flex-wrap gap-2">{WEEKDAY_NAMES.map((n, d) => <button key={d} type="button" onClick={() => toggleDay(d)} className={`min-h-10 rounded-full px-3 py-2 text-sm font-bold border ${days.includes(d) ? 'bg-teal-700 text-white border-teal-700' : 'bg-white border-ink/10 text-ink/70'}`}>{n}</button>)}</div></div>
      <label className="block text-sm font-semibold">Опора (необязательно)<input value={anchor} onChange={e => setAnchor(e.target.value)} className="mt-1 w-full min-h-11 rounded-xl border border-ink/20 bg-white p-3" placeholder="После завтрака" /></label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button onClick={submit} className="w-full min-h-12 rounded-2xl bg-teal-700 text-white font-bold">Сохранить привычку</button>
    </div>
  );
}

export default function Profile() {
  const { state, dispatch, stage } = useStore();
  const { haptic } = useTelegram();
  const ob = state.onboarding!;
  const [showLetter, setShowLetter] = useState(!state.founderLetterRead);
  const [financeOpen, setFinanceOpen] = useState(false);
  const [addingHabit, setAddingHabit] = useState(false);

  if (financeOpen) return <Suspense fallback={<p role="status" className="p-5">Открываем записи…</p>}><Finance onBack={() => setFinanceOpen(false)} /></Suspense>;

  const editHabit = (habit: Habit) => {
    const name = prompt('Название привычки', habit.name);
    if (name === null) return;
    const min = prompt(habit.noQuantity ? 'Минимальная версия' : `Минимум (${habit.unit})`, habit.noQuantity ? habit.minimumText ?? '' : String(habit.targetMin));
    if (min === null) return;
    const goal = prompt(habit.noQuantity ? 'Обычная версия' : `Обычная цель (${habit.unit})`, habit.noQuantity ? habit.goalText ?? '' : String(habit.targetGoal));
    if (goal === null) return;
    const daysInput = prompt('Дни недели: 0=Вс, 1=Пн … 6=Сб. Через запятую.', habit.days.join(','));
    if (daysInput === null) return;
    const anchor = prompt('После какого события удобно делать действие?', habit.anchorEvent);
    if (anchor === null) return;
    const reminder = prompt('Время напоминания ЧЧ:ММ, пусто — выключить', habit.reminderTime ?? '');
    if (reminder === null) return;
    if (habit.noQuantity && (!min.trim() || !goal.trim() || min.trim().length > 500 || goal.trim().length > 500)) return alert('Каждая текстовая версия должна содержать от 1 до 500 символов.');
    const minValue = habit.noQuantity ? 1 : Number(min.trim().replace(',', '.'));
    const goalValue = habit.noQuantity ? 1 : Number(goal.trim().replace(',', '.'));
    const nextDays = [...new Set(daysInput.split(',').map(v => v.trim() ? Number(v.trim()) : NaN))];
    if (!name.trim() || name.trim().length > 160 || !Number.isFinite(minValue) || minValue <= 0 || !Number.isFinite(goalValue) || goalValue < minValue || !nextDays.length || nextDays.some(d => !Number.isInteger(d) || d < 0 || d > 6) || (reminder.trim() && !/^([01]\d|2[0-3]):[0-5]\d$/.test(reminder.trim()))) return alert('Проверь название (1–160 символов), положительные планки (минимум не больше цели), дни 0–6 и время ЧЧ:ММ.');
    dispatch({ type: 'UPDATE_HABIT', habitId: habit.id, patch: { name: name.trim() || habit.name, targetMin: minValue, targetGoal: goalValue, minimumText: habit.noQuantity ? min.trim() : undefined, goalText: habit.noQuantity ? goal.trim() : undefined, days: nextDays.length ? nextDays : habit.days, anchorEvent: anchor.trim(), reminderTime: reminder.trim() || null, reminderOn: Boolean(reminder.trim()) } });
  };

  return (
    <div className="px-5 pt-8 pb-6 space-y-4">
      <Card className="p-4 min-[390px]:p-5 flex items-center gap-3 min-[390px]:gap-4">
        <img src={stageImage(ob.character, stage)} alt="" className="w-16 h-16 min-[390px]:w-20 min-[390px]:h-20 object-contain shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="font-black text-lg">{ob.heroName} · стадия {stage}</div>
          <div className="text-sm text-ink/60">Трек «{ob.trackName}»</div>
          <div className="text-xs text-ink/40 mt-1">{ob.source && `Источник: ${ob.source}`}{ob.codeWord && ` · код: ${ob.codeWord}`}</div>
        </div>
        <div className="text-right shrink-0"><div className="font-black text-teal-700">{state.xp} XP</div><div className="text-xs text-ink/50">{state.coins} монет</div></div>
      </Card>

      <CloudPanel />

      <Card className="p-5 relative overflow-hidden">
        <img src={icons.battery} alt="" className="absolute -right-4 -top-4 w-28 h-28 opacity-20 object-contain" />
        <div className="font-black text-lg">Полный тестовый доступ</div>
        <div className="text-sm text-ink/60 mt-1">Все платные ограничения временно отключены для проверки приложения. Документы и реальная оплата будут подключаться отдельно.</div>
        <div className="mt-4 rounded-2xl border border-teal-100 bg-teal-50 px-4 py-3 text-sm font-semibold text-teal-800">Тестовый режим включён</div>
      </Card>

      <Card className="p-5">
        <h2 className="font-bold text-lg">Мои деньги</h2>
        <p className="text-sm text-ink/70 mt-2">Цели, операции и месячный план — по желанию, отдельно от привычек и игры.</p>
        <GhostButton onClick={() => setFinanceOpen(true)} className="mt-3 w-full">{state.finance.enabled ? 'Открыть мои деньги' : 'Посмотреть финансовый модуль'}</GhostButton>
      </Card>

      <Card className="p-5">
        <div className="font-bold mb-3">Привычки и планы</div>
        <p className="text-sm text-ink/70 mb-3">Изменения графика и планок применяются с завтрашнего дня. Прошлая история сохраняется. Архивная привычка скрыта из дня, но её отметки остаются.</p>
        <div className="space-y-3">
          {state.habits.map(habit => (
            <div key={habit.id} className={`rounded-2xl border border-ink/10 p-3 ${habit.archived ? 'opacity-60 bg-ink/5' : 'bg-white/70'}`}>
              <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                <span className="font-bold text-ink break-words">{habit.name}{habit.archived ? ' · архив' : ''}</span>
                <span className="text-xs text-ink/50">v{habit.version} · {habit.sphere}</span>
              </div>
              <div className="text-sm text-ink/70 mt-1">{habit.noQuantity ? `${habit.minimumText || 'Минимальная версия'} / ${habit.goalText || 'Обычная версия'}` : `${habit.targetMin} / ${habit.targetGoal} ${habit.unit}`} · {habit.days.map(d => ['Вс','Пн','Вт','Ср','Чт','Пт','Сб'][d]).join(', ')}</div>
              {habit.anchorEvent ? <div className="text-xs text-ink/50 mt-1">Опора: {habit.anchorEvent}</div> : null}
              <div className="flex flex-wrap gap-2 mt-3">
                {!habit.archived && <>
                  <GhostButton onClick={() => editHabit(habit)}>Изменить план</GhostButton>
                  <GhostButton onClick={() => { const until = prompt('Пауза до даты (ГГГГ-ММ-ДД), пусто — снять паузу этой привычки', ''); if (until !== null) { if (until.trim() && (!validLocalDate(until.trim()) || until.trim() < todayStr())) return alert('Нужна действительная дата не раньше сегодняшней.'); dispatch({ type: 'PAUSE', habitId: habit.id, until: until.trim() || null }); haptic('light'); } }}>{habit.pauseRanges?.some(p => p.from <= todayStr() && todayStr() <= p.to) ? 'Пауза активна' : 'Пауза'}</GhostButton>
                  <GhostButton onClick={() => { if (confirm(`Убрать «${habit.name}» в архив? Отметки и история сохранятся.`)) dispatch({ type: 'ARCHIVE_HABIT', habitId: habit.id, archived: true }); }}>В архив</GhostButton>
                </>}
                {habit.archived && <GhostButton onClick={() => dispatch({ type: 'ARCHIVE_HABIT', habitId: habit.id, archived: false })}>Восстановить</GhostButton>}
              </div>
            </div>
          ))}
        </div>
        {state.habits.filter(h => !h.archived).length < 20 && <GhostButton className="mt-4 w-full" onClick={() => setAddingHabit(v => !v)}>Добавить привычку</GhostButton>}
        {addingHabit && <AddHabitForm onDone={() => setAddingHabit(false)} />}
        <div className="mt-4 pt-3 border-t border-ink/10">
          <GhostButton className="w-full" onClick={() => { const until = prompt('Общая пауза всего трекера до даты (ГГГГ-ММ-ДД), пусто — снять', state.pausedUntil?.to ?? ''); if (until !== null) { if (until.trim() && (!validLocalDate(until.trim()) || until.trim() < todayStr())) return alert('Нужна действительная дата не раньше сегодняшней.'); dispatch({ type: 'PAUSE', until: until.trim() || null }); haptic('light'); } }}>{state.pausedUntil ? `Общая пауза до ${state.pausedUntil.to}` : 'Общая пауза'}</GhostButton>
        </div>
      </Card>

      <Card className="p-5">
        <div className="font-bold mb-1">Независимые настройки</div>
        <div className="text-sm text-ink/60 mb-3">Реплики, движение и Telegram выключаются отдельно.</div>
        <div className="space-y-2">
          {SETTING_LABELS.map(s => (
            <button key={s.key} onClick={() => dispatch({ type: 'SET_SETTING', key: s.key, value: !state.settings[s.key] })} className="w-full rounded-2xl border border-ink/10 bg-white/70 p-3 text-left flex items-center justify-between gap-3">
              <span className="min-w-0"><span className="block font-semibold">{s.label}</span><span className="block text-xs text-ink/50">{s.hint}</span></span>
              <span className={`w-12 h-7 rounded-full p-1 transition ${state.settings[s.key] ? 'bg-teal-600' : 'bg-ink/15'}`}><span className={`block w-5 h-5 rounded-full bg-white transition ${state.settings[s.key] ? 'translate-x-5' : ''}`} /></span>
            </button>
          ))}
        </div>
      </Card>

      <Card className="p-5">
        <div className="flex items-center gap-3 mb-3"><img src={botImgs.duo} alt="" className="w-14 h-14 object-contain" /><div className="font-bold">О приложении</div></div>
        {showLetter ? (
          <div className="text-sm text-ink/80 space-y-2">
            <p>Привет! Спасибо, что начал(а) этот путь.</p>
            <p>Здесь не нужно каждый день делать идеально. Если день сложный — достаточно минимума. Если план неудобен, его можно менять.</p>
            <p>Сначала отметь одно действие. Остальное приложение покажет по фактам.</p>
            <GhostButton onClick={() => { setShowLetter(false); dispatch({ type: 'READ_LETTER' }); }} className="mt-2 w-full">Понятно</GhostButton>
          </div>
        ) : <GhostButton onClick={() => setShowLetter(true)} className="w-full">Прочитать снова</GhostButton>}
      </Card>

      <Card className="p-5">
        <div className="font-bold mb-2">Данные и поддержка</div>
        <div className="text-sm text-ink/70">На устройстве хранится рабочая копия. Серверное хранение подключается отдельно в тестовом блоке выше. Полный экспорт включает заметки, финансы, очередь и резервную копию — сохраняй его в безопасном месте.</div>
        <GhostButton onClick={() => downloadJson('mewego-local-export.json', localExport(state))} className="w-full mt-3">Экспортировать все мои данные</GhostButton>
        <p className="mt-3 text-sm text-ink/70 break-words">Поддержка: <a className="underline" href="mailto:Natochka1987@yandex.ru">Natochka1987@yandex.ru</a>. Не отправляй пароли, коды или реквизиты карты.</p>
        <details className="mt-3 text-sm"><summary className="min-h-11 py-3 cursor-pointer font-semibold">Документы и готовность версии 3.0</summary><div className="space-y-2 text-ink/80"><p>Юридический комплект 3.0 — проект на согласовании, не действующая оферта. Приём юридических согласий и сбор необязательной анкеты пока не включены.</p><p>Публичная продажа и автосписания выключены. Для веб-версии в ТЗ указаны 499 ₽; срок 30 суток требует подтверждения. В Telegram нужна отдельная утверждённая цена Stars.</p><p>Здесь нет платёжных методов и будущих списаний. Подтверждение оплаты и права доступа требуют серверной интеграции.</p><p>Старая библиотека контента 2.0 отключена. Файлы библиотеки 3.0 и контракт событий ожидаются отдельно. Чувствительные модули здоровья не подключены.</p><a href="https://telegram.org/tos/mini-apps" target="_blank" rel="noreferrer" className="underline block min-h-11 py-3">Условия Telegram Mini Apps</a></div></details>
        <GhostButton onClick={() => { if (confirm('Сбросить все локальные данные?')) dispatch({ type: 'RESET' }); }} className="w-full mt-4 text-red-500 border-red-200">Сбросить</GhostButton>
      </Card>
    </div>
  );
}
