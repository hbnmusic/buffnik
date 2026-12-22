import { test } from 'node:test';
import assert from 'node:assert/strict';

import { homeLocalDate, withStepDays } from '../src/data/ingest';
import { addExercise, addWarmups, forgottenEnd, newWorkout, previousValues, removeSet, suggestionFor, toggleSet, warmupSets, type ActiveWorkout, type PreviousSet } from '../src/data/workoutLog';
import { computePhy, bodyValues } from '../src/engine/stats';
import { cyclingIn, hitFiveBoros, initFiveBoros } from '../src/engine/bosses';
import { coinsForXp, nextStepTier, scoreWorkout, stepTier } from '../src/engine/xp';
import type { ActivityEvent } from '../src/engine/types';
import { applyHealthData, finishLoggedWorkout, importStrong, loadGame, savePlan } from '../src/state/service';
import { defaultPlan } from '../src/data/training';
import { createMemoryStore } from '../src/state/store';

const BENCH = { name: 'Bench Press (Barbell)', kind: 'weight' as const, group: 'Chest' as const };
const tick = (w: ActiveWorkout, s: number, now = 0) => {
  const r = toggleSet(w, 0, s, { weight: 135, reps: 8 }, now);
  assert.ok(r.ok);
  return r.ok ? r.workout : w;
};
async function inZone<T>(tz: string, fn: () => Promise<T>): Promise<T> {
  const old = process.env.TZ;
  process.env.TZ = tz;
  try {
    return await fn();
  } finally {
    if (old === undefined) delete process.env.TZ;
    else process.env.TZ = old;
  }
}

test('suggestions: warm-ups never leak into working sets', () => {
  const last: PreviousSet[] = [135, 135, 135].map((weight) => ({ weight, reps: 8 }));
  let w = addExercise(newWorkout(0, 'lb'), BENCH, 3);
  w = addWarmups(w, 0, warmupSets(135, BENCH.name, 'lb', 5));
  const seen = (x: ActiveWorkout, prev: PreviousSet[]) => x.exercises[0].sets.map((_, s) => suggestionFor(x.exercises[0], s, prev).placeholder.weight);
  assert.deepEqual(seen(w, last), [55, 80, 110, 135, 135, 135]);
  // With no history, a working set still does not copy the warm-up above it.
  assert.deepEqual(seen(w, []), [55, 80, 110, undefined, undefined, undefined]);
  // Next time: last time's warm-ups come back as warm-ups, working sets as working sets.
  const lb = (l: number) => l / 2.2046226218;
  const hist: ActivityEvent[] = [{ id: 'a', kind: 'lift', date: '2026-12-10', durationMin: 40, origins: [], sets: [...[55, 80].map((l) => ({ exercise: BENCH.name, weightKg: lb(l), reps: 5, warmup: true })), ...[135, 140].map((l) => ({ exercise: BENCH.name, weightKg: lb(l), reps: 8 }))] }];
  const prev = previousValues(hist, BENCH.name, 'lb');
  const next = addExercise(newWorkout(0, 'lb'), BENCH, 2, 90, 2);
  assert.deepEqual(next.exercises[0].sets.map((x) => x.tag), ['warmup', 'warmup', undefined, undefined]);
  assert.deepEqual(seen(next, prev), [55, 80, 135, 140]);
});

test('rest bar: stays under the set that started it when sets are added or removed', () => {
  let w = tick(addExercise(newWorkout(0, 'lb'), BENCH, 3), 1);
  w = addWarmups(w, 0, warmupSets(135, BENCH.name, 'lb', 5));
  assert.equal(w.restSet?.s, 4);
  assert.ok(w.exercises[0].sets[4].done);
  w = removeSet(w, 0, 0);
  assert.equal(w.restSet?.s, 3);
  w = removeSet(w, 0, 3);
  assert.equal(w.restSet, undefined);
  assert.ok(w.restEndsMs, 'the rest itself keeps running');
});

test('forgotten finish: offers the last ticked set as the end', () => {
  const MIN = 60_000;
  const w = tick(addExercise(newWorkout(0, 'lb'), BENCH, 1), 0, 45 * MIN);
  assert.equal(forgottenEnd(w, 50 * MIN), null);
  assert.equal(forgottenEnd(w, 23 * 60 * MIN), 45 * MIN);
});

test('PHY: weigh-ins without body fat do not reset it', () => {
  const body = [{ date: 'a', weightKg: 84 }, { date: 'b', weightKg: 83, bodyFatPct: 21.5 }, { date: 'c', weightKg: 81, bodyFatPct: 19 }, { date: 'd', weightKg: 80 }];
  assert.equal(computePhy(bodyValues(body, 'first'), bodyValues(body, 'latest')), 20);
});

test('time zones: a workout keeps its date wherever the app is opened', async () => {
  const store = createMemoryStore();
  await store.setMeta('startDate', '2026-11-02');
  const start = Date.parse('2026-11-08T20:00:00-05:00'); // Sunday evening in New Jersey
  await inZone('America/New_York', async () => {
    const w = tick(addExercise(newWorkout(start, 'lb'), BENCH, 1), 0, start + 1000);
    await finishLoggedWorkout(store, w, start + 50 * 60_000, '2026-11-08');
  });
  const seen: string[] = [];
  for (const tz of ['America/New_York', 'Asia/Tokyo', 'Asia/Saigon']) await inZone(tz, async () => void seen.push((await loadGame(store, '2026-12-01')).workouts[0].date));
  assert.deepEqual(seen, ['2026-11-08', '2026-11-08', '2026-11-08']);
  assert.equal(homeLocalDate(start), '2026-11-08');
});

test('time zones: past days keep their steps when Health Connect cuts the days again', async () => {
  const store = createMemoryStore();
  const now = new Date(2026, 11, 22, 12).getTime();
  const sync = (recovery: { date: string; steps: number }[]) => applyHealthData(store, { fromMs: 0, sessions: [], recovery, body: [] }, now);
  await sync([{ date: '2026-12-15', steps: 21000 }, { date: '2026-12-22', steps: 4000 }]);
  await sync([{ date: '2026-12-15', steps: 9000 }, { date: '2026-12-22', steps: 12000 }]);
  assert.deepEqual((await store.listRecovery()).map((r) => r.steps), [21000, 12000]);
});

const HEAD = 'Date,Timezone,Workout,Workout Duration (s),Group,Exercise,Set,Weight (lb),Reps,RPE,Distance (ft),Duration (s),Rest Timer (s),Workout Notes,Exercise Notes';
const strong = (when: string, zone: string) => [HEAD, ...Array.from({ length: 12 }, (_, i) => `${when},${zone},Evening Workout,3000,,Bench Press (Barbell),${i + 1},135,8,,,,,,`)].join('\n');

test('strong: exports made in two zones are one workout, dated at home, and its rating stays', async () => {
  const store = createMemoryStore();
  await store.setMeta('startDate', '2026-11-01');
  await savePlan(store, { ...defaultPlan(), minutes: 20, perWeek: 7 });
  const a = await importStrong(store, strong('2026-11-03 10:00:00', 'Asia/Tokyo (+09:00) [device]'), 'lb', '2026-12-01');
  const before = (await loadGame(store, '2026-12-01')).workouts;
  await savePlan(store, { ...defaultPlan(), minutes: 90, perWeek: 2 });
  const b = await importStrong(store, strong('2026-11-02 20:00:00', 'America/New_York (-05:00) [device]'), 'lb', '2026-12-01');
  const after = (await loadGame(store, '2026-12-01')).workouts;
  assert.deepEqual([a.added, b.added, (await store.listSessions()).length], [1, 0, 1]);
  assert.equal(after[0].date, '2026-11-02');
  assert.deepEqual(after, before);
});

const walk = (over: Partial<ActivityEvent>): ActivityEvent => ({ id: 'w', kind: 'walk', date: '2026-12-20', durationMin: 60, origins: ['x'], ...over });

test('step days: each tier is one workout that pays more, and same-day walks are not paid twice', () => {
  assert.equal(stepTier(9999), null);
  assert.equal(stepTier(17000)?.steps, 15000);
  assert.equal(nextStepTier(17000)?.steps, 20000);
  const day = (steps: number, workouts: ActivityEvent[] = []) => withStepDays(workouts, [{ date: '2026-12-20', steps }], '2026-12-01');
  assert.equal(day(9000).length, 0);
  assert.equal(withStepDays([], [{ date: '2026-11-20', steps: 30000 }], '2026-12-01').length, 0, 'days before the game started earn nothing');
  const pay = (steps: number) => coinsForXp(scoreWorkout(day(steps)[0], { kindsEarlierThisWeek: new Set(['walk']), prCount: 0 }).total);
  assert.deepEqual([10000, 15000, 20000, 25000, 30000, 45000].map(pay), [120, 192, 276, 360, 444, 444]);
  assert.deepEqual(day(16000, [walk({})]).map((w) => w.id), ['steps:2026-12-20']);
  // A one-hour run has about 9,600 of the day's steps and already counts.
  assert.equal(day(16000, [walk({ id: 'r', kind: 'run' })]).length, 1);
  assert.equal(day(20000, [walk({ id: 'r', kind: 'run' })]).length, 2);
});

test('step days: count toward the week', async () => {
  const store = createMemoryStore();
  await store.setMeta('startDate', '2026-12-14');
  await store.upsertRecovery([{ date: '2026-12-15', steps: 15400 }, { date: '2026-12-17', steps: 20100 }, { date: '2026-12-18', steps: 7000 }]);
  const g = await loadGame(store, '2026-12-20');
  assert.equal(g.state.thisWeek.credited, 2);
  assert.ok(g.state.coins >= 192 + 276);
});

test('bosses: a bike finisher inside a lifting session damages Five Boros; bicycle crunches do not', () => {
  const lift = walk({ kind: 'lift', durationMin: 50, sets: [{ exercise: 'Cycling (Indoor)', weightKg: 0, reps: 0, seconds: 900 }, { exercise: 'Bicycle Crunch', weightKg: 0, reps: 20 }] });
  assert.equal(cyclingIn(lift).minutes, 15);
  assert.equal(hitFiveBoros(initFiveBoros(), lift).hit.damage, 15);
});
