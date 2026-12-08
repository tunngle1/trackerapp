import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyFinance, migrateFinance, parseMoney, reduceFinance, validateFinance, monthSummary, goalBalance, commitmentPaid, categoryNet, financeToday } from './src/finance.ts';
import { scheduledOn, planAt, validLocalDate } from './src/schedule.ts';

const tx = (id, kind, amount, patch = {}) => ({ id, kind, amount, currency: 'RUB', date: '2026-11-05', categoryId: 'other', note: '', goalId: '', destinationGoalId: '', originalId: '', revision: 1, updatedAt: '2026-11-05T10:00:00Z', ...patch });
const add = (state, transaction) => reduceFinance(state, { type: 'transaction', transaction });
const goal = (id, initial = 0) => ({ id, initial, name: id, target: 18000000, currency: 'RUB', archived: false });
const commitment = (id, amount) => ({ id, name: id, amount, currency: 'RUB', dueDate: '2026-11-15', state: 'planned', revision: 1 });

test('money is parsed as exact safe integer minor units', () => {
  assert.equal(parseMoney('499,10'), 49910);
  assert.equal(parseMoney('0.01'), 1);
  for (const value of ['', '-1', '1.234', 'Infinity', '1e6', '90071992547409910']) assert.equal(parseMoney(value), null);
});

test('month totals match v3 example; currencies and transfers stay separate', () => {
  let s = emptyFinance();
  s = add(s, tx('i', 'income', 18000000));
  s = add(s, tx('e', 'expense', 12500000));
  s = add(s, tx('r', 'refund', 500000, { originalId: 'e' }));
  s = add(s, tx('t', 'transfer', 1500000));
  s = add(s, tx('loan', 'loan', 900000));
  s = add(s, tx('usd', 'income', 10000, { currency: 'USD' }));
  s = reduceFinance(s, { type: 'plan', plan: { month: '2026-11', currency: 'RUB', income: null, expense: 13000000, limits: { other: 13000000 }, goalTargets: {}, revision: 1, updatedAt: '' } });
  const result = monthSummary(s, '2026-11', 'RUB');
  assert.equal(result.income, 18000000);
  assert.equal(result.net, 12000000);
  assert.equal(result.difference, 6000000);
  assert.equal(result.remaining, 1000000);
  assert.equal(result.limit, 13000000);
  assert.equal(result.percent, 120 / 130);
  assert.equal(categoryNet(s, '2026-11', 'RUB', 'other'), 12000000);
  assert.equal(monthSummary(s, '2026-11', 'USD').income, 10000);
});

test('returns are counted at actual date and may produce negative net expenses', () => {
  let s = add(emptyFinance(), tx('e', 'expense', 500000, { date: '2026-10-01' }));
  s = add(s, tx('r', 'refund', 500000, { originalId: 'e' }));
  assert.equal(monthSummary(s, '2026-11', 'RUB').net, -500000);
  assert.equal(validateFinance(s, { type: 'transaction', transaction: tx('r2', 'refund', 1, { originalId: 'e' }) }) !== null, true);
  assert.equal(validateFinance(s, { type: 'transaction', transaction: tx('r3', 'refund', 1, { originalId: 'missing' }) }) !== null, true);
});

test('expense edit/delete cannot orphan refunds or invalidate their amount/date', () => {
  const original = tx('e', 'expense', 10000);
  let s = add(emptyFinance(), original);
  s = add(s, tx('r', 'refund', 5000, { originalId: 'e' }));
  for (const patch of [{ deleted: true }, { amount: 4000 }, { currency: 'USD' }, { date: '2026-11-06' }, { kind: 'income' }]) {
    assert.notEqual(validateFinance(s, { type: 'transaction', transaction: { ...original, ...patch, revision: 2 } }), null);
  }
});

test('transaction requests are idempotent and stale corrections cannot overwrite', () => {
  const original = tx('e', 'expense', 10000);
  let s = add(emptyFinance(), original);
  assert.equal(add(s, original), s);
  const corrected = { ...original, amount: 20000, revision: 2 };
  s = add(s, corrected);
  assert.equal(s.transactionRevisions.length, 1);
  assert.equal(add(s, original), s);
  s = add(s, { ...corrected, deleted: true, revision: 3 });
  assert.equal(monthSummary(s, '2026-11', 'RUB').gross, 0);
  assert.equal(s.transactionRevisions.length, 2);
});

test('goal allocation/reallocation is not income or new savings', () => {
  let s = emptyFinance();
  for (const g of [goal('a'), goal('b')]) s = reduceFinance(s, { type: 'goal', goal: g });
  s = add(s, tx('alloc', 'allocation', 10000000, { goalId: 'a' }));
  s = add(s, tx('move', 'reallocation', 2000000, { goalId: 'a', destinationGoalId: 'b' }));
  assert.equal(goalBalance(s, 'a'), 8000000);
  assert.equal(goalBalance(s, 'b'), 2000000);
  const result = monthSummary(s, '2026-11', 'RUB');
  assert.equal(result.income, 0);
  assert.equal(result.netDeposits, 0);
  s = add(s, tx('deposit', 'deposit', 4000000, { goalId: 'a' }));
  s = add(s, tx('withdraw', 'withdrawal', 500000, { goalId: 'a' }));
  assert.equal(monthSummary(s, '2026-11', 'RUB').netDeposits, 3500000);
});

test('purchase from a goal is one expense and one decrease of allocated funds', () => {
  let s = reduceFinance(emptyFinance(), { type: 'goal', goal: goal('a', 100000) });
  s = add(s, tx('buy', 'goal_purchase', 20000, { goalId: 'a' }));
  assert.equal(goalBalance(s, 'a'), 80000);
  assert.equal(monthSummary(s, '2026-11', 'RUB').gross, 20000);
});

test('goal currency mismatch and future/invalid facts are rejected', () => {
  let s = reduceFinance(emptyFinance(), { type: 'goal', goal: goal('a') });
  for (const t of [tx('a', 'deposit', 1, { currency: 'USD', goalId: 'a' }), tx('f', 'expense', 1, { date: '9999-01-01' }), tx('bad', 'expense', 1, { date: '2026-02-30' }), tx('n', 'expense', 1.1)]) assert.notEqual(validateFinance(s, { type: 'transaction', transaction: t }), null);
});

test('partial payments are unique and cannot allocate above transaction amount', () => {
  let s = emptyFinance();
  for (const c of [commitment('a', 1000000), commitment('b', 500000)]) s = reduceFinance(s, { type: 'commitment', commitment: c });
  s = add(s, tx('expense', 'expense', 300000));
  const allocation = { id: 'one', transactionId: 'expense', commitmentId: 'a', amount: 300000 };
  s = reduceFinance(s, { type: 'allocate', allocation });
  s = reduceFinance(s, { type: 'allocate', allocation });
  assert.equal(commitmentPaid(s, 'a'), 300000);
  assert.equal(1000000 - commitmentPaid(s, 'a'), 700000);
  assert.equal(s.allocations.length, 1);
  assert.notEqual(validateFinance(s, { type: 'allocate', allocation: { ...allocation, id: 'two', commitmentId: 'b', amount: 1 } }), null);
  assert.notEqual(validateFinance(s, { type: 'transaction', transaction: { ...s.transactions[0], deleted: true, revision: 2 } }), null);
});

test('refunds require payment allocations to be reconciled first', () => {
  let s = reduceFinance(emptyFinance(), { type: 'commitment', commitment: commitment('a', 10000) });
  s = add(s, tx('expense', 'expense', 10000));
  s = reduceFinance(s, { type: 'allocate', allocation: { id: 'one', transactionId: 'expense', commitmentId: 'a', amount: 10000 } });
  const refund = tx('refund', 'refund', 5000, { originalId: 'expense' });
  assert.notEqual(validateFinance(s, { type: 'transaction', transaction: refund }), null);
  s = reduceFinance(s, { type: 'removeAllocation', id: 'one' });
  s = add(s, refund);
  assert.equal(monthSummary(s, '2026-11', 'RUB').net, 5000);
  assert.notEqual(validateFinance(s, { type: 'allocate', allocation: { id: 'two', transactionId: 'expense', commitmentId: 'a', amount: 10000 } }), null);
});

test('goal corrections preserve the previous amount without new income', () => {
  let s = reduceFinance(emptyFinance(), { type: 'goal', goal: goal('a', 10000) });
  s = reduceFinance(s, { type: 'goal', goal: goal('a', 15000) });
  assert.equal(s.goalRevisions[0].initial, 10000);
  assert.equal(goalBalance(s, 'a'), 15000);
  assert.equal(monthSummary(s, '2026-11', 'RUB').income, 0);
});

test('null and zero plans do not create a percentage; revisions are preserved', () => {
  let s = emptyFinance();
  assert.equal(monthSummary(s, '2026-11', 'RUB').limit, null);
  const plan = { month: '2026-11', currency: 'RUB', income: null, expense: 0, limits: {}, goalTargets: {}, revision: 1, updatedAt: '' };
  s = reduceFinance(s, { type: 'plan', plan });
  assert.equal(monthSummary(s, '2026-11', 'RUB').percent, null);
  s = reduceFinance(s, { type: 'plan', plan: { ...plan, revision: 2, expense: 10000 } });
  assert.equal(s.planRevisions.length, 1);
  assert.equal(s.planRevisions[0].expense, 0);
});

test('finance migration preserves local money and history; malformed root is safe', () => {
  assert.deepEqual(migrateFinance(null).transactions, []);
  const s = add(emptyFinance(), tx('e', 'expense', 50000));
  assert.deepEqual(migrateFinance(JSON.parse(JSON.stringify(s))).transactions, s.transactions);
  assert.equal(migrateFinance({ transactions: null, timezone: 'invalid' }).transactions.length, 0);
});

test('timezone determines month at UTC boundary', () => {
  assert.equal(financeToday('Europe/Moscow', new Date('2026-11-30T22:00:00Z')), '2026-12-01');
  assert.equal(financeToday('America/New_York', new Date('2026-12-01T01:00:00Z')), '2026-11-30');
});

const habit = { id: 'h', name: 'Habit', sphere: 'Дело', targetMin: 5, targetGoal: 20, unit: 'мин', unitKind: 'minutes', noQuantity: false, days: [1, 2, 3, 4, 5, 6, 0], reminderTime: null, reminderOn: false, startDate: '2026-11-01', anchorEvent: '', cycleDays: 90, version: 2, pauseRanges: [] };
const snapshot = (version, effectiveFrom, days) => ({ version, effectiveFrom, days, targetMin: 5, targetGoal: version === 1 ? 20 : 30, unit: 'мин', unitKind: 'minutes', noQuantity: false, reminderTime: null, reminderOn: false, anchorEvent: '' });

test('plan versions preserve original schedule and thresholds', () => {
  const h = { ...habit, days: [1], planHistory: [snapshot(1, '2026-11-01', [1, 2, 3, 4, 5, 6, 0]), snapshot(2, '2026-11-20', [1])] };
  assert.equal(scheduledOn(h, '2026-11-10'), true);
  assert.equal(scheduledOn(h, '2026-11-24'), false);
  assert.equal(planAt(h, '2026-11-10').targetGoal, 20);
  assert.equal(planAt(h, '2026-11-24').targetGoal, 30);
});

test('pause excludes only its range and does not rewrite previous obligations', () => {
  const h = { ...habit, pauseRanges: [{ from: '2026-11-10', to: '2026-11-15' }] };
  assert.equal(scheduledOn(h, '2026-11-09'), true);
  assert.equal(scheduledOn(h, '2026-11-12'), false);
  assert.equal(scheduledOn(h, '2026-11-16'), true);
  assert.equal(scheduledOn(h, '2026-11-09', { from: '2026-11-01', to: '2026-11-15' }), false);
  assert.equal(scheduledOn(h, '2026-11-09', { from: '2026-11-10', to: '2026-11-15' }), true);
});

test('transferred source is excluded, target is counted once', () => {
  const h = { ...habit, days: [1] };
  const transfers = { 'h:2026-11-02': '2026-11-03' };
  assert.equal(scheduledOn(h, '2026-11-02', null, transfers), false);
  assert.equal(scheduledOn(h, '2026-11-03', null, transfers), true);
});

test('local dates reject overflowing calendar days', () => {
  assert.equal(validLocalDate('2026-02-29'), false);
  assert.equal(validLocalDate('2028-02-29'), true);
  assert.equal(validLocalDate('2026-13-01'), false);
});
