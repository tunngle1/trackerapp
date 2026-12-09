import { useState } from 'react';
import { useStore } from '../store';
import { reflectionQuestions } from '../data/content';
import { Badge, Card, GhostButton, PrimaryButton } from '../components/ui';

export default function DailyReflection() {
  const { state, today, dispatch } = useStore();
  const saved = state.reflections[today];
  const questions = reflectionQuestions(today);
  const [gratitude, setGratitude] = useState(saved?.gratitude ?? '');
  const [contribution, setContribution] = useState(saved?.contribution ?? '');
  const hasSaved = Boolean(saved?.gratitude || saved?.contribution);
  const [open, setOpen] = useState(false);
  if (!state.settings.reflections) return null;

  return (
    <Card className="p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="font-bold text-sm text-ink whitespace-nowrap">Заметки дня</span>
          <Badge tone={hasSaved ? 'teal' : 'neutral'} className="whitespace-nowrap">{hasSaved ? 'Заполнено' : 'По желанию'}</Badge>
        </div>
        <button
          type="button"
          onClick={() => setOpen(v => !v)}
          className="min-h-9 rounded-xl px-3 text-xs font-bold text-teal-800 hover:bg-teal-50 shrink-0"
        >
          {open ? 'Скрыть' : 'Открыть'}
        </button>
      </div>
      {open && (
        <div className="mt-3 space-y-3 pt-3 border-t border-ink/8">
          <label className="block">
            <span className="text-xs font-semibold text-ink/80">{questions.gratitude}</span>
            <textarea
              value={gratitude}
              onChange={e => setGratitude(e.target.value)}
              rows={2}
              maxLength={4000}
              className="mt-1 w-full rounded-xl border border-ink/15 bg-white p-2.5 text-sm outline-none focus:border-teal-700"
              placeholder="Можно оставить пустым"
            />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-ink/80">{questions.contribution}</span>
            <textarea
              value={contribution}
              onChange={e => setContribution(e.target.value)}
              rows={2}
              maxLength={4000}
              className="mt-1 w-full rounded-xl border border-ink/15 bg-white p-2.5 text-sm outline-none focus:border-teal-700"
              placeholder="Можно оставить пустым"
            />
          </label>
          <div className="grid grid-cols-2 gap-2 max-[340px]:grid-cols-1">
            <PrimaryButton
              onClick={() =>
                dispatch({
                  type: 'SAVE_REFLECTION',
                  date: today,
                  patch: {
                    gratitude: gratitude.trim() || undefined,
                    contribution: contribution.trim() || undefined,
                  },
                })
              }
            >
              Сохранить
            </PrimaryButton>
            <GhostButton onClick={() => setOpen(false)}>Не сейчас</GhostButton>
          </div>
          {hasSaved && (
            <div className="text-xs text-teal-800 font-semibold">
              Сохранено в личной истории на {today}.
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
