import { useStore, currentWeekBounds, planStats } from '../store';
import { intervalStats, localInsights } from '../analytics';
import { Badge, Card, ProgressBar } from '../components/ui';
import { icons, scenes, stageImage } from '../data/assets';

function previousPeriod(from: string, days: number) {
  const start = new Date(from);
  start.setDate(start.getDate() - days);
  const end = new Date(start);
  end.setDate(start.getDate() + days - 1);
  const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { from: fmt(start), to: fmt(end) };
}

const KIND_LABELS: Record<string, string> = {
  fact: 'Факт по записям',
  growth: 'Динамика',
  decline: 'Снижение',
  barrier: 'Наблюдение',
};

export default function Progress() {
  const { state, stage, habit } = useStore();
  const kind = state.onboarding!.character;
  if (!habit) return null;
  const habitEntries = state.entries[habit.id] ?? {};
  const week = currentWeekBounds();
  const weekData = planStats(habit, habitEntries, week.from, week.to, state.pausedUntil, state.transfers);
  const prev = previousPeriod(week.from, 7);
  const prevWeek = planStats(habit, habitEntries, prev.from, prev.to, state.pausedUntil, state.transfers);
  const totalDone = Object.values(habitEntries).filter(e => e.done).length;
  const totalFull = Object.values(habitEntries).filter(e => e.full).length;
  const insights = localInsights(habit, state);
  const interval = intervalStats(habit, state, week.from, week.to);
  const pct = (value: number | null) => (value === null ? '—' : `${Math.round(value * 100)}%`);
  const reflections = Object.values(state.reflections)
    .filter(r => r.gratitude || r.contribution)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5);

  const createStoryCard = async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const gradient = ctx.createLinearGradient(0, 0, 0, 1920);
    gradient.addColorStop(0, '#0f766e');
    gradient.addColorStop(0.55, '#fbf5e5');
    gradient.addColorStop(1, '#ff9a50');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1080, 1920);
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    roundRect(ctx, 90, 210, 900, 1220, 64);
    ctx.fill();

    ctx.fillStyle = '#171e22';
    ctx.font = '700 54px Segoe UI, Arial';
    ctx.fillText('Мои доказательства', 150, 330);
    ctx.font = '900 140px Segoe UI, Arial';
    ctx.fillStyle = '#0f766e';
    ctx.fillText(String(totalDone), 150, 520);
    ctx.font = '600 44px Segoe UI, Arial';
    ctx.fillStyle = '#171e22';
    wrapText(ctx, `раз(а) я выполнил(а): ${habit.name}`, 150, 610, 760, 58);
    ctx.font = '500 38px Segoe UI, Arial';
    ctx.fillStyle = 'rgba(23,30,34,0.72)';
    wrapText(
      ctx,
      `За эту неделю: ${weekData.done} из ${weekData.elapsedPlanned} наступивших запланированных дней. Полная цель — ${weekData.full} раз(а).`,
      150,
      800,
      760,
      52,
    );

    const hero = await loadImage(stageImage(kind, stage));
    ctx.drawImage(hero, 300, 1040, 480, 480);
    ctx.fillStyle = '#171e22';
    ctx.font = '700 36px Segoe UI, Arial';
    ctx.fillText('WeMeGo Treker · Держи слово себе', 150, 1640);
    ctx.font = '400 30px Segoe UI, Arial';
    ctx.fillStyle = 'rgba(23,30,34,0.65)';
    ctx.fillText('Сохраняю ритм по своему расписанию', 150, 1690);

    const link = document.createElement('a');
    link.download = `weme-go-story-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  return (
    <div className="px-4 min-[390px]:px-5 pt-4 pb-6 space-y-4">
      <div className="relative rounded-3xl overflow-hidden shadow-md">
        <img src={scenes.nightCity} alt="" className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink/80 via-ink/40 to-ink/25" />
        <div className="relative p-5 text-white">
          <div className="text-white/80 text-sm font-semibold">Мои доказательства</div>
          <div className="text-4xl font-black mt-1 tabular-nums">{totalDone}</div>
          <div className="text-white/85 text-sm">выполненных дней с привычкой «{habit.name}»</div>
          <div className="mt-3.5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={createStoryCard}
              className="min-h-10 rounded-xl bg-white text-teal-800 font-bold leading-tight px-4 py-2 text-sm active:scale-95 transition"
            >
              Сохранить карточку
            </button>
          </div>
        </div>
      </div>

      <Card className="p-4 min-[390px]:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-ink">Неделя по твоему расписанию</div>
          <Badge tone="amber">Неделя ещё идёт</Badge>
        </div>
        <div className="grid grid-cols-2 gap-3 min-[390px]:gap-4 max-[340px]:grid-cols-1">
          <div className="rounded-2xl bg-teal-50/70 border border-teal-100 p-3">
            <div className="text-xs text-ink/60 mb-1">Эта неделя (наступившие)</div>
            <div className="text-2xl font-black text-teal-800 tabular-nums">{weekData.done}/{weekData.elapsedPlanned}</div>
            <ProgressBar value={weekData.done} max={Math.max(1, weekData.elapsedPlanned)} barClass="bg-teal-600" className="mt-2" />
          </div>
          <div className="rounded-2xl bg-cream-dark/50 border border-ink/10 p-3">
            <div className="text-xs text-ink/60 mb-1">Прошлая неделя</div>
            <div className="text-2xl font-black text-ink/55 tabular-nums">
              {prevWeek.planned ? `${prevWeek.done}/${prevWeek.planned}` : 'нет данных'}
            </div>
            <ProgressBar value={prevWeek.done} max={Math.max(1, prevWeek.planned)} barClass="bg-ink/25" className="mt-2" />
          </div>
        </div>
        <p className="text-xs text-ink/65">
          Текущая неделя ещё не завершена, поэтому эти числа нельзя напрямую сравнивать с полной прошлой неделей.
        </p>
      </Card>

      <Card className="p-4 space-y-3">
        <div className="font-bold text-ink">Честная аналитика за эту неделю</div>
        {interval.n > 0 ? (
          <>
            <div className="grid grid-cols-3 gap-2 text-center max-[340px]:grid-cols-1">
              <div className="rounded-2xl bg-teal-50/70 border border-teal-100 p-2.5">
                <div className="text-lg font-black text-teal-800 tabular-nums">
                  {pct(interval.lower)}–{pct(interval.upper)}
                </div>
                <div className="text-[11px] font-semibold text-ink/70 mt-0.5">достижение (L–H)</div>
              </div>
              <div className="rounded-2xl bg-cream-dark/60 border border-ink/10 p-2.5">
                <div className="text-lg font-black text-ink tabular-nums">{pct(interval.fact)}</div>
                <div className="text-[11px] font-semibold text-ink/70 mt-0.5">факт действия</div>
              </div>
              <div className="rounded-2xl bg-cream-dark/60 border border-ink/10 p-2.5">
                <div className="text-lg font-black text-ink tabular-nums">{pct(interval.completeness)}</div>
                <div className="text-[11px] font-semibold text-ink/70 mt-0.5">полнота отметок</div>
              </div>
            </div>
            <div className="text-xs text-ink/65 leading-relaxed space-y-1">
              <div>
                Планка достигнута в <b className="tabular-nums">{interval.f + interval.m}</b> из <b className="tabular-nums">{interval.n}</b> дней. Разброс границ L–H показывает долю неизвестных отметок U, это не доверительный интервал.
              </div>
              <div>
                Всего за всё время: <b>{totalDone}</b> дней с зачётом, из них полная цель — <b>{totalFull}</b>.
              </div>
            </div>
          </>
        ) : (
          <p className="text-sm text-ink/65">
            Нет закрытых обязательств на этой неделе — процент не рассчитывается. Всего за всё время выполнено: <b>{totalDone}</b>.
          </p>
        )}
      </Card>

      <div className="grid grid-cols-3 gap-2 min-[390px]:gap-3">
        {[
          { icon: icons.gear, v: state.xp, l: 'XP' },
          { icon: icons.chip, v: state.coins, l: 'монет' },
          { icon: icons.battery, v: `${state.energy}/3`, l: 'энергия' },
        ].map(s => (
          <Card key={s.l} className="p-3 flex flex-col items-center">
            <img src={s.icon} alt="" className="w-8 h-8 object-contain" />
            <div className="text-xl font-black mt-1 tabular-nums">{s.v}</div>
            <div className="text-xs text-ink/55">{s.l}</div>
          </Card>
        ))}
      </div>

      <Card className="p-4 space-y-2.5">
        <div className="font-bold text-ink">Наблюдения по записям</div>
        <div className="space-y-2">
          {insights.map(i => (
            <div key={i.ruleId} className="rounded-2xl bg-cream-dark/50 border border-ink/10 p-3 space-y-1">
              <Badge tone="neutral">{KIND_LABELS[i.kind] ?? 'Наблюдение'}</Badge>
              <div className="text-sm font-semibold text-ink">{i.text}</div>
              <div className="text-xs text-teal-800 font-semibold">{i.action}</div>
            </div>
          ))}
          {insights.length === 0 && (
            <div className="text-sm text-ink/65">
              Пока недостаточно сопоставимых данных. Нейтральный факт важнее выдуманного совета.
            </div>
          )}
        </div>
      </Card>

      <Card className="p-4 space-y-2.5">
        <div className="font-bold text-ink">Записи благодарности и вклада</div>
        {reflections.length ? (
          <div className="space-y-2">
            {reflections.map(r => (
              <div key={r.date} className="rounded-2xl bg-cream-dark/50 border border-ink/10 p-3 text-sm space-y-1">
                <div className="text-xs font-bold text-ink/55 tabular-nums">{r.date}</div>
                {r.gratitude && <div><b>Себе:</b> {r.gratitude}</div>}
                {r.contribution && <div><b>Другим:</b> {r.contribution}</div>}
              </div>
            ))}
          </div>
        ) : (
          <div className="text-sm text-ink/65">Здесь появятся добровольные заметки с экрана «Сегодня».</div>
        )}
      </Card>
    </div>
  );
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number) {
  const words = text.split(' ');
  let line = '';
  for (const word of words) {
    const test = `${line}${word} `;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y);
      line = `${word} `;
      y += lineHeight;
    } else {
      line = test;
    }
  }
  ctx.fillText(line, x, y);
}
