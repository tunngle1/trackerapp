import { useId, useState } from 'react';
import { useStore } from '../store';
import { downloadJson, localExport } from '../export';
import { Card, Disclosure, GhostButton } from './ui';

export default function CloudPanel() {
  const { state, cloud, cloudBridge } = useStore();
  const [confirmed, setConfirmed] = useState(false);
  const [accessCode, setAccessCode] = useState('');
  const [recoveryInput, setRecoveryInput] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [error, setError] = useState('');
  const checkboxId = useId();
  const busy = cloud.phase === 'connecting' || cloud.phase === 'syncing';
  const connect = async (recover = false) => {
    setError('');
    await cloudBridge.current?.connect(accessCode, recover ? recoveryInput.trim() : '');
    setAccessCode('');
    setRecoveryInput('');
  };
  const exportServer = async () => {
    try { downloadJson('mewego-server-export.json', await cloudBridge.current?.serverExport()); }
    catch { setError('Не удалось получить серверный экспорт. Можно сохранить локальную копию и повторить позже.'); }
  };

  return (
    <Card className="p-4 min-[390px]:p-5 space-y-3">
      <h2 className="font-bold text-lg text-ink">Серверное хранение · тест</h2>
      <p className="text-xs min-[390px]:text-sm text-ink/70 leading-relaxed">
        Приватная тестовая история в PostgreSQL. Используй только вымышленные данные: допуск для реальных персональных данных ещё не подтверждён. Telegram-профиль и платёжные данные сюда не передаются.
      </p>
      <div
        role="status"
        className={`rounded-2xl p-3 text-sm border ${
          ['blocked', 'expired', 'offline'].includes(cloud.phase)
            ? 'bg-amber-50 border-amber-200 text-amber-950'
            : 'bg-teal-50 border-teal-200 text-teal-950'
        }`}
      >
        <p className="font-medium">{cloud.message}</p>
        <p className="mt-1 text-xs opacity-80 tabular-nums">
          Ожидают отправки: {cloud.pending}. Серверная версия: {cloud.revision}.
        </p>
      </div>

      {cloud.accountId && (
        <p className="text-xs text-ink/65 break-all">Тестовый аккаунт: {cloud.accountId}</p>
      )}

      {cloud.recoveryCode && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 space-y-2.5">
          <p className="text-sm font-bold text-amber-950">Сохрани код восстановления</p>
          <p className="text-xs text-amber-950/85">
            Он выдаётся один раз и открывает эту тестовую историю на другом устройстве. Не публикуй его.
          </p>
          <input
            aria-label="Выданный код восстановления"
            type={showCode ? 'text' : 'password'}
            readOnly
            value={cloud.recoveryCode}
            className="w-full min-w-0 min-h-11 rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm"
          />
          <div className="flex flex-wrap gap-2">
            <GhostButton onClick={() => setShowCode(v => !v)} className="!min-h-10 text-xs">
              {showCode ? 'Скрыть код' : 'Показать код'}
            </GhostButton>
            <GhostButton
              onClick={() =>
                downloadJson('mewego-test-recovery.json', {
                  accountId: cloud.accountId,
                  recoveryCode: cloud.recoveryCode,
                  warning: 'Приватный доступ к тестовому аккаунту. Не публиковать.',
                })
              }
              className="!min-h-10 text-xs"
            >
              Скачать код восстановления
            </GhostButton>
            <GhostButton
              onClick={() => {
                if (confirm('Код сохранён в безопасном месте? После скрытия приложение не сможет показать его повторно.')) {
                  cloudBridge.current?.clearRecoveryCode();
                }
              }}
              className="!min-h-10 text-xs"
            >
              Я сохранил код
            </GhostButton>
          </div>
        </div>
      )}

      {['local', 'expired', 'offline'].includes(cloud.phase) && (
        <div className="space-y-3">
          <div className="flex gap-3 items-start rounded-2xl border border-ink/10 bg-cream-dark/45 p-3">
            <input
              id={checkboxId}
              type="checkbox"
              checked={confirmed}
              onChange={e => setConfirmed(e.target.checked)}
              className="w-5 h-5 shrink-0 mt-0.5 accent-teal-700"
            />
            <label htmlFor={checkboxId} className="text-xs min-[390px]:text-sm text-ink/85 cursor-pointer">
              Подтверждаю: это вымышленные данные для тестирования. Это не принятие юридических документов сервиса.
            </label>
          </div>
          <label className="block text-xs font-semibold text-ink/80">
            Код доступа к тестовому окружению (если задан владельцем)
            <input
              type="password"
              autoComplete="off"
              value={accessCode}
              onChange={e => setAccessCode(e.target.value)}
              className="mt-1 min-h-11 w-full rounded-xl border border-ink/20 bg-white px-3 py-2 text-sm font-normal"
            />
          </label>
          <button
            type="button"
            disabled={!confirmed || busy}
            onClick={() => void connect()}
            className="min-h-12 rounded-2xl bg-teal-700 hover:bg-teal-800 text-white font-bold p-3 w-full disabled:opacity-40 transition"
          >
            Открыть тестовую серверную сессию
          </button>

          <Disclosure summary="Восстановить тестовую историю по коду">
            <div className="space-y-3 pt-2">
              <label className="block text-sm font-semibold">
                Код восстановления
                <input
                  type="password"
                  autoComplete="off"
                  value={recoveryInput}
                  onChange={e => setRecoveryInput(e.target.value)}
                  className="mt-1.5 min-h-11 w-full rounded-xl border border-ink/20 bg-white px-3 py-2 font-normal"
                />
              </label>
              <button
                type="button"
                disabled={!confirmed || !recoveryInput.trim() || busy}
                onClick={() => void connect(true)}
                className="min-h-11 w-full rounded-xl border border-teal-700 text-teal-900 px-3 py-2 font-semibold disabled:opacity-40"
              >
                Восстановить серверную историю
              </button>
            </div>
          </Disclosure>
        </div>
      )}

      {cloud.phase === 'review' && (
        <div className="space-y-2.5">
          <p className="text-xs text-ink/70">
            Истории не объединяются автоматически. Перед заменой сохраняется локальная резервная копия, доступная в полном экспорте.
          </p>
          {!cloud.serverHasHistory && (
            <GhostButton className="w-full" onClick={() => void cloudBridge.current?.importLocal()}>
              Перенести локальную историю в пустой серверный профиль
            </GhostButton>
          )}
          <GhostButton
            className="w-full"
            onClick={() => {
              if (confirm('Использовать серверную историю вместо текущей? Перед переключением будет сохранена локальная резервная копия.')) {
                cloudBridge.current?.useRemote();
              }
            }}
          >
            Использовать серверную историю
          </GhostButton>
        </div>
      )}

      {['offline', 'blocked'].includes(cloud.phase) && (
        <div className="flex flex-wrap gap-2">
          <GhostButton onClick={() => void cloudBridge.current?.retry()}>Повторить синхронизацию</GhostButton>
          {cloud.phase === 'blocked' && (
            <GhostButton
              onClick={() => {
                if (confirm('Отклонить первое непринятое изменение (или отменить незавершённый импорт)? Перед действием будет сохранена локальная копия с очередью.')) {
                  void cloudBridge.current?.discardBlocked();
                }
              }}
            >
              Разобрать конфликт без перезаписи сервера
            </GhostButton>
          )}
        </div>
      )}

      <GhostButton className="w-full" onClick={() => downloadJson('mewego-local-export.json', localExport(state))}>
        Экспорт локальной истории и очереди
      </GhostButton>

      {['connected', 'syncing', 'blocked', 'review'].includes(cloud.phase) && (
        <div className="flex flex-wrap gap-2">
          <GhostButton onClick={() => void exportServer()}>Экспорт серверной истории</GhostButton>
          <GhostButton onClick={() => void cloudBridge.current?.disconnect()}>Выйти из серверной сессии</GhostButton>
        </div>
      )}

      {['connected', 'blocked', 'review'].includes(cloud.phase) && (
        <Disclosure summary={<span className="text-red-800">Удаление тестового аккаунта</span>}>
          <p className="text-xs text-ink/70 mb-3 pt-1">
            Удалит серверную тестовую историю и завершит все её сессии. Локальная история останется на этом устройстве. Реальных подписок и автосписаний в этом контуре нет.
          </p>
          <GhostButton
            onClick={() => {
              if (prompt('Для удаления введи УДАЛИТЬ ТЕСТОВЫЙ АККАУНТ') === 'УДАЛИТЬ ТЕСТОВЫЙ АККАУНТ') {
                void cloudBridge.current?.removeAccount();
              }
            }}
            className="text-red-700 border-red-200"
          >
            Удалить мой тестовый аккаунт с сервера
          </GhostButton>
        </Disclosure>
      )}

      {error && <p role="alert" className="text-sm text-red-800 font-semibold">{error}</p>}
    </Card>
  );
}
