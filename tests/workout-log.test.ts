import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addExercise,
  addSet,
  addWarmups,
  adjustRest,
  cycleTag,
  differsFromRoutine,
  finishWorkout,
  formatTime,
  leaveSuperset,
  makeSuperset,
  moveExercise,
  newWorkout,
  parseActiveWorkout,
  parseRoutines,
  parseTime,
  placeholderFor,
  previousValues,
  replaceExercise,
  restRemainingSec,
  routineFromWorkout,
  setExerciseNote,
  setLabel,
  setTag,
  skipRest,
  startRest,
  toggleSet,
  updateRoutineFromWorkout,
  updateSet,
  warmupSets,
  workoutFromRoutine,
  type ActiveWorkout,
  type Routine,
} from '../src/data/workoutLog';
import { exerciseLibrary, findExercise, guessKind, parseCustomExercises, searchExercises } from '../src/data/exercises';
import { buildActivityEvents } from '../src/data/ingest';
import type { ActivityEvent } from '../src/engine/types';

const T0 = Date.UTC(2026, 11, 14, 8, 0, 0);
const MIN = 60_000;
const lib = exerciseLibrary([], []);
const def = (name: string) => findExercise(lib, name)!;

const ok = (r: ReturnType<typeof toggleSet>): ActiveWorkout => {
  if (!r.ok) throw new Error(r.reason);
  return r.workout;
};

test('exercises: built-in names follow Strong, history adds what is missing, search takes words in any order', () => {
  assert.equal(def('Bench Press (Barbell)').kind, 'weight');
  assert.equal(def('pull up (assisted)').kind, 'assisted');
  assert.equal(def('Plank').kind, 'duration');
  assert.equal(def('Stairmaster').kind, 'cardio');
  const withHistory = exerciseLibrary([{ name: 'Sissy Squat', kind: 'bodyweight', group: 'Legs' }], ['bench press (barbell)', 'Landmine Press', 'Elliptical (Machine)', 'Hanging Knee Raise (Assisted)']);
  assert.equal(withHistory.filter((d) => d.name.toLowerCase() === 'bench press (barbell)').length, 1, 'no duplicate from history');
  assert.equal(findExercise(withHistory, 'Landmine Press')!.kind, 'weight');
  assert.equal(findExercise(withHistory, 'Elliptical (Machine)')!.kind, 'cardio');
  assert.equal(findExercise(withHistory, 'Sissy Squat')!.custom, true);
  assert.equal(guessKind('Bent Over Row (Dumbbell)'), 'weight');
  assert.equal(guessKind('Rowing (Machine)'), 'cardio');
  assert.equal(guessKind('Side Plank'), 'duration');
  assert.equal(guessKind('Chin Up'), 'bodyweight');
  assert.ok(searchExercises(lib, 'row db').some((d) => d.name === 'Bent Over Row (Dumbbell)'));
  assert.equal(searchExercises(lib, '').length, lib.length);
  assert.deepEqual(parseCustomExercises('[{"name":"X","kind":"weight"},{"name":"","kind":"weight"},{"name":"Y","kind":"nope"}]').map((d) => d.name), ['X']);
  assert.deepEqual(parseCustomExercises('not json'), []);
});

test('workout log: time text', () => {
  assert.equal(parseTime('5:00'), 300);
  assert.equal(parseTime('1:02:30'), 3750);
  assert.equal(parseTime('90'), 90);
  assert.equal(parseTime(''), undefined);
  assert.equal(parseTime('a:b'), undefined);
  assert.equal(formatTime(300), '5:00');
  assert.equal(formatTime(3750), '1:02:30');
});

test('workout log: ticking a set fills empty fields from last time, starts the rest timer, and can be undone', () => {
  let w = newWorkout(T0, 'lb');
  w = addExercise(w, def('Seated Leg Curl (Machine)'), 3, 90);
  assert.equal(w.exercises[0].sets.length, 3);
  const previous = { weight: 55, reps: 12 };
  // Ticking with nothing typed uses last time's values.
  w = ok(toggleSet(w, 0, 0, placeholderFor(w.exercises[0].sets[0], previous), T0 + MIN));
  assert.equal(w.exercises[0].sets[0].done, true);
  assert.equal(w.exercises[0].sets[0].weight, '55');
  assert.equal(w.exercises[0].sets[0].reps, '12');
  assert.equal(restRemainingSec(w, T0 + MIN), 90);
  assert.equal(restRemainingSec(w, T0 + MIN + 30_000), 60);
  // Typed values win over the placeholder.
  w = updateSet(w, 0, 1, { weight: '60', reps: '10' });
  w = ok(toggleSet(w, 0, 1, placeholderFor(w.exercises[0].sets[1], previous), T0 + 3 * MIN));
  assert.equal(w.exercises[0].sets[1].weight, '60');
  // Untick.
  w = ok(toggleSet(w, 0, 1, {}, T0 + 4 * MIN));
  assert.equal(w.exercises[0].sets[1].done, false);
  // No values anywhere: refused with a reason.
  const r = toggleSet(w, 0, 2, {}, T0 + 5 * MIN);
  assert.equal(r.ok, false);
});

test('workout log: rest can be lengthened, shortened and skipped; cardio has no rest', () => {
  let w = addExercise(newWorkout(T0, 'lb'), def('Bench Press (Barbell)'), 1, 120);
  w = ok(toggleSet(w, 0, 0, { weight: 135, reps: 8 }, T0));
  w = adjustRest(w, 15, T0);
  assert.equal(restRemainingSec(w, T0), 135);
  w = adjustRest(w, -200, T0);
  assert.equal(w.restEndsMs, undefined);
  w = ok(toggleSet(updateSet(addSet(w, 0), 0, 1, { reps: '8', weight: '135' }), 0, 1, {}, T0));
  assert.ok(w.restEndsMs);
  assert.equal(skipRest(w).restEndsMs, undefined);
  let c = addExercise(newWorkout(T0, 'lb'), def('Stairmaster'), 1);
  assert.equal(c.exercises[0].restSec, 0);
  c = ok(toggleSet(updateSet(c, 0, 0, { time: '5:00' }), 0, 0, {}, T0));
  assert.equal(c.restEndsMs, undefined);
});

test('workout log: set labels and tags', () => {
  let w = addExercise(newWorkout(T0, 'lb'), def('Squat (Barbell)'), 3);
  w = cycleTag(w, 0, 0); // warm-up
  assert.deepEqual(w.exercises[0].sets.map((_, i) => setLabel(w.exercises[0], i)), ['W', '1', '2']);
  w = cycleTag(cycleTag(w, 0, 2), 0, 2); // drop
  assert.equal(setLabel(w.exercises[0], 2), 'D');
  w = cycleTag(cycleTag(cycleTag(w, 0, 0), 0, 0), 0, 0); // back to none
  assert.equal(w.exercises[0].sets[0].tag, undefined);
});

test('workout log: finishing keeps ticked sets only, in kg, with real start and end times', () => {
  let w = newWorkout(T0, 'lb', 'Afternoon Workout');
  w = addExercise(w, def('Pull Up (Assisted)'), 2);
  w = addExercise(w, def('Seated Leg Curl (Machine)'), 2);
  w = addExercise(w, def('Stairmaster'), 1);
  w = cycleTag(w, 1, 0);
  w = ok(toggleSet(w, 0, 0, { weight: 70, reps: 6 }, T0 + MIN));
  w = ok(toggleSet(w, 1, 0, { weight: 45, reps: 12 }, T0 + 2 * MIN)); // warm-up
  w = ok(toggleSet(w, 1, 1, { weight: 55, reps: 12 }, T0 + 4 * MIN));
  w = ok(toggleSet(updateSet(w, 2, 0, { time: '5:00', distance: '0.5' }), 2, 0, {}, T0 + 10 * MIN));
  const f = finishWorkout(w, T0 + 45 * MIN);
  assert.ok(f.ok);
  if (!f.ok) return;
  const { session, sets, minutes } = f.result;
  assert.equal(minutes, 45);
  assert.equal(session.startMs, T0);
  assert.equal(session.endMs, T0 + 45 * MIN);
  assert.equal(session.typeName, 'STRENGTH_TRAINING');
  assert.equal(session.origin, 'com.buffnik.app');
  assert.equal(sets.length, 4, 'unticked sets are left out');
  assert.deepEqual(sets[0], { exercise: 'Pull Up (Assisted)', weightKg: 0, reps: 6, assistKg: 31.751 });
  assert.equal(sets[1].warmup, true);
  assert.equal(sets[2].weightKg, 24.948);
  assert.equal(sets[3].seconds, 300);
  assert.ok(Math.abs(sets[3].distanceKm! - 0.805) < 0.001);
  assert.ok(Math.abs(session.distanceKm! - 0.805) < 0.001);
  // The game sees a 45-minute lift with these sets.
  const { workouts } = buildActivityEvents([session]);
  assert.equal(workouts.length, 1);
  assert.equal(workouts[0].kind, 'lift');
  assert.equal(workouts[0].durationMin, 45);
  assert.equal(finishWorkout(newWorkout(T0, 'lb'), T0 + MIN).ok, false);
});

test('workout log: a cardio-only workout is saved as that activity', () => {
  let w = addExercise(newWorkout(T0, 'kg'), def('Running (Treadmill)'), 1);
  w = ok(toggleSet(updateSet(w, 0, 0, { time: '30:00', distance: '5' }), 0, 0, {}, T0));
  const f = finishWorkout(w, T0 + 32 * MIN);
  assert.ok(f.ok && f.result.session.typeName === 'RUNNING' && f.result.session.distanceKm === 5);
});

test('workout log: previous values come from the last workout with that exercise', () => {
  const workouts: ActivityEvent[] = [
    { id: 'a', kind: 'lift', date: '2026-12-01', durationMin: 40, origins: [], sets: [{ exercise: 'Bench Press (Barbell)', weightKg: 60, reps: 8 }] },
    { id: 'b', kind: 'lift', date: '2026-12-08', durationMin: 40, origins: [], sets: [{ exercise: 'bench press (barbell)', weightKg: 61.235, reps: 8 }, { exercise: 'Bench Press (Barbell)', weightKg: 61.235, reps: 6 }] },
    { id: 'c', kind: 'lift', date: '2026-12-05', durationMin: 40, origins: [], sets: [{ exercise: 'Pull Up (Assisted)', weightKg: 0, reps: 6, assistKg: 31.751 }] },
  ];
  assert.deepEqual(previousValues(workouts, 'Bench Press (Barbell)', 'lb'), [{ weight: 135, reps: 8 }, { weight: 135, reps: 6 }]);
  assert.deepEqual(previousValues(workouts, 'Bench Press (Barbell)', 'lb', 'b'), [{ weight: 132.3, reps: 8 }]);
  assert.deepEqual(previousValues(workouts, 'Pull Up (Assisted)', 'lb'), [{ weight: 70, reps: 6 }]);
  assert.deepEqual(previousValues(workouts, 'Squat (Barbell)', 'lb'), []);
});

test('routines: start from a routine, save a workout as one, and notice changes', () => {
  const routine: Routine = {
    id: 'r1',
    name: 'Push',
    exercises: [
      { name: 'Bench Press (Barbell)', kind: 'weight', restSec: 120, sets: 3, reps: 8, weightKg: 61.235, warmupSets: 1 },
      { name: 'Lateral Raise (Dumbbell)', kind: 'weight', restSec: 60, sets: 2 },
    ],
  };
  let w = workoutFromRoutine(routine, T0, 'lb');
  assert.equal(w.name, 'Push');
  assert.equal(w.routineId, 'r1');
  assert.deepEqual(w.exercises[0].sets.map((x) => x.tag ?? '-'), ['warmup', '-', '-', '-']);
  assert.deepEqual(w.exercises[0].sets[1].target, { weight: 135, reps: 8 });
  assert.equal(w.exercises[0].sets[0].target, undefined);
  assert.equal(w.exercises[1].sets[0].target, undefined);
  assert.equal(differsFromRoutine(w, routine), false);
  // An added set repeats the set above it when there is no target or history for it.
  assert.deepEqual(placeholderFor({ weight: '', reps: '', time: '', distance: '', done: false }, undefined, { weight: 135, reps: 8 }), { weight: 135, reps: 8 });
  assert.deepEqual(placeholderFor({ weight: '', reps: '', time: '', distance: '', done: false }, { weight: 130, reps: 10 }, { weight: 135, reps: 8 }), { weight: 130, reps: 10 });
  // Ticking a routine set with nothing typed uses the target over last time.
  const t = placeholderFor(w.exercises[0].sets[1], { weight: 130, reps: 10 });
  assert.deepEqual(t, { weight: 135, reps: 8 });

  w = addSet(w, 1);
  assert.equal(differsFromRoutine(w, routine), true);
  w = moveExercise(w, 1, -1);
  const updated = updateRoutineFromWorkout(routine, w);
  assert.deepEqual(updated.exercises.map((e) => [e.name, e.sets]), [['Lateral Raise (Dumbbell)', 3], ['Bench Press (Barbell)', 3]]);
  assert.equal(updated.exercises[1].weightKg, 61.235, 'targets kept');

  const saved = routineFromWorkout(w, 'My Push', 'r2');
  assert.equal(saved.name, 'My Push');
  assert.equal(saved.exercises[1].warmupSets, 1);
  assert.equal(saved.exercises[1].reps, 8);

  const round = parseRoutines(JSON.stringify([routine, { id: 'bad' }, { id: 'r3', name: 'Legs', exercises: [{ name: 'Squat (Barbell)', kind: 'weight', sets: 99 }] }]));
  assert.equal(round.length, 2);
  assert.deepEqual(round[0], routine);
  assert.equal(round[1].exercises[0].restSec, 90);
  assert.equal(round[1].exercises[0].sets, 3);
  assert.deepEqual(parseRoutines('{'), []);
});

test('workout log: a saved workout in progress survives a restart', () => {
  let w = addExercise(newWorkout(T0, 'lb'), def('Bench Press (Barbell)'), 2);
  w = updateSet(w, 0, 0, { weight: '13' });
  const back = parseActiveWorkout(JSON.stringify(w))!;
  assert.deepEqual(back, w);
  assert.equal(parseActiveWorkout('nope'), null);
  assert.equal(parseActiveWorkout(null), null);
});

test('logger: warm-up ramp, rounded to the step, never below the empty bar', () => {
  assert.deepEqual(warmupSets(225, 'Squat (Barbell)', 'lb', 10), [
    { weight: 90, reps: 5 },
    { weight: 140, reps: 5 },
    { weight: 180, reps: 3 },
  ]);
  assert.deepEqual(warmupSets(65, 'Bench Press (Barbell)', 'lb', 5), [{ weight: 45, reps: 5 }, { weight: 50, reps: 3 }]);
  assert.deepEqual(warmupSets(10, 'Lateral Raise (Dumbbell)', 'lb', 5), [{ weight: 5, reps: 5 }]);
  let w = addExercise(newWorkout(0, 'lb'), { name: 'Squat (Barbell)', kind: 'weight', group: 'Other' }, 3);
  w = addWarmups(w, 0, warmupSets(225, 'Squat (Barbell)', 'lb', 10));
  assert.equal(w.exercises[0].sets.length, 6);
  assert.deepEqual(w.exercises[0].sets.slice(0, 3).map((x) => x.tag), ['warmup', 'warmup', 'warmup']);
  assert.equal(setLabel(w.exercises[0], 3), '1');
  // Adding again replaces the unticked warm-ups instead of stacking them.
  assert.equal(addWarmups(w, 0, warmupSets(225, 'Squat (Barbell)', 'lb', 10)).exercises[0].sets.length, 6);
});

test('logger: superset rests only after the last exercise, using the longest rest', () => {
  let w = newWorkout(0, 'lb');
  w = addExercise(w, { name: 'Bench Press (Barbell)', kind: 'weight', group: 'Other' }, 2, 120);
  w = addExercise(w, { name: 'Lat Pulldown (Cable)', kind: 'weight', group: 'Other' }, 2, 60);
  w = addExercise(w, { name: 'Bicep Curl (Dumbbell)', kind: 'weight', group: 'Other' }, 2, 60);
  w = makeSuperset(w, 0, 2);
  assert.deepEqual(w.exercises.map((e) => e.name), ['Bench Press (Barbell)', 'Bicep Curl (Dumbbell)', 'Lat Pulldown (Cable)']);
  assert.ok(w.exercises[0].group && w.exercises[0].group === w.exercises[1].group);
  const a = toggleSet(w, 0, 0, { weight: 135, reps: 8 }, 1000);
  assert.ok(a.ok && a.workout.restEndsMs === undefined);
  const b = toggleSet(a.ok ? a.workout : w, 1, 0, { weight: 25, reps: 10 }, 2000);
  assert.ok(b.ok);
  if (b.ok) {
    assert.equal(b.workout.restEndsMs, 2000 + 120_000);
    assert.deepEqual(b.workout.restSet, { key: w.exercises[1].key, s: 0 });
    assert.equal(skipRest(b.workout).restSet, undefined);
  }
  const left = leaveSuperset(w, 1);
  assert.equal(left.exercises[0].group, undefined, 'a group of one stops being a superset');
});

test('logger: replace keeps set count and place; set types by menu; manual rest', () => {
  let w = addExercise(newWorkout(0, 'lb'), { name: 'Bench Press (Barbell)', kind: 'weight', group: 'Other' }, 3);
  w = setTag(w, 0, 0, 'warmup');
  w = replaceExercise(w, 0, { name: 'Pull Up (Assisted)', kind: 'assisted', group: 'Other' });
  assert.equal(w.exercises[0].name, 'Pull Up (Assisted)');
  assert.equal(w.exercises[0].kind, 'assisted');
  assert.deepEqual(w.exercises[0].sets.map((x) => x.tag), ['warmup', undefined, undefined]);
  w = setTag(w, 0, 0, undefined);
  assert.equal(w.exercises[0].sets[0].tag, undefined);
  w = setExerciseNote(w, 0, 'Seat 4');
  assert.equal(w.exercises[0].note, 'Seat 4');
  assert.equal(setExerciseNote(w, 0, '  ').exercises[0].note, undefined);
  const r = startRest(w, 90, 5000);
  assert.equal(r.restEndsMs, 95_000);
  assert.equal(r.restSet, undefined);
});
