import { useEffect, useState } from 'react';
import { Crown } from 'lucide-react';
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
  const [codeOpen, setCodeOpen] = useState(false);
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

  const toggleRenew = async (enabled: boolean) => {
    try {
      setInfo(await subscriptionApi.setAutoRenew(enabled));
    } catch { /* оставляем прежнее состояние */ }
  };

  const redeem = async () => {
    const value = code.trim().toUpperCase();
    if (value === '') return;
    setBusy(true); setError('');
    try {
      setInfo(await subscriptionApi.activate(value));
      setCode(''); setCodeOpen(false);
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

  return (
    <Card className="p-4 min-[390px]:p-5 space-y-2.5">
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
        <p className="text-sm text-ink/70">Полный доступ на 30 дней — оплата через Telegram.</p>
      )}
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      {connected && (
        <>
          {info?.active ? (
            <>
              <GhostButton onClick={() => toggleRenew(!info.autoRenew)} className="w-full">
                <span>{info.autoRenew ? 'Отключить автопродление' : 'Включить автопродление'}</span>
              </GhostButton>
              <GhostButton onClick={cancel} disabled={busy} className="w-full text-red-700">
                <span>Отключить подписку</span>
              </GhostButton>
            </>
          ) : (
            <>
              <PrimaryButton onClick={pay} disabled={busy} className="w-full">
                <Crown className="w-4 h-4 shrink-0" />
                <span>{busy ? 'Открываем оплату…' : `Оформить подписку — ${price}`}</span>
              </PrimaryButton>
              {invoiceLink !== '' && (
                <GhostButton onClick={() => openTgLink(invoiceLink)} className="w-full">
                  <span>Открыть счёт</span>
                </GhostButton>
              )}
              <GhostButton onClick={() => window.open('/pay.html', '_blank')} className="w-full">
                <span>Оплатить на сайте → код активации</span>
              </GhostButton>
              <GhostButton onClick={() => setCodeOpen(!codeOpen)} className="w-full">
                <span>Активировать код</span>
              </GhostButton>
              {codeOpen && (
                <div className="flex gap-2">
                  <input
                    value={code}
                    onChange={e => setCode(e.target.value)}
                    placeholder="MWG-XXXX-XXXX"
                    autoCapitalize="characters"
                    className="flex-1 min-w-0 rounded-xl border border-ink/20 bg-white px-3 py-2 text-sm font-mono uppercase"
                  />
                  <PrimaryButton onClick={redeem} disabled={busy || code.trim() === ''}>
                    <span>ОК</span>
                  </PrimaryButton>
                </div>
              )}
            </>
          )}
          {payStatus !== '' && (
            <p className="text-xs text-ink/55">{payStatus} · openInvoice:{canOpenInvoice ? 'да' : 'нет'}</p>
          )}
        </>
      )}
      {info?.autoRenew === false && info?.active && (
        <p className="text-xs text-ink/55">Доступ сохранится до конца оплаченного периода, новые списания запрещены.</p>
      )}
    </Card>
  );
}
