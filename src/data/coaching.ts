/**
 * Workout-level coaching: targets for today from the last time and how you feel (double progression), and
 * repeating a past workout. Pure TypeScript, unit tested.
 */
import { normalizeExercise } from '../engine/prs';
import type { ActivityEvent } from '../engine/types';
import { findExercise, guessKind, type ExerciseDef, type ExerciseKind } from './exercises';
import type { WeightUnit } from './strongCsv';
import { exerciseMeta, schemeFor, type GoalWeight } from './training';
import { exerciseHistory, formatTime, newWorkout, setToValues, type ActiveWorkout, type LogExercise, type LogSet, type SetValues } from './workoutLog';
import { CONFIG } from '../engine/config';
import { shortDate } from '../ui/format';

export type Feeling = 'easy' | 'maintain' | 'push';
export const FEELING_LABEL: Record<Feeling, string> = { easy: 'Take it easy', maintain: 'Maintain', push: 'Push it' };

const round = (v: number, step: number) => Math.round(v / step) * step;
const roundDown = (v: number, step: number) => Math.floor(v / step + 1e-9) * step;
const tidy = (v: number) => Math.round(v * 100) / 100;

/** The usual jump in weight for an exercise, in your unit: bigger for barbell leg lifts, smaller for the rest. */
export function weightStep(name: string, unit: WeightUnit): number {
  const n = normalizeExercise(name);
  const lower = /squat|deadlift|leg press|hip thrust|romanian|hack/.test(n);
  const barbell = /\(barbell\)|ez bar|\(smith/.test(n);
  const dumbbell = /\(dumbbell\)|\(kettlebell\)/.test(n);
  if (unit === 'lb') return barbell && lower ? 10 : 5;
  if (barbell && lower) return 5;
  return dumbbell ? 2 : 2.5;
}

export interface Target {
  sets: SetValues[];
  note: string;
}

const list = (v: SetValues[], kind: ExerciseKind, unit: WeightUnit) =>
  v
    .map((x) => {
      if (kind === 'duration') return x.seconds ? formatTime(x.seconds) : '?';
      if (kind === 'cardio') return [x.seconds ? formatTime(x.seconds) : null, x.distance ? `${x.distance}` : null].filter(Boolean).join(' / ');
      if (kind === 'assisted') return `−${x.weight ?? 0}×${x.reps ?? 0}`;
      if (kind === 'bodyweight') return x.weight ? `+${x.weight}×${x.reps ?? 0}` : `${x.reps ?? 0}`;
      return `${x.weight ?? 0}×${x.reps ?? 0}`;
    })
    .join(', ') + (kind === 'weight' || kind === 'assisted' ? ` ${unit}` : '');

/**
 * Today's targets for one exercise from its last working sets.
 * Weight × reps: add a rep a set until every set reaches the top of the range, then add one weight step and go back
 * to the bottom. Maintain repeats last time. Easy is about 10% lighter (or fewer reps, shorter time).
 */
export function targetFor(kind: ExerciseKind, name: string, last: SetValues[], range: [number, number], feeling: Feeling, unit: WeightUnit, setCount: number): Target {
  const [lo, hi] = range;
  const n = Math.max(1, setCount);
  const lastTxt = last.length ? `Last time: ${list(last, kind, unit)}.` : '';
  const fill = (f: (i: number) => SetValues) => Array.from({ length: n }, (_, i) => f(i));
  const at = <T,>(xs: T[], i: number) => xs[Math.min(i, xs.length - 1)];

  if (last.length === 0) {
    if (kind === 'weight' || kind === 'assisted') return { sets: fill(() => ({ reps: lo })), note: `No history yet: pick a weight you can lift for ${lo}–${hi} reps with two reps to spare.` };
    if (kind === 'bodyweight') return { sets: fill(() => ({ reps: lo })), note: 'No history yet: do what you can with good form, stopping a rep or two short of failure.' };
    return { sets: [], note: 'No history yet: go by feel.' };
  }

  if (kind === 'weight') {
    const step = weightStep(name, unit);
    const W = Math.max(...last.map((s) => s.weight ?? 0));
    const reps = last.filter((s) => (s.weight ?? 0) === W).map((s) => s.reps ?? 0);
    const allTop = reps.length >= Math.min(n, last.length) && reps.every((r) => r >= hi);
    const struggled = reps.some((r) => r < lo);
    if (feeling === 'easy') {
      const lighter = tidy(Math.max(0, roundDown(W * 0.9, step)));
      return { sets: fill((i) => ({ weight: lighter, reps: Math.min(hi, Math.max(lo, at(reps, i))) })), note: `${lastTxt} Easier day: ${lighter} ${unit}, same reps.` };
    }
    if (feeling === 'maintain') return { sets: fill((i) => ({ weight: W, reps: at(reps, i) })), note: `${lastTxt} Repeat it: ${W} ${unit}.` };
    if (allTop) return { sets: fill(() => ({ weight: tidy(W + step), reps: lo })), note: `${lastTxt} Every set reached ${hi}: go up to ${tidy(W + step)} ${unit} and aim for ${lo} reps.` };
    if (struggled) return { sets: fill(() => ({ weight: W, reps: lo })), note: `${lastTxt} Some sets fell short of ${lo}: stay at ${W} ${unit} and get every set to ${lo}.` };
    return { sets: fill((i) => ({ weight: W, reps: Math.min(hi, at(reps, i) + 1) })), note: `${lastTxt} Add a rep to each set at ${W} ${unit}; at ${hi} on every set, add ${step} ${unit}.` };
  }

  if (kind === 'assisted') {
    const step = weightStep(name, unit);
    const A = Math.min(...last.map((s) => s.weight ?? 0));
    const reps = last.map((s) => s.reps ?? 0);
    const allTop = reps.every((r) => r >= hi);
    if (feeling === 'easy') return { sets: fill((i) => ({ weight: tidy(A + step), reps: at(reps, i) })), note: `${lastTxt} Easier day: a little more help (${tidy(A + step)} ${unit}).` };
    if (feeling === 'maintain') return { sets: fill((i) => ({ weight: A, reps: at(reps, i) })), note: `${lastTxt} Repeat it.` };
    if (allTop) {
      const less = tidy(Math.max(0, A - step));
      return { sets: fill(() => ({ weight: less, reps: lo })), note: `${lastTxt} ${hi} reps on every set: take ${step} ${unit} less help (${less}).` };
    }
    return { sets: fill((i) => ({ weight: A, reps: Math.min(hi, at(reps, i) + 1) })), note: `${lastTxt} Add a rep to each set; at ${hi}, take less help.` };
  }

  if (kind === 'bodyweight') {
    const reps = last.map((s) => s.reps ?? 0);
    const added = last[0]?.weight;
    const w = added ? { weight: added } : {};
    if (feeling === 'easy') return { sets: fill((i) => ({ ...w, reps: Math.max(1, at(reps, i) - 2) })), note: `${lastTxt} Easier day: two reps fewer.` };
    if (feeling === 'maintain') return { sets: fill((i) => ({ ...w, reps: at(reps, i) })), note: `${lastTxt} Repeat it.` };
    const many = Math.min(...reps) >= Math.max(hi, 15);
    return { sets: fill((i) => ({ ...w, reps: at(reps, i) + 1 })), note: `${lastTxt} One more rep a set.${many ? ' You are past 15: consider adding weight or a harder variation.' : ''}` };
  }

  if (kind === 'duration') {
    const S = Math.max(...last.map((s) => s.seconds ?? 0));
    const t = feeling === 'push' ? round(S * 1.1, 5) : feeling === 'easy' ? round(S * 0.8, 5) : S;
    return { sets: fill(() => ({ seconds: Math.max(5, t) })), note: `${lastTxt} ${feeling === 'push' ? 'About 10% longer.' : feeling === 'easy' ? 'A bit shorter today.' : 'Same as last time.'}` };
  }

  // cardio
  const first = last[0];
  const secs = first.seconds ?? 0;
  const dist = first.distance;
  if (feeling === 'push') {
    if (dist) return { sets: [{ seconds: secs, distance: Math.round(dist * 1.05 * 100) / 100 }], note: `${lastTxt} Same time, about 5% further.` };
    return { sets: [{ seconds: round(secs * 1.1, 60) || secs }], note: `${lastTxt} About 10% longer.` };
  }
  if (feeling === 'easy') return { sets: [{ seconds: round(secs * 0.8, 60) || secs, ...(dist ? { distance: Math.round(dist * 0.8 * 100) / 100 } : {}) }], note: `${lastTxt} Easy pace, a bit shorter.` };
  return { sets: [{ seconds: secs, ...(dist ? { distance: dist } : {}) }], note: `${lastTxt} Same as last time.` };
}

/** The working sets of the last time you did an exercise (warm-ups left out), in your unit. */
export function lastWorkingSets(workouts: ActivityEvent[], name: string, unit: WeightUnit, excludeId?: string): SetValues[] {
  const h = exerciseHistory(workouts, name).find((x) => x.workout.id !== excludeId);
  return h ? h.sets.filter((s) => !s.warmup).map((s) => setToValues(s, unit)) : [];
}

/** Rep range for an exercise from the goals: main lifts use the main-lift range. */
export function repRange(name: string, kind: ExerciseKind, goals: GoalWeight[]): [number, number] {
  const scheme = schemeFor(goals);
  return exerciseMeta({ name, kind }).compound ? scheme.compound.reps : scheme.accessory.reps;
}

/** Set today's targets on every exercise of the workout. Ticked sets are left alone. */
export function applyTargets(w: ActiveWorkout, workouts: ActivityEvent[], goals: GoalWeight[], feeling: Feeling): ActiveWorkout {
  return {
    ...w,
    exercises: w.exercises.map((e) => {
      const working = e.sets.filter((x) => x.tag !== 'warmup').length;
      const t = targetFor(e.kind, e.name, lastWorkingSets(workouts, e.name, w.unit), repRange(e.name, e.kind, goals), feeling, w.unit, working);
      let k = 0;
      const sets: LogSet[] = e.sets.map((x) => {
        if (x.tag === 'warmup' || x.done) return x;
        const target = t.sets.length ? t.sets[Math.min(k++, t.sets.length - 1)] : undefined;
        const { target: _old, ...rest } = x;
        return target ? { ...rest, target } : rest;
      });
      return { ...e, sets, note: t.note };
    }),
  };
}

/** Targets from an AI answer, by exercise name. Exercises not named are left alone. */
export function applyTargetList(w: ActiveWorkout, targets: Map<string, { sets: SetValues[]; note?: string }>): ActiveWorkout {
  return {
    ...w,
    exercises: w.exercises.map((e) => {
      const t = targets.get(normalizeExercise(e.name));
      if (!t || t.sets.length === 0) return e;
      let k = 0;
      return {
        ...e,
        note: t.note ? `AI: ${t.note}` : e.note,
        sets: e.sets.map((x) => (x.tag === 'warmup' || x.done ? x : { ...x, target: t.sets[Math.min(k++, t.sets.length - 1)] })),
      };
    }),
  };
}

/**
 * A new workout with the same exercises and sets as a past one, its values as targets. Works for any past workout,
 * saved as a routine or not.
 */
export function workoutFromHistory(ev: ActivityEvent, library: ExerciseDef[], unit: WeightUnit, startedMs: number): ActiveWorkout {
  const w = newWorkout(startedMs, unit, `Repeat of ${shortDate(ev.date)}`);
  const order: string[] = [];
  const groups = new Map<string, LogExercise>();
  for (const s of ev.sets ?? []) {
    const key = normalizeExercise(s.exercise);
    let g = groups.get(key);
    if (!g) {
      const def = findExercise(library, s.exercise);
      const kind = def?.kind ?? guessKind(s.exercise);
      g = { key: `r${order.length}${startedMs.toString(36)}`, name: def?.name ?? s.exercise, kind, restSec: kind === 'cardio' ? 0 : CONFIG.training.defaultRestSec, sets: [] };
      groups.set(key, g);
      order.push(key);
    }
    const target = setToValues(s, unit);
    g.sets.push({ weight: '', reps: '', time: '', distance: '', done: false, ...(Object.keys(target).length ? { target } : {}), ...(s.warmup ? { tag: 'warmup' } : s.tag ? { tag: s.tag } : {}) });
  }
  w.exercises = order.map((k) => groups.get(k)!);
  return w;
}
