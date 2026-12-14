import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyHealthData, buy, importStrong, loadGame, logWeight, logWorkout } from '../src/state/service';
import { createMemoryStore } from '../src/state/store';
import type { RawSession } from '../src/data/ingest';

const TODAY = '2026-11-03';
const local = (date: string, h: number, m = 0) => {
  const [y, mo, d] = date.split('-').map(Number);
  return new Date(y, mo - 1, d, h, m).getTime();
};

const CSV = `Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE
2026-11-03 09:00:00,Push,1h,Bench Press,1,135,8,0,0,,,
2026-11-03 09:00:00,Push,1h,Bench Press,2,145,6,0,0,,,
2026-10-20 09:00:00,Pull,50m,Barbell Row,1,115,8,0,0,,,
`;

test('service: the game starts on first run and stays there', async () => {
  const store = createMemoryStore();
  const first = await loadGame(store, '2026-11-01');
  assert.equal(first.startDate, '2026-11-01');
  const later = await loadGame(store, '2026-11-20');
  assert.equal(later.startDate, '2026-11-01');
});

test('service: importing a Strong CSV adds workouts, and importing it again adds nothing', async () => {
  const store = createMemoryStore();
  await loadGame(store, '2026-11-01'); // game starts 11-01, so the 10-20 workout is history
  const first = await importStrong(store, CSV, 'lb', TODAY);
  assert.equal(first.inFile, 2);
  assert.equal(first.added, 2);
  assert.equal(first.beforeStart, 1);

  const again = await importStrong(store, CSV, 'lb', TODAY);
  assert.equal(again.added, 0);
  assert.equal(again.alreadyImported, 2);

  const g = await loadGame(store, TODAY);
  assert.equal(g.workouts.length, 2);
  assert.ok(g.state.totalXp > 0); // the 11-03 workout counts; the 10-20 one only set a baseline
});

test('service: a Strong workout that Health Connect also recorded counts once', async () => {
  const store = createMemoryStore();
  await loadGame(store, '2026-11-01');
  const hc: RawSession = {
    id: 'hc:com.google.android.apps.fitness:1',
    origin: 'com.google.android.apps.fitness',
    typeName: 'STRENGTH_TRAINING',
    startMs: local('2026-11-03', 9, 2),
    endMs: local('2026-11-03', 10, 1),
  };
  await applyHealthData(store, { fromMs: local('2026-10-01', 0), sessions: [hc], recovery: [], body: [] });
  const summary = await importStrong(store, CSV, 'lb', TODAY);
  assert.equal(summary.matchedHealthConnect, 1);
  const g = await loadGame(store, TODAY);
  assert.equal(g.workouts.filter((w) => w.date === '2026-11-03').length, 1);
  assert.ok(g.workouts.find((w) => w.date === '2026-11-03')!.sets);
});

test('service: syncing again replaces Health Connect sessions instead of piling up', async () => {
  const store = createMemoryStore();
  await loadGame(store, '2026-11-01');
  const swim = (id: string, startMs: number): RawSession => ({ id, origin: 'com.ultrahuman.android', typeName: 'SWIMMING_POOL', startMs, endMs: startMs + 45 * 60_000 });
  const from = local('2026-10-01', 0);
  await applyHealthData(store, { fromMs: from, sessions: [swim('hc:u:1', local('2026-11-02', 18))], recovery: [], body: [] });
  await applyHealthData(store, { fromMs: from, sessions: [swim('hc:u:1', local('2026-11-02', 18)), swim('hc:u:2', local('2026-11-03', 18))], recovery: [], body: [] });
  assert.equal((await loadGame(store, TODAY)).workouts.length, 2);
});

test('service: manual workouts and weigh-ins are credited and drive the game', async () => {
  const store = createMemoryStore();
  await loadGame(store, '2026-11-01');
  await logWorkout(store, { kind: 'walk', date: '2026-11-02', durationMin: 30 }); // a short manual walk still counts
  await logWorkout(store, { kind: 'swim', date: '2026-11-02', durationMin: 40 });
  await logWeight(store, '2026-11-03', 188.4);
  const g = await loadGame(store, TODAY);
  assert.equal(g.workouts.length, 2);
  assert.equal(g.latestWeightLb, 188.4);
  assert.ok(g.state.descent);
  await assert.rejects(() => logWeight(store, TODAY, 12), /wrong/);
});

test('service: buying spends coins and budget, and refuses what you cannot afford', async () => {
  const store = createMemoryStore();
  await loadGame(store, '2026-11-01');
  const poor = await buy(store, 'wine', TODAY);
  assert.equal(poor.ok, false);

  // Earn enough coins: many long swims.
  for (let d = 2; d <= 3; d++) {
    await logWorkout(store, { kind: 'swim', date: `2026-11-0${d}`, durationMin: 120 });
    await logWorkout(store, { kind: 'ride', date: `2026-11-0${d}`, durationMin: 120, distanceKm: 40 });
  }
  const before = await loadGame(store, TODAY);
  assert.ok(before.state.coins >= 80);
  const r = await buy(store, 'cocktail-home', TODAY); // $8 = 80 coins
  assert.equal(r.ok, true);
  const after = await loadGame(store, TODAY);
  assert.ok(after.state.coins <= before.state.coins - 80 + 1);
  assert.equal(after.state.budget.spentUsd, 8);
});

test('service: the weight unit of the last Strong import is remembered for one-tap imports', async () => {
  const store = createMemoryStore();
  assert.equal((await loadGame(store, '2026-11-01')).strongUnit, 'lb');
  await importStrong(store, CSV, 'kg', TODAY);
  assert.equal((await loadGame(store, TODAY)).strongUnit, 'kg');
});

test('service: re-importing in the other unit corrects the sets instead of duplicating', async () => {
  const store = createMemoryStore();
  await loadGame(store, '2026-11-01');
  await importStrong(store, CSV, 'lb', TODAY);
  await importStrong(store, CSV, 'kg', TODAY);
  const g = await loadGame(store, TODAY);
  assert.equal(g.workouts.filter((w) => w.date === '2026-11-03').length, 1);
  assert.equal(g.workouts.find((w) => w.date === '2026-11-03')!.sets![0].weightKg, 135); // read as kg this time
});

test('looks: buying a look costs coins once and adds it to the wardrobe', async () => {
  const { buyLook, loadGame } = await import('../src/state/service');
  const store = createMemoryStore();
  const today = '2026-11-10';
  // Not enough coins at the start.
  const poor = await buyLook(store, 'dojo-gi', today);
  assert.equal(poor.ok, false);
  const before = await loadGame(store, today);
  assert.equal(before.ownedLookIds.includes('dojo-gi'), false);
  assert.ok(before.ownedLookIds.includes('gym-tee'));

  // Earn coins with a manual week of workouts, then buy.
  const { logWorkout } = await import('../src/state/service');
  for (const d of ['2026-11-10', '2026-11-10', '2026-11-10']) await logWorkout(store, { kind: 'run', date: d, durationMin: 120, distanceKm: 20 });
  const rich = await loadGame(store, today);
  assert.ok(rich.state.coins >= 600, `coins ${rich.state.coins}`);
  {
    const r = await buyLook(store, 'dojo-gi', today);
    assert.equal(r.ok, true);
    const after = await loadGame(store, today);
    assert.ok(after.ownedLookIds.includes('dojo-gi'));
    assert.equal(after.state.coins, rich.state.coins - 600);
    assert.equal((await buyLook(store, 'dojo-gi', today)).ok, false);
  }
});

const setRows = (n: number, duration: string) =>
  Array.from({ length: n }, (_, i) => `2026-11-03 21:00:00,Chest,${duration},Bench Press,${i + 1},135,8,0,0,,,`).join('\n');
const strongCsv = (n: number, duration: string) => `Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE\n${setRows(n, duration)}\n`;

test('service: a Strong workout logged after the fact (timer of 5 minutes) counts by its sets', async () => {
  const store = createMemoryStore();
  await loadGame(store, '2026-11-01');
  const summary = await importStrong(store, strongCsv(8, '5m'), 'lb', TODAY);
  assert.equal(summary.countedBySets, 1);
  assert.equal(summary.tooShort, 0);
  const g = await loadGame(store, TODAY);
  assert.equal(g.state.thisWeek.credited, 1);
  assert.ok(g.state.totalXp > 0);
  assert.equal(g.workouts[0].estimated, true);
});

test('service: a short workout with few sets is reported, and counts once its length is set by hand', async () => {
  const store = createMemoryStore();
  await loadGame(store, '2026-11-01');
  const summary = await importStrong(store, strongCsv(3, '5m'), 'lb', TODAY);
  assert.equal(summary.countedBySets, 0);
  assert.equal(summary.tooShort, 1);
  let g = await loadGame(store, TODAY);
  assert.equal(g.state.thisWeek.credited, 0);

  const { setWorkoutDuration } = await import('../src/state/service');
  await setWorkoutDuration(store, g.workouts[0].id, 40);
  g = await loadGame(store, TODAY);
  assert.equal(g.state.thisWeek.credited, 1);
  assert.equal(g.workouts[0].durationMin, 40);
  assert.equal(g.workouts[0].edited, true);

  // Importing the same file again keeps the length that was set by hand.
  await importStrong(store, strongCsv(3, '5m'), 'lb', TODAY);
  g = await loadGame(store, TODAY);
  assert.equal(g.state.thisWeek.credited, 1);

  await setWorkoutDuration(store, g.workouts[0].id, null);
  g = await loadGame(store, TODAY);
  assert.equal(g.state.thisWeek.credited, 0);
  await assert.rejects(() => setWorkoutDuration(store, g.workouts[0].id, 0), /how long/);
});

test('service: a workout shared from Strong as text imports, counts, and sharing it again adds nothing', async () => {
  const { readFileSync } = await import('node:fs');
  const share = readFileSync(new URL('./fixtures/strong-share.txt', import.meta.url), 'utf8');
  const store = createMemoryStore();
  await loadGame(store, '2026-11-09');
  const first = await importStrong(store, share, 'kg', '2026-11-14');
  assert.equal(first.inFile, 1);
  assert.equal(first.added, 1);
  assert.equal(first.countedBySets, 1);
  assert.equal(first.weightUnit, 'lb');
  const again = await importStrong(store, share, 'kg', '2026-11-14');
  assert.equal(again.added, 0);
  const g = await loadGame(store, '2026-11-14');
  assert.equal(g.workouts.length, 1);
  assert.equal(g.state.thisWeek.credited, 1);
  // A shared workout does not change the unit remembered for CSV files without units.
  assert.equal(g.strongUnit, 'lb');
  await assert.rejects(() => importStrong(store, 'just some text', 'lb', '2026-11-14'), /not a Strong export or a shared Strong workout/);
});

test('service: the same workout from a share and from the CSV export counts once', async () => {
  const { readFileSync } = await import('node:fs');
  const share = readFileSync(new URL('./fixtures/strong-share.txt', import.meta.url), 'utf8');
  const csv = `Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE
${Array.from({ length: 15 }, (_, i) => `2026-11-13 17:50:27,Afternoon Workout,6m,Leg Curl,${i + 1},55,12,0,0,,,`).join('\n')}
`;
  const store = createMemoryStore();
  await loadGame(store, '2026-11-09');
  await importStrong(store, share, 'lb', '2026-11-14');
  await importStrong(store, csv, 'lb', '2026-11-14');
  const g = await loadGame(store, '2026-11-14');
  assert.equal(g.workouts.length, 1);
  assert.equal(g.state.thisWeek.credited, 1);
});

test('service: finishing the plan\'s next session moves the plan on', async () => {
  const { savePlan, finishLoggedWorkout } = await import('../src/state/service');
  const { defaultPlan } = await import('../src/data/training');
  const { addExercise, newWorkout, toggleSet } = await import('../src/data/workoutLog');
  const { exerciseLibrary, findExercise } = await import('../src/data/exercises');
  const store = createMemoryStore();
  await loadGame(store, '2026-12-01');
  await savePlan(store, { ...defaultPlan(), rotation: ['upper', 'lower'], next: 0 });
  const start = Date.UTC(2026, 11, 14, 10, 0);
  let w = addExercise(newWorkout(start, 'lb'), findExercise(exerciseLibrary([], []), 'Bench Press (Barbell)')!, 1);
  const r = toggleSet(w, 0, 0, { weight: 135, reps: 8 }, start + 60_000);
  assert.ok(r.ok);
  if (!r.ok) return;
  w = { ...r.workout, planSlot: 0 };
  const summary = await finishLoggedWorkout(store, w, start + 40 * 60_000, '2026-12-14');
  assert.equal(summary.counted, true);
  const g = await loadGame(store, '2026-12-14');
  assert.equal(g.plan!.next, 1);
  assert.equal(g.workouts[0].sets!.length, 1);
});
