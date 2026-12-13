import { useEffect } from 'react';

declare global {
  interface Window {
    Telegram?: {
      WebApp: {
        initData: string;
        initDataUnsafe: { user?: { id: number; first_name?: string; username?: string } };
        colorScheme: 'light' | 'dark';
        themeParams: Record<string, string>;
        ready: () => void;
        expand: () => void;
        close: () => void;
        disableVerticalSwipes?: () => void;
        setHeaderColor?: (color: string) => void;
        setBackgroundColor?: (color: string) => void;
        addToHomeScreen?: () => void;
        checkHomeScreenStatus?: (callback: (status: string) => void) => void;
        openTelegramLink?: (url: string) => void;
        openInvoice?: (url: string, callback?: (status: string) => void) => void;
        HapticFeedback?: { impactOccurred: (s: 'light' | 'medium' | 'heavy') => void };
      };
    };
  }
}

export function useTelegram() {
  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    tg?.ready();
    tg?.expand();
    tg?.disableVerticalSwipes?.();
    tg?.setHeaderColor?.('#fbf5e5');
    tg?.setBackgroundColor?.('#fbf5e5');
  }, []);

  const wa = window.Telegram?.WebApp;
  const inTelegram = Boolean(wa?.initData);
  const user = wa?.initDataUnsafe?.user;

  const openInvoice = (url: string, onStatus?: (status: string) => void) => {
    if (wa?.openInvoice) wa.openInvoice(url, onStatus);
    else if (wa?.openTelegramLink) wa.openTelegramLink(url);
    else window.open(url, '_blank', 'noopener');
  };

  const openTgLink = (url: string) => {
    if (wa?.openTelegramLink) wa.openTelegramLink(url);
    else window.open(url, '_blank', 'noopener');
  };

  return {
    inTelegram,
    user,
    canOpenInvoice: Boolean(wa?.openInvoice),
    openTgLink,
    openInvoice,
    haptic: (style: 'light' | 'medium' | 'heavy' = 'light') =>
      wa?.HapticFeedback?.impactOccurred(style),
  };
}
