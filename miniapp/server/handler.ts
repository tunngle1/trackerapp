import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { configuredDatabase, SCHEMA_VERSION, type Database } from './database';
import { Repository, tokenHash, equalSecret, checksum } from './repository';
import { ApiError, applyAction, importState, record, text, uuid } from './domain';

export type ApiRequest = IncomingMessage & { body?: unknown };
const secure = () => process.env.VERCEL === '1' || process.env.NODE_ENV === 'production';
const cookieName = () => secure() ? '__Host-mewego_session' : 'mewego_session';
function sessionCookie(token: string, maxAge = 30 * 86400) {
  return `${cookieName()}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure() ? '; Secure' : ''}`;
}
function tokenFrom(req: IncomingMessage) {
  return req.headers.cookie?.split(';').map(p => p.trim()).find(p => p.startsWith(`${cookieName()}=`))?.slice(cookieName().length + 1);
}
function assertOrigin(req: IncomingMessage) {
  const origin = req.headers.origin;
  const expected = process.env.APP_ORIGIN || `${secure() ? 'https' : 'http'}://${req.headers.host}`;
  if (!origin || origin !== expected || req.headers['sec-fetch-site'] === 'cross-site') throw new ApiError(403, 'ORIGIN_REJECTED', 'Запрос должен поступать из приложения.');
}
async function readJson(req: ApiRequest): Promise<Record<string, unknown>> {
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) throw new ApiError(415, 'JSON_REQUIRED', 'Нужен JSON-запрос.');
  const limit = 2 * 1024 * 1024;
  if (Number(req.headers['content-length']) > limit) throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'История слишком большая для одного запроса.');
  let value = req.body;
  if (value === undefined) {
    let size = 0;
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buffer.length;
      if (size > limit) throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'История слишком большая для одного запроса.');
      chunks.push(buffer);
    }
    value = Buffer.concat(chunks).toString('utf8');
  }
  try {
    const serialized = typeof value === 'string' ? value : JSON.stringify(value);
    if (Buffer.byteLength(serialized) > limit) throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'История слишком большая для одного запроса.');
    return record(JSON.parse(serialized, (key, v) => {
      if (['__proto__', 'prototype', 'constructor'].includes(key)) throw new Error('INVALID_KEY');
      return v;
    }));
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, 'INVALID_JSON', 'Не удалось прочитать запрос.');
  }
}
function version(value: unknown) {
  if (!Number.isSafeInteger(value) || Number(value) < 0) throw new ApiError(422, 'INVALID_REVISION', 'Нужна версия серверной истории.');
  return Number(value);
}
function onlyKeys(body: Record<string, unknown>, keys: string[]) {
  if (Object.keys(body).some(k => !keys.includes(k))) throw new ApiError(422, 'UNKNOWN_FIELD', 'Запрос содержит неизвестные поля.');
}
export function createHandler(database: () => Promise<Database> = configuredDatabase) {
  return async function handler(req: ApiRequest, res: ServerResponse) {
    const requestId = randomUUID();
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Request-Id', requestId);
    const send = (status: number, body: unknown) => {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(body));
    };
    try {
      const path = new URL(req.url ?? '/', 'http://internal').pathname.replace(/\/$/, '');
      const method = req.method ?? 'GET';
      if (method !== 'GET' && method !== 'HEAD' && path !== '/api/telegram-webhook' && path !== '/api/yookassa-webhook') assertOrigin(req);
      if (method === 'GET' && path === '/api/health') {
        try {
          const db = await database();
          await db.query('SELECT 1 AS ok');
          return send(200, { available: true, mode: 'test', auth: 'private-test-session', schemaVersion: SCHEMA_VERSION });
        } catch { return send(503, { available: false, code: 'DATABASE_UNAVAILABLE', message: 'Серверная БД пока не настроена или недоступна.', requestId }); }
      }
      const db = await database();
      const repo = new Repository(db);
      const token = tokenFrom(req);
      const ip = process.env.VERCEL === '1' ? String(req.headers['x-real-ip'] ?? 'unknown') : req.socket.remoteAddress ?? 'local';
      const body = method === 'POST' || method === 'DELETE' ? await readJson(req) : {};
      if (method === 'POST' && path === '/api/telegram-session') {
        await repo.limit(`tgsession:${tokenHash(ip)}`, 60, 3600);
        onlyKeys(body, ['telegramUserId']);
        const tgId = Number(body.telegramUserId);
        if (!Number.isSafeInteger(tgId) || tgId <= 0) throw new ApiError(422, 'INVALID_TELEGRAM_USER', 'Identificador de usuario de Telegram inválido.');
        const login = await repo.telegramLogin(tgId);
        res.setHeader('Set-Cookie', sessionCookie(login.sessionToken));
        return send(200, { accountId: login.accountId });
      }
      if (method === 'POST' && (path === '/api/session' || path === '/api/recovery')) {
        await repo.limit(`session:${tokenHash(ip)}`, 30, 3600);
        if (process.env.APP_ENV === 'production') throw new ApiError(503, 'TEST_MODE_DISABLED', 'Создание тестовых аккаунтов выключено.');
        const configuredCode = process.env.TEST_ACCESS_CODE;
        if (configuredCode && !equalSecret(String(body.accessCode ?? ''), configuredCode)) throw new ApiError(401, 'TEST_CODE_REQUIRED', 'Введи код доступа к тестовому окружению.');
        if (body.syntheticDataOnly !== true) throw new ApiError(422, 'SYNTHETIC_DATA_REQUIRED', 'Эта база предназначена только для вымышленных тестовых данных.');
        if (path === '/api/recovery') {
          onlyKeys(body, ['accessCode', 'syntheticDataOnly', 'recoveryCode']);
          const recoveryCode = text(body.recoveryCode, 100, false);
          const recovered = await repo.recover(recoveryCode);
          res.setHeader('Set-Cookie', sessionCookie(recovered.sessionToken));
          const { sessionToken: _, ...result } = recovered;
          return send(200, result);
        }
        onlyKeys(body, ['accessCode', 'syntheticDataOnly']);
        if (token) {
          try { return send(200, await repo.load(await repo.authenticate(token))); } catch (error) { if (!(error instanceof ApiError) || error.status !== 401) throw error; }
        }
        const created = await repo.createTestAccount();
        res.setHeader('Set-Cookie', sessionCookie(created.sessionToken));
        const { sessionToken: _, ...result } = created;
        return send(201, result);
      }
      if (method === 'GET' && path === '/api/pay-status') {
        const id = uuid(new URL(req.url ?? '/', 'http://internal').searchParams.get('id'));
        const status = await repo.activationStatus(id);
        // Webhook — только ускорение: опрос сам перепроверяет платёж по API провайдера.
        if (status.status === 'pending' && status.paymentId) {
          try {
            const { verifySitePayment } = await import('./payments');
            await verifySitePayment(repo, status.paymentId);
            const fresh = await repo.activationStatus(id);
            return send(200, { status: fresh.status, code: fresh.code, days: fresh.days });
          } catch (error) { if (!(error instanceof ApiError && error.status === 503)) throw error; }
        }
        return send(200, { status: status.status, code: status.code, days: status.days });
      }
      if (method === 'POST' && path === '/api/pay-create') {
        await repo.limit(`paycreate:${tokenHash(ip)}`, 20, 3600);
        let buyerId: string | null = null;
        try { buyerId = await repo.authenticate(token); } catch { /* анонимная покупка: выдаём код на экране */ }
        const { createSitePayment } = await import('./payments');
        const origin = process.env.APP_ORIGIN || `${secure() ? 'https' : 'http'}://${req.headers.host}`;
        return send(200, await createSitePayment(repo, origin, buyerId));
      }
      if (method === 'POST' && path === '/api/yookassa-webhook') {
        const { handleYooKassaNotification } = await import('./payments');
        return send(200, await handleYooKassaNotification(repo, body));
      }
      if (method === 'POST' && path === '/api/telegram-webhook') {
        const { handleTelegramUpdate } = await import('./payments');
        return send(200, await handleTelegramUpdate(repo, req, body as never));
      }
      const accountId = await repo.authenticate(token);
      if (method === 'POST' && path === '/api/pay-link') {
        await repo.limit(`paylink:${accountId}`, 20, 3600);
        const { createSitePayment } = await import('./payments');
        const origin = process.env.APP_ORIGIN || `${secure() ? 'https' : 'http'}://${req.headers.host}`;
        return send(200, await createSitePayment(repo, origin, accountId));
      }
      if (method === 'GET' && path === '/api/subscription') {
        const { subscriptionPriceLabel, paymentsEnabled } = await import('./payments');
        const sub = await repo.subscription(accountId);
        const codes = await repo.codesForAccount(accountId);
        return send(200, { ...sub, priceLabel: subscriptionPriceLabel(), configured: paymentsEnabled(), pendingCodes: codes });
      }
      if (method === 'POST' && path === '/api/subscription-invoice') {
        const { createSubscriptionInvoice } = await import('./payments');
        return send(200, await createSubscriptionInvoice(repo, accountId));
      }
      if (method === 'POST' && path === '/api/subscription-activate') {
        await repo.limit(`redeem:${accountId}`, 10, 3600);
        onlyKeys(body, ['code']);
        const code = text(body.code, 24).trim().toUpperCase();
        return send(200, await repo.redeemCode(accountId, code));
      }
      if (method === 'DELETE' && path === '/api/subscription') {
        if (body.confirm !== 'CANCEL MY SUBSCRIPTION') throw new ApiError(422, 'CONFIRMATION_REQUIRED', 'Подтверди отключение подписки.');
        return send(200, await repo.revokeSubscription(accountId));
      }
      if (method === 'POST' && path === '/api/subscription-autorenew') {
        onlyKeys(body, ['enabled']);
        if (typeof body.enabled !== 'boolean') throw new ApiError(422, 'INVALID_FLAG', 'Нужен флаг автопродления.');
        return send(200, await repo.setAutoRenew(accountId, body.enabled));
      }
      if (req.headers['x-mewego-account'] && req.headers['x-mewego-account'] !== accountId) throw new ApiError(409, 'ACCOUNT_CHANGED', 'Сессия принадлежит другому аккаунту. Запрос не применён.');
      await repo.limit(`account:${accountId}`, 300, 60);
      if (method === 'GET' && path === '/api/state') return send(200, await repo.load(accountId));
      if (method === 'GET' && path === '/api/export') return send(200, { formatVersion: 3, exportedAt: new Date().toISOString(), ...await repo.load(accountId), ledger: await repo.ledger(accountId) });
      if (method === 'POST' && path === '/api/logout') {
        await repo.signOut(token!); res.setHeader('Set-Cookie', sessionCookie('', 0)); return send(200, { signedOut: true });
      }
      if (method === 'DELETE' && path === '/api/account') {
        if (body.confirm !== 'DELETE MY TEST ACCOUNT') throw new ApiError(422, 'CONFIRMATION_REQUIRED', 'Подтверди удаление тестового аккаунта.');
        await repo.removeAccount(accountId); res.setHeader('Set-Cookie', sessionCookie('', 0)); return send(200, { deleted: true });
      }
      if (method === 'POST' && (path === '/api/actions' || path === '/api/import')) {
        onlyKeys(body, path === '/api/actions' ? ['operationId', 'expectedRevision', 'action'] : ['operationId', 'expectedRevision', 'state']);
        const operationId = uuid(body.operationId), expected = version(body.expectedRevision);
        const hash = checksum(path === '/api/actions' ? { action: body.action } : { state: body.state });
        const repeated = await repo.receipt(accountId, operationId, hash);
        if (repeated) return send(200, { ...repeated, duplicate: true });
        const current = path === '/api/import' ? await repo.importAllowed(accountId) : await repo.load(accountId);
        if (current.revision !== expected) throw new ApiError(409, 'REVISION_CONFLICT', 'Данные изменились на другом устройстве. Обнови историю.');
        const next = path === '/api/import' ? importState(body.state) : applyAction(current.state, body.action);
        return send(200, await repo.commit(current, next, operationId, hash, path === '/api/import' ? checksum(body.state) : undefined));
      }
      return send(404, { code: 'NOT_FOUND', message: 'Такого API-метода нет.', requestId });
    } catch (error) {
      if (error instanceof ApiError) return send(error.status, { code: error.code, message: error.message, requestId });
      const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : '';
      console.error('api_failure', { requestId, sqlState: /^[A-Z0-9]{5}$/.test(code) ? code : 'UNKNOWN' });
      return send(503, { code: 'SERVER_UNAVAILABLE', message: 'Сервер временно недоступен. Локальная история не удалена.', requestId });
    }
  };
}
export default createHandler();
