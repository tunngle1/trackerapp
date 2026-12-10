import assert from 'node:assert/strict';

export default async function run(page, ui) {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('button', { name: /Начать/ }).first().waitFor();
  const fresh = await ui.snapshot();
  assert(fresh.includes('Начать'));
  await page.getByRole('button', { name: 'Начать тестирование', exact: true }).click();
  await page.getByRole('button', { name: 'Дальше', exact: true }).click();
  await page.getByLabel('Моя привычка', { exact: true }).fill('Читать учебник');
  await page.getByRole('button', { name: 'Дальше', exact: true }).click();
  await page.getByLabel('Сколько ты готов сделать даже в сложный день?', { exact: true }).fill('0,5');
  await page.getByLabel('Сколько ты хочешь делать в обычный день?', { exact: true }).fill('0,25');
  assert.equal(await page.getByRole('button', { name: 'Дальше', exact: true }).isDisabled(), true);
  await page.getByLabel('Сколько ты хочешь делать в обычный день?', { exact: true }).fill('1,5');
  await page.reload();
  await page.getByRole('heading', { name: 'Мой минимум и моя цель', exact: true }).waitFor();
  assert.equal(await page.getByLabel('Сколько ты готов сделать даже в сложный день?', { exact: true }).inputValue(), '0,5');
  await page.getByRole('button', { name: 'Своими словами', exact: true }).click();
  await page.getByLabel('Мой минимум', { exact: true }).fill('Открыть учебник и прочитать абзац');
  await page.getByLabel('Моя цель', { exact: true }).fill('Разобрать одно упражнение');
  await page.screenshot({ path: 'qa-onboarding-mobile.png', fullPage: true });
  await page.getByRole('button', { name: 'Дальше', exact: true }).click();
  await page.getByRole('button', { name: 'Дальше', exact: true }).click();
  await page.getByRole('button', { name: 'Москва (UTC+3)', exact: true }).click();
  await page.getByRole('button', { name: 'Сб', exact: true }).click();
  await page.getByRole('button', { name: 'Вс', exact: true }).click();
  await page.getByRole('button', { name: 'Дальше', exact: true }).click();
  await page.getByRole('button', { name: 'Дальше', exact: true }).click();
  await page.getByRole('button', { name: 'Начать мой путь', exact: true }).click();
  await page.getByRole('button', { name: 'Ещё', exact: true }).waitFor();
  const onboarded = await page.evaluate(() => JSON.parse(localStorage.getItem('mewego-state-v1')));
  assert.equal(onboarded.habits.length, 1);
  assert.equal(onboarded.activeHabitId, onboarded.habits[0].id);
  assert.equal(onboarded.habits[0].minimumText, 'Открыть учебник и прочитать абзац');
  assert.equal(onboarded.habits[0].timezone, 'Europe/Moscow');
  assert.equal(await page.evaluate(() => localStorage.getItem('mewego-onboarding-draft-v3')), null);
  for (const [label, check] of [['Минимум выполнен', 'M'], ['Цель выполнена', 'F'], ['Выполнено частично', 'P']]) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await page.waitForFunction(expected => Object.values(JSON.parse(localStorage.getItem('mewego-state-v1')).entries).flatMap(m => Object.values(m)).some(e => e.check === expected), check);
  }
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('mewego-state-v1')); s.habits[0].noQuantity = false; s.habits[0].targetMin = 0.5; s.habits[0].targetGoal = 1.5; localStorage.setItem('mewego-state-v1', JSON.stringify(s)); });
  await page.reload();
  await page.getByRole('button', { name: 'Ещё', exact: true }).waitFor();
  const migratedDecimal = await page.evaluate(() => JSON.parse(localStorage.getItem('mewego-state-v1')).habits[0].targetMin);
  assert.equal(migratedDecimal, 0.5);
  await page.evaluate(() => localStorage.setItem('mewego-state-v1', '{broken'));
  await page.reload();
  await page.getByRole('button', { name: /Начать/ }).first().waitFor();
  await page.evaluate(() => localStorage.setItem('mewego-state-v1', JSON.stringify({
    onboarded: true, pro: false, energy: 0, coins: 1000, entries: {}, settings: { animations: false },
    onboarding: { character: 'robot', heroName: 'МиВиГо', heroEnabled: true, trackName: 'Проверка', habit: {
      id: 'qa', name: 'Читать каждый день', sphere: 'Дело', targetMin: 5, targetGoal: 20, unit: 'мин', unitKind: 'minutes', noQuantity: false,
      days: [0, 1, 2, 3, 4, 5, 6], reminderTime: null, reminderOn: false, startDate: '2026-11-01', anchorEvent: '', cycleDays: 90, version: 1,
    } },
  })));
  await page.reload();
  await page.getByRole('button', { name: 'Ещё', exact: true }).waitFor();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('mewego-state-v1') || '{}').finance);
  const reducerResults = await page.evaluate(async () => {
    window.__vite_plugin_react_preamble_installed__ = true;
    window.$RefreshReg$ = () => {};
    window.$RefreshSig$ = () => type => type;
    const { reducer, planStats, todayStr } = await import('/src/store.tsx');
    let state = JSON.parse(localStorage.getItem('mewego-state-v1'));
    const today = todayStr();
    const { intervalStats } = await import('/src/analytics.ts');
    const habit = state.habits[0], hid = habit.id;
    const fixtureChecks = ['F', 'F', 'F', 'F', 'F', 'M', 'M', 'P', 'S'];
    const fixtureEntries = Object.fromEntries(fixtureChecks.map((check, i) => [`2026-11-${String(i + 1).padStart(2, '0')}`, { check }]));
    const interval = intervalStats(habit, { ...state, entries: { [hid]: fixtureEntries } }, '2026-11-01', '2026-11-10');
    const checks = [3, 5, 12, 20, 30, 0].map(value => {
      state = reducer(state, { type: 'LOG_ENTRY', date: today, value });
      return state.entries[hid][today].check;
    });
    const zeroStats = planStats(habit, state.entries[hid] ?? {}, today, today, state.pausedUntil, state.transfers);
    const oldHistory = state.entryRevisions[hid][today].length;
    const energy = state.energy;
    state = reducer(state, { type: 'LOG_ENTRY', date: today, value: 20 });
    state = reducer(state, { type: 'LOG_ENTRY', date: today, value: 20 });
    const repeatedEnergy = state.energy;
    const oldPlanVersion = state.entries[hid][today].planVersion;
    state = reducer(state, { type: 'UPDATE_HABIT', patch: { targetGoal: 50, days: [1] } });
    state = reducer(state, { type: 'LOG_ENTRY', date: today, value: 20 });
    const todayCheck = state.entries[hid][today].check;
    const todayPlanVersion = state.entries[hid][today].planVersion;
    state = reducer(state, { type: 'PAUSE', until: today });
    const pastScheduled = planStats(state.habits[0], {}, '2026-11-01', '2026-11-07', state.pausedUntil, state.transfers).planned;
    return { checks, zeroStats, interval, oldHistory, energy, repeatedEnergy, oldPlanVersion, todayCheck, todayPlanVersion, pastScheduled, migratedPro: state.pro };
  });
  assert.deepEqual(reducerResults.checks, ['P', 'M', 'M', 'F', 'F', 'S']);
  assert.equal(reducerResults.interval.n, 10);
  assert.equal(reducerResults.interval.lower, 0.7);
  assert.equal(reducerResults.interval.upper, 0.8);
  assert.equal(reducerResults.interval.fact, 0.8);
  assert.equal(reducerResults.interval.completeness, 0.9);
  assert.equal(reducerResults.zeroStats.skipped, 1);
  assert.equal(reducerResults.zeroStats.attempts, 0);
  assert.equal(reducerResults.energy, reducerResults.repeatedEnergy);
  assert.equal(reducerResults.todayCheck, 'F');
  assert.equal(reducerResults.oldPlanVersion, reducerResults.todayPlanVersion);
  assert.equal(reducerResults.pastScheduled, 7);
  assert.equal(reducerResults.migratedPro, true);
  assert.equal(await page.locator('.animate-floaty').first().evaluate(e => getComputedStyle(e).animationName), 'none');
  await page.getByRole('button', { name: 'Герой', exact: true }).click();
  await page.getByText('Предметы для твоего мира', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: /¢/ }).count(), 0);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('mewego-state-v1')).coins), 1000);

  await page.getByRole('button', { name: 'Ещё', exact: true }).click();
  await page.getByRole('button', { name: 'Посмотреть финансовый модуль' }).click();
  await page.getByRole('button', { name: 'Подключить мои деньги' }).click();
  await page.getByRole('button', { name: 'Предыдущий месяц' }).click();
  await page.getByRole('button', { name: 'Операции', exact: true }).click();
  const addOperation = async (kind, amount, date) => {
    await page.getByRole('button', { name: 'Добавить операцию', exact: true }).click();
    await page.getByLabel('Тип операции', { exact: true }).selectOption(kind);
    await page.getByLabel('Сумма (RUB)', { exact: true }).fill(amount);
    await page.getByLabel('Фактическая дата', { exact: true }).fill(date);
    await page.getByRole('button', { name: 'Сохранить операцию', exact: true }).click();
    await page.getByRole('heading', { name: 'Новая операция' }).waitFor({ state: 'hidden' });
  };
  await addOperation('income', '180000', '2026-11-05');
  await addOperation('expense', '125000', '2026-11-05');
  await page.getByRole('button', { name: 'Добавить операцию', exact: true }).click();
  await page.getByLabel('Тип операции', { exact: true }).selectOption('refund');
  await page.getByLabel('Сумма (RUB)', { exact: true }).fill('5000');
  await page.getByLabel('Фактическая дата', { exact: true }).fill('2026-11-06');
  await page.getByLabel('Исходный расход', { exact: true }).selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Сохранить операцию', exact: true }).click();
  await page.getByRole('heading', { name: 'Новая операция' }).waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Обзор', exact: true }).click();
  const summary = await page.locator('dl').innerText();
  assert(summary.includes('180'));
  assert(summary.includes('120'));
  assert(summary.includes('60'));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  assert.equal(overflow, false);
  await page.screenshot({ path: 'qa-finance-mobile.png', fullPage: true });
  await page.setViewportSize({ width: 430, height: 932 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.screenshot({ path: 'qa-finance-wide.png', fullPage: true });

  await page.getByRole('button', { name: 'План', exact: true }).click();
  await page.getByLabel('Общий лимит расходов (RUB)', { exact: true }).fill('130000');
  await page.getByRole('button', { name: 'Сохранить план', exact: true }).click();
  await page.getByRole('button', { name: 'Обзор', exact: true }).click();
  assert((await page.locator('.finance-screen').innerText()).includes('92.3%'));
  await page.reload();
  await page.getByRole('button', { name: 'Ещё', exact: true }).click();
  await page.getByRole('button', { name: 'Открыть мои деньги', exact: true }).click();
  await page.getByRole('button', { name: 'Предыдущий месяц' }).click();
  assert((await page.locator('dl').innerText()).includes('180'));
  const persisted = await page.evaluate(() => JSON.parse(localStorage.getItem('mewego-state-v1')).finance);
  assert.equal(persisted.transactions.length, 3);
  assert.equal(persisted.plans['2026-11:RUB'].expense, 13000000);
  await page.getByRole('button', { name: 'Цели', exact: true }).click();
  await page.getByText('Добавить цель', { exact: true }).click();
  for (const name of ['Поездка', 'Обучение']) {
    await page.getByLabel('Название цели', { exact: true }).last().fill(name);
    await page.getByLabel('Целевая сумма (RUB)', { exact: true }).last().fill('180000');
    await page.getByLabel('Исходно выделено (не новый доход)', { exact: true }).last().fill('0');
    await page.getByRole('button', { name: 'Сохранить цель', exact: true }).last().click();
  }
  await page.getByRole('heading', { name: 'Обучение', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Операции', exact: true }).click();
  for (const [kind, amount] of [['allocation', '100000'], ['reallocation', '20000']]) {
    await page.getByRole('button', { name: 'Добавить операцию', exact: true }).click();
    await page.getByLabel('Тип операции', { exact: true }).selectOption(kind);
    await page.getByLabel('Сумма (RUB)', { exact: true }).fill(amount);
    await page.getByLabel('Фактическая дата', { exact: true }).fill('2026-11-07');
    await page.getByLabel('Цель', { exact: true }).selectOption({ label: 'Поездка' });
    if (kind === 'reallocation') await page.getByLabel('Цель назначения', { exact: true }).selectOption({ label: 'Обучение' });
    await page.getByRole('button', { name: 'Сохранить операцию', exact: true }).click();
    await page.getByRole('heading', { name: 'Новая операция' }).waitFor({ state: 'hidden' });
  }
  await page.getByRole('button', { name: 'План', exact: true }).click();
  await page.getByText('Добавить плановый платёж', { exact: true }).click();
  await page.getByLabel('Название платежа', { exact: true }).fill('Связь');
  await page.getByLabel('Плановая сумма (RUB)', { exact: true }).fill('10000');
  await page.getByLabel('Срок платежа', { exact: true }).fill('2026-11-15');
  await page.getByRole('button', { name: 'Сохранить платёж', exact: true }).click();
  await page.getByText('Изменить или распределить оплату', { exact: true }).click();
  await page.getByLabel('Записанный расход', { exact: true }).selectOption({ index: 1 });
  await page.getByLabel('Часть суммы на этот платёж', { exact: true }).fill('3000');
  await page.getByRole('button', { name: 'Связать оплату', exact: true }).click();
  await page.getByRole('button', { name: 'Обзор', exact: true }).click();
  assert((await page.locator('.finance-screen').innerText()).includes('частично оплачен'));
  const finalFinance = await page.evaluate(() => JSON.parse(localStorage.getItem('mewego-state-v1')).finance);
  assert.equal(finalFinance.allocations[0].amount, 300000);
  const balances = await page.evaluate(async () => {
    const { goalBalance, monthSummary } = await import('/src/finance.ts');
    const f = JSON.parse(localStorage.getItem('mewego-state-v1')).finance;
    return { balances: f.goals.map(g => goalBalance(f, g.id)).sort((a,b) => a-b), income: monthSummary(f, '2026-11', 'RUB').income };
  });
  assert.deepEqual(balances.balances, [2000000, 8000000]);
  assert.equal(balances.income, 18000000);
  await page.getByRole('button', { name: 'Следующий месяц' }).click();
  await page.getByRole('button', { name: 'Следующий месяц' }).click();
  await page.getByRole('button', { name: 'Операции', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: 'Добавить операцию', exact: true }).count(), 0);
  await page.getByRole('button', { name: 'План', exact: true }).click();
  await page.getByLabel('Ожидаемый доход (RUB)', { exact: true }).fill('200000');
  await page.getByRole('button', { name: 'Сохранить план', exact: true }).click();
  await page.getByRole('button', { name: 'Мой путь', exact: true }).click();
  await page.getByRole('button', { name: 'Предыдущий месяц привычки', exact: true }).click();
  await page.getByRole('button', { name: /^\d{1,2} [а-я]+ \d{4}:/ }).first().click();
  await page.getByLabel('Фактический объём', { exact: true }).fill('3');
  await page.getByRole('button', { name: 'Сохранить исправление', exact: true }).click();
  assert((await page.locator('body').innerText()).includes('Сохранено: Выполнено частично'));
  await page.getByLabel('Фактический объём', { exact: true }).fill('12');
  await page.getByRole('button', { name: 'Сохранить исправление', exact: true }).click();
  assert((await page.locator('body').innerText()).includes('Сохранено: Минимум выполнен'));

  await page.getByRole('button', { name: 'Ещё', exact: true }).click();
  await page.getByRole('button', { name: 'Добавить привычку', exact: true }).click();
  await page.getByLabel('Название', { exact: true }).fill('Утренняя зарядка');
  await page.getByLabel('Минимум', { exact: true }).fill('1');
  await page.getByLabel('Цель', { exact: true }).fill('5');
  await page.getByRole('button', { name: 'Сохранить привычку', exact: true }).click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('mewego-state-v1')).habits.length === 2);
  const twoHabits = await page.evaluate(() => JSON.parse(localStorage.getItem('mewego-state-v1')));
  assert.equal(twoHabits.activeHabitId, twoHabits.habits[1].id);
  await page.getByRole('button', { name: 'Мой путь', exact: true }).click();
  await page.getByRole('button', { name: 'Утренняя зарядка', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Читать каждый день', exact: true }).click();

  await page.setViewportSize({ width: 320, height: 800 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.screenshot({ path: 'qa-calendar-mobile.png', fullPage: true });
  return { freshOnboarding: true, malformedStorageRecovery: true, reducerResults, financeTransactions: finalFinance.transactions.length, goals: balances.balances, partialPayment: true, futurePlanOnly: true, calendarCorrection: true, mobileOverflow: overflow, persistenceAfterReload: true };
}
