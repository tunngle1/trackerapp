import { useMemo, useState } from 'react';
import { currentWeekBounds, isScheduled, planStats, todayStr } from '../store';
import { useStore } from '../store';
import { Card, GhostButton } from '../components/ui';
import { planAt, validLocalDate } from '../schedule';
import { icons } from '../data/assets';

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

function daysInMonth(y: number, m: number) {
  return new Date(y, m + 1, 0).getDate();
}

function prevWeek(from: string) {
  const d = new Date(from);
  d.setDate(d.getDate() - 7);
  const to = new Date(d);
  to.setDate(d.getDate() + 6);
  return { from: todayStr(d), to: todayStr(to) };
}

export default function CalendarScreen() {
  const { state, dispatch, habit } = useStore();
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  if (!habit) return null;
  const habitEntries = state.entries[habit.id] ?? {};
  const habitRevisions = state.entryRevisions[habit.id] ?? {};
  const habitTransfers = (date: string) => state.transfers[`${habit.id}:${date}`];
  const habitHasTarget = (date: string) => Object.entries(state.transfers).some(([k, to]) => to === date && k.startsWith(`${habit.id}:`));
  const now = new Date();
  const today = todayStr(now);
  const [offset, setOffset] = useState(0);
  const view = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const y = view.getFullYear();
  const m = view.getMonth();

  const days = useMemo(() => {
    const total = daysInMonth(y, m);
    const firstDow = (new Date(y, m, 1).getDay() + 6) % 7;
    const cells: (string | null)[] = Array(firstDow).fill(null);
    for (let d = 1; d <= total; d++) cells.push(`${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    return cells;
  }, [y, m]);

  const monthName = view.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
  const monthFrom = `${y}-${String(m + 1).padStart(2, '0')}-01`;
  const monthTo = `${y}-${String(m + 1).padStart(2, '0')}-${String(daysInMonth(y, m)).padStart(2, '0')}`;
  const monthStats = planStats(habit, habitEntries, monthFrom, monthTo, state.pausedUntil, state.transfers);
  const week = currentWeekBounds();
  const weekStats = planStats(habit, habitEntries, week.from, week.to, state.pausedUntil, state.transfers);
  const last = prevWeek(week.from);
  const lastStats = planStats(habit, habitEntries, last.from, last.to, state.pausedUntil, state.transfers);
  const selectedPlan = selectedDate ? planAt(habit, selectedDate) : null;

  const dayClass = (date: string) => {
    const e = habitEntries[date];
    const scheduled = isScheduled(habit, date, state.pausedUntil, state.transfers);
    const future = date >= today;
    const paused = habit.pauseRanges?.some(p => p.from <= date && date <= p.to);
    const transferred = Boolean(habitTransfers(date));
    const transferredTo = habitHasTarget(date);
    if (e?.check === 'F') return 'bg-orange-500 text-white';
    if (e?.check === 'M') return 'bg-teal-600 text-white';
    if (e?.check === 'P') return 'bg-amber-100 text-amber-700';
    if (e?.check === 'S') return 'bg-stone-200 text-stone-700';
    if (transferred || transferredTo) return 'bg-violet-100 text-violet-700';
    if (paused) return 'bg-sky-100 text-sky-700';
    if (!scheduled) return 'bg-ink/5 text-ink/30';
    if (future) return 'bg-white/80 text-ink/60 border border-ink/10';
    return 'bg-white/80 text-ink/70 border border-dashed border-ink/30';
  };

  return (
    <div className="px-5 pt-8 pb-2">
      {state.habits.length > 1 && <div className="flex flex-wrap gap-2 mb-4">
        {state.habits.map(h => <button key={h.id} onClick={() => dispatch({ type: 'SELECT_HABIT', habitId: h.id })} className={`min-h-10 rounded-full px-4 py-2 text-sm font-bold border ${h.id === habit.id ? 'bg-teal-700 text-white border-teal-700' : 'bg-white/80 border-ink/10 text-ink/70'} ${h.archived ? 'opacity-60' : ''}`}>{h.name}{h.archived ? ' · архив' : ''}</button>)}
      </div>}
      <div className="flex items-center justify-between mb-4">
        <button aria-label="Предыдущий месяц привычки" onClick={() => setOffset(o => o - 1)} className="w-10 h-10 rounded-full bg-white/80 border border-ink/10 font-black">‹</button>
        <div className="font-black text-lg capitalize">{monthName}</div>
        <button aria-label="Следующий месяц привычки" onClick={() => setOffset(o => o + 1)} className="w-10 h-10 rounded-full bg-white/80 border border-ink/10 font-black">›</button>
      </div>

      <Card className="p-4">
        <div className="grid grid-cols-7 gap-1 text-center text-xs font-bold text-ink/40 mb-2">
          {WEEKDAYS.map(d => <div key={d}>{d}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {days.map((date, i) => {
            if (!date) return <div key={i} />;
            return (
              <button key={date} aria-label={`${date}: ${habitEntries[date]?.check ?? (date >= today ? 'план или отдых' : isScheduled(habit, date, state.pausedUntil, state.transfers) ? 'U нет отметки' : 'нет обязательства')}`} aria-pressed={selectedDate === date} onClick={() => { setSelectedDate(date); setResult(String(habitEntries[date]?.value ?? '')); setError(''); }} className={`min-h-11 rounded-xl flex flex-col items-center justify-center text-sm relative ${dayClass(date)} ${date === today ? 'ring-2 ring-teal-900' : ''}`}>
                <span className="font-bold">{parseInt(date.slice(-2))}</span><span className="text-[10px]">{habitEntries[date]?.check ?? (habitTransfers(date) ? '→' : '')}</span>
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-2 gap-2 mt-4 text-[11px] text-ink/60">
          <Legend color="bg-teal-600" text="M минимум" />
          <Legend color="bg-orange-500" text="F полная" />
          <Legend color="bg-amber-100" text="P факт ниже" />
          <Legend color="bg-stone-200" text="S не было" />
          <Legend color="bg-violet-100" text="перенос" />
          <Legend color="bg-ink/5" text="отдых" />
          <Legend color="bg-white border border-dashed border-ink/30" text="U нет отметки" />
          <Legend color="bg-sky-100" text="пауза" />
        </div>
      </Card>

      {selectedDate && <Card className="p-4 mt-4 space-y-3">
        <h2 className="font-bold">{selectedDate}</h2>
        <p className="text-sm text-ink/70">План v{selectedPlan!.version}: минимум {selectedPlan!.noQuantity ? selectedPlan!.minimumText || 'минимальная версия' : selectedPlan!.targetMin}, обычный объём {selectedPlan!.noQuantity ? selectedPlan!.goalText || 'обычная версия' : `${selectedPlan!.targetGoal} ${selectedPlan!.unit}`}.</p>
        <p className="text-sm">{habitEntries[selectedDate] ? `Сохранено: ${habitEntries[selectedDate].check} · ${habitEntries[selectedDate].value} ${planAt(habit, selectedDate).unit}` : habitTransfers(selectedDate) ? `Перенесено на ${habitTransfers(selectedDate)}` : !isScheduled(habit, selectedDate, state.pausedUntil, state.transfers) ? 'Нет обязательства: отдых или пауза.' : selectedDate >= today ? 'День ещё не закрыт, отсутствие отметки не является U.' : 'U: результат неизвестен, это не ноль.'}</p>
        {habitEntries[selectedDate]?.note && <p className="text-sm break-words">{habitEntries[selectedDate].note}</p>}
        {selectedDate <= today && (habitEntries[selectedDate] || isScheduled(habit, selectedDate, state.pausedUntil, state.transfers)) && <>
          {planAt(habit, selectedDate).noQuantity ? <div className="flex flex-wrap gap-2"><GhostButton onClick={() => dispatch({ type: 'LOG_CHECK', habitId: habit.id, date: selectedDate, check: 'M' })}>M минимум</GhostButton><GhostButton onClick={() => dispatch({ type: 'LOG_CHECK', habitId: habit.id, date: selectedDate, check: 'F' })}>F обычный объём</GhostButton></div> : <form className="space-y-2" onSubmit={e => { e.preventDefault(); const value = Number(result.trim().replace(',', '.')); if (!result.trim() || !Number.isFinite(value) || value < 0) return setError('Укажи неотрицательное число.'); dispatch({ type: 'LOG_ENTRY', habitId: habit.id, date: selectedDate, value, note: habitEntries[selectedDate]?.note }); setError(''); }}><label className="block text-sm font-semibold">Фактический объём<input className="mt-1 w-full min-h-11 rounded-xl border border-ink/20 bg-white p-3" inputMode="decimal" value={result} onChange={e => setResult(e.target.value)} /></label><button className="min-h-11 rounded-xl bg-teal-700 text-white px-4 py-2 font-semibold" type="submit">Сохранить исправление</button></form>}
          <div className="flex flex-wrap gap-2"><GhostButton onClick={() => dispatch({ type: 'LOG_CHECK', habitId: habit.id, date: selectedDate, check: 'S' })}>S действия не было</GhostButton>{habitEntries[selectedDate] && <GhostButton onClick={() => { if (confirm('Убрать актуальную отметку? Предыдущая версия останется в истории исправлений.')) dispatch({ type: 'CLEAR_ENTRY', habitId: habit.id, date: selectedDate }); }}>Убрать отметку</GhostButton>}</div>
        </>}
        {!habitEntries[selectedDate] && isScheduled(habit, selectedDate, state.pausedUntil, state.transfers) && <GhostButton onClick={() => { const target = prompt('На какую дату перенести это обязательство? Формат ГГГГ-ММ-ДД'); if (!target) return; const to = target.trim(); if (!validLocalDate(to) || to <= selectedDate || to < today || habitEntries[to]) return alert('Выбери более позднюю дату без отметки.'); dispatch({ type: 'TRANSFER', habitId: habit.id, from: selectedDate, to }); }}>Перенести обязательство</GhostButton>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <details><summary className="min-h-11 py-3 cursor-pointer text-sm">История исправлений</summary>{(habitRevisions[selectedDate] ?? []).map((entry, i) => <p className="text-sm" key={i}>{entry.check} · {entry.value} · план v{entry.planVersion} · записано {entry.recordedAt}</p>)}</details>
      </Card>}

      <Card className="p-4 mt-4">
        <div className="font-bold">Текущая неделя</div>
        <div className="text-sm text-ink/60 mt-1">
          Запланировано до конца недели — {weekStats.planned}. Уже наступило — {weekStats.elapsedPlanned}. Выполнено — {weekStats.done}.
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <Metric value={weekStats.done} label="M/F зачёт" />
          <Metric value={weekStats.attempts + weekStats.skipped + weekStats.unknown} label="P/S/U" />
          <Metric value={weekStats.elapsedPlanned ? `${Math.round((weekStats.done / weekStats.elapsedPlanned) * 100)}%` : '—'} label="ритм" />
        </div>
      </Card>

      <Card className="p-4 mt-4 flex items-center gap-4">
        <img src={icons.cone} alt="" className="w-14 h-14 object-contain" />
        <div className="flex-1">
          <div className="font-bold">{habit.name}</div>
          <div className="text-sm text-ink/60">
            За месяц: {monthStats.done} из {monthStats.planned} запланированных дней.
            {lastStats.planned ? ` Прошлая неделя: ${lastStats.done}/${lastStats.planned}.` : ' За прошлую неделю пока нет данных.'}
          </div>
        </div>
      </Card>
    </div>
  );
}

function Legend({ color, text }: { color: string; text: string }) {
  return <span className="flex items-center gap-1.5"><span className={`w-3 h-3 rounded-full ${color}`} /> {text}</span>;
}

function Metric({ value, label }: { value: string | number; label: string }) {
  return <div className="rounded-2xl bg-white/70 border border-ink/10 p-3"><div className="text-xl font-black">{value}</div><div className="text-xs text-ink/50">{label}</div></div>;
}
