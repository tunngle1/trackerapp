import { useState } from 'react';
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

type Tab = 'home' | 'path' | 'hero' | 'profile';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'home', label: 'Сегодня', icon: icons.bolt },
  { id: 'path', label: 'Мой путь', icon: icons.crystal },
  { id: 'hero', label: 'Герой', icon: icons.gear },
  { id: 'profile', label: 'Ещё', icon: icons.chip },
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
      <div role="status" className="bg-amber-100 text-amber-900 text-xs text-center py-1.5 px-3 font-semibold">
        Тестовая версия · {cloud.phase === 'local' ? 'данные на устройстве' : cloud.phase === 'connected' && cloud.pending === 0 ? 'сохранено на сервере' : cloud.pending ? `на устройстве, в очереди: ${cloud.pending}` : cloud.message}
      </div>
      <div className="scroll-area">
        {tab === 'home' && <Home />}
        {tab === 'path' && <MyPath />}
        {tab === 'hero' && <Hero />}
        {tab === 'profile' && <Profile />}
      </div>
      <nav className="bottom-nav pb-[max(env(safe-area-inset-bottom),0px)]">
        <div className="grid grid-cols-4 max-w-[480px] mx-auto">
          {TABS.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex flex-col items-center py-2.5 gap-0.5 transition ${tab === t.id ? 'text-teal-700' : 'text-ink/40'}`}
            >
              <img src={t.icon} alt="" className={`w-7 h-7 object-contain ${tab === t.id ? '' : 'opacity-60'}`} />
              <span className="text-[11px] font-semibold">{t.label}</span>
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}

function MyPath() {
  return (
    <>
      <CalendarScreen />
      <Progress />
    </>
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
