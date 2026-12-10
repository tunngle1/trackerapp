import assert from 'node:assert/strict';

export default async function run(page, ui) {
  page.on('dialog', d => d.accept());
  const apiLog = [];
  page.on('response', async r => {
    if (r.url().includes('/api/')) { try { apiLog.push(`${r.request().method()} ${new URL(r.url()).pathname} ${r.status()} ${JSON.stringify((await r.json()).revision ?? '')}`); } catch { apiLog.push(`${r.request().method()} ${r.url()} ${r.status()}`); } }
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => localStorage.clear());
  await page.evaluate(() => localStorage.setItem('mewego-state-v1', JSON.stringify({
    onboarded: true, pro: false, energy: 0, coins: 100, xp: 0, entries: {}, settings: { animations: false },
    onboarding: { character: 'robot', heroName: 'МиВиГо', heroEnabled: true, trackName: 'Облако', habit: {
      id: 'qa', name: 'Серверная привычка', sphere: 'Дело', targetMin: 5, targetGoal: 20, unit: 'мин', unitKind: 'minutes', noQuantity: false,
      days: [0, 1, 2, 3, 4, 5, 6], reminderTime: null, reminderOn: false, startDate: '2026-11-01', anchorEvent: '', cycleDays: 90, version: 1,
    } },
  })));
  await page.reload();
  await page.getByRole('button', { name: 'Ещё', exact: true }).waitFor();

  const health = await page.evaluate(() => fetch('/api/health').then(r => r.json()));
  assert.equal(health.available, true);

  await page.getByRole('button', { name: 'Ещё', exact: true }).click();
  await page.getByText('Серверное хранение · тест', { exact: true }).waitFor();
  await page.getByLabel(/Подтверждаю: это вымышленные данные/).check();
  await page.getByRole('button', { name: 'Открыть тестовую серверную сессию', exact: true }).click();
  await page.getByText('Тестовый аккаунт создан', { exact: false }).first().waitFor();
  await page.getByRole('button', { name: 'Перенести локальную историю в пустой серверный профиль', exact: true }).click();
  await page.getByText('История перенесена и сохранена на сервере', { exact: false }).first().waitFor();

  const recoveryCode = await page.getByLabel('Выданный код восстановления', { exact: true }).inputValue();
  assert(recoveryCode.length >= 8);

  await page.getByRole('button', { name: 'Сегодня', exact: true }).click();
  await page.getByRole('button', { name: 'Цель выполнена', exact: true }).click();
  console.log('LOCAL after click:', JSON.stringify(await page.evaluate(() => ({ entries: JSON.parse(localStorage.getItem('mewego-state-v1'))?.entries, cloud: localStorage.getItem('mewego-cloud-v1') }))));
  let remote = null;
  for (let i = 0; i < 30; i++) {
    remote = await page.evaluate(() => fetch('/api/state').then(r => r.json()).catch(() => null));
    if (remote && Object.values(remote.state?.entries ?? {}).flatMap(m => Object.values(m)).some(e => e.check === 'F')) break;
    await page.waitForTimeout(500);
  }
  console.log('API LOG:', apiLog.join(' | '));
  console.log('REMOTE rev', remote?.revision, 'entries', Object.keys(remote?.state?.entries ?? {}));
  const remoteChecks = Object.values(remote?.state?.entries ?? {}).flatMap(m => Object.values(m)).map(e => e.check);
  assert(remoteChecks.includes('F'), `remote checks: ${JSON.stringify(remoteChecks)} rev=${remote?.revision}`);
  const accountId = remote.accountId;

  await page.reload();
  await page.getByText('сохранено на сервере', { exact: false }).first().waitFor();
  const persisted = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('mewego-state-v1')).entries).flatMap(m => Object.values(m)).map(e => e.check));
  assert(persisted.includes('F'));
  await page.screenshot({ path: 'qa-cloud-connected.png', fullPage: false });

  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('button', { name: /Начать/ }).first().waitFor();
  await page.getByText('Уже есть серверная тестовая история', { exact: true }).click();
  await page.getByLabel(/Подтверждаю: это вымышленные данные/).check();
  await page.getByText('Восстановить тестовую историю по коду', { exact: true }).click();
  await page.getByLabel('Код восстановления', { exact: true }).fill(recoveryCode);
  await page.getByRole('button', { name: 'Восстановить серверную историю', exact: true }).click();
  await page.getByText('На сервере уже есть история', { exact: false }).first().waitFor();
  await page.getByRole('button', { name: 'Использовать серверную историю', exact: true }).click();
  await page.getByRole('button', { name: 'Ещё', exact: true }).waitFor();
  const recovered = await page.evaluate(() => JSON.parse(localStorage.getItem('mewego-state-v1')));
  assert.equal(recovered.habits[0].name, 'Серверная привычка');
  assert(Object.values(recovered.entries).flatMap(m => Object.values(m)).map(e => e.check).includes('F'));
  let remoteAfter = null;
  for (let i = 0; i < 20; i++) {
    remoteAfter = await page.evaluate(() => fetch('/api/state').then(r => r.json()).catch(() => null));
    if (remoteAfter?.accountId === accountId) break;
    await page.waitForTimeout(500);
  }
  assert.equal(remoteAfter?.accountId, accountId);
  assert(Object.values(remoteAfter.state.entries ?? {}).flatMap(m => Object.values(m)).some(e => e.check === 'F'));
  await page.screenshot({ path: 'qa-cloud-recovered.png', fullPage: false });

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  assert.equal(overflow, false);
  return { accountId, serverRevision: remoteAfter.revision, syncedCheck: 'F', recoveryAcrossDevices: true, persistenceAfterReload: true, mobileOverflow: overflow };
}
