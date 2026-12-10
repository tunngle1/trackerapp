import { useEffect, useState } from 'react';
import { Card, GhostButton, PrimaryButton } from './ui';

const DISMISS_KEY = 'mewego-home-screen-dismissed';

type HomeStatus = 'checking' | 'missed' | 'unknown' | 'added' | 'unavailable';

function useHomeScreenStatus(): { status: HomeStatus; add: () => void } {
  const [status, setStatus] = useState<HomeStatus>('checking');
  const wa = window.Telegram?.WebApp;

  useEffect(() => {
    if (!wa?.initData || typeof wa.checkHomeScreenStatus !== 'function' || typeof wa.addToHomeScreen !== 'function') {
      setStatus('unavailable');
      return;
    }
    try {
      wa.checkHomeScreenStatus!(s => {
        setStatus(s === 'added' ? 'added' : s === 'unsupported' ? 'unavailable' : s === 'missed' ? 'missed' : 'unknown');
      });
    } catch {
      setStatus('unavailable');
    }
  }, []);

  const add = () => {
    try {
      wa?.addToHomeScreen?.();
      setStatus('added');
    } catch {
      setStatus('unavailable');
    }
  };

  return { status, add };
}

export function HomeScreenPrompt() {
  const { status, add } = useHomeScreenStatus();
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; }
  });

  if (dismissed || (status !== 'missed' && status !== 'unknown')) return null;

  const dismiss = () => {
    setDismissed(true);
    try { localStorage.setItem(DISMISS_KEY, '1'); } catch { /* ignore */ }
  };

  return (
    <Card className="p-4 space-y-3">
      <div className="font-bold text-ink">Твой трекер всегда под рукой</div>
      <p className="text-sm text-ink/70">
        Добавь WeMeGo Treker на главный экран телефона, чтобы открывать приложение одним нажатием.
      </p>
      <div className="grid grid-cols-2 gap-2.5">
        <GhostButton onClick={dismiss}>Позже</GhostButton>
        <PrimaryButton onClick={add}>Добавить на главный экран</PrimaryButton>
      </div>
    </Card>
  );
}

export function AddToHomeScreenButton() {
  const { status, add } = useHomeScreenStatus();
  if (status !== 'missed' && status !== 'unknown') return null;
  return <GhostButton className="w-full" onClick={add}>Добавить приложение на главный экран</GhostButton>;
}
