import { activeDays, useStore } from '../store';
import { stageImage, scenes } from '../data/assets';
import { Badge, Card, ProgressBar } from '../components/ui';

const STAGES = [
  { stage: 1, name: 'Старт', active: 0, text: 'Герой появляется рядом с первой привычкой.' },
  { stage: 2, name: 'Первый ритм', active: 15, text: 'Открывается после 15 уникальных дней с F или M.' },
  { stage: 3, name: 'Закрепление', active: 30, text: 'Считаются дни, а не количество привычек за один день.' },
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
  const nextProgress = nextStage ? Math.min(100, Math.round((days / nextStage.active) * 100)) : 100;
  const unlockedWorld = WORLD_MILESTONES.filter(m => days >= m).length;

  return (
    <div className="px-4 min-[390px]:px-5 pt-6 pb-2 space-y-4">
      <div className="relative rounded-3xl overflow-hidden h-48 min-[390px]:h-52 shadow-md">
        <img src={scenes.workshopSunset} alt="" className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink/85 via-ink/35 to-transparent" />
        <div className="relative h-full flex items-end justify-between gap-2 p-4 min-[390px]:p-5">
          <div className="min-w-0 z-10">
            <div className="text-white/90 text-xs min-[390px]:text-sm font-semibold tabular-nums">
              90-дневный маршрут · день {dayNumber}/90
            </div>
            <div className="text-white text-lg min-[390px]:text-2xl font-black leading-tight mt-0.5">
              Стадия {stage} — {STAGES[stage - 1].name}
            </div>
          </div>
          <img
            src={stageImage(kind, stage)}
            alt=""
            className="h-36 min-[390px]:h-44 w-auto object-contain drop-shadow-2xl shrink-0 -mr-2 -mb-2"
          />
        </div>
      </div>

      <Card className="p-4 space-y-2.5">
        <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-sm font-semibold">
          <span>Активные дни с F или M</span>
          <span className="text-ink/60 tabular-nums">{days}/90</span>
        </div>
        <ProgressBar value={days} max={90} barClass="bg-teal-600" />
        <div className="text-xs text-ink/60 leading-relaxed">
          Один день засчитывается один раз, независимо от количества привычек. P и S сохраняются как факты без XP.
        </div>
      </Card>

      {nextStage && (
        <Card className="p-4 space-y-2.5">
          <div className="font-bold text-ink">Следующая стадия: {nextStage.active} активных дней</div>
          <div className="text-sm text-ink/65">
            До стадии «{nextStage.name}» осталось <b className="tabular-nums">{Math.max(0, nextStage.active - days)}</b>.
          </div>
          <ProgressBar value={nextProgress} max={100} barClass="bg-orange-500" />
        </Card>
      )}

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-ink">Развитие мира (90–180 дней)</div>
          <Badge tone={unlockedWorld > 0 ? 'teal' : 'neutral'}>{unlockedWorld}/{WORLD_MILESTONES.length}</Badge>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center">
          {WORLD_MILESTONES.map(m => {
            const reached = days >= m;
            return (
              <div
                key={m}
                className={`rounded-xl py-2 px-1 text-xs font-bold tabular-nums border ${
                  reached ? 'bg-teal-700 text-white border-teal-700' : 'bg-cream-dark/50 text-ink/55 border-ink/10'
                }`}
              >
                {m}
              </div>
            );
          })}
        </div>
        <p className="text-xs text-ink/60">
          После 90 дней открываются этапы мира вплоть до 180 активных дней. После 180 дней сброса прогресса нет.
        </p>
      </Card>

      <div className="space-y-2.5">
        {STAGES.map(s => {
          const reached = stage >= s.stage;
          const current = stage === s.stage;
          return (
            <Card
              key={s.stage}
              className={`p-3 min-[390px]:p-4 flex items-center gap-3 min-[390px]:gap-4 ${
                current ? 'ring-2 ring-teal-700' : ''
              } ${!reached ? 'opacity-70' : ''}`}
            >
              <img
                src={stageImage(kind, reached ? s.stage : Math.max(1, stage))}
                alt=""
                className={`w-16 h-16 min-[390px]:w-20 min-[390px]:h-20 object-contain shrink-0 ${
                  current && state.settings.animations ? 'animate-floaty' : ''
                }`}
              />
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap justify-between items-baseline gap-x-2 gap-y-1">
                  <span className="font-black text-ink">Стадия {s.stage} · {s.name}</span>
                  <span className="text-xs text-ink/55 tabular-nums">{s.active} дн.</span>
                </div>
                <div className="text-xs text-ink/65 mt-1">{s.text}</div>
                {reached && <div className="text-xs text-teal-800 font-bold mt-1">{current ? 'Текущая стадия' : 'Открыта'}</div>}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
