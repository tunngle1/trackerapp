import { randomBytes, randomUUID, createHash, timingSafeEqual } from 'node:crypto';
import type { AppState } from '../src/types';
import type { Database } from './database';
import { ApiError, checksum, creditedDates, defaultState } from './domain';
import { todayStr } from '../src/store';

export const tokenHash = (value: string) => createHash('sha256').update(value).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');
export function equalSecret(a: string, b: string) { return timingSafeEqual(Buffer.from(tokenHash(a)), Buffer.from(tokenHash(b))); }
export interface Snapshot { accountId: string; revision: number; state: AppState; mode: string }
function snapshot(row: Record<string, unknown>): Snapshot {
  return { accountId: String(row.account_id), revision: Number(row.revision), state: row.payload as AppState, mode: String(row.mode ?? 'test') };
}
export class Repository {
  constructor(private db: Database) {}
  async limit(bucket: string, maximum: number, seconds: number) {
    const window = new Date(Math.floor(Date.now() / (seconds * 1000)) * seconds * 1000).toISOString();
    const [row] = await this.db.query(`INSERT INTO mewego_rate_limits(bucket, window_start, attempts) VALUES ($1,$2,1)
      ON CONFLICT (bucket,window_start) DO UPDATE SET attempts=mewego_rate_limits.attempts+1 RETURNING attempts`, [bucket, window]);
    if (Number(row.attempts) > maximum) throw new ApiError(429, 'RATE_LIMIT', 'Слишком много запросов. Попробуй позже.');
  }
  async createTestAccount() {
    const id = randomUUID(), sessionToken = newToken(), recoveryCode = `mwg_${newToken()}`;
    const state = defaultState();
    await this.db.transaction([
      { text: `INSERT INTO mewego_accounts(id,mode,recovery_hash) VALUES ($1,'test',$2)`, values: [id, tokenHash(recoveryCode)] },
      { text: 'INSERT INTO mewego_states(account_id,payload) VALUES ($1,$2::jsonb)', values: [id, JSON.stringify(state)] },
      { text: `INSERT INTO mewego_sessions(token_hash,account_id,expires_at) VALUES ($1,$2,now()+interval '30 days')`, values: [tokenHash(sessionToken), id] },
    ]);
    return { accountId: id, revision: 0, state, mode: 'test', sessionToken, recoveryCode };
  }
  /** Sesión de un usuario real de Telegram: localiza o crea su cuenta sin tocar el estado local. */
  async telegramLogin(tgUserId: number) {
    const sessionToken = newToken();
    const [account] = await this.db.query('SELECT id FROM mewego_accounts WHERE telegram_user_id=$1', [tgUserId]);
    let id: string;
    if (account) id = String(account.id);
    else {
      id = randomUUID();
      const state = defaultState(), recoveryCode = `mwg_${newToken()}`;
      await this.db.transaction([
        { text: `INSERT INTO mewego_accounts(id,mode,telegram_user_id,recovery_hash) VALUES ($1,'telegram',$2,$3)`, values: [id, tgUserId, tokenHash(recoveryCode)] },
        { text: 'INSERT INTO mewego_states(account_id,payload) VALUES ($1,$2::jsonb)', values: [id, JSON.stringify(state)] },
      ]);
    }
    await this.db.query(`INSERT INTO mewego_sessions(token_hash,account_id,expires_at) VALUES ($1,$2,now()+interval '30 days')`, [tokenHash(sessionToken), id]);
    return { accountId: id, sessionToken };
  }
  async recover(recoveryCode: string) {
    const [account] = await this.db.query('SELECT id FROM mewego_accounts WHERE recovery_hash=$1', [tokenHash(recoveryCode)]);
    if (!account) throw new ApiError(401, 'INVALID_RECOVERY', 'Код восстановления не найден.');
    const sessionToken = newToken();
    await this.db.query(`INSERT INTO mewego_sessions(token_hash,account_id,expires_at) VALUES ($1,$2,now()+interval '30 days')`, [tokenHash(sessionToken), account.id]);
    return { ...await this.load(String(account.id)), sessionToken };
  }
  async authenticate(token: string | undefined): Promise<string> {
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new ApiError(401, 'AUTH_REQUIRED', 'Открой серверную сессию или восстанови доступ.');
    const [row] = await this.db.query('SELECT account_id FROM mewego_sessions WHERE token_hash=$1 AND expires_at>now()', [tokenHash(token)]);
    if (!row) throw new ApiError(401, 'AUTH_REQUIRED', 'Сессия завершилась. Локальная история сохранена.');
    return String(row.account_id);
  }
  async load(id: string): Promise<Snapshot> {
    const [row] = await this.db.query('SELECT s.*,a.mode FROM mewego_states s JOIN mewego_accounts a ON a.id=s.account_id WHERE account_id=$1', [id]);
    if (!row) throw new ApiError(404, 'ACCOUNT_NOT_FOUND', 'Тестовый аккаунт не найден.');
    return snapshot(row);
  }
  async receipt(id: string, operationId: string, hash: string): Promise<Snapshot | null> {
    const [receipt] = await this.db.query('SELECT request_hash FROM mewego_operation_receipts WHERE account_id=$1 AND operation_id=$2', [id, operationId]);
    if (!receipt) return null;
    if (receipt.request_hash !== hash) throw new ApiError(409, 'IDEMPOTENCY_MISMATCH', 'Идентификатор уже использован для другой операции.');
    return this.load(id);
  }
  async commit(previous: Snapshot, next: AppState, operationId: string, requestHash: string, importedChecksum?: string): Promise<Snapshot> {
    const before = creditedDates(previous.state), after = creditedDates(next);
    const changes: { id: string; habit: string | null; date: string; xp: number; coins: number }[] = [...new Set([...before, ...after])].filter(key => before.has(key) !== after.has(key)).map(key => { const sep = key.indexOf(':'); return { id: randomUUID(), habit: key.slice(0, sep), date: key.slice(sep + 1), xp: after.has(key) ? 10 : -10, coins: after.has(key) ? 1 : -1 }; });
    const xpResidual = (next.xp - previous.state.xp) - changes.reduce((n, c) => n + c.xp, 0);
    const coinResidual = (next.coins - previous.state.coins) - changes.reduce((n, c) => n + c.coins, 0);
    if (xpResidual !== 0 || coinResidual !== 0) changes.push({ id: randomUUID(), habit: null, date: todayStr(), xp: xpResidual, coins: coinResidual });
    const [row] = await this.db.query(`WITH changed AS (
      UPDATE mewego_states SET payload=$1::jsonb,revision=revision+1,updated_at=now()
      WHERE account_id=$2 AND revision=$3
        AND NOT EXISTS (SELECT 1 FROM mewego_operation_receipts WHERE account_id=$2 AND operation_id=$4)
        AND ($7::text IS NULL OR (revision=0 AND NOT EXISTS(SELECT 1 FROM mewego_imports WHERE account_id=$2)))
      RETURNING *
    ), receipt AS (
      INSERT INTO mewego_operation_receipts(account_id,operation_id,request_hash,revision)
      SELECT account_id,$4,$5,revision FROM changed RETURNING revision
    ), ledger AS (
      INSERT INTO mewego_game_ledger(id,account_id,operation_id,habit_id,local_date,delta_xp,delta_coins)
      SELECT item.id,c.account_id,$4,item.habit,item.date,item.xp,item.coins FROM changed c
      CROSS JOIN jsonb_to_recordset($6::jsonb) AS item(id uuid,habit text,date date,xp integer,coins integer)
    ), imported AS (
      INSERT INTO mewego_imports(account_id,operation_id,source_checksum)
      SELECT account_id,$4,$7 FROM changed WHERE $7::text IS NOT NULL
    ) SELECT * FROM changed`, [JSON.stringify(next), previous.accountId, previous.revision, operationId, requestHash, JSON.stringify(changes), importedChecksum ?? null]);
    if (row) return { ...snapshot(row), mode: previous.mode };
    const repeated = await this.receipt(previous.accountId, operationId, requestHash);
    if (repeated) return repeated;
    throw new ApiError(409, 'REVISION_CONFLICT', 'Данные изменились на другом устройстве. Нужно обновить историю.');
  }
  async signOut(token: string) { await this.db.query('DELETE FROM mewego_sessions WHERE token_hash=$1', [tokenHash(token)]); }
  async removeAccount(id: string) { await this.db.query('DELETE FROM mewego_accounts WHERE id=$1', [id]); }
  async ledger(id: string) { return this.db.query('SELECT habit_id,local_date,delta_xp,delta_coins,created_at FROM mewego_game_ledger WHERE account_id=$1 ORDER BY created_at', [id]); }
  async subscription(id: string) {
    const [row] = await this.db.query('SELECT active,expires_at,auto_renew FROM mewego_subscriptions WHERE account_id=$1', [id]);
    return {
      active: Boolean(row?.active) && !!row?.expires_at && new Date(String(row.expires_at)).getTime() > Date.now(),
      expiresAt: row?.expires_at ? String(row.expires_at) : null,
      autoRenew: Boolean(row?.auto_renew),
    };
  }
  async revokeSubscription(id: string) {
    await this.db.query(`UPDATE mewego_subscriptions SET active=false,expires_at=null,auto_renew=false,updated_at=now() WHERE account_id=$1`, [id]);
    return this.subscription(id);
  }
  async setAutoRenew(id: string, enabled: boolean) {
    await this.db.query(`INSERT INTO mewego_subscriptions(account_id,auto_renew) VALUES ($1,$2)
      ON CONFLICT (account_id) DO UPDATE SET auto_renew=$2,updated_at=now()`, [id, enabled]);
    return this.subscription(id);
  }
  async createPendingPayment(paymentId: string, accountId: string, payload: string, amountKopeks: number) {
    await this.db.query(`INSERT INTO mewego_payments(id,account_id,amount_kopeks,status,invoice_payload) VALUES ($1,$2,$3,'pending',$4)`, [paymentId, accountId, amountKopeks, payload]);
  }
  /** Зачисляет 30 дней подписки по успешному платежу. Идемпотентно по telegram_payment_charge_id. */
  async completePayment(payload: string, telegramChargeId: string, providerChargeId: string | null, days: number) {
    const [row] = await this.db.query(`WITH paid AS (
      UPDATE mewego_payments SET status='succeeded',telegram_payment_charge_id=$2,provider_payment_charge_id=$3,paid_at=now()
      WHERE invoice_payload=$1 AND status='pending' RETURNING account_id
    ), dup AS (
      SELECT account_id FROM mewego_payments WHERE telegram_payment_charge_id=$2 AND status='succeeded' AND NOT EXISTS (SELECT 1 FROM paid)
    ), sub AS (
      INSERT INTO mewego_subscriptions(account_id,active,expires_at)
      SELECT account_id,true,now()+interval '1 day'*$4 FROM paid
      ON CONFLICT (account_id) DO UPDATE SET active=true,expires_at=GREATEST(now(),mewego_subscriptions.expires_at)+interval '1 day'*$4,updated_at=now()
      RETURNING account_id
    ) SELECT (SELECT account_id FROM paid) AS paid_account,(SELECT account_id FROM dup) AS duplicate`, [payload, telegramChargeId, providerChargeId, days]);
    return { credited: Boolean(row?.paid_account), accountId: row?.paid_account ?? row?.duplicate ?? null };
  }
  /** Продлевает подписку аккаунта на days дней от max(now, expires_at). */
  async creditSubscriptionDays(id: string, days: number) {
    await this.db.query(`INSERT INTO mewego_subscriptions(account_id,active,expires_at)
      VALUES ($1,true,now()+interval '1 day'*$2)
      ON CONFLICT (account_id) DO UPDATE SET active=true,expires_at=GREATEST(now(),mewego_subscriptions.expires_at)+interval '1 day'*$2,updated_at=now()`, [id, days]);
    return this.subscription(id);
  }
  async createActivationCode(id: string, code: string, days: number, accountId?: string) {
    await this.db.query(`INSERT INTO mewego_activation_codes(id,code,status,days,account_id) VALUES ($1,$2,'pending',$3,$4)`, [id, code, days, accountId ?? null]);
  }
  async attachPaymentToCode(id: string, paymentId: string) {
    await this.db.query(`UPDATE mewego_activation_codes SET payment_id=$2 WHERE id=$1`, [id, paymentId]);
  }
  /** Статус кода по id (для страницы оплаты). */
  async activationStatus(id: string) {
    const [row] = await this.db.query('SELECT code,status,days,payment_id FROM mewego_activation_codes WHERE id=$1', [id]);
    if (!row) throw new ApiError(404, 'CODE_NOT_FOUND', 'Код не найден.');
    return { status: String(row.status), code: String(row.status) === 'paid' ? String(row.code) : null, days: Number(row.days), paymentId: row.payment_id ? String(row.payment_id) : null };
  }
  /** Помечает код оплаченным по id платежа ЮKassa. Если код привязан к аккаунту — сразу зачисляет дни. Идемпотентно. */
  async markCodePaid(codeId: string, paymentId: string) {
    const rows = await this.db.query(`UPDATE mewego_activation_codes SET status='paid',payment_id=$2,paid_at=now()
      WHERE id=$1 AND status='pending' RETURNING account_id,days`, [codeId, paymentId]);
    const row = rows[0];
    if (row?.account_id) {
      await this.db.query(`UPDATE mewego_activation_codes SET status='redeemed',redeemed_at=now() WHERE id=$1`, [codeId]);
      await this.creditSubscriptionDays(String(row.account_id), Number(row.days));
    }
  }
  /** Оплаченные, но ещё не погашенные коды аккаунта. */
  async codesForAccount(id: string) {
    const rows = await this.db.query(`SELECT code,days FROM mewego_activation_codes WHERE account_id=$1 AND status='paid' ORDER BY created_at`, [id]);
    return rows.map(r => ({ code: String(r.code), days: Number(r.days) }));
  }
  /** Погашает код: привязывает к аккаунту и продлевает подписку. Одноразовый. */
  async redeemCode(accountId: string, code: string) {
    const rows = await this.db.query(`UPDATE mewego_activation_codes SET status='redeemed',account_id=$1,redeemed_at=now()
      WHERE code=$2 AND status='paid' AND account_id IS NULL RETURNING days`, [accountId, code]);
    if (!rows.length) {
      const [existing] = await this.db.query('SELECT status FROM mewego_activation_codes WHERE code=$1', [code]);
      if (!existing) throw new ApiError(404, 'CODE_INVALID', 'Такого кода нет. Проверь написание.');
      throw new ApiError(409, 'CODE_USED', 'Этот код уже использован.');
    }
    return this.creditSubscriptionDays(accountId, Number(rows[0].days));
  }
  async importAllowed(id: string) {
    const current = await this.load(id);
    const imports = await this.db.query('SELECT account_id FROM mewego_imports WHERE account_id=$1', [id]);
    if (current.revision !== 0 || imports.length) throw new ApiError(409, 'IMPORT_NOT_EMPTY', 'Импорт разрешён только в пустой серверный профиль. Обе истории сохранены.');
    return current;
  }
}
export { checksum };
