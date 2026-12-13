import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { ApiError } from './domain';
import type { Repository } from './repository';

export const SUBSCRIPTION_PRICE_KOPEKS = 499_00;
export const SUBSCRIPTION_DAYS = 30;

/** Вызов Bot API. Ошибки провайдера не раскрываются клиенту. */
async function botApi(method: string, body: Record<string, unknown>): Promise<unknown> {
  const token = process.env.BOT_TOKEN;
  if (!token) throw new ApiError(503, 'PAYMENTS_NOT_CONFIGURED', 'Платежи ещё не подключены на сервере.');
  const base = process.env.TELEGRAM_API_BASE ?? 'https://api.telegram.org';
  const res = await fetch(`${base}/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!data?.ok) {
    console.error('telegram_api_error', { method, code: data?.error_code ?? res.status });
    throw new ApiError(502, 'TELEGRAM_API_ERROR', 'Платёжная система временно недоступна. Попробуй позже.');
  }
  return data.result;
}

export async function createSubscriptionInvoice(repo: Repository, accountId: string): Promise<{ invoiceUrl: string }> {
  const providerToken = process.env.PAYMENT_PROVIDER_TOKEN;
  if (!providerToken) throw new ApiError(503, 'PAYMENTS_NOT_CONFIGURED', 'Платёжный провайдер ещё не подключён на сервере.');
  const payload = `sub:${accountId}:${randomUUID()}`;
  await repo.createPendingPayment(randomUUID(), accountId, payload, SUBSCRIPTION_PRICE_KOPEKS);
  const invoice: Record<string, unknown> = {
    title: 'WeMeGo Treker — подписка на 30 дней',
    description: 'Полный доступ к трекеру, привычкам, целям, финансам и игровому миру на 30 дней.',
    payload,
    provider_token: providerToken,
    currency: 'RUB',
    prices: [{ label: 'Подписка WeMeGo Treker, 30 дней', amount: SUBSCRIPTION_PRICE_KOPEKS }],
    max_tip_amount: 0,
  };
  // Чек 54-ФЗ: включается через PAYMENT_RECEIPT=1 после настройки фискализации в ЮKassa.
  // Без неё provider_data вызывает PROVIDER_ACCOUNT_TIMEOUT при открытии счёта.
  if (process.env.PAYMENT_RECEIPT === '1') {
    invoice.provider_data = JSON.stringify({
      receipt: {
        items: [{
          description: 'Подписка WeMeGo Treker, 30 дней',
          quantity: 1,
          amount: { value: '499.00', currency: 'RUB' },
          vat_code: 1,
          payment_mode: 'full_payment',
          payment_subject: 'service',
        }],
      },
    });
  }
  const result = await botApi('createInvoiceLink', invoice);
  return { invoiceUrl: String(result) };
}

interface PreCheckoutQuery { id: string; invoice_payload: string; currency: string; total_amount: number }
interface SuccessfulPayment { invoice_payload: string; telegram_payment_charge_id: string; provider_payment_charge_id?: string; total_amount: number; currency: string }
interface TelegramUpdate {
  pre_checkout_query?: PreCheckoutQuery;
  message?: { successful_payment?: SuccessfulPayment };
}

function verifySecret(req: IncomingMessage) {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!expected) throw new ApiError(503, 'WEBHOOK_NOT_CONFIGURED', 'Секрет платёжного webhook не задан.');
  if (req.headers['x-telegram-bot-api-secret-token'] !== expected) throw new ApiError(401, 'WEBHOOK_REJECTED', 'Неверный секрет webhook.');
}

/** Обработчик апдейтов бота: подтверждение заказа и зачисление успешной оплаты. */
export async function handleTelegramUpdate(repo: Repository, req: IncomingMessage, update: TelegramUpdate): Promise<{ ok: true }> {
  verifySecret(req);
  if (update.pre_checkout_query) {
    const q = update.pre_checkout_query;
    const valid = q.invoice_payload.startsWith('sub:') && q.currency === 'RUB' && q.total_amount === SUBSCRIPTION_PRICE_KOPEKS;
    await botApi('answerPreCheckoutQuery', valid
      ? { pre_checkout_query_id: q.id, ok: true }
      : { pre_checkout_query_id: q.id, ok: false, error_message: 'Заказ не найден или изменился. Открой счёт заново.' });
    return { ok: true };
  }
  const payment = update.message?.successful_payment;
  if (payment && payment.invoice_payload.startsWith('sub:')) {
    await repo.completePayment(payment.invoice_payload, payment.telegram_payment_charge_id, payment.provider_payment_charge_id ?? null, SUBSCRIPTION_DAYS);
  }
  return { ok: true };
}
