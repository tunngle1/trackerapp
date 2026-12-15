import type { AppState } from './types';
import type { Action } from './store';

const KEY = 'mewego-cloud-v1';
export type CloudPhase = 'local' | 'connecting' | 'review' | 'connected' | 'syncing' | 'offline' | 'blocked' | 'expired';
export interface CloudStatus {
  phase: CloudPhase; message: string; pending: number; accountId: string | null; revision: number;
  recoveryCode?: string; serverHasHistory?: boolean;
}
interface Snapshot { accountId: string; state: AppState; revision: number; recoveryCode?: string }
interface Operation { id: string; action: Action }
interface Metadata {
  accountId: string; revision: number; enabled: boolean; queue: Operation[];
  importAttempt?: { id: string; state: AppState };
}
export class CloudError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
async function jsonRequest(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST', accountId?: string): Promise<Snapshot> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`/api/${path}`, { method, credentials: 'same-origin', cache: 'no-store', signal: controller.signal, headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(accountId ? { 'X-Mewego-Account': accountId } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const data = await response.json().catch(() => { throw new CloudError(response.status, 'API_UNAVAILABLE', 'Серверное API пока недоступно в этом окружении.'); });
    if (!response.ok) throw new CloudError(response.status, data.code ?? 'API_ERROR', data.message ?? 'Сервер не сохранил изменение.');
    return data;
  } finally { clearTimeout(timer); }
}
export const localCloudStatus = (): CloudStatus => ({ phase: 'local', message: 'Данные только на этом устройстве', pending: 0, accountId: null, revision: 0 });

export interface SubscriptionInfo { active: boolean; expiresAt: string | null; autoRenew: boolean; priceLabel?: string; configured?: boolean; pendingCodes?: { code: string; days: number }[] }
export const subscriptionApi = {
  status: () => jsonRequest('subscription') as unknown as Promise<SubscriptionInfo>,
  invoice: () => jsonRequest('subscription-invoice', {}) as unknown as Promise<{ invoiceUrl: string }>,
  setAutoRenew: (enabled: boolean) => jsonRequest('subscription-autorenew', { enabled }) as unknown as Promise<SubscriptionInfo>,
  cancel: () => jsonRequest('subscription', { confirm: 'CANCEL MY SUBSCRIPTION' }, 'DELETE') as unknown as Promise<SubscriptionInfo>,
  activate: (code: string) => jsonRequest('subscription-activate', { code }) as unknown as Promise<SubscriptionInfo>,
  payLink: () => jsonRequest('pay-link', {}) as unknown as Promise<{ confirmationUrl: string; id: string }>,
  /** Sesión silenciosa ligada al usuario de Telegram (solo identidad, sin sincronizar datos). */
  telegramLogin: (telegramUserId: number) => jsonRequest('telegram-session', { telegramUserId }) as unknown as Promise<{ accountId: string }>,
};
export class CloudBridge {
  private meta: Metadata | null = null;
  private remote: Snapshot | null = null;
  private busy = false;
  private closed = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private poll: ReturnType<typeof setInterval> | undefined;
  private retryDelay = 1000;
  private recoveryCode: string | undefined;
  private phase: CloudPhase = 'local';
  private wake = () => { if (!this.closed && this.meta?.enabled) void this.refresh(); };
  constructor(private options: {
    getState: () => AppState;
    replace: (state: AppState) => void;
    reduce: (state: AppState, action: Action) => AppState;
    notify: (status: CloudStatus) => void;
  }) {
    try {
      const m = JSON.parse(localStorage.getItem(KEY) ?? 'null');
      if (m && typeof m.accountId === 'string' && Number.isInteger(m.revision) && typeof m.enabled === 'boolean' && Array.isArray(m.queue) && m.queue.every((o: Operation) => typeof o?.id === 'string' && o.action && typeof o.action.type === 'string')) this.meta = m;
    } catch { this.status('blocked', 'Не удалось прочитать очередь синхронизации. Сохрани полный экспорт локальных данных.'); }
  }
  start() {
    window.addEventListener('online', this.wake);
    document.addEventListener('visibilitychange', this.wake);
    this.poll = setInterval(() => { if (document.visibilityState === 'visible') this.wake(); }, 30000);
    if (this.meta?.enabled) void this.refresh();
    else if (this.meta?.importAttempt) this.status('review', 'Есть незавершённый импорт. Можно повторить его без создания дублей.');
  }
  close() {
    this.closed = true;
    clearTimeout(this.timer); clearInterval(this.poll);
    window.removeEventListener('online', this.wake);
    document.removeEventListener('visibilitychange', this.wake);
  }
  private status(phase: CloudPhase, message: string) {
    this.phase = phase;
    if (!this.closed) this.options.notify({ phase, message, pending: this.meta?.queue.length ?? 0, accountId: this.meta?.accountId ?? this.remote?.accountId ?? null, revision: this.meta?.revision ?? this.remote?.revision ?? 0, recoveryCode: this.recoveryCode, serverHasHistory: Boolean(this.remote?.state.onboarded) });
  }
  private persist() {
    if (this.closed) return;
    if (this.meta) localStorage.setItem(KEY, JSON.stringify(this.meta));
    else localStorage.removeItem(KEY);
  }
  private backup() {
    localStorage.setItem('mewego-before-cloud-backup-v1', JSON.stringify({ backedUpAt: new Date().toISOString(), state: this.options.getState(), synchronization: this.meta }));
  }
  private renderRemote(snapshot: Snapshot) {
    if (this.closed) return;
    if (!this.meta || snapshot.accountId !== this.meta.accountId) throw new CloudError(409, 'ACCOUNT_CHANGED', 'Сессия принадлежит другому аккаунту. Локальная очередь не отправлена.');
    this.remote = snapshot;
    this.meta.revision = snapshot.revision;
    let state = snapshot.state;
    for (const operation of this.meta.queue) {
      const next = this.options.reduce(state, operation.action);
      if (next === state) { this.persist(); throw new CloudError(422, 'REBASE_CONFLICT', 'Одно из локальных изменений конфликтует с серверной историей. Исходная локальная история не заменена.'); }
      state = next;
    }
    this.options.replace(state);
    this.persist();
  }
  enqueue(action: Action): boolean {
    if (action.type === 'SET_STATE' || !this.meta || (!this.meta.enabled && !this.meta.importAttempt)) return true;
    if (this.meta.queue.length >= 1000) { this.status('blocked', 'Очередь достигла 1000 изменений. Сначала синхронизируй или экспортируй историю. Новое изменение не записано.'); return false; }
    const operation = { id: crypto.randomUUID(), action };
    this.meta.queue.push(operation);
    try { this.persist(); } catch {
      this.meta.queue.pop();
      this.status('blocked', 'Не удалось сохранить очередь на устройстве. Новое изменение не записано; сначала экспортируй данные.');
      return false;
    }
    if (this.phase !== 'blocked' && this.meta.enabled) {
      this.status(this.phase === 'offline' ? 'offline' : 'syncing', 'Изменение в очереди отправки');
      clearTimeout(this.timer); this.timer = setTimeout(() => void this.flush(), 180);
    }
    return true;
  }
  async connect(accessCode = '', recoveryCode = '') {
    if (this.busy) return;
    this.busy = true; this.status('connecting', 'Открываем приватную тестовую сессию…');
    try {
      const snapshot = await jsonRequest(recoveryCode ? 'recovery' : 'session', { syntheticDataOnly: true, ...(accessCode ? { accessCode } : {}), ...(recoveryCode ? { recoveryCode } : {}) });
      this.recoveryCode = snapshot.recoveryCode ?? this.recoveryCode;
      if (this.meta?.enabled && this.meta.accountId === snapshot.accountId) {
        this.renderRemote(snapshot);
        this.status('connected', 'Сессия восстановлена, история загружена');
      } else {
        if (this.meta?.queue.length && this.meta.accountId !== snapshot.accountId) throw new CloudError(409, 'ACCOUNT_CHANGED', 'Осталась очередь другого аккаунта. Восстанови его кодом, чтобы не смешивать истории.');
        this.remote = snapshot;
        this.meta = { accountId: snapshot.accountId, revision: snapshot.revision, enabled: false, queue: this.meta?.queue ?? [], ...(this.meta?.importAttempt ? { importAttempt: this.meta.importAttempt } : {}) };
        this.persist();
        this.status('review', snapshot.state.onboarded ? 'На сервере уже есть история. Выбери, какую использовать; автоматического объединения нет.' : 'Тестовый аккаунт создан. Можно перенести локальную историю или начать с пустой серверной.');
      }
    } catch (error) { this.handleError(error); }
    finally { this.busy = false; }
    if (this.meta?.enabled) void this.flush();
  }
  async importLocal() {
    if (this.busy || !this.meta) return;
    this.busy = true; this.status('syncing', 'Переносим локальную историю. Исходная копия сохраняется…');
    try {
      this.backup();
      this.meta.importAttempt ??= { id: crypto.randomUUID(), state: this.options.getState() };
      this.persist();
      const imported = await jsonRequest('import', { operationId: this.meta.importAttempt.id, expectedRevision: 0, state: this.meta.importAttempt.state }, 'POST', this.meta.accountId);
      this.meta.enabled = true; delete this.meta.importAttempt;
      this.renderRemote(imported); this.status('connected', 'История перенесена и сохранена на сервере');
    } catch (error) { this.handleError(error); }
    finally { this.busy = false; }
    if (this.meta.enabled) void this.flush();
  }
  useRemote() {
    if (!this.meta || !this.remote || this.busy) return;
    try {
      if (this.meta.queue.length) throw new CloudError(409, 'PENDING_LOCAL_CHANGES', 'Сначала отправь или явно отклони локальную очередь.');
      this.backup(); this.meta.enabled = true; delete this.meta.importAttempt;
      this.renderRemote(this.remote); this.status('connected', 'Используется серверная история. Локальная копия сохранена перед переключением.');
    } catch (error) { this.handleError(error); }
  }
  async refresh() {
    if (this.busy || !this.meta?.enabled || this.closed) return;
    this.busy = true;
    try {
      const snapshot = await jsonRequest('state', undefined, 'GET', this.meta.accountId);
      if (snapshot.accountId !== this.meta.accountId) throw new CloudError(409, 'ACCOUNT_CHANGED', 'В браузере открыт другой аккаунт. Очередь не отправлена.');
      if (snapshot.revision !== this.meta.revision || !this.remote) this.renderRemote(snapshot);
      this.retryDelay = 1000;
      if (this.phase !== 'blocked') this.status(this.meta.queue.length ? 'syncing' : 'connected', this.meta.queue.length ? 'Отправляем накопленные изменения…' : 'Все изменения сохранены на сервере');
    } catch (error) { this.handleError(error); }
    finally { this.busy = false; }
    if (this.phase !== 'blocked' && this.phase !== 'expired' && this.phase !== 'offline') void this.flush();
  }
  async flush() {
    if (this.busy || !this.meta?.enabled || !this.meta.queue.length || this.closed || this.phase === 'blocked' || this.phase === 'expired') return;
    this.busy = true;
    try {
      while (this.meta.queue.length && !this.closed) {
        const operation = this.meta.queue[0];
        this.status('syncing', `Отправляем изменения: ${this.meta.queue.length}`);
        let snapshot: Snapshot;
        try { snapshot = await jsonRequest('actions', { operationId: operation.id, expectedRevision: this.meta.revision, action: operation.action }, 'POST', this.meta.accountId); }
        catch (error) {
          if (error instanceof CloudError && error.code === 'REVISION_CONFLICT') {
            const latest = await jsonRequest('state', undefined, 'GET', this.meta.accountId);
            this.renderRemote(latest);
            continue;
          }
          throw error;
        }
        if (snapshot.accountId !== this.meta.accountId) throw new CloudError(409, 'ACCOUNT_CHANGED', 'Сервер вернул другой аккаунт. Очередь сохранена.');
        this.meta.queue.shift();
        this.renderRemote(snapshot);
      }
      this.retryDelay = 1000;
      this.status('connected', 'Все изменения сохранены на сервере');
    } catch (error) { this.handleError(error); }
    finally { this.busy = false; }
  }
  private handleError(error: unknown) {
    if (error instanceof CloudError && [400, 409, 413, 415, 422].includes(error.status)) { this.status('blocked', `${error.message} Непринятые изменения остаются на устройстве.`); return; }
    if (error instanceof CloudError && error.status === 401) { this.status('expired', error.message); return; }
    this.status('offline', error instanceof CloudError ? error.message : 'Нет связи с сервером. Локальная история и очередь сохранены.');
    if (this.meta?.enabled && !this.closed) {
      clearTimeout(this.timer); this.timer = setTimeout(() => void this.refresh(), this.retryDelay);
      this.retryDelay = Math.min(30000, this.retryDelay * 2);
    }
  }
  async retry() {
    if (this.meta?.importAttempt) return this.importLocal();
    this.phase = 'connected'; await this.refresh();
  }
  async discardBlocked() {
    if (!this.meta || this.busy) return;
    this.busy = true;
    try {
      this.backup();
      const latest = await jsonRequest('state', undefined, 'GET', this.meta.accountId);
      if (latest.accountId !== this.meta.accountId) throw new CloudError(409, 'ACCOUNT_CHANGED', 'Восстанови исходный аккаунт перед изменением очереди.');
      if (this.meta.importAttempt) { delete this.meta.importAttempt; this.meta.queue = []; this.persist(); this.remote = latest; this.status('review', 'Импорт отменён. Локальная история оставлена без изменений.'); return; }
      this.meta.queue.shift(); this.renderRemote(latest);
      this.status('connected', 'Отклонённое изменение убрано из очереди; локальная копия сохранена.');
    } catch (error) { this.handleError(error); }
    finally { this.busy = false; }
    if (this.meta.enabled) void this.flush();
  }
  async disconnect() {
    if (this.meta?.queue.length || this.meta?.importAttempt) { this.status('blocked', 'Сначала отправь очередь или сохрани экспорт и явно отклони непринятые изменения.'); return; }
    try {
      await jsonRequest('logout', {}, 'POST', this.meta?.accountId);
      this.meta = null; this.remote = null; this.recoveryCode = undefined; this.persist();
      this.status('local', 'Серверная сессия закрыта. История осталась на устройстве.');
    } catch (error) { this.handleError(error); }
  }
  async serverExport() { return jsonRequest('export', undefined, 'GET', this.meta?.accountId); }
  async removeAccount() {
    if (this.meta?.queue.length) { this.status('blocked', 'Перед удалением сохрани экспорт и заверши работу с очередью.'); return; }
    try {
      this.backup(); await jsonRequest('account', { confirm: 'DELETE MY TEST ACCOUNT' }, 'DELETE', this.meta?.accountId);
      this.meta = null; this.remote = null; this.recoveryCode = undefined; this.persist();
      this.status('local', 'Тестовый аккаунт удалён с сервера. Локальная история сохранена.');
    } catch (error) { this.handleError(error); }
  }
  clearRecoveryCode() { this.recoveryCode = undefined; this.status(this.phase, 'Код скрыт. Сохранённая тобой копия остаётся способом восстановления.'); }
}
