import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Toaster, toast } from 'sonner';
import { CalendarDays, CheckCircle2, SlidersHorizontal, Sparkles, Wallet, type LucideIcon } from 'lucide-react';
import { StoreProvider, useStore } from './store';
import { useTelegram } from './telegram';
import Onboarding from './screens/Onboarding';
import Home from './screens/Home';
import Path from './screens/Path';
import CalendarScreen from './screens/Calendar';
import Pet from './screens/Pet';
import Progress from './screens/Progress';
import Profile from './screens/Profile';
import ErrorBoundary from './components/ErrorBoundary';
import { SegmentedControl } from './components/ui';
import { testToolsEnabled } from './labels';

const GoalsSection = lazy(() => import('./screens/GoalsSection'));
const LifeSection = lazy(() => import('./screens/LifeSection'));
const Finance = lazy(() => import('./screens/Finance'));

type Tab = 'home' | 'path' | 'finance' | 'hero' | 'profile';
type PathSubTab = 'calendar' | 'summary' | 'goals' | 'life';
type HeroSubTab = 'room' | 'stages';

const TABS: { id: Tab; label: string; Icon: LucideIcon }[] = [
  { id: 'home', label: 'Сегодня', Icon: CheckCircle2 },
  { id: 'path', label: 'Мой путь', Icon: CalendarDays },
  { id: 'finance', label: 'Деньги', Icon: Wallet },
  { id: 'hero', label: 'Герой', Icon: Sparkles },
  { id: 'profile', label: 'Ещё', Icon: SlidersHorizontal },
];

const PATH_TABS: { id: PathSubTab; label: string }[] = [
  { id: 'calendar', label: 'Календарь' },
  { id: 'summary', label: 'Итоги' },
  { id: 'goals', label: 'Цели' },
  { id: 'life', label: 'События' },
];

const HERO_TABS: { id: HeroSubTab; label: string }[] = [
  { id: 'room', label: 'Комната' },
  { id: 'stages', label: 'Стадии и мир' },
];

function Shell() {
  const { state, cloud } = useStore();
  const { haptic } = useTelegram();
  const [tab, setTab] = useState<Tab>('home');
  const mountedRef = useRef(false);
  const lastMsgRef = useRef(state.lastResultMessage);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      lastMsgRef.current = state.lastResultMessage;
      return;
    }
    if (state.lastResultMessage && state.lastResultMessage !== lastMsgRef.current) {
      toast.success(state.lastResultMessage, { id: 'mewego-result', duration: 2800 });
    }
    lastMsgRef.current = state.lastResultMessage;
  }, [state.lastResultMessage]);

  if (!state.onboarded) {
    return (
      <div className="app-shell" data-motion={state.settings.animations ? 'on' : 'off'}>
        <Onboarding onDone={() => setTab('home')} />
      </div>
    );
  }

  return (
    <div className="app-shell" data-motion={state.settings.animations ? 'on' : 'off'}>
      {testToolsEnabled() && (
        <div
          role="status"
          className="bg-cream-dark/60 border-b border-ink/5 text-ink/55 text-[11px] leading-snug text-center py-1 px-3 font-medium"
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
      )}
      <div className="scroll-area">
        {tab === 'home' && <Home />}
        {tab === 'path' && <MyPath />}
        {tab === 'finance' && (
          <Suspense fallback={<p role="status" className="p-5 text-sm text-ink/60">Открываем финансы…</p>}>
            <Finance />
          </Suspense>
        )}
        {tab === 'hero' && <Hero />}
        {tab === 'profile' && <Profile />}
      </div>
      <nav aria-label="Основная навигация" className="bottom-nav">
        <div className="grid grid-cols-5 max-w-[480px] mx-auto px-1.5 pt-1.5 gap-1">
          {TABS.map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  haptic('light');
                  setTab(id);
                }}
                className={`min-h-[60px] flex flex-col items-center justify-center rounded-2xl py-2 px-0.5 gap-1 transition active:scale-95 ${
                  active ? 'bg-teal-700/12 text-teal-800' : 'text-ink/50 hover:text-ink/85'
                }`}
              >
                <Icon className="w-6 h-6 shrink-0" strokeWidth={active ? 2.3 : 1.85} />
                <span className={`text-[10px] min-[375px]:text-[11px] leading-none whitespace-nowrap ${active ? 'font-extrabold' : 'font-semibold'}`}>
                  {label}
                </span>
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
                    : 'bg-white border-ink/15 text-ink/75'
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
  const [sub, setSub] = useState<HeroSubTab>('room');
  return (
    <div className="pt-4 pb-6">
      <div className="px-4">
        <SegmentedControl
          ariaLabel="Раздел героя"
          options={HERO_TABS}
          value={sub}
          onChange={setSub}
        />
      </div>
      {sub === 'room' ? <Pet /> : <Path />}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <Toaster
        position="top-center"
        richColors
        mobileOffset={14}
        toastOptions={{
          style: { borderRadius: '16px', fontFamily: 'inherit' },
        }}
      />
      <StoreProvider>
        <Shell />
      </StoreProvider>
    </ErrorBoundary>
  );
}
