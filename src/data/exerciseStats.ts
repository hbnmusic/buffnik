/**
 * Numbers for the exercise and body charts: per-workout bests, records, and series over time. Pure, unit tested.
 */
import { estimateOneRepMax, normalizeExercise } from '../engine/prs';
import type { ActivityEvent, BodyCompReading, StrengthSet } from '../engine/types';
import { exerciseHistory } from './workoutLog';
import type { ExerciseKind } from './exercises';

export interface Point {
  date: string;
  value: number;
}

export type ExerciseMetric = 'e1rm' | 'heaviest' | 'volume' | 'reps' | 'assist' | 'time' | 'distance';

export const METRIC_LABEL: Record<ExerciseMetric, string> = {
  e1rm: 'Estimated 1-rep max',
  heaviest: 'Heaviest weight',
  volume: 'Volume (weight × reps)',
  reps: 'Most reps in a set',
  assist: 'Least assistance',
  time: 'Longest time',
  distance: 'Distance',
};

/** Which charts make sense for each kind of exercise, the most useful first. */
export function metricsForKind(kind: ExerciseKind): ExerciseMetric[] {
  switch (kind) {
    case 'weight':
      return ['e1rm', 'heaviest', 'volume'];
    case 'bodyweight':
      return ['reps', 'heaviest'];
    case 'assisted':
      return ['assist', 'reps'];
    case 'duration':
      return ['time'];
    case 'cardio':
      return ['time', 'distance'];
  }
}

/** Whether a smaller value is better (assistance). */
export const lowerIsBetter = (m: ExerciseMetric) => m === 'assist';

/** One workout's value for a metric (kg, reps, seconds or km), from its working sets; undefined if it has none. */
export function sessionValue(sets: StrengthSet[], metric: ExerciseMetric): number | undefined {
  const work = sets.filter((s) => !s.warmup);
  const max = (xs: (number | undefined)[]) => {
    const v = xs.filter((x): x is number => x !== undefined && x > 0);
    return v.length ? Math.max(...v) : undefined;
  };
  switch (metric) {
    case 'e1rm':
      return max(work.map((s) => estimateOneRepMax(s.weightKg, s.reps) ?? undefined));
    case 'heaviest':
      return max(work.map((s) => (s.reps > 0 ? s.weightKg : undefined)));
    case 'volume': {
      const v = work.reduce((sum, s) => sum + Math.max(0, s.weightKg) * Math.max(0, s.reps), 0);
      return v > 0 ? v : undefined;
    }
    case 'reps':
      return max(work.map((s) => s.reps));
    case 'assist': {
      const v = work.filter((s) => s.reps > 0 && s.assistKg !== undefined).map((s) => s.assistKg!);
      return v.length ? Math.min(...v) : undefined;
    }
    case 'time':
      return max(work.map((s) => s.seconds));
    case 'distance': {
      const d = work.reduce((sum, s) => sum + (s.distanceKm ?? 0), 0);
      return d > 0 ? d : undefined;
    }
  }
}

/** One point per day you did the exercise, oldest first. Two workouts on one day keep the better value. */
export function exerciseSeries(workouts: ActivityEvent[], name: string, metric: ExerciseMetric): Point[] {
  const byDate = new Map<string, number>();
  for (const h of exerciseHistory(workouts, name)) {
    const v = sessionValue(h.sets, metric);
    if (v === undefined) continue;
    const prev = byDate.get(h.workout.date);
    byDate.set(h.workout.date, prev === undefined ? v : lowerIsBetter(metric) ? Math.min(prev, v) : Math.max(prev, v));
  }
  return [...byDate.entries()].map(([date, value]) => ({ date, value })).sort((a, b) => (a.date < b.date ? -1 : 1));
}

export interface ExerciseRecord {
  metric: ExerciseMetric;
  value: number;
  date: string;
}

/** The best value ever for each metric that applies, with the day it happened. */
export function exerciseRecords(workouts: ActivityEvent[], name: string, kind: ExerciseKind): ExerciseRecord[] {
  return metricsForKind(kind).flatMap((metric) => {
    const series = exerciseSeries(workouts, name, metric);
    if (series.length === 0) return [];
    const best = series.reduce((a, b) => (lowerIsBetter(metric) ? (b.value < a.value ? b : a) : b.value > a.value ? b : a));
    return [{ metric, value: best.value, date: best.date }];
  });
}

export interface ExerciseSummary {
  name: string;
  lastDate: string;
  workouts: number;
}

/** Every exercise you have logged, most recently done first. */
export function loggedExercises(workouts: ActivityEvent[]): ExerciseSummary[] {
  const map = new Map<string, ExerciseSummary & { ids: Set<string> }>();
  for (const w of workouts) {
    for (const s of w.sets ?? []) {
      const key = normalizeExercise(s.exercise);
      const cur = map.get(key) ?? { name: s.exercise.trim(), lastDate: w.date, workouts: 0, ids: new Set<string>() };
      if (!cur.ids.has(w.id)) {
        cur.ids.add(w.id);
        cur.workouts++;
      }
      if (w.date > cur.lastDate) cur.lastDate = w.date;
      map.set(key, cur);
    }
  }
  return [...map.values()]
    .map(({ ids: _ids, ...rest }) => rest)
    .sort((a, b) => (a.lastDate < b.lastDate ? 1 : a.lastDate > b.lastDate ? -1 : a.name.localeCompare(b.name)));
}

export type BodyMetric = 'weight' | 'bodyFat' | 'muscle' | 'fatFree';

/**
 * Bone mass as a share of fat-free mass, used when the scale's bone mass is not available. From one Renpho reading
 * (7.2 lb of 144.8 lb). [inference: Renpho may estimate bone mass this way; to be checked against more weigh-ins]
 */
export const BONE_SHARE_OF_FAT_FREE = 0.0497;

/** Fat-free mass in kg: the scale's lean mass, or else weight minus fat. */
export function fatFreeKg(b: BodyCompReading): number | undefined {
  if (b.leanMassKg !== undefined && b.leanMassKg > 0) return b.leanMassKg;
  if (b.bodyFatPct !== undefined && b.bodyFatPct > 0) return b.weightKg * (1 - b.bodyFatPct / 100);
  return undefined;
}

/** Muscle mass the way Renpho shows it: fat-free mass minus bone mass. Estimated when bone mass is missing. */
export function muscleKg(b: BodyCompReading): { kg: number; estimated: boolean } | undefined {
  const ff = fatFreeKg(b);
  if (ff === undefined) return undefined;
  if (b.boneMassKg !== undefined && b.boneMassKg > 0) return { kg: ff - b.boneMassKg, estimated: false };
  return { kg: ff * (1 - BONE_SHARE_OF_FAT_FREE), estimated: true };
}

/** Body readings as a series: weight, muscle and fat-free mass in kg, body fat in %. */
export function bodySeries(body: BodyCompReading[], metric: BodyMetric): (Point & { estimated?: boolean })[] {
  return body
    .flatMap((b) => {
      if (metric === 'muscle') {
        const m = muscleKg(b);
        return m ? [{ date: b.date, value: m.kg, ...(m.estimated ? { estimated: true } : {}) }] : [];
      }
      const v = metric === 'weight' ? b.weightKg : metric === 'bodyFat' ? b.bodyFatPct : fatFreeKg(b);
      return v !== undefined && v > 0 ? [{ date: b.date, value: v }] : [];
    })
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Points on or after the first day of the range. */
export function inRange<P extends Point>(points: P[], fromDate: string | null): P[] {
  return fromDate ? points.filter((p) => p.date >= fromDate) : points;
}
