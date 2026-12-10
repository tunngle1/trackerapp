import { useEffect, useState, type SetStateAction } from 'react';
import { DRAFT_KEY, defaultDraft, restoreDraft, draftError, positiveDecimal, type OnboardingDraft } from '../onboarding';
import { useStore } from '../store';
import { useTelegram } from '../telegram';
import { botImgs, cat, icons, robot, scenes } from '../data/assets';
import { PrimaryButton, GhostButton, Disclosure, Badge } from '../components/ui';
import CloudPanel from '../components/CloudPanel';
import type { CharacterKind, Habit, Sphere, UnitKind } from '../types';
import { formatDateShort, testToolsEnabled, timezoneLabel } from '../labels';

const WEEKDAYS = [
  { d: 1, label: 'Пн' }, { d: 2, label: 'Вт' }, { d: 3, label: 'Ср' }, { d: 4, label: 'Чт' },
  { d: 5, label: 'Пт' }, { d: 6, label: 'Сб' }, { d: 0, label: 'Вс' },
];

const SPHERES: { id: Sphere; title: string; text: string; icon: string }[] = [
  { id: 'Дело', title: 'Дело', text: 'работа, обучение, проекты, деньги', icon: icons.chip },
  { id: 'Тело', title: 'Тело', text: 'движение, сон, питание, физическая форма', icon: icons.battery },
  { id: 'Жизнь', title: 'Жизнь', text: 'отношения, дом, личное время, увлечения', icon: icons.flower },
];

const UNITS: { kind: UnitKind; label: string; unit: string; helper: string }[] = [
  { kind: 'minutes', label: 'Минуты', unit: 'мин', helper: '5 и 20 минут' },
  { kind: 'hours', label: 'Часы', unit: 'ч', helper: '1 и 2 часа' },
  { kind: 'pages', label: 'Страницы', unit: 'стр.', helper: '5 и 15 страниц' },
  { kind: 'km', label: 'Километры', unit: 'км', helper: '1 и 3 км' },
  { kind: 'reps', label: 'Повторения', unit: 'повт.', helper: '10 и 30 повторений' },
  { kind: 'times', label: 'Количество раз', unit: 'раз', helper: '1 и 3 раза' },
  { kind: 'none', label: 'Своими словами', unit: 'раз', helper: 'свой минимум и цель без числа' },
  { kind: 'custom', label: 'Другая', unit: '', helper: 'своя единица' },
];

const ZONE_PRESETS = [
  { zone: 'Europe/Moscow' },
  { zone: 'Europe/Kaliningrad' },
  { zone: 'Europe/Samara' },
  { zone: 'Asia/Yekaterinburg' },
  { zone: 'Asia/Novosibirsk' },
  { zone: 'Asia/Vladivostok' },
];

export default function Onboarding({ onDone }: { onDone: () => void }) {
  const { dispatch } = useStore();
  const { haptic } = useTelegram();
  const [draft, setDraft] = useState<OnboardingDraft>(() => {
    try { return restoreDraft(JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null')); } catch { return defaultDraft(); }
  });
  const [draftSaveFailed, setDraftSaveFailed] = useState(false);
  const [touchedStep, setTouchedStep] = useState<Record<number, boolean>>({});
  const {
    step, sphere, habitName, minVal, goalVal, unitKind, customUnit,
    days, reminderOn, reminderTime, startDate, timezone, anchorEvent,
    character, heroName, heroEnabled, minimumText, goalText,
  } = draft;

  const update = <K extends keyof OnboardingDraft>(key: K, value: SetStateAction<OnboardingDraft[K]>) => {
    setTouchedStep(t => ({ ...t, [step]: true }));
    setDraft(current => ({ ...current, [key]: typeof value === 'function' ? value(current[key]) : value }));
  };

  const setStep = (v: SetStateAction<number>) =>
    setDraft(current => ({ ...current, step: typeof v === 'function' ? v(current.step) : v }));
  const setSphere = (v: Sphere) => update('sphere', v);
  const setHabitName = (v: string) => update('habitName', v);
  const setMinVal = (v: string) => update('minVal', v);
  const setGoalVal = (v: string) => update('goalVal', v);
  const setUnitKind = (v: UnitKind) => update('unitKind', v);
  const setCustomUnit = (v: string) => update('customUnit', v);
  const setDays = (v: SetStateAction<number[]>) => update('days', v);
  const setReminderOn = (v: SetStateAction<boolean>) => update('reminderOn', v);
  const setReminderTime = (v: string) => update('reminderTime', v);
  const setStartDate = (v: string) => update('startDate', v);
  const setAnchorEvent = (v: string) => update('anchorEvent', v);
  const setCharacter = (v: CharacterKind) => update('character', v);
  const setHeroName = (v: string) => update('heroName', v);
  const setHeroEnabled = (v: boolean) => update('heroEnabled', v);

  useEffect(() => {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); setDraftSaveFailed(false); } catch { setDraftSaveFailed(true); }
  }, [draft]);

  const totalSteps = 7;
  const selectedUnit = UNITS.find(u => u.kind === unitKind) ?? UNITS[0];
  const noQuantity = unitKind === 'none';
  const unit = unitKind === 'custom' ? (customUnit.trim() || 'раз') : selectedUnit.unit;
  const minNum = noQuantity ? 1 : positiveDecimal(minVal) ?? 0;
  const goalNum = noQuantity ? 1 : positiveDecimal(goalVal) ?? 0;
  const validationError = draftError(draft, step);
  const canContinue = validationError === null;

  // Show validation alert proactively when user entered conflicting/invalid data, or once touched
  const showValidationBanner = Boolean(
    validationError &&
      (touchedStep[step] ||
        (step === 3 && !noQuantity && (minVal.trim() !== '' || goalVal.trim() !== '')) ||
        step === 7),
  );

  const next = () => {
    if (!canContinue) {
      setTouchedStep(t => ({ ...t, [step]: true }));
      return;
    }
    haptic('light');
    setStep(s => Math.min(s + 1, totalSteps));
  };
  const back = () => { haptic('light'); setStep(s => Math.max(s - 1, 0)); };

  const finish = () => {
    if (draftError(draft, 7)) return;
    const id = crypto.randomUUID?.() ?? `habit-${Date.now()}`;
    const habit: Habit = {
      id,
      name: habitName.trim(),
      sphere,
      targetMin: minNum,
      targetGoal: goalNum,
      unit,
      unitKind,
      noQuantity,
      days: days.length ? days : [1, 2, 3, 4, 5],
      reminderOn,
      reminderTime: reminderOn ? reminderTime : null,
      startDate,
      anchorEvent: anchorEvent.trim(),
      cycleDays: 90,
      version: 1,
      timezone,
      minimumText: noQuantity ? minimumText.trim() : undefined,
      goalText: noQuantity ? goalText.trim() : undefined,
    };
    dispatch({
      type: 'COMPLETE_ONBOARDING',
      payload: {
        referralCode: '',
        source: '',
        codeWord: '',
        character,
        heroName: heroName.trim() || (character === 'cat' ? 'Пушок' : 'МиВиГо'),
        heroEnabled,
        trackName: sphere,
        habit,
      },
    });
    try { localStorage.removeItem(DRAFT_KEY); } catch { setDraftSaveFailed(true); }
    haptic('heavy');
    onDone();
  };

  return (
    <div className="scroll-area relative w-full">
      {draftSaveFailed && (
        <p role="alert" className="relative z-10 p-4 bg-red-50 text-red-900 text-sm">
          Не удалось сохранить черновик на устройстве. Не перезагружай страницу до завершения.
        </p>
      )}
      {showValidationBanner && (
        <p role="status" className="relative z-10 mx-5 mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
          {validationError}
        </p>
      )}

      {step === 0 && (
        <div className="relative min-h-[100dvh] flex flex-col">
          <img src={scenes.nightCity} alt="" className="absolute inset-0 w-full h-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-b from-ink/55 via-ink/25 to-cream" />
          <div className="relative flex-1 flex flex-col justify-between px-5 pt-6 pb-8 min-[390px]:px-6">
            <div className="flex justify-center">
              <span className="rounded-full bg-white/85 backdrop-blur px-3.5 py-1 text-xs font-bold text-ink shadow-sm">
                WeMeGo Treker · Держи слово себе
              </span>
            </div>

            <div className="my-4">
              <div className="relative h-48 min-[390px]:h-56 mb-2">
                <img
                  src={botImgs.duoGreeting}
                  alt=""
                  className="absolute inset-x-0 bottom-0 mx-auto w-56 h-56 min-[390px]:w-64 min-[390px]:h-64 object-contain animate-floaty drop-shadow-2xl"
                />
              </div>

              <div className="rounded-3xl bg-cream/95 backdrop-blur-md border border-white/80 p-5 shadow-xl space-y-4">
                <div>
                  <h1 className="text-2xl min-[390px]:text-[1.65rem] font-black text-ink leading-tight">
                    Что ты давно хочешь начать, но всё откладываешь?
                  </h1>
                  <p className="text-ink/75 mt-2 text-sm leading-relaxed">
                    Выбери одно действие, задай две планки — на обычный и сложный день — и отмечай реальный результат без стыда и обнулений.
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-xl bg-white/80 border border-ink/10 p-2">
                    <div className="font-black text-teal-800">2 планки</div>
                    <div className="text-ink/60 mt-0.5">минимум и цель</div>
                  </div>
                  <div className="rounded-xl bg-white/80 border border-ink/10 p-2">
                    <div className="font-black text-teal-800">Честный факт</div>
                    <div className="text-ink/60 mt-0.5">без обнуления</div>
                  </div>
                  <div className="rounded-xl bg-white/80 border border-ink/10 p-2">
                    <div className="font-black text-teal-800">3–5 мин</div>
                    <div className="text-ink/60 mt-0.5">в день</div>
                  </div>
                </div>

                <PrimaryButton onClick={next} className="shadow-lg">Начать тестирование</PrimaryButton>
                {testToolsEnabled() && (
                  <>
                    <p className="text-ink/60 text-xs text-center">
                      Локальный тестовый доступ. Реальная оплата и юридические согласия не подключены.
                    </p>
                    <Disclosure summary="Уже есть серверная тестовая история">
                      <div className="mt-2"><CloudPanel /></div>
                    </Disclosure>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {step === 1 && (
        <StepFrame title="Что хочешь привести в порядок?" subtitle="Выбери направление для первой привычки." step={step} total={totalSteps} onBack={back} onNext={next}>
          <div className="space-y-3">
            {SPHERES.map(s => (
              <button
                key={s.id}
                type="button"
                onClick={() => { setSphere(s.id); haptic('light'); }}
                className={`card w-full p-4 flex items-center gap-4 text-left transition border-2 ${
                  sphere === s.id ? 'border-teal-600 bg-teal-50/90' : 'border-transparent hover:border-ink/15'
                }`}
              >
                <img src={s.icon} alt="" className="w-12 h-12 object-contain shrink-0" />
                <span className="flex-1 min-w-0">
                  <b className="block text-lg uppercase tracking-tight">{s.title}</b>
                  <span className="text-sm text-ink/65">{s.text}</span>
                </span>
                {sphere === s.id && (
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-teal-700 text-white text-sm font-black shrink-0">✓</span>
                )}
              </button>
            ))}
          </div>
        </StepFrame>
      )}

      {step === 2 && (
        <StepFrame
          title="Что именно хочешь делать?"
          subtitle="Напиши своими словами. Приложение не заменит твою формулировку."
          step={step}
          total={totalSteps}
          onBack={back}
          onNext={next}
          disabled={!canContinue}
        >
          <textarea
            aria-label="Моя привычка"
            maxLength={160}
            value={habitName}
            onChange={e => setHabitName(e.target.value)}
            placeholder="Например: учить английский каждый день"
            rows={3}
            className="w-full rounded-2xl border border-ink/20 bg-white px-4 py-3.5 outline-none focus:border-teal-700 text-base"
          />
          <div className="mt-1.5 flex justify-between text-xs text-ink/50">
            <span>Коротко и конкретно — как тебе самому понятно</span>
            <span className="tabular-nums">{habitName.trim().length}/160</span>
          </div>
          <div className="mt-4">
            <div className="text-xs font-bold text-ink/60 mb-2">Идеи для примера (можно нажать и поправить):</div>
            <div className="grid grid-cols-2 gap-2 text-sm text-ink/75 max-[360px]:grid-cols-1">
              <Example text="Читать перед сном" onPick={setHabitName} />
              <Example text="Гулять после работы" onPick={setHabitName} />
              <Example text="Работать над проектом" onPick={setHabitName} />
              <Example text="Делать зарядку" onPick={setHabitName} />
            </div>
          </div>
        </StepFrame>
      )}

      {step === 3 && (
        <StepFrame
          title="Мой минимум и моя цель"
          subtitle="Выбери, сколько ты готов делать в сложный день и сколько хочешь делать обычно. Обе планки считаются выполнением привычки."
          step={step}
          total={totalSteps}
          onBack={back}
          onNext={next}
          disabled={!canContinue}
        >
          <div className="grid grid-cols-2 gap-2 mb-5">
            <button
              type="button"
              aria-pressed={!noQuantity}
              className={`min-h-11 rounded-2xl border p-3 text-sm font-semibold transition ${
                !noQuantity ? 'bg-teal-700 text-white border-teal-700 shadow-sm' : 'bg-white/85 border-ink/15 text-ink/80'
              }`}
              onClick={() => setUnitKind('minutes')}
            >
              В цифрах
            </button>
            <button
              type="button"
              aria-pressed={noQuantity}
              className={`min-h-11 rounded-2xl border p-3 text-sm font-semibold transition ${
                noQuantity ? 'bg-teal-700 text-white border-teal-700 shadow-sm' : 'bg-white/85 border-ink/15 text-ink/80'
              }`}
              onClick={() => setUnitKind('none')}
            >
              Своими словами
            </button>
          </div>
          {noQuantity ? (
            <div className="space-y-4">
              <label className="block text-sm font-semibold">
                Мой минимум
                <textarea
                  value={minimumText}
                  onChange={e => update('minimumText', e.target.value)}
                  maxLength={500}
                  rows={2}
                  placeholder="Например: прочитать одну страницу"
                  className="mt-1.5 w-full rounded-2xl border border-ink/20 bg-white p-3 font-normal"
                />
              </label>
              <label className="block text-sm font-semibold">
                Моя цель
                <textarea
                  value={goalText}
                  onChange={e => update('goalText', e.target.value)}
                  maxLength={500}
                  rows={2}
                  placeholder="Например: прочитать одну главу"
                  className="mt-1.5 w-full rounded-2xl border border-ink/20 bg-white p-3 font-normal"
                />
              </label>
              <p className="text-xs text-ink/65">
                Каждый день отмечай, сколько тебе удалось сделать.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="block">
                  <span className="text-sm font-semibold block">Сколько ты готов сделать даже в сложный день?</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={minVal}
                    onChange={e => setMinVal(e.target.value)}
                    className="mt-1.5 w-full rounded-2xl border border-ink/20 bg-white px-4 py-3 outline-none focus:border-teal-700 tabular-nums"
                  />
                </label>
                <span className="text-xs text-teal-800 font-semibold mt-1 block">Мой минимум</span>
              </div>
              <div>
                <label className="block">
                  <span className="text-sm font-semibold block">Сколько ты хочешь делать в обычный день?</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={goalVal}
                    onChange={e => setGoalVal(e.target.value)}
                    className="mt-1.5 w-full rounded-2xl border border-ink/20 bg-white px-4 py-3 outline-none focus:border-teal-700 tabular-nums"
                  />
                </label>
                <span className="text-xs text-orange-700 font-semibold mt-1 block">Моя цель</span>
              </div>
              {minNum > goalNum && minNum > 0 && goalNum > 0 && (
                <div role="alert" className="text-sm text-red-700 font-semibold">
                  Минимум должен быть меньше или равен цели.
                </div>
              )}
            </div>
          )}
        </StepFrame>
      )}

      {step === 4 && (
        <StepFrame
          title="Как это измерять?"
          subtitle="Единица будет одинаковой для минимума и полной цели."
          step={step}
          total={totalSteps}
          onBack={back}
          onNext={next}
          disabled={!canContinue}
        >
          <div className="grid grid-cols-2 gap-2 max-[360px]:grid-cols-1">
            {UNITS.map(u => (
              <button
                key={u.kind}
                type="button"
                onClick={() => {
                  setUnitKind(u.kind);
                  if (u.kind === 'none' && (!minimumText.trim() || !goalText.trim())) setStep(3);
                  haptic('light');
                }}
                className={`rounded-2xl border p-3 text-left transition ${
                  unitKind === u.kind ? 'bg-teal-700 text-white border-teal-700 shadow-sm' : 'bg-white/85 border-ink/15 hover:bg-white'
                }`}
              >
                <b className="block text-sm">{u.label}</b>
                <span className="text-xs opacity-75">{u.helper}</span>
              </button>
            ))}
          </div>
          {unitKind === 'custom' && (
            <input
              aria-label="Своя единица измерения"
              maxLength={40}
              value={customUnit}
              onChange={e => setCustomUnit(e.target.value)}
              placeholder="Например: задач, глав, стаканов"
              className="mt-4 w-full rounded-2xl border border-ink/20 bg-white px-4 py-3 outline-none focus:border-teal-700"
            />
          )}
        </StepFrame>
      )}

      {step === 5 && (
        <StepFrame
          title="Когда будем это делать?"
          subtitle="Выбери дни, в которые хочешь выполнять привычку. Остальные дни считаются отдыхом."
          step={step}
          total={totalSteps}
          onBack={back}
          onNext={next}
          disabled={!canContinue}
        >
          <div className="space-y-4">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <label className="text-sm font-semibold">Дни недели</label>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDays([1, 2, 3, 4, 5, 6, 0])}
                    className="rounded-lg border border-ink/15 bg-white px-2 py-1 text-xs font-semibold hover:bg-teal-50"
                  >
                    Каждый день
                  </button>
                  <button
                    type="button"
                    onClick={() => setDays([1, 2, 3, 4, 5])}
                    className="rounded-lg border border-ink/15 bg-white px-2 py-1 text-xs font-semibold hover:bg-teal-50"
                  >
                    Будни
                  </button>
                  <button
                    type="button"
                    onClick={() => setDays([1, 3, 5])}
                    className="rounded-lg border border-ink/15 bg-white px-2 py-1 text-xs font-semibold hover:bg-teal-50"
                  >
                    Пн·Ср·Пт
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-7 gap-1.5 min-[390px]:gap-2">
                {WEEKDAYS.map(w => {
                  const active = days.includes(w.d);
                  return (
                    <button
                      key={w.d}
                      type="button"
                      onClick={() => setDays(ds => active ? ds.filter(d => d !== w.d) : [...ds, w.d].sort())}
                      className={`min-h-10 rounded-xl px-0.5 py-2 font-bold text-xs min-[390px]:text-sm border transition ${
                        active ? 'bg-teal-700 text-white border-teal-700' : 'bg-white/85 border-ink/15 text-ink/75'
                      }`}
                    >
                      {w.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="block text-sm font-semibold">
              Дата начала
              <input
                aria-label="Дата начала"
                type="date"
                value={startDate}
                onChange={e => setStartDate(e.target.value)}
                className="mt-1.5 w-full rounded-2xl border border-ink/20 bg-white px-4 py-3 outline-none focus:border-teal-700 font-normal"
              />
            </label>

            <div>
              <label className="block text-sm font-semibold">
                Часовой пояс
                <input
                  value={timezone}
                  onChange={e => update('timezone', e.target.value)}
                  placeholder="Europe/Moscow"
                  className="mt-1.5 w-full rounded-2xl border border-ink/20 bg-white px-4 py-3 font-normal"
                />
                {timezone.trim() && <span className="mt-1 block text-xs text-ink/55">{timezoneLabel(timezone.trim())}</span>}
              </label>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {ZONE_PRESETS.map(z => (
                  <button
                    key={z.zone}
                    type="button"
                    onClick={() => update('timezone', z.zone)}
                    className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                      timezone === z.zone ? 'bg-teal-700 text-white border-teal-700' : 'bg-white/80 border-ink/15 text-ink/75'
                    }`}
                  >
                    {timezoneLabel(z.zone)}
                  </button>
                ))}
              </div>
            </div>

            <label className="block text-sm font-semibold">
              К какому ежедневному действию привяжем привычку? <span className="font-normal text-ink/50">(необязательно)</span>
              <input
                aria-label="Событие-опора"
                maxLength={300}
                value={anchorEvent}
                onChange={e => setAnchorEvent(e.target.value)}
                placeholder="Например: после завтрака или перед сном"
                className="mt-1.5 w-full rounded-2xl border border-ink/20 bg-white px-4 py-3 outline-none focus:border-teal-700 font-normal"
              />
            </label>

            <div className="rounded-2xl border border-ink/10 bg-white/80 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-semibold">Напоминание</span>
                <button
                  type="button"
                  role="switch"
                  aria-label="Напоминание"
                  aria-checked={reminderOn}
                  onClick={() => setReminderOn(v => !v)}
                  className={`w-12 h-7 rounded-full transition relative shrink-0 ${reminderOn ? 'bg-teal-700' : 'bg-ink/20'}`}
                >
                  <span className={`absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-all ${reminderOn ? 'left-6' : 'left-1'}`} />
                </button>
              </div>
              {reminderOn && (
                <input
                  aria-label="Время напоминания"
                  type="time"
                  value={reminderTime}
                  onChange={e => setReminderTime(e.target.value)}
                  className="w-full rounded-xl border border-ink/20 bg-white px-3 py-2.5 outline-none focus:border-teal-700"
                />
              )}
              <p className="text-xs text-ink/60">
                Время сохранится в плане. Отправка в Telegram заработает после подключения бота.
              </p>
            </div>
          </div>
        </StepFrame>
      )}

      {step === 6 && (
        <StepFrame
          title="Кто отправится в путь с тобой?"
          subtitle="Выбери своего героя. Вместе с твоими ежедневными действиями он будет расти, исследовать мир и находить новые предметы."
          step={step}
          total={totalSteps}
          onBack={back}
          onNext={next}
          disabled={!canContinue}
        >
          <div className="grid grid-cols-2 gap-3 min-[390px]:gap-4 mb-4">
            {[
              { kind: 'robot' as CharacterKind, img: robot.stage1, name: 'Робот', desc: 'Любопытный исследователь' },
              { kind: 'cat' as CharacterKind, img: cat.stage1, name: 'Кошечка', desc: 'Независимая авантюристка' },
            ].map(c => (
              <button
                key={c.kind}
                type="button"
                onClick={() => {
                  setCharacter(c.kind);
                  if (!heroName || heroName === 'Пушок' || heroName === 'МиВиГо') {
                    setHeroName(c.kind === 'cat' ? 'Пушок' : 'МиВиГо');
                  }
                }}
                className={`card p-3.5 text-center transition border-2 ${
                  character === c.kind ? 'border-teal-700 bg-teal-50/70' : 'border-transparent'
                }`}
              >
                <img src={c.img} alt="" className="w-24 h-24 min-[390px]:w-28 min-[390px]:h-28 object-contain mx-auto" />
                <b className="block mt-1">{c.name}</b>
                <span className="text-xs text-ink/60 block">{c.desc}</span>
              </button>
            ))}
          </div>
          <label className="block text-sm font-semibold mb-1.5">Как назовём твоего героя?</label>
          <input
            aria-label="Имя героя"
            maxLength={60}
            value={heroName}
            onChange={e => setHeroName(e.target.value)}
            className="w-full rounded-2xl border border-ink/20 bg-white px-4 py-3 mb-4 outline-none focus:border-teal-700"
          />
          <label className="flex gap-3 items-center text-sm rounded-2xl border border-ink/10 bg-white/80 p-3 cursor-pointer">
            <input type="checkbox" checked={heroEnabled} onChange={e => setHeroEnabled(e.target.checked)} className="w-5 h-5 accent-teal-700" />
            <span>Играть вместе с героем</span>
          </label>
        </StepFrame>
      )}

      {step === 7 && (
        <div className="relative min-h-[100dvh] px-5 pt-8 pb-8 flex flex-col">
          <img src={character === 'robot' ? scenes.workshopSunset : scenes.catCorner} alt="" className="absolute inset-0 w-full h-full object-cover" />
          <div className="absolute inset-0 bg-cream/82" />
          <div className="relative flex-1 flex flex-col justify-center">
            {heroEnabled && (
              <img
                src={character === 'robot' ? robot.celebrateCompanion : cat.celebrateMeWeGo}
                alt=""
                className="w-40 h-40 object-contain mx-auto drop-shadow-xl animate-pop"
              />
            )}
            <div className="text-center mt-2">
              <Badge tone="teal">{sphere}</Badge>
              <h2 className="text-2xl min-[390px]:text-3xl font-black mt-2">Твой план готов!</h2>
            </div>
            <div className="card p-4 mt-4 space-y-2.5 text-sm">
              <div><span className="text-ink/60">Привычка:</span> <b className="text-ink">{habitName || 'Моя привычка'}</b></div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div className="rounded-xl bg-teal-50 border border-teal-100 p-2.5">
                  <div className="text-[11px] font-bold text-teal-800">Мой минимум</div>
                  <div className="font-bold mt-0.5">{noQuantity ? minimumText : `${minNum} ${unit}`}</div>
                </div>
                <div className="rounded-xl bg-orange-50 border border-orange-100 p-2.5">
                  <div className="text-[11px] font-bold text-orange-700">Моя цель</div>
                  <div className="font-bold mt-0.5">{noQuantity ? goalText : `${goalNum} ${unit}`}</div>
                </div>
              </div>
              <div><span className="text-ink/60">Дни выполнения:</span> <b>{days.map(d => WEEKDAYS.find(w => w.d === d)?.label).filter(Boolean).join(', ')}</b></div>
              <div><span className="text-ink/60">Начинаем</span> <b>{formatDateShort(startDate)}</b></div>
              {anchorEvent.trim() && <div><span className="text-ink/60">Удобный момент:</span> {anchorEvent.trim()}</div>}
            </div>
            <PrimaryButton onClick={finish} disabled={!canContinue} className="mt-5">Начать мой путь</PrimaryButton>
            <GhostButton onClick={back} className="mt-2.5 w-full">Назад</GhostButton>
          </div>
        </div>
      )}
    </div>
  );
}

function StepFrame({ title, subtitle, step, total, children, onBack, onNext, disabled }: {
  title: string; subtitle?: string; step: number; total: number; children: React.ReactNode; onBack: () => void; onNext: () => void; disabled?: boolean;
}) {
  return (
    <div className="relative px-5 min-[390px]:px-6 pt-5 pb-8 animate-fade-up">
      <div className="flex items-center justify-between gap-3 mb-5">
        <span className="text-xs font-bold text-ink/55 tabular-nums">Шаг {step} из {total}</span>
        <div className="flex gap-1.5">
          {Array.from({ length: total }).map((_, i) => (
            <div key={i} className={`h-1.5 rounded-full transition-all ${i + 1 === step ? 'w-6 bg-teal-700' : i + 1 < step ? 'w-3 bg-teal-600/45' : 'w-1.5 bg-ink/15'}`} />
          ))}
        </div>
      </div>
      <h2 className="text-[1.35rem] min-[390px]:text-2xl font-black leading-tight">{title}</h2>
      {subtitle ? <p className="text-sm text-ink/65 mt-1.5 mb-5 leading-relaxed">{subtitle}</p> : <div className="mb-5" />}
      {children}
      <div className="grid grid-cols-[1fr_2fr] gap-3 mt-7 max-[340px]:grid-cols-1">
        <GhostButton onClick={onBack}>Назад</GhostButton>
        <PrimaryButton onClick={onNext} disabled={disabled}>Дальше</PrimaryButton>
      </div>
    </div>
  );
}

function Example({ text, onPick }: { text: string; onPick: (value: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onPick(text)}
      className="rounded-2xl border border-ink/10 bg-white/85 hover:bg-white px-3 py-2.5 text-left active:scale-[0.98] transition font-medium"
    >
      {text}
    </button>
  );
}
