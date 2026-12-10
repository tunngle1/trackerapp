import { activeDays, useStore } from '../store';
import { stageImage, scenes } from '../data/assets';
import { Badge, Card, ProgressBar } from '../components/ui';

const STAGES = [
  { stage: 1, name: 'Старт', active: 0, text: 'Герой появляется рядом с первой привычкой.' },
  { stage: 2, name: 'Первый ритм', active: 15, text: 'После 15 уникальных дней с выполненным минимумом или целью.' },
  { stage: 3, name: 'Закрепление', active: 30, text: 'Считаются дни, а не число привычек за день.' },
  { stage: 4, name: 'Устойчивость', active: 60, text: 'Герой меняется вместе с регулярностью.' },
  { stage: 5, name: 'Маршрут', active: 90, text: 'Финальная стадия по активным дням.' },
];

const WORLD_MILESTONES = [90, 105, 120, 135, 150, 165, 180];

export default function Path() {
  const { state, stage, dayNumber, habit } = useStore();
  const kind = state.onboarding!.character;
  if (!habit) return null;
  const days = activeDays(state.entries, habit.id);
  const nextStage = STAGES.find(s => s.stage > stage);
  const unlockedWorld = WORLD_MILESTONES.filter(m => days >= m).length;

  return (
    <div className="px-4 pt-4 pb-6 space-y-3.5">
      <div className="relative rounded-3xl overflow-hidden h-40 shadow-md">
        <img src={scenes.workshopSunset} alt="" className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink/85 via-ink/35 to-transparent" />
        <div className="relative h-full flex items-end justify-between gap-2 p-4">
          <div className="min-w-0 z-10">
            <div className="text-white/85 text-xs font-semibold tabular-nums">
              Маршрут · день {dayNumber}/90
            </div>
            <div className="text-white text-lg min-[390px]:text-xl font-black leading-tight mt-0.5">
              Стадия {stage} — {STAGES[stage - 1].name}
            </div>
          </div>
          <img
            src={stageImage(kind, stage)}
            alt=""
            className="h-32 w-auto object-contain drop-shadow-2xl shrink-0 -mr-1 -mb-1"
          />
        </div>
      </div>

      <Card className="p-4 space-y-2">
        <div className="flex justify-between gap-2 text-sm font-semibold">
          <span>Активные дни</span>
          <span className="text-ink/65 tabular-nums">{days}/90</span>
        </div>
        <ProgressBar value={days} max={90} barClass="bg-teal-600" />
        {nextStage && (
          <div className="text-xs text-ink/60">
            До стадии «{nextStage.name}» ({nextStage.active} дн.) осталось <b className="tabular-nums">{Math.max(0, nextStage.active - days)}</b>.
          </div>
        )}
      </Card>

      <Card className="p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="font-bold text-sm text-ink">Мир героя (90–180 дней)</div>
          <Badge tone={unlockedWorld > 0 ? 'teal' : 'neutral'}>{unlockedWorld}/{WORLD_MILESTONES.length}</Badge>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center">
          {WORLD_MILESTONES.map(m => (
            <div
              key={m}
              className={`rounded-xl py-1.5 text-[11px] font-bold tabular-nums border ${
                days >= m ? 'bg-teal-700 text-white border-teal-700' : 'bg-cream-dark/45 text-ink/55 border-ink/10'
              }`}
            >
              {m}
            </div>
          ))}
        </div>
        <p className="text-xs text-ink/55">После 180 дней сброса прогресса нет.</p>
      </Card>

      <Card className="divide-y divide-ink/8 overflow-hidden">
        {STAGES.map(s => {
          const reached = stage >= s.stage;
          const current = stage === s.stage;
          return (
            <div
              key={s.stage}
              className={`p-3 flex items-center gap-3 ${current ? 'bg-teal-50/60' : ''} ${!reached ? 'opacity-65' : ''}`}
            >
              <img
                src={stageImage(kind, reached ? s.stage : Math.max(1, stage))}
                alt=""
                className="w-14 h-14 object-contain shrink-0"
              />
              <div className="flex-1 min-w-0">
                <div className="flex justify-between items-baseline gap-2">
                  <span className="font-bold text-sm text-ink">Стадия {s.stage} · {s.name}</span>
                  <span className="text-xs text-ink/55 tabular-nums shrink-0">{s.active} дн.</span>
                </div>
                <div className="text-xs text-ink/60 mt-0.5">{s.text}</div>
              </div>
            </div>
          );
        })}
      </Card>
    </div>
  );
}
