import type { Circle } from './types';

const PREFIX = 'MWC1-';

function b64urlEncode(text: string): string {
  return btoa(unescape(encodeURIComponent(text))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(b64: string): string {
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  return decodeURIComponent(escape(atob(b64.replace(/-/g, '+').replace(/_/g, '/') + pad)));
}

function checksum(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36).padStart(7, '0').slice(-4).toUpperCase();
}

/** Код приглашения несёт снимок круга — без сервера синхронизация происходит пересылкой кода. */
export function inviteCodeFor(circle: Circle): string {
  const payload = {
    v: 1,
    id: circle.id,
    n: circle.name,
    g: circle.goalTitle,
    t: circle.targetAmount,
    u: circle.unit,
    m: circle.members,
  };
  const b64 = b64urlEncode(JSON.stringify(payload));
  return `${PREFIX}${b64}-${checksum(b64)}`;
}

export function parseInviteCode(code: string): { circle: Circle } | { error: string } {
  const raw = code.trim();
  if (!raw.toUpperCase().startsWith(PREFIX)) return { error: 'Код должен начинаться с MWC1-.' };
  const body = raw.slice(PREFIX.length);
  const sep = body.lastIndexOf('-');
  if (sep < 8) return { error: 'Код повреждён — проверь, что он скопирован целиком.' };
  const b64 = body.slice(0, sep);
  const sum = body.slice(sep + 1);
  if (checksum(b64) !== sum.toUpperCase()) return { error: 'Код не проходит проверку — возможно, он скопирован не полностью.' };
  try {
    const p = JSON.parse(b64urlDecode(b64));
    if (p.v !== 1 || typeof p.id !== 'string' || typeof p.n !== 'string' || typeof p.g !== 'string'
      || !Number.isFinite(p.t) || p.t <= 0 || typeof p.u !== 'string' || !Array.isArray(p.m)) {
      return { error: 'Код распознан, но данные круга неполные.' };
    }
    const circle: Circle = {
      id: p.id,
      name: String(p.n).slice(0, 80),
      goalTitle: String(p.g).slice(0, 200),
      targetAmount: p.t,
      unit: String(p.u).slice(0, 10) || '₽',
      members: p.m.filter((x: unknown) => typeof x === 'string').slice(0, 10),
      contributions: [],
      joined: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    return { circle };
  } catch {
    return { error: 'Не удалось прочитать код — проверь, что он скопирован целиком.' };
  }
}
