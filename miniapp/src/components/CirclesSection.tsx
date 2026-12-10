import { useState } from 'react';
import { ChevronLeft, Plus, Users } from 'lucide-react';
import { useStore, MAX_CIRCLE_MEMBERS, validateCircle, todayStr } from '../store';
import { Badge, Card, GhostButton, InlineConfirm, ModalSheet, PrimaryButton, ProgressBar } from './ui';
import { formatDateRu } from '../labels';
import type { Circle } from '../types';

const inputClass = 'mt-1.5 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal';
const labelClass = 'block text-sm font-semibold';

export default function CirclesSection({ onBack }: { onBack?: () => void }) {
  const { state, dispatch } = useStore();
  const [creating, setCreating] = useState(false);
  const [contributeTo, setContributeTo] = useState<Circle | null>(null);

  const sorted = [...state.circles].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return (
    <div className="circles-screen px-4 min-[390px]:px-5 pt-4 pb-6 space-y-4">
      <div className="flex items-center gap-3">
        {onBack && (
          <button
            type="button"
            aria-label="Назад"
            onClick={onBack}
            className="w-10 h-10 rounded-full bg-white border border-ink/15 flex items-center justify-center shrink-0"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}
        <div className="min-w-0">
          <h1 className="text-xl font-black text-ink">Мои круги</h1>
          <p className="text-xs text-ink/60">Общие цели для группы до {MAX_CIRCLE_MEMBERS} человек.</p>
        </div>
      </div>

      <p className="text-xs text-ink/60 px-1">
        Сейчас круги хранятся на этом устройстве — участники указаны для учёта взносов. После переноса на сервер круг станет общей комнатой для всех участников.
      </p>

      {sorted.length === 0 && !creating && (
        <Card className="p-5 text-center text-sm text-ink/70">
          Пока кругов нет. Создай круг и задай общую цель — например, совместное накопление или общий километраж.
        </Card>
      )}

      {sorted.map(circle => (
        <CircleCard key={circle.id} circle={circle} onContribute={() => setContributeTo(circle)} />
      ))}

      {!creating && (
        <GhostButton onClick={() => setCreating(true)} className="w-full">
          <Plus className="w-4 h-4 shrink-0 text-teal-700" />
          <span>Создать круг</span>
        </GhostButton>
      )}

      {creating && <CircleForm onDone={() => setCreating(false)} />}

      <ModalSheet
        open={!!contributeTo}
        title={`Взнос в «${contributeTo?.name ?? ''}»`}
        subtitle={contributeTo?.goalTitle}
        onClose={() => setContributeTo(null)}
      >
        {contributeTo && <ContributionForm circle={contributeTo} onDone={() => setContributeTo(null)} />}
      </ModalSheet>
    </div>
  );
}

function circleProgress(circle: Circle) {
  return circle.contributions.reduce((s, c) => s + c.amount, 0);
}

function CircleCard({ circle, onContribute }: { circle: Circle; onContribute: () => void }) {
  const { dispatch } = useStore();
  const total = circleProgress(circle);
  const done = total >= circle.targetAmount;
  const byMember = new Map<string, number>();
  for (const c of circle.contributions) byMember.set(c.member, (byMember.get(c.member) ?? 0) + c.amount);

  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-bold text-ink">{circle.name}</div>
          <div className="text-xs text-ink/60 mt-0.5">Цель: {circle.goalTitle}</div>
        </div>
        <Badge tone={done ? 'teal' : 'neutral'}>{done ? 'Цель достигнута' : `${Math.min(100, Math.round(total / circle.targetAmount * 100))}%`}</Badge>
      </div>

      <ProgressBar value={Math.min(total, circle.targetAmount)} max={circle.targetAmount} />
      <div className="text-sm font-semibold text-ink tabular-nums">
        {total} из {circle.targetAmount} {circle.unit}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {circle.members.map(m => (
          <span key={m} className="rounded-full bg-cream-dark/50 border border-ink/10 px-2.5 py-1 text-xs font-semibold text-ink/75">
            {m}{byMember.get(m) ? ` · ${byMember.get(m)} ${circle.unit}` : ''}
          </span>
        ))}
      </div>

      {circle.contributions.length > 0 && (
        <div className="space-y-1.5">
          {[...circle.contributions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5).map(c => (
            <div key={c.id} className="flex items-center justify-between gap-2 text-xs text-ink/65">
              <span className="min-w-0 truncate">{formatDateRu(c.date)} · {c.member} · +{c.amount} {circle.unit}{c.note ? ` · ${c.note}` : ''}</span>
              <button
                type="button"
                aria-label={`Удалить взнос ${c.member} от ${formatDateRu(c.date)}`}
                onClick={() => dispatch({ type: 'DELETE_CIRCLE_CONTRIBUTION', circleId: circle.id, contributionId: c.id })}
                className="shrink-0 text-ink/40 hover:text-red-600 font-bold px-1"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <PrimaryButton onClick={onContribute} disabled={done} className="flex-1">
          Отметить взнос
        </PrimaryButton>
        <InlineConfirm
          label="Удалить круг"
          confirmText="Удалить круг со всей историей взносов?"
          danger
          onConfirm={() => dispatch({ type: 'DELETE_CIRCLE', id: circle.id })}
        />
      </div>
    </Card>
  );
}

function CircleForm({ onDone }: { onDone: () => void }) {
  const { dispatch } = useStore();
  const [name, setName] = useState('');
  const [goalTitle, setGoalTitle] = useState('');
  const [target, setTarget] = useState('');
  const [unit, setUnit] = useState('₽');
  const [membersRaw, setMembersRaw] = useState('');
  const [error, setError] = useState('');

  const submit = () => {
    const members = membersRaw.split(/[,\n]/).map(m => m.trim()).filter(Boolean);
    const circle: Circle = {
      id: crypto.randomUUID?.() ?? `circle-${Date.now()}`,
      name,
      goalTitle,
      targetAmount: parseFloat(target.replace(',', '.')),
      unit: unit.trim() || '₽',
      members,
      contributions: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const err = validateCircle(circle);
    if (err) return setError(err);
    dispatch({ type: 'SAVE_CIRCLE', circle });
    onDone();
  };

  return (
    <Card className="p-4 space-y-3">
      <div className="font-bold text-ink flex items-center gap-2">
        <Users className="w-4 h-4 text-teal-700" />
        Новый круг
      </div>
      <label className={labelClass}>
        Название круга
        <input aria-label="Название круга" value={name} onChange={e => setName(e.target.value)} maxLength={80} placeholder="Например: Семейная копилка" className={inputClass} />
      </label>
      <label className={labelClass}>
        Общая цель
        <input aria-label="Общая цель" value={goalTitle} onChange={e => setGoalTitle(e.target.value)} maxLength={200} placeholder="Например: накопить на поездку" className={inputClass} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className={labelClass}>
          Сумма цели
          <input aria-label="Сумма цели" inputMode="decimal" value={target} onChange={e => setTarget(e.target.value)} placeholder="100000" className={inputClass} />
        </label>
        <label className={labelClass}>
          Единица
          <input aria-label="Единица" value={unit} onChange={e => setUnit(e.target.value)} maxLength={10} placeholder="₽" className={inputClass} />
        </label>
      </div>
      <label className={labelClass}>
        Участники (через запятую, до {MAX_CIRCLE_MEMBERS})
        <textarea
          aria-label="Участники круга"
          value={membersRaw}
          onChange={e => setMembersRaw(e.target.value)}
          rows={2}
          placeholder="Я, Аня, Сергей"
          className={`${inputClass} resize-none`}
        />
      </label>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      <div className="flex gap-2">
        <PrimaryButton onClick={submit} className="flex-1">Сохранить круг</PrimaryButton>
        <GhostButton onClick={onDone}>Отмена</GhostButton>
      </div>
    </Card>
  );
}

function ContributionForm({ circle, onDone }: { circle: Circle; onDone: () => void }) {
  const { dispatch } = useStore();
  const [member, setMember] = useState(circle.members[0] ?? '');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const submit = () => {
    const parsed = parseFloat(amount.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) return setError('Укажи сумму взноса больше нуля.');
    dispatch({
      type: 'SAVE_CIRCLE_CONTRIBUTION',
      circleId: circle.id,
      contribution: {
        id: crypto.randomUUID?.() ?? `cc-${Date.now()}`,
        member,
        amount: parsed,
        date: todayStr(),
        note: note.trim() || undefined,
        createdAt: new Date().toISOString(),
      },
    });
    onDone();
  };

  return (
    <div className="space-y-3">
      <label className={labelClass}>
        Участник
        <select aria-label="Участник" value={member} onChange={e => setMember(e.target.value)} className={inputClass}>
          {circle.members.map(m => <option key={m} value={m}>{m}</option>)}
        </select>
      </label>
      <label className={labelClass}>
        Сумма ({circle.unit})
        <input aria-label="Сумма взноса" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} className={inputClass} />
      </label>
      <label className={labelClass}>
        Заметка <span className="font-normal text-ink/50">(необязательно)</span>
        <input aria-label="Заметка к взносу" value={note} onChange={e => setNote(e.target.value)} maxLength={140} className={inputClass} />
      </label>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      <PrimaryButton onClick={submit} className="w-full">Сохранить взнос</PrimaryButton>
    </div>
  );
}
