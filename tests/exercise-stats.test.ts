import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bodySeries, exerciseRecords, exerciseSeries, fatFreeKg, inRange, loggedExercises, metricsForKind, muscleKg, sessionValue } from '../src/data/exerciseStats';
import type { ActivityEvent, BodyCompReading } from '../src/engine/types';

const W = (id: string, date: string, sets: ActivityEvent['sets']): ActivityEvent => ({ id, kind: 'lift', date, durationMin: 45, origins: [], sets });

const HISTORY: ActivityEvent[] = [
  W('a', '2026-11-01', [
    { exercise: 'Bench Press (Barbell)', weightKg: 40, reps: 10, warmup: true },
    { exercise: 'Bench Press (Barbell)', weightKg: 60, reps: 8 },
    { exercise: 'Bench Press (Barbell)', weightKg: 60, reps: 6 },
    { exercise: 'Pull Up (Assisted)', weightKg: 0, reps: 6, assistKg: 32 },
  ]),
  W('b', '2026-11-08', [
    { exercise: 'bench press (barbell)', weightKg: 65, reps: 5 },
    { exercise: 'Pull Up (Assisted)', weightKg: 0, reps: 5, assistKg: 27 },
    { exercise: 'Stairmaster', weightKg: 0, reps: 0, seconds: 600, distanceKm: 1 },
  ]),
  W('c', '2026-11-08', [{ exercise: 'Bench Press (Barbell)', weightKg: 50, reps: 12 }]),
];

test('exercise stats: per-workout values ignore warm-ups', () => {
  const sets = HISTORY[0].sets!;
  const bench = sets.filter((s) => s.exercise.startsWith('Bench'));
  assert.equal(sessionValue(bench, 'heaviest'), 60);
  assert.equal(sessionValue(bench, 'volume'), 60 * 8 + 60 * 6);
  assert.ok(Math.abs(sessionValue(bench, 'e1rm')! - 76) < 1e-9);
  assert.equal(sessionValue([], 'heaviest'), undefined);
});

test('exercise stats: one point per day, the better value wins; records', () => {
  const s = exerciseSeries(HISTORY, 'Bench Press (Barbell)', 'heaviest');
  assert.deepEqual(s, [
    { date: '2026-11-01', value: 60 },
    { date: '2026-11-08', value: 65 },
  ]);
  assert.deepEqual(exerciseSeries(HISTORY, 'Pull Up (Assisted)', 'assist').map((p) => p.value), [32, 27]);
  const recs = exerciseRecords(HISTORY, 'Pull Up (Assisted)', 'assisted');
  assert.deepEqual(recs.find((r) => r.metric === 'assist'), { metric: 'assist', value: 27, date: '2026-11-08' });
  assert.deepEqual(exerciseRecords(HISTORY, 'Stairmaster', 'cardio'), [
    { metric: 'time', value: 600, date: '2026-11-08' },
    { metric: 'distance', value: 1, date: '2026-11-08' },
  ]);
  assert.deepEqual(metricsForKind('weight'), ['e1rm', 'heaviest', 'volume']);
  assert.deepEqual(inRange(s, '2026-11-05'), [{ date: '2026-11-08', value: 65 }]);
});

test('exercise stats: logged exercises, most recent first, counted once per workout', () => {
  const list = loggedExercises(HISTORY);
  assert.equal(list[0].lastDate, '2026-11-08');
  const bench = list.find((e) => e.name.toLowerCase() === 'bench press (barbell)')!;
  assert.equal(bench.workouts, 3);
  assert.equal(list.length, 3);
});

test('body: muscle mass the way Renpho shows it (fat-free minus bone), estimated without bone mass', () => {
  const LB = 2.2046226218;
  // The reading from the Renpho screen: 184.4 lb, 21.5% fat, bone 7.2 lb, fat-free 144.8 lb, muscle 137.6 lb.
  const withBone: BodyCompReading = { date: '2026-12-14', weightKg: 184.4 / LB, bodyFatPct: 21.5, leanMassKg: 144.8 / LB, boneMassKg: 7.2 / LB };
  const m = muscleKg(withBone)!;
  assert.equal(m.estimated, false);
  assert.ok(Math.abs(m.kg * LB - 137.6) < 0.05);
  // Without lean or bone mass: weight minus fat, then the bone share.
  const noLean: BodyCompReading = { date: '2026-12-15', weightKg: 184.4 / LB, bodyFatPct: 21.5 };
  assert.ok(Math.abs(fatFreeKg(noLean)! * LB - 144.75) < 0.05);
  const est = muscleKg(noLean)!;
  assert.equal(est.estimated, true);
  assert.ok(Math.abs(est.kg * LB - 137.6) < 0.2);
  assert.equal(muscleKg({ date: 'x', weightKg: 80 }), undefined);
  const series = bodySeries([noLean, withBone, { date: '2026-12-01', weightKg: 85 }], 'muscle');
  assert.deepEqual(series.map((p) => [p.date, !!p.estimated]), [['2026-12-14', false], ['2026-12-15', true]]);
  assert.equal(bodySeries([withBone], 'bodyFat')[0].value, 21.5);
});
