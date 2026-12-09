import test from 'node:test';
import assert from 'node:assert/strict';
import { goalCriterionProgress, eventsOnDate } from './src/goals.ts';
import { defaultState, migrateState, reducer } from './src/store.tsx';
import { emptyFinance, reduceFinance } from './src/finance.ts';
import { scheduledOn } from './src/schedule.ts';

function seedOnboardedState() {
  return reducer(defaultState(), {
    type: 'COMPLETE_ONBOARDING',
    payload: {
      referralCode: '',
      source: '',
      codeWord: '',
      character: 'robot',
      heroName: 'МиВиГо',
      heroEnabled: true,
      trackName: 'Дело',
      habit: {
        id: 'h1',
        name: 'Чтение',
        sphere: 'Дело',
        targetMin: 5,
        targetGoal: 20,
        unit: 'мин',
        unitKind: 'minutes',
        noQuantity: false,
        days: [0, 1, 2, 3, 4, 5, 6],
        reminderOn: false,
        reminderTime: null,
        startDate: '2026-11-01',
        anchorEvent: '',
        cycleDays: 90,
        version: 1,
        timezone: 'Europe/Moscow',
      },
    },
  });
}

test('goalCriterionProgress computes increasing, decreasing, clamped and null progress', () => {
  assert.deepEqual(goalCriterionProgress(undefined), { raw: null, clamped: null });
  assert.deepEqual(goalCriterionProgress({ unit: 'кг', baseline: 70, target: 70, actual: 70, version: 1 }), { raw: null, clamped: null });

  const inc = goalCriterionProgress({ unit: 'стр', baseline: 0, target: 100, actual: 125, version: 1 });
  assert.equal(inc.raw, 1.25);
  assert.equal(inc.clamped, 1);

  const dec = goalCriterionProgress({ unit: 'кг', baseline: 80, target: 70, actual: 75, version: 1 });
  assert.equal(dec.raw, 0.5);
  assert.equal(dec.clamped, 0.5);

  const neg = goalCriterionProgress({ unit: 'стр', baseline: 10, target: 20, actual: 5, version: 1 });
  assert.equal(neg.raw, -0.5);
  assert.equal(neg.clamped, 0);
});

test('wishes, goals, milestones and one-off steps update cleanly without altering XP', () => {
  let state = seedOnboardedState();
  state = reducer(state, {
    type: 'SAVE_WISH',
    wish: {
      id: 'w1',
      title: 'Поездка в горы',
      status: 'saved',
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:00:00Z',
    },
  });
  assert.equal(state.wishes.length, 1);

  state = reducer(state, {
    type: 'SAVE_GOAL',
    goal: {
      id: 'g1',
      title: 'Прочитать книгу',
      sphere: 'Дело',
      horizon: 'month',
      status: 'active',
      linkedHabitIds: ['h1'],
      criterion: { unit: 'стр', baseline: 0, target: 200, actual: 50, version: 1 },
      milestones: [{ id: 'm1', title: 'Первые 100 страниц', done: false }],
      oneOffActions: [{ id: 'a1', title: 'Купить закладки', done: false }],
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:00:00Z',
    },
  });
  assert.equal(state.goals.length, 1);

  state = reducer(state, { type: 'TOGGLE_GOAL_STEP', goalId: 'g1', stepId: 'm1', kind: 'milestone' });
  state = reducer(state, { type: 'UPDATE_GOAL_ACTUAL', goalId: 'g1', actual: 100 });
  assert.equal(state.goals[0].milestones[0].done, true);
  assert.equal(state.goals[0].criterion.actual, 100);
  assert.equal(state.xp, 0);

  state = reducer(state, { type: 'DELETE_WISH', id: 'w1' });
  assert.equal(state.wishes.length, 0);
});

test('life events do not auto-alter habit schedule unless user chooses PAUSE_RANGE', () => {
  let state = seedOnboardedState();
  state = reducer(state, {
    type: 'SAVE_LIFE_EVENT',
    event: {
      id: 'e1',
      title: 'Отпуск',
      category: 'vacation',
      startDate: '2026-12-10',
      endDate: '2026-12-15',
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:00:00Z',
    },
  });
  assert.equal(eventsOnDate(state.lifeEvents, '2026-12-12').length, 1);
  assert.equal(eventsOnDate(state.lifeEvents, '2026-12-16').length, 0);
  // Schedule remains unchanged before explicit pause
  assert.equal(scheduledOn(state.habits[0], '2026-12-12', state.pausedUntil, state.transfers), true);

  state = reducer(state, { type: 'PAUSE_RANGE', from: '2026-12-10', to: '2026-12-15' });
  assert.equal(scheduledOn(state.habits[0], '2026-12-12', state.pausedUntil, state.transfers), false);
  assert.equal(scheduledOn(state.habits[0], '2026-12-09', state.pausedUntil, state.transfers), true);
  assert.equal(scheduledOn(state.habits[0], '2026-12-16', state.pausedUntil, state.transfers), true);
});

test('personal instructions and legacy state migration preserve backward compatibility', () => {
  let state = seedOnboardedState();
  state = reducer(state, {
    type: 'SAVE_INSTRUCTION',
    instruction: {
      id: 'i1',
      text: 'Утром получается стабильнее',
      sourceFact: '5/5 утром против 1/4 вечером',
      status: 'confirmed',
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:00:00Z',
    },
  });
  assert.equal(state.instructions.length, 1);

  const legacyMigrated = migrateState({ onboarded: false, xp: 40 });
  assert.deepEqual(legacyMigrated.wishes, []);
  assert.deepEqual(legacyMigrated.goals, []);
  assert.deepEqual(legacyMigrated.lifeEvents, []);
  assert.deepEqual(legacyMigrated.instructions, []);
  assert.deepEqual(legacyMigrated.finance.purchases, []);
});

test('finance purchases track statuses without creating income or altering goal balance', () => {
  let fin = emptyFinance();
  fin = reduceFinance(fin, {
    type: 'purchase',
    purchase: {
      id: 'p1',
      name: 'Новый монитор',
      amount: 3500000,
      currency: 'RUB',
      status: 'want',
      goalId: '',
      note: '',
      updatedAt: '2026-12-01T10:00:00Z',
    },
  });
  assert.equal(fin.purchases.length, 1);
  fin = reduceFinance(fin, {
    type: 'purchase',
    purchase: { ...fin.purchases[0], status: 'irrelevant' },
  });
  assert.equal(fin.purchases[0].status, 'irrelevant');
  assert.equal(fin.transactions.length, 0);
  fin = reduceFinance(fin, { type: 'deletePurchase', id: 'p1' });
  assert.equal(fin.purchases.length, 0);
});
