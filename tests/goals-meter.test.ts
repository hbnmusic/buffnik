import { test } from 'node:test';
import assert from 'node:assert/strict';

import { BUILT_IN_EXERCISES } from '../src/data/exercises';
import { tacticsFor, targetStatus, type DatedTarget } from '../src/data/goals';
import { countWorkout, fillRest, inferType, sessionTargets, workoutMeter } from '../src/data/sessionMeter';
import { defaultPlan, generateSession, PRESET_GYMS, schemeWithTactics, type TrainingPlan } from '../src/data/training';
import { addExercise, addPlannedExercise, newWorkout, toggleSet, type ActiveWorkout } from '../src/data/workoutLog';
import type { ActivityEvent } from '../src/engine/types';

const LB = 2.20462;
const today = '2026-12-18';
const body = [{ date: '2026-12-14', weightKg: 184.4 / LB, bodyFatPct: 21.5, boneMassKg: 7.2 / LB }];
const weightTarget = (by: string): DatedTarget => ({ id: 't1', kind: 'weight', to: 174.4 / LB, from: 184.4 / LB, setOn: '2026-12-14', by });

test('goals: 10 lb in a month is aggressive with a safer date; in 4 months it is steady', () => {
  const fast = targetStatus(weightTarget('2027-01-18'), body, [], today, 'lb');
  assert.equal(fast.pace, 'aggressive');
  assert.ok(fast.warning?.includes('0.5–1% a week'));
  assert.ok(fast.saferBy && fast.saferBy > '2027-01-18');
  assert.equal(targetStatus(weightTarget('2027-02-18'), body, [], today, 'lb').pace, 'focused');
  assert.equal(targetStatus(weightTarget('2027-04-18'), body, [], today, 'lb').pace, 'steady');
});

test('goals: tactics get denser as the pace gets faster', () => {
  const fast = tacticsFor([targetStatus(weightTarget('2027-01-18'), body, [], today, 'lb')]);
  const slow = tacticsFor([targetStatus(weightTarget('2027-04-18'), body, [], today, 'lb')]);
  assert.deepEqual([fast.finisherMin, fast.restFactor, fast.extraPerWeek], [20, 0.75, 1]);
  assert.deepEqual([slow.finisherMin, slow.restFactor, slow.extraPerWeek], [10, 1, 0]);
  const plan = defaultPlan();
  assert.ok(schemeWithTactics(plan.goals, fast).compound.restSec < schemeWithTactics(plan.goals, slow).compound.restSec);
});

test('goals: a lift target uses the estimated 1-rep max and puts the lift first', () => {
  const workouts: ActivityEvent[] = [
    { id: 'a', kind: 'lift', date: '2026-12-10', durationMin: 50, origins: [], sets: [{ exercise: 'Bench Press (Barbell)', weightKg: 135 / LB, reps: 8, warmup: false }] },
  ];
  const t: DatedTarget = { id: 'l', kind: 'lift', exercise: 'Bench Press (Barbell)', to: 225 / LB, setOn: today, by: '2027-02-18' };
  const s = targetStatus(t, [], workouts, today, 'lb');
  assert.ok(Math.abs(s.current! * LB - 171) < 1, `e1RM ${s.current! * LB}`);
  assert.equal(s.pace, 'aggressive');
  const tactics = tacticsFor([s]);
  assert.deepEqual(tactics.priority, [{ exercise: 'Bench Press (Barbell)', extraSets: 2 }]);
  const plan: TrainingPlan = { ...defaultPlan(), rotation: ['push', 'pull', 'legs'] };
  const session = generateSession({ type: 'push', gym: PRESET_GYMS[0], minutes: 60, goals: plan.goals, focus: [], library: BUILT_IN_EXERCISES, history: workouts, seed: 1, tactics });
  assert.equal(session.routine.exercises[0].name, 'Bench Press (Barbell)');
  assert.equal(session.routine.exercises[0].sets, schemeWithTactics(plan.goals, tactics).compound.sets + 2);
});

test('goals: an event moves through base, build, peak and taper', () => {
  const ev = (by: string): DatedTarget => ({ id: 'e', kind: 'event', name: 'Five Boro Bike Tour', sport: 'ride', to: 64, setOn: today, by });
  assert.equal(targetStatus(ev('2027-05-02'), [], [], today, 'lb').phase, 'base');
  assert.equal(targetStatus(ev('2027-02-18'), [], [], today, 'lb').phase, 'build');
  assert.equal(targetStatus(ev('2027-01-08'), [], [], today, 'lb').phase, 'peak');
  assert.equal(targetStatus(ev('2026-12-25'), [], [], today, 'lb').phase, 'taper');
  const peak = tacticsFor([targetStatus(ev('2027-01-08'), [], [], today, 'lb')]);
  assert.equal(peak.cardioPrefer, 'ride');
  assert.ok((peak.cardioSessionMin ?? 0) >= 150, `long ride ${peak.cardioSessionMin}`);
});

function liftDay(): { plan: TrainingPlan; w: ActiveWorkout } {
  const plan: TrainingPlan = { ...defaultPlan(), goals: [{ goal: 'build_muscle', weight: 1 }], rotation: ['push', 'pull', 'legs'], perWeek: 3, minutes: 60 };
  let w = newWorkout(0, 'lb');
  w = addExercise(w, { name: 'Bench Press (Barbell)', kind: 'weight', group: 'Chest' }, 3);
  return { plan, w };
}

test('meter: rises as sets are ticked, and says when the target is hit', () => {
  const { plan, w: start } = liftDay();
  assert.equal(inferType(start, plan), 'push');
  const targets = sessionTargets(plan, 'push');
  assert.ok((targets.sets.chest ?? 0) >= 3 && targets.sets.legs === undefined);
  assert.equal(workoutMeter(start, targets).level, 0);
  let w = start;
  const levels: number[] = [];
  for (let s = 0; s < 3; s++) {
    const r = toggleSet(w, 0, s, { weight: 135, reps: 8 }, 0);
    assert.ok(r.ok);
    if (r.ok) w = r.workout;
    levels.push(workoutMeter(w, targets).level);
  }
  assert.ok(levels[2] >= levels[0] && levels[0] >= 1, `levels ${levels}`);
  // Do every target set, then lots more: "target hit", then "blown out of the water".
  const fill = (n: number, name: string, group: 'Chest' | 'Shoulders' | 'Arms') => {
    w = addPlannedExercise(w, { name, kind: 'weight', group }, n, { weight: 50, reps: 10 }, 60);
    const i = w.exercises.length - 1;
    for (let s = 0; s < n; s++) {
      const r = toggleSet(w, i, s, { weight: 50, reps: 10 }, 0);
      if (r.ok) w = r.workout;
    }
  };
  fill(Math.ceil(targets.sets.chest ?? 0), 'Incline Bench Press (Dumbbell)', 'Chest');
  fill(Math.ceil(targets.sets.shoulders ?? 0), 'Lateral Raise (Dumbbell)', 'Shoulders');
  fill(Math.ceil(targets.sets.arms ?? 0), 'Triceps Pushdown (Cable)', 'Arms');
  assert.ok(workoutMeter(w, targets).level >= 4, workoutMeter(w, targets).label);
  fill(8, 'Chest Fly (Dumbbell)', 'Chest');
  assert.equal(workoutMeter(w, targets).level, 5);
  assert.equal(fillRest({ workout: w, targets, plan, gym: PRESET_GYMS[0], library: BUILT_IN_EXERCISES, history: [], tactics: tacticsFor([]), minutesLeft: 30, seed: 1 }).enough, true);
});

test('fill the rest: adds what the groups are short of, counting planned sets, within the time left', () => {
  const { plan, w } = liftDay();
  const targets = sessionTargets(plan, 'push');
  const before = countWorkout(w);
  assert.equal(before.planned.chest, 3);
  const f = fillRest({ workout: w, targets, plan, gym: PRESET_GYMS[0], library: BUILT_IN_EXERCISES, history: [], tactics: tacticsFor([]), minutesLeft: 45, seed: 7 });
  assert.equal(f.enough, false);
  const groups = new Set(f.actions.map((a) => a.group));
  assert.ok(groups.has('shoulders') && groups.has('arms'), `groups ${[...groups]}`);
  assert.ok(f.minutes <= 45);
  const short = fillRest({ workout: w, targets, plan, gym: PRESET_GYMS[0], library: BUILT_IN_EXERCISES, history: [], tactics: tacticsFor([]), minutesLeft: 8, seed: 7 });
  assert.ok(short.actions.reduce((a, x) => a + x.sets, 0) < f.actions.reduce((a, x) => a + x.sets, 0));
});
