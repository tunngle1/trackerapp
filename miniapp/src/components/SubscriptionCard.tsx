import { useEffect, useState } from 'react';
import { Crown, Globe } from 'lucide-react';
import { subscriptionApi, type SubscriptionInfo } from '../cloud';
import { useStore } from '../store';
import { useTelegram } from '../telegram';
import { Badge, Card, GhostButton, PrimaryButton } from './ui';
import { formatDateRu } from '../labels';

const fmtExpiry = (iso: string | null) => iso ? formatDateRu(iso.slice(0, 10)) : null;

export default function SubscriptionCard() {
  const { cloud } = useStore();
  const { openInvoice, openTgLink, canOpenInvoice, inTelegram, user } = useTelegram();
  const [info, setInfo] = useState<SubscriptionInfo | null>(null);
  const [tgSession, setTgSession] = useState(false);
  const [invoiceLink, setInvoiceLink] = useState('');
  const [payStatus, setPayStatus] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const connected = cloud.phase === 'connected' || cloud.phase === 'syncing' || tgSession;
  const price = info?.priceLabel ?? '499 ₽';

  // Sesión silenciosa ligada al usuario de Telegram: sin ella no hay cuenta para la suscripción.
  useEffect(() => {
    if (!tgSession && !connected && inTelegram && user) {
      subscriptionApi.telegramLogin(user.id)
        .then(() => setTgSession(true))
        .catch(() => setError('No se pudo abrir la sesión de cuenta.'));
    }
  }, [connected, inTelegram, user, tgSession]);

  const refresh = () => {
    if (!connected) return;
    subscriptionApi.status().then(setInfo).catch(() => setInfo(null));
  };

  useEffect(refresh, [connected]);

  // Обновляем статус при возвращении в приложение — оплата на сайте зачисляется сама.
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [connected]);

  const pay = async () => {
    setBusy(true); setError('');
    try {
      const { invoiceUrl } = await subscriptionApi.invoice();
      setInvoiceLink(invoiceUrl);
      openInvoice(invoiceUrl, status => {
        setPayStatus(`Статус: ${status}`);
        if (status === 'paid') setTimeout(refresh, 1500);
        else if (status === 'failed') setError('Оплата не прошла. Попробуй ещё раз.');
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось открыть оплату.');
    } finally {
      setBusy(false);
    }
  };

  const payOnSite = async () => {
    setBusy(true); setError('');
    try {
      if (connected) {
        // Ссылка привязана к аккаунту — после оплаты подписка включится сама.
        const { confirmationUrl } = await subscriptionApi.payLink();
        window.open(confirmationUrl, '_blank');
      } else {
        window.open('/pay.html', '_blank');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось открыть оплату на сайте.');
    } finally {
      setBusy(false);
    }
  };

  const redeem = async () => {
    const value = code.trim().toUpperCase();
    if (value === '') return;
    setBusy(true); setError('');
    try {
      setInfo(await subscriptionApi.activate(value));
      setCode('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось активировать код.');
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!window.confirm('Отключить подписку? Доступ к полной версии закончится сразу.')) return;
    setBusy(true);
    try {
      setInfo(await subscriptionApi.cancel());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось отключить подписку.');
    } finally {
      setBusy(false);
    }
  };

  const toggleRenew = async (enabled: boolean) => {
    try {
      setInfo(await subscriptionApi.setAutoRenew(enabled));
    } catch { /* оставляем прежнее состояние */ }
  };

  return (
    <Card className="p-4 min-[390px]:p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold text-lg text-ink">Подписка</h2>
        <Badge tone={info?.active ? 'teal' : 'neutral'}>{info?.active ? 'Активна' : `${price} / 30 дней`}</Badge>
      </div>

      {info?.active && (
        <p className="text-sm text-ink/70">
          Действует до {fmtExpiry(info.expiresAt)}.
          {info.autoRenew ? ' Автопродление включено — следующее списание в день окончания.' : ''}
        </p>
      )}

      {!connected && inTelegram && !error && (
        <p className="text-sm text-ink/70">Полный доступ на 30 дней — подключаем твой аккаунт…</p>
      )}
      {!connected && !inTelegram && (
        <p className="text-sm text-ink/70">
          Полный доступ на 30 дней. Оформление появится при открытии в Telegram.
        </p>
      )}
      {connected && !info?.active && (
        <p className="text-sm text-ink/70">
          Полный доступ на 30 дней. Выбери способ: оплата в Telegram или на сайте с кодом активации.
        </p>
      )}

      {error !== '' && <p role="alert" className="text-xs text-red-700">{error}</p>}

      {connected && !info?.active && (
        <>
          <PrimaryButton onClick={pay} disabled={busy} className="w-full">
            <Crown className="w-4 h-4 shrink-0" />
            <span>{busy ? 'Открываем оплату…' : `Оплатить в Telegram — ${price}`}</span>
          </PrimaryButton>
          {invoiceLink !== '' && (
            <GhostButton onClick={() => openTgLink(invoiceLink)} className="w-full">
              <span>Открыть счёт</span>
            </GhostButton>
          )}
          <GhostButton onClick={payOnSite} disabled={busy} className="w-full">
            <Globe className="w-4 h-4 shrink-0 text-teal-700" />
            <span>Оплатить на сайте картой — {price}</span>
          </GhostButton>
          <p className="text-xs text-ink/55">
            Оплата на сайте привязана к твоему аккаунту — подписка включится сама при возвращении.
          </p>
          {info?.pendingCodes && info.pendingCodes.length > 0 && (
            <div className="rounded-xl bg-teal-50 border border-teal-200 p-3 space-y-2">
              <p className="text-sm font-bold text-teal-900">Оплаченные коды:</p>
              {info.pendingCodes.map(c => (
                <div key={c.code} className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm">{c.code}</span>
                  <GhostButton onClick={() => subscriptionApi.activate(c.code).then(setInfo).catch(() => {})}>
                    <span>Применить</span>
                  </GhostButton>
                </div>
              ))}
            </div>
          )}

          <div className="border-t border-ink/10 pt-3 space-y-2">
            <label htmlFor="activation-code" className="text-sm font-bold text-ink">
              Есть код активации?
            </label>
            <input
              id="activation-code"
              value={code}
              onChange={e => setCode(e.target.value)}
              placeholder="MWG-XXXX-XXXX"
              autoCapitalize="characters"
              autoComplete="off"
              className="w-full rounded-xl border border-ink/20 bg-white px-4 py-3 text-base font-mono uppercase tracking-wide text-center placeholder:normal-case placeholder:tracking-normal placeholder:font-sans"
            />
            <PrimaryButton onClick={redeem} disabled={busy || code.trim() === ''} className="w-full">
              <span>Активировать код</span>
            </PrimaryButton>
          </div>
          {payStatus !== '' && (
            <p className="text-xs text-ink/55">{payStatus} · openInvoice:{canOpenInvoice ? 'да' : 'нет'}</p>
          )}
        </>
      )}

      {connected && info?.active && (
        <>
          <GhostButton onClick={() => toggleRenew(!info.autoRenew)} className="w-full">
            <span>{info.autoRenew ? 'Отключить автопродление' : 'Включить автопродление'}</span>
          </GhostButton>
          <GhostButton onClick={cancel} disabled={busy} className="w-full text-red-700">
            <span>Отключить подписку</span>
          </GhostButton>
          {info.autoRenew === false && (
            <p className="text-xs text-ink/55">Доступ сохранится до конца оплаченного периода, новые списания запрещены.</p>
          )}
        </>
      )}
    </Card>
  );
}
