import { randomBytes, randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { ApiError } from './domain';
import type { Repository } from './repository';

export const SUBSCRIPTION_PRICE_KOPEKS = 499_00;
export const SUBSCRIPTION_DAYS = 30;
const starsPrice = () => {
  const n = Number(process.env.SUBSCRIPTION_STARS_PRICE);
  return Number.isSafeInteger(n) && n > 0 ? n : 300;
};
const useStars = () => process.env.PAYMENT_CURRENCY === 'XTR';
export const subscriptionPriceLabel = () => useStars() ? `${starsPrice()} ⭐` : '499 ₽';
export const paymentsEnabled = () => useStars() || Boolean(process.env.PAYMENT_PROVIDER_TOKEN);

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
  const payload = `sub:${accountId}:${randomUUID()}`;
  let amount = SUBSCRIPTION_PRICE_KOPEKS;
  const invoice: Record<string, unknown> = {
    title: 'WeMeGo Treker — подписка на 30 дней',
    description: 'Полный доступ к трекеру, привычкам, целям, финансам и игровому миру на 30 дней.',
    payload,
    max_tip_amount: 0,
  };
  if (useStars()) {
    // Telegram Stars — единственный канал для цифровых товаров на iOS; provider_token не нужен.
    amount = starsPrice();
    invoice.provider_token = '';
    invoice.currency = 'XTR';
    invoice.prices = [{ label: 'Подписка WeMeGo Treker, 30 дней', amount }];
  } else {
    const providerToken = process.env.PAYMENT_PROVIDER_TOKEN;
    if (!providerToken) throw new ApiError(503, 'PAYMENTS_NOT_CONFIGURED', 'Платёжный провайдер ещё не подключён на сервере.');
    invoice.provider_token = providerToken;
    invoice.currency = 'RUB';
    invoice.prices = [{ label: 'Подписка WeMeGo Treker, 30 дней', amount }];
  }
  await repo.createPendingPayment(randomUUID(), accountId, payload, amount);
  // Чек 54-ФЗ: включается через PAYMENT_RECEIPT=1 после настройки фискализации в ЮKassa.
  // Без неё provider_data вызывает PROVIDER_ACCOUNT_TIMEOUT при открытии счёта.
  if (!useStars() && process.env.PAYMENT_RECEIPT === '1') {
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
    const valid = q.invoice_payload.startsWith('sub:') && (
      (q.currency === 'RUB' && q.total_amount === SUBSCRIPTION_PRICE_KOPEKS) ||
      (q.currency === 'XTR' && q.total_amount === starsPrice()));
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

// ---------- Оплата на сайте через ЮKassa API + код активации ----------

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function genActivationCode(): string {
  const bytes = randomBytes(8);
  const chars = [...bytes].map(b => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
  return `MWG-${chars.slice(0, 4)}-${chars.slice(4)}`;
}

async function yooKassaApi(path: string, body?: Record<string, unknown>, idempotenceKey?: string): Promise<Record<string, unknown>> {
  const shopId = process.env.YOOKASSA_SHOP_ID, secret = process.env.YOOKASSA_SECRET_KEY;
  if (!shopId || !secret) throw new ApiError(503, 'PAYMENTS_NOT_CONFIGURED', 'Оплата на сайте ещё не подключена на сервере.');
  const res = await fetch(`https://api.yookassa.ru/v3/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      'Authorization': 'Basic ' + Buffer.from(`${shopId}:${secret}`).toString('base64'),
      'Content-Type': 'application/json',
      ...(idempotenceKey ? { 'Idempotence-Key': idempotenceKey } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null) as Record<string, unknown> | null;
  if (!res.ok || !data) {
    console.error('yookassa_api_error', { path, status: res.status, code: data?.code ?? 'UNKNOWN', description: data?.description ?? '' });
    throw new ApiError(502, 'PROVIDER_ERROR', 'Платёжная система временно недоступна. Попробуй позже.');
  }
  return data;
}

const sitePrice = () => {
  const n = Number(process.env.SITE_PRICE);
  return Number.isFinite(n) && n > 0 ? n.toFixed(2) : '499.00';
};

/** Создаёт платёж ЮKassa и связанный код активации. Возвращает ссылку на страницу оплаты. */
export async function createSitePayment(repo: Repository, appOrigin: string, accountId?: string | null): Promise<{ confirmationUrl: string; id: string }> {
  const codeId = randomUUID();
  await repo.createActivationCode(codeId, genActivationCode(), SUBSCRIPTION_DAYS, accountId ?? undefined);
  const payment: Record<string, unknown> = {
    amount: { value: sitePrice(), currency: 'RUB' },
    confirmation: { type: 'redirect', return_url: `${appOrigin}/pay.html?id=${codeId}` },
    capture: true,
    description: 'Подписка WeMeGo Treker на 30 дней',
    metadata: { code_id: codeId },
  };
  // Чек 54-ФЗ для магазинов с онлайн-кассой: PAYMENT_RECEIPT=1 + RECEIPT_EMAIL (контакт покупателя).
  const receiptEmail = process.env.RECEIPT_EMAIL;
  if (process.env.PAYMENT_RECEIPT === '1' && receiptEmail) {
    payment.receipt = {
      customer: { email: receiptEmail },
      items: [{
        description: 'Подписка WeMeGo Treker на 30 дней',
        quantity: 1,
        amount: { value: sitePrice(), currency: 'RUB' },
        vat_code: 1,
        payment_mode: 'full_payment',
        payment_subject: 'service',
      }],
    };
  }
  const created = await yooKassaApi('payments', payment, randomUUID());
  await repo.attachPaymentToCode(codeId, String(created.id));
  const confirmation = created.confirmation as Record<string, unknown> | undefined;
  const url = String(confirmation?.confirmation_url ?? '');
  if (!url) throw new ApiError(502, 'PROVIDER_ERROR', 'Платёжная система не вернула ссылку на оплату.');
  return { confirmationUrl: url, id: codeId };
}

/** Перепроверка платежа по API — вызывается и webhook'ом, и опросом страницы возврата. */
export async function verifySitePayment(repo: Repository, paymentId: string): Promise<void> {
  const fresh = await yooKassaApi(`payments/${paymentId}`);
  const meta = fresh.metadata as Record<string, unknown> | undefined;
  if (fresh.status === 'succeeded' && fresh.paid === true && typeof meta?.code_id === 'string') {
    await repo.markCodePaid(String(meta.code_id), paymentId);
  }
}

/** Уведомление ЮKassa: доверяем только факту платежа, перезапрошенному по API. */
export async function handleYooKassaNotification(repo: Repository, body: Record<string, unknown>): Promise<{ ok: true }> {
  if (body.event !== 'payment.succeeded') return { ok: true };
  const obj = body.object as Record<string, unknown> | undefined;
  const paymentId = String(obj?.id ?? '');
  if (!paymentId) return { ok: true };
  await verifySitePayment(repo, paymentId);
  return { ok: true };
}
