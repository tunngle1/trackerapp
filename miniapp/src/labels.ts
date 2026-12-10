import type { CheckStatus } from './types';

export const CHECK_LABELS: Record<CheckStatus, string> = {
  F: 'Цель выполнена',
  M: 'Минимум выполнен',
  P: 'Выполнено частично',
  S: 'Не получилось',
};
export const UNKNOWN_LABEL = 'Нет отметки';

export function checkLabel(check: CheckStatus | undefined | null): string {
  return check ? CHECK_LABELS[check] : UNKNOWN_LABEL;
}

const MONTH_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MONTH_NOM = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];

export function formatDateRu(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTH_GEN[m - 1]} ${y}`;
}

export function formatDateShort(iso: string): string {
  return formatDateRu(iso).replace(/ \d{4}$/, '');
}

export function formatMonthRu(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${MONTH_NOM[m - 1] ?? month} ${y}`;
}

const ZONE_NAMES: Record<string, string> = {
  'Europe/Moscow': 'Москва',
  'Europe/Kaliningrad': 'Калининград',
  'Europe/Samara': 'Самара',
  'Asia/Yekaterinburg': 'Екатеринбург',
  'Asia/Novosibirsk': 'Новосибирск',
  'Asia/Vladivostok': 'Владивосток',
};

export function testToolsEnabled(): boolean {
  if (import.meta.env.DEV) return true;
  try {
    if (new URLSearchParams(window.location.search).has('dev')) localStorage.setItem('mewego-dev-tools', '1');
    return localStorage.getItem('mewego-dev-tools') === '1';
  } catch {
    return false;
  }
}

export const ZONE_PRESETS = Object.keys(ZONE_NAMES);

/** Пояс устройства, если он есть в списке пресетов — иначе null. */
export function detectedZone(): string | null {
  try {
    const z = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return z && ZONE_NAMES[z] ? z : null;
  } catch {
    return null;
  }
}

export function timezoneLabel(zone: string): string {
  const name = ZONE_NAMES[zone] ?? zone;
  try {
    const part = new Intl.DateTimeFormat('en', { timeZone: zone, timeZoneName: 'shortOffset' })
      .formatToParts().find(p => p.type === 'timeZoneName')?.value ?? 'GMT';
    const off = part === 'GMT' ? '+0' : part.replace('GMT', '');
    return `${name} (UTC${off})`;
  } catch {
    return name;
  }
}
