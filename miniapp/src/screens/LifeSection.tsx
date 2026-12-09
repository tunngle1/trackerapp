import { useState, type FormEvent } from 'react';
import { useStore } from '../store';
import {
  INSTRUCTION_STATUS_LABELS, LIFE_EVENT_LABELS,
  validateInstruction, validateLifeEvent,
  type InstructionStatus, type LifeEvent, type LifeEventCategory, type PersonalInstruction,
} from '../goals';
import { Badge, Card, EmptyState, GhostButton, InlineConfirm, ModalSheet, PrimaryButton } from '../components/ui';

const newId = (prefix: string) => crypto.randomUUID?.() ?? `${prefix}-${Date.now()}`;

function LifeEventModal({
  open,
  initial,
  today,
  onClose,
}: {
  open: boolean;
  initial?: LifeEvent;
  today: string;
  onClose: () => void;
}) {
  const { dispatch } = useStore();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [category, setCategory] = useState<LifeEventCategory>(initial?.category ?? 'trip');
  const [startDate, setStartDate] = useState(initial?.startDate ?? today);
  const [endDate, setEndDate] = useState(initial?.endDate ?? '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [error, setError] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const now = new Date().toISOString();
    const event: LifeEvent = {
      id: initial?.id ?? newId('evt'),
      title: title.trim() || LIFE_EVENT_LABELS[category],
      category,
      startDate,
      endDate: endDate || undefined,
      note: note.trim() || undefined,
      planChoice: initial?.planChoice,
      createdAt: initial?.createdAt ?? now,
      updatedAt: now,
    };
    const err = validateLifeEvent(event);
    if (err) {
      setError(err);
      return;
    }
    dispatch({ type: 'SAVE_LIFE_EVENT', event });
    onClose();
  };

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title={initial ? 'Редактировать событие' : 'Новое событие жизни'}
      subtitle="Событие добавляет контекст в календарь и не меняет расписание само по себе."
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-1.5">
          <div className="text-sm font-semibold">Категория</div>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(LIFE_EVENT_LABELS).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setCategory(k as LifeEventCategory)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  category === k ? 'bg-teal-700 text-white border-teal-700' : 'bg-white border-ink/15 text-ink/75'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <label className="block text-sm font-semibold">
          Название события
          <input
            value={title}
            onChange={e => { setTitle(e.target.value); setError(''); }}
            maxLength={160}
            required
            placeholder="Например: поездка к родителям или завал на работе"
            className="mt-1.5 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal"
          />
        </label>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="block text-sm font-semibold">
            Начало
            <input type="date" required value={startDate} onChange={e => setStartDate(e.target.value)} className="mt-1.5 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal" />
          </label>
          <label className="block text-sm font-semibold">
            Конец <span className="font-normal text-ink/50">(если период)</span>
            <input type="date" min={startDate} value={endDate} onChange={e => setEndDate(e.target.value)} className="mt-1.5 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal" />
          </label>
        </div>

        <label className="block text-sm font-semibold">
          Заметка <span className="font-normal text-ink/50">(необязательно)</span>
          <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={4000} rows={2} className="mt-1.5 w-full rounded-xl border border-ink/20 bg-white p-3 font-normal text-sm" />
        </label>

        {error && <p role="alert" className="text-sm text-red-700 font-semibold">{error}</p>}
        <div className="grid grid-cols-2 gap-2.5">
          <GhostButton onClick={onClose}>Отмена</GhostButton>
          <PrimaryButton type="submit">Сохранить событие</PrimaryButton>
        </div>
      </form>
    </ModalSheet>
  );
}

function InstructionModal({
  open,
  initial,
  onClose,
}: {
  open: boolean;
  initial?: PersonalInstruction;
  onClose: () => void;
}) {
  const { dispatch } = useStore();
  const [text, setText] = useState(initial?.text ?? '');
  const [sourceFact, setSourceFact] = useState(initial?.sourceFact ?? '');
  const [status, setStatus] = useState<InstructionStatus>(initial?.status ?? 'hypothesis');
  const [reviewDate, setReviewDate] = useState(initial?.reviewDate ?? '');
  const [error, setError] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const now = new Date().toISOString();
    const instruction: PersonalInstruction = {
      id: initial?.id ?? newId('inst'),
      text: text.trim(),
      sourceFact: sourceFact.trim() || undefined,
      status,
      reviewDate: reviewDate || undefined,
      createdAt: initial?.createdAt ?? now,
      updatedAt: now,
    };
    const err = validateInstruction(instruction);
    if (err) {
      setError(err);
      return;
    }
    dispatch({ type: 'SAVE_INSTRUCTION', instruction });
    onClose();
  };

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title={initial ? 'Изменить личное правило' : 'Новое личное правило'}
      subtitle="Записывай, что помогает именно тебе. Факты и твои выводы хранятся отдельно."
    >
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-semibold">
          Наблюдение или решение
          <textarea
            value={text}
            onChange={e => { setText(e.target.value); setError(''); }}
            maxLength={4000}
            required
            rows={3}
            placeholder="Например: мне проще заниматься английским сразу после завтрака, а не вечером"
            className="mt-1.5 w-full rounded-xl border border-ink/20 bg-white p-3 font-normal text-sm"
          />
        </label>
        <label className="block text-sm font-semibold">
          На какой факт опирается? <span className="font-normal text-ink/50">(необязательно)</span>
          <input
            value={sourceFact}
            onChange={e => setSourceFact(e.target.value)}
            maxLength={4000}
            placeholder="Например: на этой неделе утром 4/4, вечером 0/2"
            className="mt-1.5 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal text-sm"
          />
        </label>
        <div className="grid grid-cols-2 gap-2.5">
          <label className="block text-sm font-semibold">
            Статус
            <select value={status} onChange={e => setStatus(e.target.value as InstructionStatus)} className="mt-1.5 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal">
              {Object.entries(INSTRUCTION_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="block text-sm font-semibold">
            Проверить снова
            <input type="date" value={reviewDate} onChange={e => setReviewDate(e.target.value)} className="mt-1.5 w-full min-h-11 rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal" />
          </label>
        </div>
        {error && <p role="alert" className="text-sm text-red-700 font-semibold">{error}</p>}
        <div className="grid grid-cols-2 gap-2.5">
          <GhostButton onClick={onClose}>Отмена</GhostButton>
          <PrimaryButton type="submit">Сохранить</PrimaryButton>
        </div>
      </form>
    </ModalSheet>
  );
}

export default function LifeSection() {
  const { state, today, dispatch } = useStore();
  const [eventModal, setEventModal] = useState<{ open: boolean; initial?: LifeEvent }>({ open: false });
  const [instModal, setInstModal] = useState<{ open: boolean; initial?: PersonalInstruction }>({ open: false });

  const sortedEvents = [...state.lifeEvents].sort((a, b) => b.startDate.localeCompare(a.startDate));

  const choosePlanAction = (ev: LifeEvent, choice: 'keep' | 'paused' | 'later') => {
    if (choice === 'paused') {
      const from = ev.startDate < today ? today : ev.startDate;
      const to = ev.endDate && ev.endDate >= from ? ev.endDate : from;
      dispatch({ type: 'PAUSE_RANGE', from, to });
    }
    dispatch({ type: 'SAVE_LIFE_EVENT', event: { ...ev, planChoice: choice } });
  };

  return (
    <div className="px-4 min-[390px]:px-5 pt-4 pb-6 space-y-5">
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-black text-ink">Календарь жизни</h2>
            <p className="text-xs text-ink/65">События помогают видеть контекст и не меняют график привычек автоматически.</p>
          </div>
          <GhostButton onClick={() => setEventModal({ open: true })} className="!min-h-10 text-sm">
            + Событие
          </GhostButton>
        </div>

        {sortedEvents.length === 0 ? (
          <EmptyState
            title="Событий пока нет"
            description="Отметь поездку, отпуск, командировку или напряжённую неделю, чтобы понимать контекст своих записей."
            action={<PrimaryButton onClick={() => setEventModal({ open: true })}>Добавить событие</PrimaryButton>}
          />
        ) : (
          <div className="space-y-3">
            {sortedEvents.map(ev => {
              const end = ev.endDate || ev.startDate;
              const isPast = end < today;
              return (
                <Card key={ev.id} className="p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge tone="sky">{LIFE_EVENT_LABELS[ev.category]}</Badge>
                    <span className="text-xs font-semibold text-ink/55 tabular-nums">
                      {ev.startDate}{ev.endDate ? ` — ${ev.endDate}` : ''}
                    </span>
                  </div>
                  <h3 className="font-bold text-base text-ink break-words">{ev.title}</h3>
                  {ev.note && <p className="text-sm text-ink/75 break-words">{ev.note}</p>}

                  {isPast ? (
                    <div className="rounded-xl bg-cream-dark/50 px-3 py-2 text-xs text-ink/65">
                      Прошедшее событие дополняет контекст и не превращает пропуски в отдых задним числом.
                    </div>
                  ) : (
                    <div className="rounded-2xl bg-teal-50/70 border border-teal-100 p-3 space-y-2">
                      <div className="text-xs font-bold text-teal-900">
                        Нужно ли изменить план на этот период?
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => choosePlanAction(ev, 'keep')}
                          className={`rounded-xl px-2.5 py-1.5 text-xs font-bold border ${
                            ev.planChoice === 'keep' ? 'bg-teal-700 text-white border-teal-700' : 'bg-white border-ink/15 text-ink/80'
                          }`}
                        >
                          Оставить план
                        </button>
                        <button
                          type="button"
                          onClick={() => choosePlanAction(ev, 'paused')}
                          className={`rounded-xl px-2.5 py-1.5 text-xs font-bold border ${
                            ev.planChoice === 'paused' ? 'bg-sky-700 text-white border-sky-700' : 'bg-white border-ink/15 text-ink/80'
                          }`}
                        >
                          Пауза на эти даты
                        </button>
                        <button
                          type="button"
                          onClick={() => choosePlanAction(ev, 'later')}
                          className={`rounded-xl px-2.5 py-1.5 text-xs font-bold border ${
                            ev.planChoice === 'later' ? 'bg-stone-700 text-white border-stone-700' : 'bg-white border-ink/15 text-ink/80'
                          }`}
                        >
                          Решить позже
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-1 border-t border-ink/8">
                    <GhostButton onClick={() => setEventModal({ open: true, initial: ev })} className="!min-h-9 text-xs">
                      Изменить
                    </GhostButton>
                    <InlineConfirm
                      label="Удалить"
                      danger
                      onConfirm={() => dispatch({ type: 'DELETE_LIFE_EVENT', id: ev.id })}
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
            <h2 className="text-lg font-black text-ink">Личная инструкция</h2>
            <p className="text-xs text-ink/65">Твои проверенные наблюдения о том, что работает именно у тебя.</p>
          </div>
          <GhostButton onClick={() => setInstModal({ open: true })} className="!min-h-10 text-sm">
            + Запись
          </GhostButton>
        </div>

        {state.instructions.length === 0 ? (
          <Card className="p-4 text-sm text-ink/65">
            Здесь можно фиксировать собственные гипотезы и выводы: например, в какое время привычка даётся легче всего.
          </Card>
        ) : (
          <div className="space-y-2.5">
            {state.instructions.map(inst => (
              <Card key={inst.id} className="p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge tone={inst.status === 'confirmed' ? 'teal' : inst.status === 'testing' ? 'orange' : 'neutral'}>
                    {INSTRUCTION_STATUS_LABELS[inst.status]}
                  </Badge>
                  {inst.reviewDate && <span className="text-xs text-ink/55 tabular-nums">Проверить: {inst.reviewDate}</span>}
                </div>
                <p className="text-sm font-semibold text-ink break-words">{inst.text}</p>
                {inst.sourceFact && <p className="text-xs text-ink/65 break-words">Факт: {inst.sourceFact}</p>}
                <div className="flex flex-wrap gap-2 pt-1 border-t border-ink/8">
                  <GhostButton onClick={() => setInstModal({ open: true, initial: inst })} className="!min-h-9 text-xs">
                    Изменить
                  </GhostButton>
                  <InlineConfirm
                    label="Удалить"
                    danger
                    onConfirm={() => dispatch({ type: 'DELETE_INSTRUCTION', id: inst.id })}
                    className="text-xs"
                  />
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {eventModal.open && (
        <LifeEventModal
          open={eventModal.open}
          initial={eventModal.initial}
          today={today}
          onClose={() => setEventModal({ open: false })}
        />
      )}
      {instModal.open && (
        <InstructionModal
          open={instModal.open}
          initial={instModal.initial}
          onClose={() => setInstModal({ open: false })}
        />
      )}
    </div>
  );
}
