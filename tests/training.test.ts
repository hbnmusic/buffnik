import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  availableAt,
  cardioShare,
  defaultPlan,
  dominantGoal,
  exerciseMeta,
  generateSession,
  nextSession,
  parsePlan,
  planAdvice,
  PRESET_GYMS,
  recommendedPerWeek,
  recommendedRotation,
  schemeFor,
  type GoalWeight,
} from '../src/data/training';
import { applyTargets, targetFor, weightStep, workoutFromHistory } from '../src/data/coaching';
import { looksLikeAiAnswer, parseAiAnswer, planPrompt, routinePrompt, sessionTypeFrom, targetsPrompt } from '../src/data/aiPrompts';
import { exerciseLibrary, findExercise } from '../src/data/exercises';
import { addExercise, newWorkout, workoutFromRoutine } from '../src/data/workoutLog';
import { planNeedsReminder, planSchedule } from '../src/state/notifications';
import { DEFAULT_SETTINGS } from '../src/state/settings';
import type { ActivityEvent } from '../src/engine/types';

const lib = exerciseLibrary([], []);
const gym = (id: string) => PRESET_GYMS.find((g) => g.id === id)!;
const def = (n: string) => findExercise(lib, n)!;
const strength: GoalWeight[] = [{ goal: 'build_strength', weight: 1 }];
const blend: GoalWeight[] = [
  { goal: 'lose_weight', weight: 60 },
  { goal: 'build_strength', weight: 40 },
];

test('training: exercise metadata (muscle, compound, equipment)', () => {
  const m = (n: string) => exerciseMeta(def(n));
  assert.deepEqual(m('Bench Press (Barbell)'), { muscle: 'chest', compound: true, needs: ['barbell', 'bench'] });
  assert.equal(m('Close Grip Bench Press (Barbell)').muscle, 'triceps');
  assert.equal(m('Lateral Raise (Dumbbell)').compound, false);
  assert.equal(m('Lat Pulldown (Cable)').muscle, 'lats');
  assert.equal(m('Seated Leg Curl (Machine)').muscle, 'hamstrings');
  assert.equal(m('Romanian Deadlift (Barbell)').muscle, 'hinge');
  assert.equal(m('Upright Row (Barbell)').muscle, 'shoulders');
  assert.equal(m('Hanging Leg Raise').muscle, 'core');
  assert.deepEqual(m('Pull Up').needs, ['pullup_bar']);
  assert.deepEqual(m('Pull Up (Assisted)').needs, ['machine']);
  assert.deepEqual(m('Swimming').needs, ['pool']);
  assert.deepEqual(m('Running').needs, ['outdoors']);
  assert.equal(availableAt(m('Squat (Barbell)'), gym('home')), false);
  assert.equal(availableAt(m('Bench Press (Dumbbell)'), gym('home')), true);
  assert.equal(availableAt(m('Push Up'), gym('outside')), true);
});

test('training: goals, frequency and rotation', () => {
  assert.equal(dominantGoal(blend), 'lose_weight');
  assert.equal(cardioShare(blend), 0.3);
  assert.equal(recommendedPerWeek(strength), 3);
  assert.equal(recommendedPerWeek(blend), 4);
  assert.deepEqual(recommendedRotation(strength, 3), ['full', 'full', 'full']);
  const r = recommendedRotation(blend, 4);
  assert.equal(r.length, 4);
  assert.equal(r.filter((t) => t === 'cardio').length, 1);
  assert.deepEqual(recommendedRotation([{ goal: 'improve_cardio', weight: 1 }], 3), ['cardio', 'cardio', 'cardio']);
  assert.deepEqual(recommendedRotation([{ goal: 'build_muscle', weight: 1 }], 5), ['push', 'pull', 'legs', 'upper', 'lower']);
  const s = schemeFor(blend);
  assert.deepEqual(s.compound.reps, [3, 6], 'strength is the lifting goal');
  assert.ok(s.finisherMin >= 10, 'weight loss adds a cardio finisher');
  assert.ok(s.compound.restSec < 180, 'weight loss shortens rest');
  const plan = { ...defaultPlan(), rotation: ['upper', 'lower', 'cardio'] as const, next: 4 };
  assert.equal(nextSession({ ...plan, rotation: [...plan.rotation] }), 'lower');
  assert.ok(planAdvice({ ...defaultPlan(), goals: blend, focus: ['core'] }).some((l) => l.includes('six-pack')));
});

test('training: plan survives saving, and bad data is cleaned', () => {
  const p = { ...defaultPlan(), goals: blend, focus: ['core' as const], perWeek: 4 };
  assert.deepEqual(parsePlan(JSON.stringify(p)), p);
  assert.equal(parsePlan('{"goals":[]}'), null);
  assert.equal(parsePlan('nope'), null);
  const fixed = parsePlan(JSON.stringify({ goals: [{ goal: 'build_strength', weight: 1 }], rotation: ['bogus'], focus: ['x'], gyms: [] }))!;
  assert.deepEqual(fixed.rotation, ['full', 'full', 'full']);
  assert.deepEqual(fixed.focus, []);
  assert.equal(fixed.gyms.length, 4);
});

test('generator: fits the gym, the time and the focus', () => {
  const upper = generateSession({ type: 'upper', gym: gym('equinox'), minutes: 45, goals: strength, focus: [], library: lib, history: [], seed: 7 });
  assert.ok(upper.routine.exercises.length >= 3);
  assert.ok(upper.minutes <= 50, `about the time asked (${upper.minutes})`);
  assert.equal(upper.routine.exercises[0].sets, 4, 'strength main lift: 4 sets');
  assert.equal(new Set(upper.routine.exercises.map((e) => e.name)).size, upper.routine.exercises.length, 'no repeats');

  const home = generateSession({ type: 'full', gym: gym('home'), minutes: 60, goals: blend, focus: ['core'], library: lib, history: [], seed: 3 });
  for (const e of home.routine.exercises) assert.ok(availableAt(exerciseMeta(def(e.name)), gym('home')) || e.kind === 'cardio', `${e.name} works at home`);
  assert.ok(home.routine.exercises.some((e) => exerciseMeta(def(e.name)).muscle === 'core'), 'core focus adds core work');

  const hotel = generateSession({ type: 'full', gym: gym('hotel'), minutes: 45, goals: blend, focus: [], library: lib, history: [], seed: 3 });
  assert.equal(hotel.routine.exercises[hotel.routine.exercises.length - 1].kind, 'cardio', 'weight loss ends with cardio');

  const cardio = generateSession({ type: 'cardio', gym: gym('equinox'), minutes: 40, goals: blend, focus: [], library: lib, history: [], seed: 1 });
  assert.equal(cardio.routine.exercises[0].kind, 'cardio');
  assert.equal(cardio.routine.exercises[0].seconds, 40 * 60);

  // Familiar exercises are preferred: with a long history of one chest press, it is picked.
  const history: ActivityEvent[] = Array.from({ length: 6 }, (_, i) => ({ id: `h${i}`, kind: 'lift', date: `2026-11-0${i + 1}`, durationMin: 40, origins: [], sets: [{ exercise: 'Chest Press (Machine)', weightKg: 50, reps: 10 }] }));
  const picks = [1, 2, 3, 4, 5].map((seed) => generateSession({ type: 'push', gym: gym('equinox'), minutes: 45, goals: strength, focus: [], library: lib, history, seed }).routine.exercises[0].name);
  assert.ok(picks.filter((n) => n === 'Chest Press (Machine)').length >= 3, picks.join(', '));
  // Same seed, same session.
  assert.deepEqual(generateSession({ type: 'legs', gym: gym('equinox'), minutes: 45, goals: strength, focus: [], library: lib, history: [], seed: 9 }).routine.exercises, generateSession({ type: 'legs', gym: gym('equinox'), minutes: 45, goals: strength, focus: [], library: lib, history: [], seed: 9 }).routine.exercises);
});

test('targets: double progression by feeling', () => {
  const last = [{ weight: 135, reps: 8 }, { weight: 135, reps: 8 }, { weight: 135, reps: 7 }];
  const push = targetFor('weight', 'Bench Press (Barbell)', last, [6, 10], 'push', 'lb', 3);
  assert.deepEqual(push.sets, [{ weight: 135, reps: 9 }, { weight: 135, reps: 9 }, { weight: 135, reps: 8 }]);
  const top = targetFor('weight', 'Bench Press (Barbell)', [{ weight: 135, reps: 10 }, { weight: 135, reps: 10 }], [6, 10], 'push', 'lb', 3);
  assert.deepEqual(top.sets, [{ weight: 140, reps: 6 }, { weight: 140, reps: 6 }, { weight: 140, reps: 6 }]);
  assert.match(top.note, /go up to 140 lb/);
  assert.equal(targetFor('weight', 'Squat (Barbell)', [{ weight: 225, reps: 6 }], [3, 6], 'push', 'lb', 1).sets[0].weight, 235);
  const easy = targetFor('weight', 'Bench Press (Barbell)', last, [6, 10], 'easy', 'lb', 3);
  assert.equal(easy.sets[0].weight, 120);
  assert.deepEqual(targetFor('weight', 'Bench Press (Barbell)', last, [6, 10], 'maintain', 'lb', 3).sets, last);
  const short = targetFor('weight', 'Bench Press (Barbell)', [{ weight: 135, reps: 4 }], [6, 10], 'push', 'lb', 2);
  assert.deepEqual(short.sets, [{ weight: 135, reps: 6 }, { weight: 135, reps: 6 }]);
  assert.deepEqual(targetFor('assisted', 'Pull Up (Assisted)', [{ weight: 70, reps: 12 }, { weight: 70, reps: 12 }], [8, 12], 'push', 'lb', 2).sets[0], { weight: 65, reps: 8 });
  assert.deepEqual(targetFor('bodyweight', 'Push Up', [{ reps: 15 }], [8, 12], 'push', 'lb', 1).sets, [{ reps: 16 }]);
  assert.deepEqual(targetFor('duration', 'Plank', [{ seconds: 60 }], [8, 12], 'push', 'lb', 2).sets, [{ seconds: 65 }, { seconds: 65 }]);
  assert.deepEqual(targetFor('cardio', 'Running', [{ seconds: 1800, distance: 5 }], [8, 12], 'push', 'kg', 1).sets, [{ seconds: 1800, distance: 5.25 }]);
  assert.equal(targetFor('weight', 'X', [], [6, 10], 'push', 'lb', 3).sets[0].reps, 6);
  assert.equal(weightStep('Lateral Raise (Dumbbell)', 'kg'), 2);
});

const HISTORY: ActivityEvent[] = [
  {
    id: 'log:a',
    kind: 'lift',
    date: '2026-12-10',
    durationMin: 50,
    origins: ['com.buffnik.app'],
    sets: [
      { exercise: 'Bench Press (Barbell)', weightKg: 20, reps: 10, warmup: true },
      { exercise: 'Bench Press (Barbell)', weightKg: 61.235, reps: 10 },
      { exercise: 'Bench Press (Barbell)', weightKg: 61.235, reps: 10 },
      { exercise: 'Pull Up (Assisted)', weightKg: 0, reps: 8, assistKg: 31.751 },
      { exercise: 'Plank', weightKg: 0, reps: 0, seconds: 60 },
    ],
  },
];

test('targets: applied to a workout, warm-ups and ticked sets untouched', () => {
  let w = addExercise(addExercise(newWorkout(Date.now(), 'lb'), def('Bench Press (Barbell)'), 3), def('Plank'), 2);
  w = { ...w, exercises: w.exercises.map((e, i) => (i === 0 ? { ...e, sets: [{ ...e.sets[0], tag: 'warmup' as const }, ...e.sets.slice(1)] } : e)) };
  const t = applyTargets(w, HISTORY, strength, 'push');
  assert.equal(t.exercises[0].sets[0].target, undefined, 'warm-up has no target');
  // Bench is a main lift: strength range 3-6; last time 10 reps at 135 → over the top → +5 lb, 3 reps.
  assert.deepEqual(t.exercises[0].sets[1].target, { weight: 140, reps: 3 });
  assert.ok(t.exercises[0].note);
  assert.deepEqual(t.exercises[1].sets[0].target, { seconds: 65 });
});

test('repeat a past workout', () => {
  const w = workoutFromHistory(HISTORY[0], lib, 'lb', Date.UTC(2026, 11, 14));
  assert.equal(w.name, 'Repeat of Dec 10');
  assert.deepEqual(w.exercises.map((e) => [e.name, e.kind, e.sets.length]), [
    ['Bench Press (Barbell)', 'weight', 3],
    ['Pull Up (Assisted)', 'assisted', 1],
    ['Plank', 'duration', 1],
  ]);
  assert.equal(w.exercises[0].sets[0].tag, 'warmup');
  assert.deepEqual(w.exercises[0].sets[1].target, { weight: 135, reps: 10 });
  assert.deepEqual(w.exercises[1].sets[0].target, { weight: 70, reps: 8 });
  assert.deepEqual(w.exercises[2].sets[0].target, { seconds: 60 });
});

test('AI: prompts carry the context and the answer format', () => {
  const plan = { ...defaultPlan(), goals: blend, focus: ['core' as const] };
  const rp = routinePrompt({ goals: blend, focus: ['core'], type: 'upper', minutes: 45, gym: gym('hotel'), unit: 'lb', workouts: HISTORY, library: lib, body: [{ date: '2026-12-14', weightKg: 83.64, bodyFatPct: 21.5 }], feeling: 'push' });
  assert.match(rp, /Lose weight 60%, Build strength 40%/);
  assert.match(rp, /\(Hotel gym\): Dumbbells, Bench, Cable station/);
  assert.match(rp, /Bench Press \(Barbell\) 135x10, 135x10/);
  assert.match(rp, /184.4 lb, 21.5% body fat/);
  assert.match(rp, /ROUTINE \| <short name/);
  const w = workoutFromRoutine({ id: 'r', name: 'R', exercises: [{ name: 'Bench Press (Barbell)', kind: 'weight', restSec: 120, sets: 3 }] }, Date.now(), 'lb');
  assert.match(targetsPrompt(w, HISTORY, blend, 'maintain', lib), /Bench Press \(Barbell\) \(3 sets planned, usual range 3-6 reps\): 2026-12-10: 135x10, 135x10/);
  assert.match(planPrompt(plan, HISTORY, lib, 'lb', []), /PLAN \| <sessions per week>/);
});

test('AI: reading a routine answer, including markdown and unknown exercises', () => {
  const answer = [
    'Here you go!',
    '```',
    'ROUTINE | Hotel upper',
    '- **Bench Press (Dumbbell)** | 4x8 | 50 | rest 90',
    'Seated Row (Cable) | 3x10-12 | - | rest 75s',
    'Plank | 3x0:45 | - | rest 45',
    'Banded Face Pull | 3x15 | - | rest 1 min',
    'Elliptical Trainer | 1x10:00 | - | rest 0',
    'NOTE | Keep two reps in reserve.',
    '```',
  ].join('\n');
  assert.equal(looksLikeAiAnswer(answer), true);
  const r = parseAiAnswer(answer, lib, 'lb');
  assert.equal(r.kind, 'routine');
  if (r.kind !== 'routine') return;
  assert.equal(r.routine.name, 'Hotel upper');
  assert.equal(r.routine.exercises.length, 5);
  assert.deepEqual(r.routine.exercises[0], { name: 'Bench Press (Dumbbell)', kind: 'weight', restSec: 90, sets: 4, reps: 8, weightKg: 22.68 });
  assert.equal(r.routine.exercises[1].reps, 10);
  assert.equal(r.routine.exercises[2].seconds, 45);
  assert.equal(r.routine.exercises[3].restSec, 60);
  assert.deepEqual(r.created.map((d) => d.name), ['Banded Face Pull']);
  assert.equal(r.routine.exercises[4].kind, 'cardio');
  assert.equal(r.note, 'Keep two reps in reserve.');
  assert.equal(parseAiAnswer('hello', lib, 'lb').kind, 'error');
});

test('AI: reading targets and a plan', () => {
  const w = workoutFromRoutine(
    {
      id: 'r',
      name: 'R',
      exercises: [
        { name: 'Bench Press (Barbell)', kind: 'weight', restSec: 120, sets: 3 },
        { name: 'Pull Up (Assisted)', kind: 'assisted', restSec: 90, sets: 2 },
        { name: 'Plank', kind: 'duration', restSec: 45, sets: 2 },
      ],
    },
    Date.now(),
    'lb',
  );
  const t = parseAiAnswer('TARGETS\nBench Press | 140x5, 140 lb x 5, 140x4 | heavier\nPull Up (Assisted) | -60x8, -60x8 | less help\nPlank | 1:00, 1:00 |\nSquat (Barbell) | 225x5 | x', lib, 'lb', w);
  assert.equal(t.kind, 'targets');
  if (t.kind !== 'targets') return;
  assert.deepEqual(t.targets.get('bench press (barbell)')!.sets, [{ weight: 140, reps: 5 }, { weight: 140, reps: 5 }, { weight: 140, reps: 4 }]);
  assert.deepEqual(t.targets.get('pull up (assisted)')!.sets[0], { weight: 60, reps: 8 });
  assert.deepEqual(t.targets.get('plank')!.sets[0], { seconds: 60 });
  assert.deepEqual(t.unknown, ['Squat (Barbell)']);

  const p = parseAiAnswer('PLAN | 4\n1 | upper | heavy\n2. | lower | squats\n3 | Zone 2 swim | easy\n4 | full body | mix\nTIP | Sleep 7+ hours.', lib, 'lb');
  assert.equal(p.kind, 'plan');
  if (p.kind !== 'plan') return;
  assert.equal(p.perWeek, 4);
  assert.deepEqual(p.rotation, ['upper', 'lower', 'cardio', 'full']);
  assert.deepEqual(p.tips, ['Sleep 7+ hours.']);
  assert.equal(sessionTypeFrom('Push day'), 'push');
});

test('reminders: flexible weekly count', () => {
  // 3 a week, none done, Friday (2 days left after today): remind today.
  assert.equal(planNeedsReminder(3, 0, 2, 0, 1), true);
  // 3 a week, 2 done, Monday, trained yesterday: no need yet.
  assert.equal(planNeedsReminder(3, 2, 6, 0, 1), false);
  // Target met: no reminder this week.
  assert.equal(planNeedsReminder(3, 3, 3, 0, 5), false);
  // Long gap since the last workout: remind.
  assert.equal(planNeedsReminder(3, 1, 5, 0, 3), true);
  const now = new Date(2026, 11, 14, 8, 0); // a Monday
  const notes = planSchedule(DEFAULT_SETTINGS, { now, today: '2026-12-14', credited: 0, required: 2, trainedToday: false, level: 3, coins: 10, daysSinceBackup: 1, plan: { perWeek: 3, nextUp: 'Upper body', daysSinceLast: 4 } });
  const nudges = notes.filter((n) => n.id.startsWith('nudge'));
  assert.ok(nudges.length > 0);
  assert.equal(nudges[0].title, 'Next up: Upper body');
  assert.match(nudges[0].body, /0 of 3 sessions this week/);
});
