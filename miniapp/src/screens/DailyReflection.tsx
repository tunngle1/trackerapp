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
  const [open, setOpen] = useState(hasSaved);
  if (!state.settings.reflections) return null;

  return (
    <Card className="p-4 animate-fade-up">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <div className="font-bold text-ink">Заметки дня</div>
            {hasSaved ? <Badge tone="teal">Заполнено</Badge> : <Badge tone="neutral">По желанию</Badge>}
          </div>
          <div className="text-xs text-ink/65 mt-1">
            Благодарность себе и вклад для других. Не влияет на XP и остаётся только у тебя.
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen(v => !v)}
          className="min-h-9 rounded-xl px-2.5 text-sm font-bold text-teal-800 hover:bg-teal-50 shrink-0"
        >
          {open ? 'Скрыть' : 'Открыть'}
        </button>
      </div>
      {open && (
        <div className="mt-4 space-y-3 pt-3 border-t border-ink/8">
          <label className="block">
            <span className="text-sm font-semibold text-ink/85">{questions.gratitude}</span>
            <textarea
              value={gratitude}
              onChange={e => setGratitude(e.target.value)}
              rows={2}
              maxLength={4000}
              className="mt-1.5 w-full rounded-2xl border border-ink/15 bg-white p-3 text-sm outline-none focus:border-teal-700"
              placeholder="Можно оставить пустым"
            />
          </label>
          <label className="block">
            <span className="text-sm font-semibold text-ink/85">{questions.contribution}</span>
            <textarea
              value={contribution}
              onChange={e => setContribution(e.target.value)}
              rows={2}
              maxLength={4000}
              className="mt-1.5 w-full rounded-2xl border border-ink/15 bg-white p-3 text-sm outline-none focus:border-teal-700"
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
