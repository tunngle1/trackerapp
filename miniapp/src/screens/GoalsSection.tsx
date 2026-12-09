import { useState, type FormEvent } from 'react';
import { useStore } from '../store';
import {
  GOAL_HORIZON_LABELS, GOAL_STATUS_LABELS, WISH_STATUS_LABELS,
  goalCriterionProgress, validateGoal, validateWish,
  type Goal, type GoalHorizon, type GoalStatus, type GoalStep, type Wish, type WishStatus,
} from '../goals';
import { Badge, Card, EmptyState, GhostButton, InlineConfirm, ModalSheet, PrimaryButton, ProgressBar } from '../components/ui';
import type { Sphere } from '../types';

const SPHERES: Sphere[] = ['Дело', 'Тело', 'Жизнь'];
const HORIZON_FILTERS: { id: 'all' | GoalHorizon; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'week', label: 'Неделя' },
  { id: 'month', label: 'Месяц' },
  { id: 'quarter', label: 'Квартал' },
  { id: 'year', label: 'Год' },
];

const newId = (prefix: string) => crypto.randomUUID?.() ?? `${prefix}-${Date.now()}`;

function statusTone(status: GoalStatus | WishStatus): 'teal' | 'orange' | 'amber' | 'stone' | 'neutral' {
  if (status === 'achieved') return 'teal';
  if (status === 'active' || status === 'in_progress') return 'orange';
  if (status === 'paused') return 'amber';
  return 'stone';
}

function GoalModal({
  open,
  initial,
  prefillTitle,
  onClose,
}: {
  open: boolean;
  initial?: Goal;
  prefillTitle?: string;
  onClose: () => void;
}) {
  const { state, dispatch } = useStore();
  const [title, setTitle] = useState(initial?.title ?? prefillTitle ?? '');
  const [sphere, setSphere] = useState<Sphere>(initial?.sphere ?? 'Дело');
  const [horizon, setHorizon] = useState<GoalHorizon>(initial?.horizon ?? 'month');
  const [status, setStatus] = useState<GoalStatus>(initial?.status ?? 'active');
  const [targetDate, setTargetDate] = useState(initial?.targetDate ?? '');
  const [linkedHabitIds, setLinkedHabitIds] = useState<string[]>(initial?.linkedHabitIds ?? []);
  const [hasCriterion, setHasCriterion] = useState(Boolean(initial?.criterion));
  const [unit, setUnit] = useState(initial?.criterion?.unit ?? '');
  const [baseline, setBaseline] = useState(initial?.criterion ? String(initial.criterion.baseline) : '0');
  const [target, setTarget] = useState(initial?.criterion ? String(initial.criterion.target) : '');
  const [actual, setActual] = useState(initial?.criterion ? String(initial.criterion.actual) : '0');
  const [milestones, setMilestones] = useState<GoalStep[]>(initial?.milestones ?? []);
  const [milestoneDraft, setMilestoneDraft] = useState('');
  const [actions, setActions] = useState<GoalStep[]>(initial?.oneOffActions ?? []);
  const [actionDraft, setActionDraft] = useState('');
  const [error, setError] = useState('');

  const toggleHabit = (id: string) =>
    setLinkedHabitIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));

  const addStep = (kind: 'milestone' | 'action') => {
    const raw = (kind === 'milestone' ? milestoneDraft : actionDraft).trim();
    if (!raw || raw.length > 160) return;
    const item: GoalStep = { id: newId(kind), title: raw, done: false };
    if (kind === 'milestone') {
      setMilestones(prev => [...prev, item]);
      setMilestoneDraft('');
    } else {
      setActions(prev => [...prev, item]);
      setActionDraft('');
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parseNum = (s: string) => Number(s.trim().replace(',', '.'));
    let criterion: Goal['criterion'];
    if (hasCriterion) {
      const b = parseNum(baseline);
      const t = parseNum(target);
      const a = parseNum(actual);
      if (!unit.trim() || !Number.isFinite(b) || !Number.isFinite(t) || !Number.isFinite(a)) {
        setError('Заполни единицу измерения и числа для измеримого результата.');
        return;
      }
      const changedUnit = initial?.criterion && initial.criterion.unit !== unit.trim();
      criterion = {
        unit: unit.trim(),
        baseline: b,
        target: t,
        actual: a,
        version: initial?.criterion ? initial.criterion.version + (changedUnit ? 1 : 0) : 1,
      };
    }
    const now = new Date().toISOString();
    const goal: Goal = {
      id: initial?.id ?? newId('goal'),
      title: title.trim(),
      sphere,
      horizon,
      status,
      targetDate: targetDate || undefined,
      linkedHabitIds,
      criterion,
      milestones,
      oneOffActions: actions,
      createdAt: initial?.createdAt ?? now,
      updatedAt: now,
    };
    const err = validateGoal(goal);
    if (err) {
      setError(err);
      return;
    }
    dispatch({ type: 'SAVE_GOAL', goal });
    onClose();
  };

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title={initial ? 'Редактировать цель' : 'Новая цель'}
      subtitle="Срок не завершает цель автоматически — статус меняешь только ты."
    >
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-semibold">
          Название цели
          <input
            value={title}
            onChange={e => { setTitle(e.target.value); setError(''); }}
            maxLength={160}
            required
            placeholder="Например: сдать уровень B1 или накопить подушку"
            className="mt-1.5 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal"
          />
        </label>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="block text-sm font-semibold">
            Направление
            <select value={sphere} onChange={e => setSphere(e.target.value as Sphere)} className="mt-1.5 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal">
              {SPHERES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label className="block text-sm font-semibold">
            Горизонт
            <select value={horizon} onChange={e => setHorizon(e.target.value as GoalHorizon)} className="mt-1.5 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal">
              {Object.entries(GOAL_HORIZON_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="block text-sm font-semibold">
            Статус
            <select value={status} onChange={e => setStatus(e.target.value as GoalStatus)} className="mt-1.5 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal">
              {Object.entries(GOAL_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="block text-sm font-semibold">
            Ориентир даты
            <input type="date" value={targetDate} onChange={e => setTargetDate(e.target.value)} className="mt-1.5 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal" />
          </label>
        </div>

        {state.habits.filter(h => !h.archived).length > 0 && (
          <div className="space-y-1.5">
            <div className="text-sm font-semibold">Связанные привычки</div>
            <p className="text-xs text-ink/60">Одна привычка может вести к нескольким целям. XP всё равно начисляется один раз.</p>
            <div className="flex flex-wrap gap-2">
              {state.habits.filter(h => !h.archived).map(h => {
                const active = linkedHabitIds.includes(h.id);
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => toggleHabit(h.id)}
                    className={`min-h-9 rounded-full px-3 py-1 text-xs font-bold border transition ${
                      active ? 'bg-teal-700 text-white border-teal-700' : 'bg-white border-ink/15 text-ink/75'
                    }`}
                  >
                    {h.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="rounded-2xl border border-ink/10 bg-white/75 p-3 space-y-2.5">
          <label className="flex items-center gap-2.5 text-sm font-semibold cursor-pointer">
            <input type="checkbox" checked={hasCriterion} onChange={e => setHasCriterion(e.target.checked)} className="w-5 h-5 accent-teal-700" />
            <span>Измеримый результат (старт → цель)</span>
          </label>
          {hasCriterion && (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <label className="block text-xs font-semibold">
                Единица
                <input value={unit} onChange={e => setUnit(e.target.value)} placeholder="кг, слов, стр." className="mt-1 w-full min-h-10 rounded-xl border border-ink/20 bg-white px-2.5 py-1.5 font-normal" />
              </label>
              <label className="block text-xs font-semibold">
                Начальное значение
                <input inputMode="decimal" value={baseline} onChange={e => setBaseline(e.target.value)} className="mt-1 w-full min-h-10 rounded-xl border border-ink/20 bg-white px-2.5 py-1.5 font-normal tabular-nums" />
              </label>
              <label className="block text-xs font-semibold">
                Текущий факт
                <input inputMode="decimal" value={actual} onChange={e => setActual(e.target.value)} className="mt-1 w-full min-h-10 rounded-xl border border-ink/20 bg-white px-2.5 py-1.5 font-normal tabular-nums" />
              </label>
              <label className="block text-xs font-semibold">
                Целевое значение
                <input inputMode="decimal" value={target} onChange={e => setTarget(e.target.value)} className="mt-1 w-full min-h-10 rounded-xl border border-ink/20 bg-white px-2.5 py-1.5 font-normal tabular-nums" />
              </label>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-ink/10 bg-white/75 p-3 space-y-2">
          <div className="text-sm font-semibold">Контрольные точки (этапы)</div>
          <div className="flex gap-2">
            <input
              value={milestoneDraft}
              onChange={e => setMilestoneDraft(e.target.value)}
              placeholder="Добавить этап…"
              maxLength={160}
              className="flex-1 min-w-0 min-h-10 rounded-xl border border-ink/20 bg-white px-3 text-sm"
            />
            <GhostButton onClick={() => addStep('milestone')} className="!min-h-10 !py-1.5 !px-3 text-xs shrink-0">Добавить</GhostButton>
          </div>
          {milestones.map(m => (
            <div key={m.id} className="flex items-center justify-between gap-2 text-xs bg-cream-dark/40 rounded-xl px-3 py-1.5">
              <span className="truncate">{m.title}</span>
              <button type="button" onClick={() => setMilestones(prev => prev.filter(x => x.id !== m.id))} className="text-red-700 font-semibold shrink-0">Убрать</button>
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-ink/10 bg-white/75 p-3 space-y-2">
          <div className="text-sm font-semibold">Разовые шаги по этой цели</div>
          <div className="flex gap-2">
            <input
              value={actionDraft}
              onChange={e => setActionDraft(e.target.value)}
              placeholder="Например: записаться на пробный урок"
              maxLength={160}
              className="flex-1 min-w-0 min-h-10 rounded-xl border border-ink/20 bg-white px-3 text-sm"
            />
            <GhostButton onClick={() => addStep('action')} className="!min-h-10 !py-1.5 !px-3 text-xs shrink-0">Добавить</GhostButton>
          </div>
          {actions.map(a => (
            <div key={a.id} className="flex items-center justify-between gap-2 text-xs bg-cream-dark/40 rounded-xl px-3 py-1.5">
              <span className="truncate">{a.title}</span>
              <button type="button" onClick={() => setActions(prev => prev.filter(x => x.id !== a.id))} className="text-red-700 font-semibold shrink-0">Убрать</button>
            </div>
          ))}
        </div>

        {error && <p role="alert" className="text-sm text-red-700 font-semibold">{error}</p>}
        <div className="grid grid-cols-2 gap-2.5">
          <GhostButton onClick={onClose}>Отмена</GhostButton>
          <PrimaryButton type="submit">Сохранить цель</PrimaryButton>
        </div>
      </form>
    </ModalSheet>
  );
}

function WishModal({ open, initial, onClose }: { open: boolean; initial?: Wish; onClose: () => void }) {
  const { dispatch } = useStore();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [cost, setCost] = useState(initial?.cost ?? '');
  const [targetDate, setTargetDate] = useState(initial?.targetDate ?? '');
  const [status, setStatus] = useState<WishStatus>(initial?.status ?? 'saved');
  const [error, setError] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const now = new Date().toISOString();
    const wish: Wish = {
      id: initial?.id ?? newId('wish'),
      title: title.trim(),
      description: description.trim() || undefined,
      cost: cost.trim() || undefined,
      targetDate: targetDate || undefined,
      status,
      createdAt: initial?.createdAt ?? now,
      updatedAt: now,
    };
    const err = validateWish(wish);
    if (err) {
      setError(err);
      return;
    }
    dispatch({ type: 'SAVE_WISH', wish });
    onClose();
  };

  return (
    <ModalSheet open={open} onClose={onClose} title={initial ? 'Изменить желание' : 'Новое желание'}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-semibold">
          Чего хочется?
          <input
            value={title}
            onChange={e => { setTitle(e.target.value); setError(''); }}
            maxLength={160}
            required
            placeholder="Например: поездка в горы или обновить рабочее место"
            className="mt-1.5 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal"
          />
        </label>
        <label className="block text-sm font-semibold">
          Описание <span className="font-normal text-ink/50">(необязательно)</span>
          <textarea
            value={description}
            onChange={e => setDescription(e.target.value)}
            maxLength={4000}
            rows={2}
            className="mt-1.5 w-full rounded-xl border border-ink/20 bg-white p-3 font-normal text-sm"
          />
        </label>
        <div className="grid grid-cols-2 gap-2.5">
          <label className="block text-sm font-semibold">
            Примерная стоимость
            <input value={cost} onChange={e => setCost(e.target.value)} maxLength={120} placeholder="Например: 50 000 ₽" className="mt-1.5 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal" />
          </label>
          <label className="block text-sm font-semibold">
            Желаемый срок
            <input type="date" value={targetDate} onChange={e => setTargetDate(e.target.value)} className="mt-1.5 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal" />
          </label>
        </div>
        <label className="block text-sm font-semibold">
          Статус
          <select value={status} onChange={e => setStatus(e.target.value as WishStatus)} className="mt-1.5 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal">
            {Object.entries(WISH_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        {error && <p role="alert" className="text-sm text-red-700 font-semibold">{error}</p>}
        <div className="grid grid-cols-2 gap-2.5">
          <GhostButton onClick={onClose}>Отмена</GhostButton>
          <PrimaryButton type="submit">Сохранить желание</PrimaryButton>
        </div>
      </form>
    </ModalSheet>
  );
}

export default function GoalsSection() {
  const { state, dispatch } = useStore();
  const [horizonFilter, setHorizonFilter] = useState<'all' | GoalHorizon>('all');
  const [goalModal, setGoalModal] = useState<{ open: boolean; initial?: Goal; prefillTitle?: string }>({ open: false });
  const [wishModal, setWishModal] = useState<{ open: boolean; initial?: Wish }>({ open: false });
  const [actualDrafts, setActualDrafts] = useState<Record<string, string>>({});

  const filteredGoals = state.goals.filter(g => horizonFilter === 'all' || g.horizon === horizonFilter);

  return (
    <div className="px-4 min-[390px]:px-5 pt-4 pb-6 space-y-5">
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-black text-ink">Цели</h2>
            <p className="text-xs text-ink/65">Горизонты — разные срезы одной цели, а не копии.</p>
          </div>
          <GhostButton onClick={() => setGoalModal({ open: true })} className="!min-h-10 text-sm">
            + Новая цель
          </GhostButton>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {HORIZON_FILTERS.map(f => (
            <button
              key={f.id}
              type="button"
              onClick={() => setHorizonFilter(f.id)}
              className={`min-h-9 rounded-full px-3 py-1 text-xs font-bold border transition ${
                horizonFilter === f.id ? 'bg-teal-700 text-white border-teal-700' : 'bg-white border-ink/15 text-ink/75'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {filteredGoals.length === 0 ? (
          <EmptyState
            title="Пока нет целей в этом горизонте"
            description="Свяжи привычки с конкретной целью, добавь этапы или измеримый критерий."
            action={<PrimaryButton onClick={() => setGoalModal({ open: true })}>Создать первую цель</PrimaryButton>}
          />
        ) : (
          <div className="space-y-3">
            {filteredGoals.map(goal => {
              const progress = goalCriterionProgress(goal.criterion);
              const linked = state.habits.filter(h => goal.linkedHabitIds.includes(h.id));
              return (
                <Card key={goal.id} className="p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                        <Badge tone="neutral">{goal.sphere}</Badge>
                        <Badge tone="sky">{GOAL_HORIZON_LABELS[goal.horizon]}</Badge>
                        <Badge tone={statusTone(goal.status)}>{GOAL_STATUS_LABELS[goal.status]}</Badge>
                      </div>
                      <h3 className="font-bold text-base text-ink break-words">{goal.title}</h3>
                      {goal.targetDate && <div className="text-xs text-ink/55 mt-0.5 tabular-nums">Ориентир: {goal.targetDate}</div>}
                    </div>
                  </div>

                  {linked.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {linked.map(h => (
                        <span key={h.id} className="rounded-lg bg-teal-50 border border-teal-100 px-2 py-0.5 text-xs font-semibold text-teal-900">
                          Привычка: {h.name}
                        </span>
                      ))}
                    </div>
                  )}

                  {goal.criterion && (
                    <div className="rounded-2xl bg-cream-dark/50 border border-ink/10 p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-ink/75 tabular-nums">
                          Старт: {goal.criterion.baseline} → Факт: <b>{goal.criterion.actual}</b> → Цель: {goal.criterion.target} {goal.criterion.unit}
                        </span>
                        <span className="font-bold text-teal-800 tabular-nums">
                          {progress.raw === null ? '—' : `${Math.round(progress.raw * 100)}%`}
                        </span>
                      </div>
                      {progress.clamped !== null && <ProgressBar value={progress.clamped * 100} max={100} barClass="bg-teal-600" />}
                      <form
                        className="flex gap-2 pt-1"
                        onSubmit={e => {
                          e.preventDefault();
                          const raw = actualDrafts[goal.id];
                          const val = Number((raw ?? '').trim().replace(',', '.'));
                          if (!raw?.trim() || !Number.isFinite(val)) return;
                          dispatch({ type: 'UPDATE_GOAL_ACTUAL', goalId: goal.id, actual: val });
                          setActualDrafts(prev => ({ ...prev, [goal.id]: '' }));
                        }}
                      >
                        <input
                          inputMode="decimal"
                          placeholder={`Обновить факт (${goal.criterion.unit})`}
                          value={actualDrafts[goal.id] ?? ''}
                          onChange={e => setActualDrafts(prev => ({ ...prev, [goal.id]: e.target.value }))}
                          className="flex-1 min-w-0 min-h-9 rounded-xl border border-ink/15 bg-white px-2.5 text-xs tabular-nums"
                        />
                        <button type="submit" className="min-h-9 rounded-xl bg-teal-700 text-white px-3 text-xs font-bold shrink-0">
                          Обновить
                        </button>
                      </form>
                    </div>
                  )}

                  {goal.milestones.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-bold text-ink/60">Контрольные точки (подтверждаются вручную)</div>
                      {goal.milestones.map(m => (
                        <label key={m.id} className="flex items-center gap-2.5 text-sm cursor-pointer">
                          <input
                            type="checkbox"
                            checked={m.done}
                            onChange={() => dispatch({ type: 'TOGGLE_GOAL_STEP', goalId: goal.id, stepId: m.id, kind: 'milestone' })}
                            className="w-4 h-4 accent-teal-700"
                          />
                          <span className={m.done ? 'line-through text-ink/50' : 'text-ink'}>{m.title}</span>
                        </label>
                      ))}
                    </div>
                  )}

                  {goal.oneOffActions.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-bold text-ink/60">Разовые шаги</div>
                      {goal.oneOffActions.map(a => (
                        <label key={a.id} className="flex items-center gap-2.5 text-sm cursor-pointer">
                          <input
                            type="checkbox"
                            checked={a.done}
                            onChange={() => dispatch({ type: 'TOGGLE_GOAL_STEP', goalId: goal.id, stepId: a.id, kind: 'action' })}
                            className="w-4 h-4 accent-teal-700"
                          />
                          <span className={a.done ? 'line-through text-ink/50' : 'text-ink'}>{a.title}</span>
                        </label>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-2 border-t border-ink/8">
                    <GhostButton onClick={() => setGoalModal({ open: true, initial: goal })} className="!min-h-9 text-xs">
                      Изменить
                    </GhostButton>
                    <InlineConfirm
                      label="Удалить"
                      danger
                      onConfirm={() => dispatch({ type: 'DELETE_GOAL', id: goal.id })}
                      className="text-xs"
                    />
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-3 pt-2 border-t border-ink/10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-black text-ink">Желания</h2>
            <p className="text-xs text-ink/65">То, чего хочется. Любое желание можно превратить в цель.</p>
          </div>
          <GhostButton onClick={() => setWishModal({ open: true })} className="!min-h-10 text-sm">
            + Добавить желание
          </GhostButton>
        </div>

        {state.wishes.length === 0 ? (
          <Card className="p-4 text-sm text-ink/65">
            Список желаний пуст. Запиши сюда идеи, чтобы не терять их в суете.
          </Card>
        ) : (
          <div className="space-y-2.5">
            {state.wishes.map(w => (
              <Card key={w.id} className="p-4 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <Badge tone={statusTone(w.status)}>{WISH_STATUS_LABELS[w.status]}</Badge>
                    <h3 className="font-bold text-base text-ink mt-1 break-words">{w.title}</h3>
                  </div>
                </div>
                {w.description && <p className="text-sm text-ink/75 break-words">{w.description}</p>}
                {(w.cost || w.targetDate) && (
                  <p className="text-xs text-ink/60">
                    {w.cost && <span>Ориентир: {w.cost}</span>}
                    {w.cost && w.targetDate && ' · '}
                    {w.targetDate && <span>Срок: {w.targetDate}</span>}
                  </p>
                )}
                <div className="flex flex-wrap gap-2 pt-2 border-t border-ink/8">
                  <GhostButton onClick={() => setGoalModal({ open: true, prefillTitle: w.title })} className="!min-h-9 text-xs text-teal-800 border-teal-200">
                    Сделать целью
                  </GhostButton>
                  <GhostButton onClick={() => setWishModal({ open: true, initial: w })} className="!min-h-9 text-xs">
                    Изменить
                  </GhostButton>
                  <InlineConfirm
                    label="Удалить"
                    danger
                    onConfirm={() => dispatch({ type: 'DELETE_WISH', id: w.id })}
                    className="text-xs"
                  />
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {goalModal.open && (
        <GoalModal
          open={goalModal.open}
          initial={goalModal.initial}
          prefillTitle={goalModal.prefillTitle}
          onClose={() => setGoalModal({ open: false })}
        />
      )}

      {wishModal.open && (
        <WishModal
          open={wishModal.open}
          initial={wishModal.initial}
          onClose={() => setWishModal({ open: false })}
        />
      )}
    </div>
  );
}
