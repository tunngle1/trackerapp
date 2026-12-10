import { useStore } from '../store';
import { roomScene, stateImage, icons, cat, robot } from '../data/assets';
import { Badge, Card, Disclosure } from '../components/ui';

const DECOR_ITEMS = [
  { icon: icons.quill, name: 'Перо' },
  { icon: icons.flower, name: 'Цветок' },
  { icon: icons.bolt, name: 'Молния' },
  { icon: icons.chip, name: 'Чип' },
  { icon: icons.shell, name: 'Ракушка' },
  { icon: icons.stone, name: 'Камень' },
  { icon: icons.cone, name: 'Шишка' },
  { icon: icons.gear, name: 'Шестерёнка' },
  { icon: icons.crystal, name: 'Кристалл' },
  { icon: icons.spring, name: 'Пружина' },
  { icon: icons.battery, name: 'Батарея' },
  { icon: icons.maple, name: 'Кленовый лист' },
];

const SHOP_ITEMS = [
  { icon: icons.shell, name: 'Ракушка друга', desc: 'Декор комнаты' },
  { icon: icons.spring, name: 'Пружина энергии', desc: 'Пока недоступно' },
  { icon: icons.maple, name: 'Осенний лист', desc: 'Редкий декор' },
  { icon: icons.crystal, name: 'Кристалл пути', desc: 'Особый предмет' },
];

export default function Pet() {
  const { state, stage, dayNumber } = useStore();
  const kind = state.onboarding!.character;
  const hour = new Date().getHours();
  const scene = roomScene(kind, hour);
  const asleep = hour >= 22 || hour < 7;

  return (
    <div className="px-4 pt-4 pb-6 space-y-3.5">
      <div className="relative rounded-3xl overflow-hidden h-64 min-[390px]:h-72 shadow-md">
        <img src={scene} alt="Комната героя" className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute bottom-2 left-0 right-0 flex justify-center">
          <img
            src={stateImage(kind, asleep ? 'sleep' : 'wait', stage)}
            alt={state.onboarding?.heroName ?? ''}
            className={`h-44 min-[390px]:h-48 object-contain drop-shadow-2xl ${asleep || !state.settings.animations ? '' : 'animate-floaty'}`}
          />
        </div>
        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
          <span className="rounded-full bg-ink/60 text-white text-xs font-bold px-3 py-1 backdrop-blur">
            {asleep ? 'Отдыхает' : kind === 'robot' ? 'Мастерская' : 'Комната'}
          </span>
          <span className="rounded-full bg-ink/60 text-white text-xs font-bold px-3 py-1 backdrop-blur tabular-nums">
            Стадия {stage} · день {dayNumber}/90
          </span>
        </div>
      </div>

      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="font-bold text-ink">Предметы для твоего мира</div>
          <span className="text-xs font-bold text-amber-700 tabular-nums">{state.coins} монет</span>
        </div>
        <p className="text-xs text-ink/60">
          Эти предметы появятся в следующих версиях — сейчас они показаны для примера и монеты не списываются.
        </p>
        <div className="grid grid-cols-2 gap-2">
          {SHOP_ITEMS.map(item => (
            <div key={item.name} className="rounded-2xl bg-cream-dark/40 border border-ink/8 p-2.5 flex items-center gap-2">
              <img src={item.icon} alt="" className="w-9 h-9 object-contain shrink-0" />
              <div className="min-w-0">
                <div className="font-semibold text-xs text-ink leading-tight">{item.name}</div>
                <div className="text-[11px] text-ink/55 mt-0.5">{item.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Disclosure summary="Мои находки (0)">
        <p className="text-xs text-ink/65 pt-2 pb-1">
          Здесь появятся предметы, которые герой найдёт в путешествии. Эта механика ещё в разработке — ниже только примеры будущих находок.
        </p>
        <div className="grid grid-cols-4 gap-2 pt-1 opacity-45">
          {DECOR_ITEMS.map(item => (
            <div key={item.name} className="flex flex-col items-center gap-1 rounded-xl bg-cream-dark/40 p-2 text-center">
              <img src={item.icon} alt={item.name} className="w-8 h-8 object-contain" />
              <span className="text-[10px] leading-tight text-ink/70 font-medium">{item.name}</span>
            </div>
          ))}
        </div>
      </Disclosure>

      <Disclosure summary="История развития героя">
        <div className="grid grid-cols-3 gap-2 pt-2">
          {(kind === 'robot'
            ? [robot.stage1, robot.stage2, robot.stage3, robot.stage3Alt, robot.stage4, robot.stage4Alt, robot.stage5, robot.stage5Alt, robot.sportRoute]
            : [cat.stage1, cat.stage1Alt, cat.stage2, cat.stage3, cat.stage3Alt, cat.stage4, cat.stage4Alt, cat.stage5, cat.stage5Alt]
          ).map((src, i) => (
            <div key={i} className="rounded-2xl bg-cream-dark/60 aspect-square flex items-center justify-center overflow-hidden">
              <img src={src} alt="" className="w-full h-full object-contain p-1" />
            </div>
          ))}
        </div>
      </Disclosure>
    </div>
  );
}
