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
  { icon: icons.shell, name: 'Ракушка друга', desc: 'Украшение для комнаты' },
  { icon: icons.spring, name: 'Пружина энергии', desc: 'Предпросмотр находки, без игрового эффекта' },
  { icon: icons.maple, name: 'Осенний лист', desc: 'Редкий декор' },
  { icon: icons.crystal, name: 'Кристалл пути', desc: 'Особый предмет' },
];

export default function Pet() {
  const { state, stage } = useStore();
  const kind = state.onboarding!.character;
  const hour = new Date().getHours();
  const scene = roomScene(kind, hour);
  const asleep = hour >= 22 || hour < 7;

  return (
    <div className="px-4 min-[390px]:px-5 pt-4 pb-6 space-y-4">
      <div className="relative rounded-3xl overflow-hidden h-72 min-[390px]:h-80 shadow-md">
        <img src={scene} alt="Комната героя" className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute bottom-3 left-0 right-0 flex justify-center">
          <img
            src={stateImage(kind, asleep ? 'sleep' : 'wait', stage)}
            alt={state.onboarding?.heroName ?? ''}
            className={`h-48 min-[390px]:h-52 object-contain drop-shadow-2xl ${asleep || !state.settings.animations ? '' : 'animate-floaty'}`}
          />
        </div>
        <div className="absolute top-3 left-3 rounded-full bg-ink/60 text-white text-xs font-bold px-3 py-1.5 backdrop-blur">
          {asleep ? 'Отдыхает (ночь)' : kind === 'robot' ? 'Мастерская робота' : 'Комната кота'}
        </div>
      </div>

      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="font-bold text-ink">Коллекция находок и декора</div>
          <Badge tone="neutral">12 предметов</Badge>
        </div>
        <div className="grid grid-cols-4 gap-2 min-[390px]:gap-3">
          {DECOR_ITEMS.map(item => (
            <div key={item.name} className="flex flex-col items-center gap-1 rounded-xl bg-cream-dark/45 p-2 text-center">
              <img src={item.icon} alt={item.name} className="w-9 h-9 min-[390px]:w-11 min-[390px]:h-11 object-contain" />
              <span className="text-[10px] leading-tight text-ink/70 font-medium">{item.name}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="font-bold text-ink">Предпросмотр предметов</div>
          <div className="text-sm font-bold text-amber-700 tabular-nums">{state.coins} монет</div>
        </div>
        <p className="text-xs text-ink/65">
          Размещение предметов в комнате откроется после 90 активных дней и готовности инвентаря. Сейчас монеты не списываются.
        </p>
        <div className="space-y-2">
          {SHOP_ITEMS.map(item => (
            <div key={item.name} className="flex items-center gap-2.5 rounded-2xl bg-cream-dark/40 border border-ink/10 p-3">
              <img src={item.icon} alt="" className="w-10 h-10 object-contain shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-sm text-ink">{item.name}</div>
                <div className="text-xs text-ink/60">{item.desc}</div>
              </div>
              <Badge tone="neutral" className="shrink-0">Без покупки</Badge>
            </div>
          ))}
        </div>
      </Card>

      <Disclosure summary={`Альбом образов · ${kind === 'robot' ? 'МиВиГо' : 'Пушок'}`}>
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
