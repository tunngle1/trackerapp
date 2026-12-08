import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultDraft, restoreDraft, draftError, positiveDecimal } from './src/onboarding.ts';

test('decimal thresholds preserve fractional values without silent coercion', () => {
  assert.equal(positiveDecimal('0,5'), 0.5);
  assert.equal(positiveDecimal('1.25'), 1.25);
  for (const value of ['', '0', '-1', 'Infinity', '1e4', 'text']) assert.equal(positiveDecimal(value), null);
});
test('invalid threshold order is rejected instead of changed', () => {
  const d = { ...defaultDraft(), minVal: '20', goalVal: '5' };
  assert.notEqual(draftError(d, 3), null);
  assert.equal(d.goalVal, '5');
});
test('qualitative thresholds require two explicit descriptions', () => {
  const d = { ...defaultDraft(), unitKind: 'none' };
  assert.notEqual(draftError(d, 3), null);
  assert.equal(draftError({ ...d, minimumText: 'Открыть книгу', goalText: 'Прочитать выбранный раздел' }, 3), null);
});
test('draft roundtrip preserves step, timezone, custom unit and all inputs', () => {
  const d = { ...defaultDraft(), step: 5, habitName: 'А', minVal: '0,5', goalVal: '1.5', timezone: 'Asia/Tokyo', unitKind: 'custom', customUnit: 'главы' };
  assert.deepEqual(restoreDraft(JSON.parse(JSON.stringify(d))), d);
  assert.equal(draftError(d, 2), null);
});
test('malformed draft fields cannot break rendering', () => {
  const d = restoreDraft({ step: 999, days: null, heroName: {}, minVal: [], timezone: 'invalid', character: 'other', sphere: null });
  assert.equal(d.step, 0);
  assert.equal(typeof d.heroName, 'string');
  assert.equal(Array.isArray(d.days), true);
  assert.equal(d.character, 'robot');
});
test('empty schedule, invalid local date, time and timezone are rejected', () => {
  const d = defaultDraft();
  for (const patch of [{ days: [] }, { startDate: '2026-02-30' }, { reminderOn: true, reminderTime: '25:00' }, { timezone: 'invalid' }]) assert.notEqual(draftError({ ...d, ...patch }, 5), null);
});
