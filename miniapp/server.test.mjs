import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { memoryDatabase } from './server/memory.ts';
import { migrateDatabase } from './server/database.ts';
import { createHandler } from './server/handler.ts';
import { defaultState } from './server/domain.ts';

let db, server, base;
before(async () => {
  db = await memoryDatabase();
  await migrateDatabase(db);
  server = createServer(createHandler(async () => db));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { if (server) await new Promise(resolve => server.close(resolve)); if (db) await db.close(); });
async function request(path, { method = 'GET', cookie, body, origin = true } = {}) {
  const response = await fetch(`${base}/api/${path}`, {
    method, headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...(origin ? { Origin: base } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, data: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0], cookieHeader: response.headers.get('set-cookie') };
}
const create = () => request('session', { method: 'POST', body: { syntheticDataOnly: true } });
function habit() { return { id: 'habit-test', name: 'Тестовое чтение', sphere: 'Дело', targetMin: 5, targetGoal: 20, unit: 'мин', unitKind: 'minutes', noQuantity: false, days: [0, 1, 2, 3, 4, 5, 6], reminderOn: false, reminderTime: null, startDate: '2026-01-01', anchorEvent: '', cycleDays: 90, version: 1, timezone: 'Europe/Moscow' }; }
function onboarding() { return { type: 'COMPLETE_ONBOARDING', payload: { referralCode: '', source: '', codeWord: '', character: 'robot', heroName: 'МиВиГо', heroEnabled: true, trackName: 'Тест', habit: habit() } }; }
async function action(account, action, expectedRevision = account.data.revision, operationId = randomUUID()) {
  return request('actions', { method: 'POST', cookie: account.cookie, body: { action, expectedRevision, operationId } });
}
async function onboarded() { const a = await create(); const r = await action(a, onboarding()); assert.equal(r.status, 200); return { ...r, cookie: a.cookie }; }

test('database migrations are repeatable', async () => {
  await migrateDatabase(db);
  assert.equal((await db.query('SELECT version FROM mewego_schema_versions')).length, 4);
});
test('health verifies database without exposing connection information', async () => {
  const r = await request('health');
  assert.equal(r.status, 200); assert.equal(r.data.available, true);
  assert.equal('DATABASE_URL' in r.data, false);
});
test('private synthetic sessions use HttpOnly cookies and hashed tokens', async () => {
  const a = await create();
  assert.equal(a.status, 201); assert(a.cookieHeader.includes('HttpOnly')); assert(a.cookieHeader.includes('SameSite=Lax'));
  assert.equal('sessionToken' in a.data, false);
  const raw = a.cookie.split('=')[1];
  assert.equal((await db.query('SELECT token_hash FROM mewego_sessions WHERE token_hash=$1', [raw])).length, 0);
});
test('missing authentication, missing opt-in and cross-origin mutations are rejected', async () => {
  assert.equal((await request('state')).status, 401);
  assert.equal((await request('session', { method: 'POST', body: {} })).status, 422);
  assert.equal((await request('session', { method: 'POST', body: { syntheticDataOnly: true }, origin: false })).status, 403);
});
test('accounts cannot read or write another account by changing body or query identifiers', async () => {
  const a = await onboarded(), b = await create();
  const r = await request(`state?accountId=${a.data.accountId}`, { cookie: b.cookie });
  assert.equal(r.data.accountId, b.data.accountId); assert.equal(r.data.state.onboarded, false);
  const injected = await request('actions', { method: 'POST', cookie: b.cookie, body: { accountId: a.data.accountId, operationId: randomUUID(), expectedRevision: 0, action: onboarding() } });
  assert.equal(injected.status, 422);
});
test('server derives P/M/F/S from actual volume and awards a unique day only once', async () => {
  const a = await onboarded(); let revision = a.data.revision;
  for (const [value, expected] of [[3, 'P'], [5, 'M'], [12, 'M'], [20, 'F'], [30, 'F'], [0, 'S']]) {
    const r = await action(a, { type: 'LOG_ENTRY', date: '2026-11-05', value }, revision++);
    assert.equal(r.status, 200); assert.equal(r.data.state.entries['habit-test']['2026-11-05'].check, expected);
    assert.equal(r.data.state.xp, expected === 'F' || expected === 'M' ? 10 : 0);
  }
  const ledger = await db.query('SELECT delta_xp FROM mewego_game_ledger WHERE account_id=$1', [a.data.accountId]);
  assert.deepEqual(ledger.map(r => r.delta_xp).sort((a,b) => a-b), [-10, 10]);
});
test('client cannot directly set XP, coins or server permissions', async () => {
  const a = await onboarded();
  for (const command of [{ type: 'ADD_XP', amount: 1000 }, { type: 'ADD_COINS', amount: 1000 }, { type: 'SET_PRO', pro: true }]) assert.equal((await action(a, command)).status, 422);
  const r = await request('state', { cookie: a.cookie }); assert.equal(r.data.state.xp, 0);
});
test('retries are idempotent and changing the payload for an operation ID is rejected', async () => {
  const a = await onboarded(), operationId = randomUUID();
  const command = { type: 'LOG_ENTRY', date: '2026-11-06', value: 20 };
  const first = await action(a, command, a.data.revision, operationId);
  const repeated = await action(a, command, a.data.revision, operationId);
  assert.equal(first.status, 200); assert.equal(repeated.status, 200); assert.equal(repeated.data.duplicate, true);
  assert.equal(repeated.data.state.xp, 10);
  assert.equal((await action(a, { ...command, value: 0 }, first.data.revision, operationId)).status, 409);
  assert.equal((await db.query('SELECT id FROM mewego_game_ledger WHERE account_id=$1', [a.data.accountId])).length, 1);
});
test('concurrent changes use optimistic revisions instead of overwriting history', async () => {
  const a = await onboarded();
  const results = await Promise.all([action(a, { type: 'LOG_ENTRY', date: '2026-11-07', value: 20 }), action(a, { type: 'LOG_ENTRY', date: '2026-11-08', value: 5 })]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  const state = await request('state', { cookie: a.cookie });
  assert.equal(Object.keys(state.data.state.entries['habit-test'] ?? {}).length, 1);
});
test('local import is one-time, recalculates rewards, preserves history and is retry-safe', async () => {
  const a = await create(), state = defaultState(), operationId = randomUUID();
  state.onboarded = true; state.onboarding = { ...onboarding().payload, habit: undefined }; state.habits = [habit()]; state.activeHabitId = habit().id; state.xp = 99999; state.coins = 99999;
  state.entries['habit-test'] = { '2026-11-09': { date: '2026-11-09', habitId: 'habit-test', obligationId: 'local-one', planVersion: 1, value: 20, check: 'F', status: 'full', done: true, full: true, xpAwarded: 1000, coinsAwarded: 1000, recordedAt: '2026-11-09T10:00:00Z', updatedAt: '2026-11-09T10:00:00Z' } };
  const body = { operationId, expectedRevision: 0, state };
  const imported = await request('import', { method: 'POST', cookie: a.cookie, body });
  assert.equal(imported.status, 200); assert.equal(imported.data.state.xp, 10); assert.equal(imported.data.state.coins, 1);
  assert.equal(imported.data.state.entries['habit-test']['2026-11-09'].obligationId, 'local-one');
  assert.equal((await request('import', { method: 'POST', cookie: a.cookie, body })).data.duplicate, true);
  assert.equal((await request('import', { method: 'POST', cookie: a.cookie, body: { ...body, operationId: randomUUID(), expectedRevision: 1 } })).status, 409);
});
test('multiple habits keep separate entries, schedules, pauses and rewards', async () => {
  const a = await onboarded(); let revision = a.data.revision;
  const second = { ...habit(), id: 'habit-two', name: 'Вторая привычка', days: [0, 1, 2, 3, 4, 5, 6] };
  let r = await action(a, { type: 'ADD_HABIT', habit: second }, revision++);
  assert.equal(r.status, 200); assert.equal(r.data.state.habits.length, 2); assert.equal(r.data.state.activeHabitId, 'habit-two');
  r = await action(a, { type: 'LOG_ENTRY', habitId: 'habit-test', date: '2026-11-10', value: 20 }, revision++);
  assert.equal(r.status, 200);
  assert.equal(r.data.state.entries['habit-test']['2026-11-10'].check, 'F');
  assert.equal(r.data.state.entries['habit-two']?.['2026-11-10'], undefined);
  r = await action(a, { type: 'LOG_CHECK', habitId: 'habit-two', date: '2026-11-10', check: 'M' }, revision++);
  assert.equal(r.status, 200); assert.equal(r.data.state.xp, 20); assert.equal(r.data.state.coins, 2);
  r = await action(a, { type: 'PAUSE', habitId: 'habit-two', until: '2099-01-01' }, revision++);
  assert.equal(r.status, 200);
  assert.equal(r.data.state.habits.find(h => h.id === 'habit-two').pauseRanges.length > 0, true);
  assert.equal(r.data.state.pausedUntil, null);
  r = await action(a, { type: 'ARCHIVE_HABIT', habitId: 'habit-two', archived: true }, revision++);
  assert.equal(r.status, 200); assert.equal(r.data.state.habits.find(h => h.id === 'habit-two').archived, true);
  r = await action(a, { type: 'LOG_ENTRY', habitId: 'habit-two', date: '2026-11-11', value: 20 }, revision++);
  assert.equal(r.status, 422);
  const ledger = await db.query('SELECT habit_id, delta_xp FROM mewego_game_ledger WHERE account_id=$1', [a.data.accountId]);
  assert.deepEqual(ledger.map(l => `${l.habit_id}:${l.delta_xp}`).sort(), ['habit-test:10', 'habit-two:10']);
});
test('late transfer moves a missed obligation and two obligations may share a date', async () => {
  const a = await onboarded(); let revision = a.data.revision;
  let r = await action(a, { type: 'TRANSFER', habitId: 'habit-test', from: '2026-11-12', to: '2026-12-20' }, revision++);
  assert.equal(r.status, 200); assert.equal(r.data.state.transfers['habit-test:2026-11-12'], '2026-12-20');
  r = await action(a, { type: 'TRANSFER', habitId: 'habit-test', from: '2026-11-13', to: '2026-12-20' }, revision++);
  assert.equal(r.status, 200); assert.equal(r.data.state.transfers['habit-test:2026-11-13'], '2026-12-20');
  r = await action(a, { type: 'LOG_ENTRY', habitId: 'habit-test', date: '2026-11-14', value: 20 }, revision++);
  assert.equal(r.status, 200);
  r = await action(a, { type: 'TRANSFER', habitId: 'habit-test', from: '2026-11-14', to: '2026-12-21' }, revision);
  assert.equal(r.status, 422);
});
test('streak freeze preserves the series across one missed day', async () => {
  const a = await onboarded(); let revision = a.data.revision;
  const msk = (offsetDays) => new Date(Date.now() + offsetDays * 86400000).toLocaleDateString('en-CA', { timeZone: 'Europe/Moscow' });
  let r = await action(a, { type: 'LOG_ENTRY', habitId: 'habit-test', date: msk(-2), value: 20 }, revision++);
  assert.equal(r.status, 200);
  r = await action(a, { type: 'LOG_ENTRY', habitId: 'habit-test', date: msk(0), value: 20 }, revision++);
  assert.equal(r.status, 200);
  assert.equal(r.data.state.streak, 2);
  assert(r.data.state.streakFreezes >= 1);
  assert(r.data.state.maxStageEver >= 1);
});
test('evening outing spends energy for a server-derived reward once a day', async () => {
  const a = await onboarded(); let revision = a.data.revision;
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Moscow' });
  const closed = await action(a, { type: 'LOG_ENTRY', habitId: 'habit-test', date: today, value: 20 }, revision++);
  assert.equal(closed.status, 200);
  const r = await action(a, { type: 'EVENING_OUTING' }, revision);
  if (new Date().getHours() < 18) assert.equal(r.status, 422);
  else {
    assert.equal(r.status, 200);
    assert.equal(r.data.state.xp, closed.data.state.xp + 10); assert.equal(r.data.state.coins, closed.data.state.coins + 2);
    assert.equal(r.data.state.energy, closed.data.state.energy - 1); assert.equal(r.data.state.lastOutingDate, today);
    const residual = await db.query('SELECT delta_xp FROM mewego_game_ledger WHERE account_id=$1 AND habit_id IS NULL', [a.data.accountId]);
    assert.equal(residual.length, 1); assert.equal(Number(residual[0].delta_xp), 10);
    const again = await action(a, { type: 'EVENING_OUTING' }, r.data.revision);
    assert.equal(again.status, 422);
  }
});
test('malformed financial input returns validation error rather than a server exception', async () => {
  const a = await onboarded();
  const r = await action(a, { type: 'FINANCE', command: { type: 'transaction', transaction: { id: 'x', note: {} } } });
  assert.equal(r.status, 422);
});
test('recovery opens the same private account on another device without exposing session tokens', async () => {
  const a = await create();
  const r = await request('recovery', { method: 'POST', body: { syntheticDataOnly: true, recoveryCode: a.data.recoveryCode } });
  assert.equal(r.status, 200); assert.equal(r.data.accountId, a.data.accountId); assert.notEqual(r.cookie, a.cookie);
  assert.equal('sessionToken' in r.data, false);
  assert.equal((await request('recovery', { method: 'POST', body: { syntheticDataOnly: true, recoveryCode: 'incorrect' } })).status, 401);
});
test('logout invalidates the session while preserving the account history', async () => {
  const a = await onboarded();
  assert.equal((await request('logout', { method: 'POST', cookie: a.cookie, body: {} })).status, 200);
  assert.equal((await request('state', { cookie: a.cookie })).status, 401);
});
test('confirmed account deletion removes only the synthetic account and its related records', async () => {
  const a = await onboarded(), b = await create();
  assert.equal((await request('account', { method: 'DELETE', cookie: a.cookie, body: {} })).status, 422);
  assert.equal((await request('account', { method: 'DELETE', cookie: a.cookie, body: { confirm: 'DELETE MY TEST ACCOUNT' } })).status, 200);
  assert.equal((await db.query('SELECT id FROM mewego_accounts WHERE id=$1', [a.data.accountId])).length, 0);
  assert.equal((await db.query('SELECT account_id FROM mewego_states WHERE account_id=$1', [a.data.accountId])).length, 0);
  assert.equal((await request('state', { cookie: b.cookie })).status, 200);
});
test('server validates and persists wishes, goals, life events, instructions, range pauses and purchases', async () => {
  const a = await onboarded(); let revision = a.data.revision;
  let r = await action(a, { type: 'SAVE_WISH', wish: { id: 'w1', title: 'Тестовое желание', status: 'saved', createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:00:00Z' } }, revision++);
  assert.equal(r.status, 200); assert.equal(r.data.state.wishes.length, 1);
  r = await action(a, { type: 'SAVE_GOAL', goal: { id: 'g1', title: 'Тестовая цель', sphere: 'Дело', horizon: 'month', status: 'active', linkedHabitIds: ['habit-test'], milestones: [{ id: 'm1', title: 'Этап 1', done: false }], oneOffActions: [], createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:00:00Z' } }, revision++);
  assert.equal(r.status, 200); assert.equal(r.data.state.goals.length, 1);
  r = await action(a, { type: 'SAVE_LIFE_EVENT', event: { id: 'e1', title: 'Поездка', category: 'trip', startDate: '2026-12-10', endDate: '2026-12-12', createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:00:00Z' } }, revision++);
  assert.equal(r.status, 200); assert.equal(r.data.state.lifeEvents.length, 1);
  r = await action(a, { type: 'PAUSE_RANGE', from: '2026-12-10', to: '2026-12-12' }, revision++);
  assert.equal(r.status, 200); assert.equal(r.data.state.habits[0].pauseRanges.some(p => p.from === '2026-12-10' && p.to === '2026-12-12'), true);
  r = await action(a, { type: 'SAVE_INSTRUCTION', instruction: { id: 'i1', text: 'Утром лучше', status: 'hypothesis', createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:00:00Z' } }, revision++);
  assert.equal(r.status, 200); assert.equal(r.data.state.instructions.length, 1);
  r = await action(a, { type: 'FINANCE', command: { type: 'purchase', purchase: { id: 'p1', name: 'Книга', amount: 50000, currency: 'RUB', status: 'want', goalId: '', note: '', updatedAt: '2026-12-01T10:00:00Z' } } }, revision++);
  assert.equal(r.status, 200); assert.equal(r.data.state.finance.purchases.length, 1);
  const bad = await action(a, { type: 'SAVE_LIFE_EVENT', event: { id: 'e2', title: '', category: 'trip', startDate: '2026-12-10' } }, revision);
  assert.equal(bad.status, 422);
});

test('subscription endpoints require auth and autorenew persists', async () => {
  assert.equal((await request('subscription')).status, 401);
  const a = await onboarded();
  const empty = await request('subscription', { cookie: a.cookie });
  assert.equal(empty.data.active, false); assert.equal(empty.data.expiresAt, null); assert.equal(empty.data.autoRenew, false);
  const on = await request('subscription-autorenew', { method: 'POST', cookie: a.cookie, body: { enabled: true } });
  assert.equal(on.data.autoRenew, true);
  const off = await request('subscription-autorenew', { method: 'POST', cookie: a.cookie, body: { enabled: false } });
  assert.equal(off.data.autoRenew, false);
});

test('invoice creation requires payments configuration', async () => {
  const a = await onboarded();
  const r = await request('subscription-invoice', { method: 'POST', cookie: a.cookie, body: {} });
  assert.equal(r.status, 503); assert.equal(r.data.code, 'PAYMENTS_NOT_CONFIGURED');
});

test('telegram payment webhook rejects missing secret and credits 30 days idempotently', async () => {
  const a = await onboarded();
  const payload = `sub:${a.data.accountId}:${randomUUID()}`;
  await db.query(`INSERT INTO mewego_payments(id,account_id,amount_kopeks,status,invoice_payload) VALUES ($1,$2,49900,'pending',$3)`, [randomUUID(), a.data.accountId, payload]);
  const noSecret = await request('telegram-webhook', { method: 'POST', body: {} });
  assert.equal(noSecret.status, 503);
  process.env.TELEGRAM_WEBHOOK_SECRET = 'wh-test';
  const wrong = await fetch(`${base}/api/telegram-webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': 'nope' }, body: JSON.stringify({}) });
  assert.equal(wrong.status, 401);
  const update = { message: { successful_payment: { invoice_payload: payload, telegram_payment_charge_id: 'tg-charge-1', provider_payment_charge_id: 'prov-1', total_amount: 49900, currency: 'RUB' } } };
  const post = () => fetch(`${base}/api/telegram-webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': 'wh-test' }, body: JSON.stringify(update) }).then(r => r.json());
  assert.equal((await post()).ok, true);
  const sub = await request('subscription', { cookie: a.cookie });
  assert.equal(sub.data.active, true);
  const firstExpiry = new Date(sub.data.expiresAt).getTime();
  assert(firstExpiry > Date.now() + 25 * 86400 * 1000 && firstExpiry < Date.now() + 35 * 86400 * 1000);
  assert.equal((await post()).ok, true);
  const [pay] = await db.query('SELECT count(*) AS n FROM mewego_payments WHERE account_id=$1 AND status=$2', [a.data.accountId, 'succeeded']);
  assert.equal(Number(pay.n), 1);
  const subAfter = await request('subscription', { cookie: a.cookie });
  assert.equal(new Date(subAfter.data.expiresAt).getTime(), firstExpiry);
  delete process.env.TELEGRAM_WEBHOOK_SECRET;
});

test('subscription can be revoked with confirmation', async () => {
  const a = await onboarded();
  assert.equal((await request('subscription', { method: 'DELETE', cookie: a.cookie, body: {} })).status, 422);
  await db.query(`INSERT INTO mewego_subscriptions(account_id,active,expires_at) VALUES ($1,true,now()+interval '30 days')`, [a.data.accountId]);
  const r = await request('subscription', { method: 'DELETE', cookie: a.cookie, body: { confirm: 'CANCEL MY SUBSCRIPTION' } });
  assert.equal(r.data.active, false); assert.equal(r.data.expiresAt, null); assert.equal(r.data.autoRenew, false);
});

test('activation codes: paid code redeems once and credits 30 days', async () => {
  const a = await onboarded(), b = await onboarded();
  const codeId = randomUUID(), code = 'MWG-TEST-1234';
  await db.query(`INSERT INTO mewego_activation_codes(id,code,status,days) VALUES ($1,$2,'paid',30)`, [codeId, code]);
  assert.equal((await request('subscription-activate', { method: 'POST', cookie: a.cookie, body: {} })).status, 422);
  const bad = await request('subscription-activate', { method: 'POST', cookie: a.cookie, body: { code: 'MWG-NOPE-0000' } });
  assert.equal(bad.status, 404);
  const ok = await request('subscription-activate', { method: 'POST', cookie: a.cookie, body: { code } });
  assert.equal(ok.data.active, true);
  const exp = new Date(ok.data.expiresAt).getTime();
  assert(exp > Date.now() + 25 * 86400 * 1000 && exp < Date.now() + 35 * 86400 * 1000);
  const reuse = await request('subscription-activate', { method: 'POST', cookie: b.cookie, body: { code } });
  assert.equal(reuse.status, 409);
  const pendingId = randomUUID();
  await db.query(`INSERT INTO mewego_activation_codes(id,code,status,days) VALUES ($1,'MWG-PEND-7777','pending',30)`, [pendingId]);
  assert.equal((await request(`pay-status?id=${pendingId}`)).data.code, null);
  await db.query(`UPDATE mewego_activation_codes SET status='paid',paid_at=now() WHERE id=$1`, [pendingId]);
  const st = await request(`pay-status?id=${pendingId}`);
  assert.equal(st.data.code, 'MWG-PEND-7777');
  assert.equal((await request('pay-status?id=00000000-0000-4000-8000-000000000000')).status, 404);
});
