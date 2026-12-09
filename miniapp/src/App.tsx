import { lazy, Suspense, useState } from 'react';
import { StoreProvider, useStore } from './store';
import Onboarding from './screens/Onboarding';
import Home from './screens/Home';
import Path from './screens/Path';
import CalendarScreen from './screens/Calendar';
import Pet from './screens/Pet';
import Progress from './screens/Progress';
import Profile from './screens/Profile';
import { icons } from './data/assets';
import ErrorBoundary from './components/ErrorBoundary';
import { SegmentedControl } from './components/ui';

const GoalsSection = lazy(() => import('./screens/GoalsSection'));
const LifeSection = lazy(() => import('./screens/LifeSection'));

type Tab = 'home' | 'path' | 'hero' | 'profile';
type PathSubTab = 'calendar' | 'summary' | 'goals' | 'life';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'home', label: 'Сегодня', icon: icons.bolt },
  { id: 'path', label: 'Мой путь', icon: icons.crystal },
  { id: 'hero', label: 'Герой', icon: icons.gear },
  { id: 'profile', label: 'Ещё', icon: icons.chip },
];

const PATH_TABS: { id: PathSubTab; label: string }[] = [
  { id: 'calendar', label: 'Календарь' },
  { id: 'summary', label: 'Итоги' },
  { id: 'goals', label: 'Цели' },
  { id: 'life', label: 'События' },
];

function Shell() {
  const { state, cloud } = useStore();
  const [tab, setTab] = useState<Tab>('home');

  if (!state.onboarded) {
    return (
      <div className="app-shell" data-motion={state.settings.animations ? 'on' : 'off'}>
        <Onboarding onDone={() => setTab('home')} />
      </div>
    );
  }

  return (
    <div className="app-shell" data-motion={state.settings.animations ? 'on' : 'off'}>
      <div
        role="status"
        className="bg-amber-50/95 border-b border-amber-200/70 text-amber-950 text-[11px] leading-snug text-center py-1.5 px-3 font-semibold"
      >
        Тестовая версия ·{' '}
        {cloud.phase === 'local'
          ? 'данные на устройстве'
          : cloud.phase === 'connected' && cloud.pending === 0
            ? 'сохранено на сервере'
            : cloud.pending
              ? `на устройстве, в очереди: ${cloud.pending}`
              : cloud.message}
      </div>
      <div className="scroll-area">
        {tab === 'home' && <Home />}
        {tab === 'path' && <MyPath />}
        {tab === 'hero' && <Hero />}
        {tab === 'profile' && <Profile />}
      </div>
      <nav aria-label="Основная навигация" className="bottom-nav pb-[max(env(safe-area-inset-bottom),4px)]">
        <div className="grid grid-cols-4 max-w-[480px] mx-auto px-1.5 pt-1">
          {TABS.map(t => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setTab(t.id)}
                className={`flex flex-col items-center justify-center rounded-2xl py-1.5 gap-0.5 transition ${
                  active ? 'bg-teal-700/10 text-teal-800' : 'text-ink/50 hover:text-ink/80'
                }`}
              >
                <img src={t.icon} alt="" className={`w-6 h-6 object-contain transition ${active ? 'scale-105' : 'opacity-60'}`} />
                <span className={`text-[11px] leading-tight ${active ? 'font-bold' : 'font-semibold'}`}>{t.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

function MyPath() {
  const { state, dispatch, habit } = useStore();
  const [sub, setSub] = useState<PathSubTab>('calendar');

  return (
    <div className="pt-4 pb-6">
      <div className="px-4 space-y-3">
        {state.habits.length > 1 && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Выбор привычки">
            {state.habits.map(h => (
              <button
                key={h.id}
                type="button"
                onClick={() => dispatch({ type: 'SELECT_HABIT', habitId: h.id })}
                className={`min-h-10 rounded-full px-3.5 py-1.5 text-sm font-bold border transition ${
                  h.id === habit?.id
                    ? 'bg-teal-700 text-white border-teal-700 shadow-sm'
                    : 'bg-white/85 border-ink/15 text-ink/75 hover:bg-white'
                } ${h.archived ? 'opacity-65' : ''}`}
              >
                {h.name}
                {h.archived ? ' · архив' : ''}
              </button>
            ))}
          </div>
        )}
        <SegmentedControl
          ariaLabel="Раздел пути"
          options={PATH_TABS}
          value={sub}
          onChange={setSub}
        />
      </div>

      {sub === 'calendar' && <CalendarScreen hideHabitSelector />}
      {sub === 'summary' && <Progress />}
      {sub === 'goals' && (
        <Suspense fallback={<p role="status" className="p-5 text-sm text-ink/60">Загружаем цели и желания…</p>}>
          <GoalsSection />
        </Suspense>
      )}
      {sub === 'life' && (
        <Suspense fallback={<p role="status" className="p-5 text-sm text-ink/60">Загружаем события и инструкцию…</p>}>
          <LifeSection />
        </Suspense>
      )}
    </div>
  );
}

function Hero() {
  return (
    <>
      <Path />
      <Pet />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StoreProvider>
        <Shell />
      </StoreProvider>
    </ErrorBoundary>
  );
}
