/**
 * The workout logger's model: routines, the workout in progress, and turning a finished workout into a session the
 * game counts. Pure TypeScript (no React, no storage), unit tested.
 *
 * Numbers typed in are kept as text while the workout runs, in the unit you train in (lb or kg; miles or km), so a
 * half-typed "22." is never lost. They are converted to kg and km only when the workout is finished.
 */
import { CONFIG, KM_PER_MILE, LB_PER_KG } from '../engine/config';
import { normalizeExercise } from '../engine/prs';
import type { ActivityEvent, StrengthSet } from '../engine/types';
import type { ExerciseDef, ExerciseKind } from './exercises';
import type { RawSession } from './ingest';
import type { WeightUnit } from './strongCsv';
import type { SessionType } from './training';

export const BUFFNIK_ORIGIN = 'com.buffnik.app';

export type SetTag = 'warmup' | 'drop' | 'failure';

/** Values for one set in the unit you train in. weight is the assistance for assisted exercises. */
export interface SetValues {
  weight?: number;
  reps?: number;
  seconds?: number;
  distance?: number;
}

export interface LogSet {
  weight: string;
  reps: string;
  time: string;
  distance: string;
  tag?: SetTag;
  done: boolean;
  /** What the routine asks for, shown greyed out and used if the field is left empty. */
  target?: SetValues;
}

export interface LogExercise {
  /** Unique within the workout. */
  key: string;
  name: string;
  kind: ExerciseKind;
  /** 0 = no rest timer for this exercise. */
  restSec: number;
  sets: LogSet[];
  /** Coaching note for today (why the targets are what they are), or your own note for this exercise today. */
  note?: string;
  /** Exercises sharing a group id are a superset: the rest timer runs only after the last one in the group. */
  group?: string;
}

export interface ActiveWorkout {
  id: string;
  name: string;
  routineId?: string;
  startedMs: number;
  unit: WeightUnit;
  exercises: LogExercise[];
  /** When the current rest ends, if one is running. */
  restEndsMs?: number;
  restTotalSec?: number;
  /** The exercise whose set started the rest, for the reminder text. */
  restAfter?: string;
  /** Which set started the rest (exercise key and set index), so the countdown is drawn under that set. */
  restSet?: { key: string; s: number };
  note?: string;
  /** When the last set was ticked: where a workout you forgot to finish really ended. */
  lastDoneMs?: number;
  /** The place in the training plan's rotation this workout fills; finishing it moves the plan on. */
  planSlot?: number;
  /** The session type the meter measures against, when you picked one. */
  sessionType?: SessionType;
}

/** Routine targets are stored in kg and km so they survive a change of unit. */
export interface RoutineExercise {
  name: string;
  kind: ExerciseKind;
  restSec: number;
  sets: number;
  reps?: number;
  weightKg?: number;
  seconds?: number;
  warmupSets?: number;
}

export interface Routine {
  id: string;
  name: string;
  exercises: RoutineExercise[];
  note?: string;
}

// ---------- units ----------

const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;

export const kgFrom = (value: number, unit: WeightUnit) => (unit === 'lb' ? value / LB_PER_KG : value);
export const kgTo = (kg: number, unit: WeightUnit) => (unit === 'lb' ? kg * LB_PER_KG : kg);
export const kmFrom = (value: number, unit: WeightUnit) => (unit === 'lb' ? value * KM_PER_MILE : value);
export const kmTo = (km: number, unit: WeightUnit) => (unit === 'lb' ? km / KM_PER_MILE : km);
export const distanceUnit = (unit: WeightUnit) => (unit === 'lb' ? 'mi' : 'km');

/** A weight for display: 55, 22.5, 24.9 (one decimal at most). */
export function formatWeight(kg: number, unit: WeightUnit): string {
  return String(round(kgTo(kg, unit), 1));
}

export function parseNumber(text: string): number | undefined {
  const n = parseFloat(text.trim().replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
}

/** "5:00" or "1:02:30" or "90" (seconds) -> seconds. */
export function parseTime(text: string): number | undefined {
  const s = text.trim();
  if (!s) return undefined;
  const parts = s.split(':').map((x) => Number(x));
  if (parts.some((x) => !Number.isFinite(x) || x < 0)) return undefined;
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return undefined;
}

export function formatTime(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

// ---------- history ----------

/** Every workout that has this exercise, newest first, with that exercise's sets. */
export function exerciseHistory(workouts: ActivityEvent[], name: string): { workout: ActivityEvent; sets: StrengthSet[] }[] {
  const key = normalizeExercise(name);
  const out: { workout: ActivityEvent; sets: StrengthSet[] }[] = [];
  for (const w of workouts) {
    const sets = (w.sets ?? []).filter((s) => normalizeExercise(s.exercise) === key);
    if (sets.length > 0) out.push({ workout: w, sets });
  }
  return out.sort((a, b) => (a.workout.date < b.workout.date ? 1 : a.workout.date > b.workout.date ? -1 : 0));
}

/** A set from last time; warm-ups are marked so they only ever suggest values for warm-ups. */
export type PreviousSet = SetValues & { warmup?: boolean };

/** The sets from the last time you did this exercise, in order, as values in your unit. */
export function previousValues(workouts: ActivityEvent[], name: string, unit: WeightUnit, excludeWorkoutId?: string): PreviousSet[] {
  const last = exerciseHistory(workouts, name).find((h) => h.workout.id !== excludeWorkoutId);
  if (!last) return [];
  return last.sets.map((s) => ({ ...setToValues(s, unit), ...(s.warmup ? { warmup: true } : {}) }));
}

export function setToValues(s: StrengthSet, unit: WeightUnit): SetValues {
  const weightKg = s.assistKg !== undefined ? s.assistKg : s.weightKg;
  return {
    ...(weightKg > 0 ? { weight: round(kgTo(weightKg, unit), 1) } : {}),
    ...(s.reps > 0 ? { reps: s.reps } : {}),
    ...(s.seconds ? { seconds: s.seconds } : {}),
    ...(s.distanceKm ? { distance: round(kmTo(s.distanceKm, unit), 2) } : {}),
  };
}

// ---------- building a workout ----------

const emptySet = (target?: SetValues, tag?: SetTag): LogSet => ({ weight: '', reps: '', time: '', distance: '', done: false, ...(target ? { target } : {}), ...(tag ? { tag } : {}) });

let keyCounter = 0;
const newKey = () => `x${Date.now().toString(36)}${(keyCounter++).toString(36)}`;

export function newWorkout(startedMs: number, unit: WeightUnit, name = 'Workout'): ActiveWorkout {
  return { id: `w${startedMs.toString(36)}${Math.random().toString(36).slice(2, 6)}`, name, startedMs, unit, exercises: [] };
}

/** A name for a workout started without a routine, from the time of day. */
export function workoutNameFor(startedMs: number): string {
  const h = new Date(startedMs).getHours();
  return h < 5 ? 'Night Workout' : h < 12 ? 'Morning Workout' : h < 17 ? 'Afternoon Workout' : h < 21 ? 'Evening Workout' : 'Night Workout';
}

function routineTarget(r: RoutineExercise, unit: WeightUnit): SetValues | undefined {
  const t: SetValues = {
    ...(r.weightKg ? { weight: round(kgTo(r.weightKg, unit), 1) } : {}),
    ...(r.reps ? { reps: r.reps } : {}),
    ...(r.seconds ? { seconds: r.seconds } : {}),
  };
  return Object.keys(t).length > 0 ? t : undefined;
}

export function workoutFromRoutine(routine: Routine, startedMs: number, unit: WeightUnit): ActiveWorkout {
  const w = newWorkout(startedMs, unit, routine.name);
  w.routineId = routine.id;
  w.exercises = routine.exercises.map((r) => {
    const target = routineTarget(r, unit);
    const warm = Math.max(0, Math.min(r.warmupSets ?? 0, 5));
    const work = Math.max(1, Math.min(r.sets, 20));
    return {
      key: newKey(),
      name: r.name,
      kind: r.kind,
      restSec: r.restSec,
      sets: [...Array.from({ length: warm }, () => emptySet(undefined, 'warmup')), ...Array.from({ length: work }, () => emptySet(target))],
    };
  });
  return w;
}

/** Add an exercise with as many working sets as last time (at least one), and as many warm-ups. */
export function addExercise(w: ActiveWorkout, def: ExerciseDef, previousCount: number, restSec: number = CONFIG.training.defaultRestSec, warmupCount = 0): ActiveWorkout {
  const count = Math.max(1, Math.min(previousCount, 10));
  const rest = def.kind === 'cardio' ? 0 : restSec;
  return { ...w, exercises: [...w.exercises, { key: newKey(), name: def.name, kind: def.kind, restSec: rest, sets: [...Array.from({ length: Math.min(warmupCount, 5) }, () => emptySet(undefined, 'warmup')), ...Array.from({ length: count }, () => emptySet())] }] };
}

const mapExercise = (w: ActiveWorkout, i: number, fn: (e: LogExercise) => LogExercise | null): ActiveWorkout => ({
  ...w,
  exercises: w.exercises.flatMap((e, j) => {
    if (j !== i) return [e];
    const next = fn(e);
    return next ? [next] : [];
  }),
});

/** After sets were added or removed, keep the running rest under the set that started it. */
function followRest(before: ActiveWorkout, after: ActiveWorkout, i: number): ActiveWorkout {
  const rs = before.restSet;
  if (!rs || before.exercises[i]?.key !== rs.key) return after;
  const s = after.exercises[i]?.sets.indexOf(before.exercises[i].sets[rs.s]) ?? -1;
  if (s !== -1) return { ...after, restSet: { key: rs.key, s } };
  const { restSet: _gone, ...rest } = after;
  return rest;
}

export const removeExercise = (w: ActiveWorkout, i: number) => mapExercise(w, i, () => null);

export function moveExercise(w: ActiveWorkout, i: number, by: -1 | 1): ActiveWorkout {
  const j = i + by;
  if (j < 0 || j >= w.exercises.length) return w;
  const list = [...w.exercises];
  [list[i], list[j]] = [list[j], list[i]];
  return { ...w, exercises: list };
}

/** A new set copies the last set's target, so a routine's targets carry on. */
export const addSet = (w: ActiveWorkout, i: number) =>
  mapExercise(w, i, (e) => {
    const last = e.sets[e.sets.length - 1];
    return { ...e, sets: [...e.sets, emptySet(last && last.tag !== 'warmup' ? last.target : undefined)] };
  });

export const removeSet = (w: ActiveWorkout, i: number, s: number) => followRest(w, mapExercise(w, i, (e) => ({ ...e, sets: e.sets.filter((_, k) => k !== s) })), i);

export const updateSet = (w: ActiveWorkout, i: number, s: number, patch: Partial<Pick<LogSet, 'weight' | 'reps' | 'time' | 'distance'>>) =>
  mapExercise(w, i, (e) => ({ ...e, sets: e.sets.map((x, k) => (k === s ? { ...x, ...patch } : x)) }));

const TAG_CYCLE: (SetTag | undefined)[] = [undefined, 'warmup', 'drop', 'failure'];
export const cycleTag = (w: ActiveWorkout, i: number, s: number) =>
  mapExercise(w, i, (e) => ({
    ...e,
    sets: e.sets.map((x, k) => {
      if (k !== s) return x;
      const next = TAG_CYCLE[(TAG_CYCLE.indexOf(x.tag) + 1) % TAG_CYCLE.length];
      const { tag: _old, ...rest } = x;
      return next ? { ...rest, tag: next } : rest;
    }),
  }));

export const setRest = (w: ActiveWorkout, i: number, restSec: number) => mapExercise(w, i, (e) => ({ ...e, restSec }));

export const setTag = (w: ActiveWorkout, i: number, s: number, tag: SetTag | undefined) =>
  mapExercise(w, i, (e) => ({
    ...e,
    sets: e.sets.map((x, k) => {
      if (k !== s) return x;
      const { tag: _old, ...rest } = x;
      return tag ? { ...rest, tag } : rest;
    }),
  }));

export const setExerciseNote = (w: ActiveWorkout, i: number, note: string) =>
  mapExercise(w, i, (e) => {
    const { note: _old, ...rest } = e;
    return note.trim() ? { ...rest, note } : rest;
  });

/** Swap an exercise for another, keeping the number of sets and its place (and superset); values start empty. */
export const replaceExercise = (w: ActiveWorkout, i: number, def: ExerciseDef) =>
  mapExercise(w, i, (e) => ({
    key: newKey(),
    name: def.name,
    kind: def.kind,
    restSec: def.kind === 'cardio' ? 0 : e.restSec,
    sets: e.sets.map((x) => emptySet(undefined, x.tag === 'warmup' ? 'warmup' : undefined)),
    ...(e.group !== undefined ? { group: e.group } : {}),
  }));

/**
 * Warm-up sets before the first working set: 40% x 5, 60% x 5, 80% x 3 of the working weight, rounded to the
 * exercise's weight step; never below an empty bar on barbell lifts. Sets that round to the same weight are dropped.
 */
export function warmupSets(workingWeight: number, exerciseName: string, unit: WeightUnit, step: number): SetValues[] {
  const bar = /\(barbell\)/i.test(exerciseName) ? (unit === 'lb' ? 45 : 20) : 0;
  const out: SetValues[] = [];
  for (const [share, reps] of [[0.4, 5], [0.6, 5], [0.8, 3]] as const) {
    const weight = Math.max(bar, Math.round((workingWeight * share) / step) * step);
    if (weight <= 0 || weight >= workingWeight || out.some((o) => o.weight === weight)) continue;
    out.push({ weight, reps });
  }
  return out;
}

export const addWarmups = (w: ActiveWorkout, i: number, sets: SetValues[]) =>
  followRest(w, mapExercise(w, i, (e) => ({ ...e, sets: [...sets.map((v) => emptySet(v, 'warmup')), ...e.sets.filter((x) => !(x.tag === 'warmup' && !x.done))] })), i);

/** Add more sets to exercise i (copies the last working set's target) or a new exercise with set targets. */
export function addPlannedSets(w: ActiveWorkout, i: number, count: number): ActiveWorkout {
  let out = w;
  for (let k = 0; k < count; k++) out = addSet(out, i);
  return out;
}

export function addPlannedExercise(w: ActiveWorkout, def: ExerciseDef, sets: number, target: SetValues, restSec: number): ActiveWorkout {
  const e: LogExercise = { key: newKey(), name: def.name, kind: def.kind, restSec, sets: Array.from({ length: Math.max(1, sets) }, () => emptySet(target)) };
  return { ...w, exercises: [...w.exercises, e] };
}

/** Put exercise j into a superset with exercise i, right after i's group. */
export function makeSuperset(w: ActiveWorkout, i: number, j: number): ActiveWorkout {
  const a = w.exercises[i];
  const b = w.exercises[j];
  if (!a || !b || i === j) return w;
  const group = a.group ?? b.group ?? newKey();
  const list = w.exercises.filter((_, k) => k !== j).map((e) => (e.key === a.key ? { ...e, group } : e));
  let at = list.findIndex((e) => e.key === a.key);
  while (list[at + 1]?.group === group) at++;
  list.splice(at + 1, 0, { ...b, group });
  return { ...w, exercises: list };
}

/** Take exercise i out of its superset; a group left with one exercise stops being a superset. */
export function leaveSuperset(w: ActiveWorkout, i: number): ActiveWorkout {
  const group = w.exercises[i]?.group;
  if (group === undefined) return w;
  const strip = (e: LogExercise): LogExercise => {
    const { group: _g, ...rest } = e;
    return rest;
  };
  let list = w.exercises.map((e, k) => (k === i ? strip(e) : e));
  if (list.filter((e) => e.group === group).length === 1) list = list.map((e) => (e.group === group ? strip(e) : e));
  return { ...w, exercises: list };
}

/** The number shown for set s: working sets are numbered 1, 2, 3; warm-ups show W. */
export function setLabel(e: LogExercise, s: number): string {
  const x = e.sets[s];
  if (x.tag === 'warmup') return 'W';
  if (x.tag === 'drop') return 'D';
  if (x.tag === 'failure') return 'F';
  return String(e.sets.slice(0, s + 1).filter((y) => !y.tag || y.tag === 'drop' || y.tag === 'failure').length);
}

/**
 * What an empty field falls back to: the routine's target, otherwise the same set last time, otherwise the set just
 * above it in this workout (so an added set repeats the one before).
 */
export function placeholderFor(set: LogSet, previous: SetValues | undefined, setAbove?: SetValues): SetValues {
  return { ...(setAbove ?? {}), ...(previous ?? {}), ...(set.target ?? {}) };
}

/**
 * Last time's matching set and the fallback values for set s. Warm-ups are matched with warm-ups and working sets with
 * working sets, and a working set never copies a warm-up above it.
 */
export function suggestionFor(e: LogExercise, s: number, previous: PreviousSet[]): { prev?: PreviousSet; placeholder: SetValues } {
  const warm = e.sets[s].tag === 'warmup';
  const before = e.sets.flatMap((x, k) => (k < s && (x.tag === 'warmup') === warm ? [k] : []));
  const prev = previous.filter((p) => !!p.warmup === warm)[before.length];
  const k = before.at(-1);
  const above = warm || k === undefined ? undefined : resolvedValues(e.sets[k], suggestionFor(e, k, previous).placeholder);
  const { warmup: _w, ...placeholder } = placeholderFor(e.sets[s], prev, above) as PreviousSet;
  return { ...(prev ? { prev } : {}), placeholder };
}

/** The values a set will be saved with: what was typed, or else the placeholder. */
export function resolvedValues(set: LogSet, placeholder: SetValues): SetValues {
  const weight = parseNumber(set.weight) ?? placeholder.weight;
  const reps = parseNumber(set.reps) ?? placeholder.reps;
  const seconds = parseTime(set.time) ?? placeholder.seconds;
  const distance = parseNumber(set.distance) ?? placeholder.distance;
  return {
    ...(weight !== undefined ? { weight } : {}),
    ...(reps !== undefined ? { reps: Math.round(reps) } : {}),
    ...(seconds !== undefined ? { seconds } : {}),
    ...(distance !== undefined ? { distance } : {}),
  };
}

/** Why a set cannot be ticked yet, or null. */
export function setProblem(kind: ExerciseKind, v: SetValues): string | null {
  if (kind === 'duration' || kind === 'cardio') return v.seconds && v.seconds > 0 ? null : 'Enter the time, for example 5:00.';
  if (!(v.reps && v.reps > 0)) return 'Enter the reps.';
  if (kind === 'weight' && !(v.weight !== undefined && v.weight >= 0)) return 'Enter the weight.';
  if (v.weight !== undefined && (v.weight < 0 || v.weight > 2000)) return 'That weight looks wrong.';
  return null;
}

export type ToggleResult = { ok: true; workout: ActiveWorkout } | { ok: false; reason: string };

/**
 * Tick or untick a set. Ticking fills empty fields with their placeholders (so you can tick through a routine
 * without typing) and starts the rest timer for that exercise.
 */
export function toggleSet(w: ActiveWorkout, i: number, s: number, placeholder: SetValues, nowMs: number): ToggleResult {
  const e = w.exercises[i];
  const x = e?.sets[s];
  if (!e || !x) return { ok: false, reason: 'That set no longer exists.' };
  if (x.done) return { ok: true, workout: mapExercise(w, i, (ex) => ({ ...ex, sets: ex.sets.map((y, k) => (k === s ? { ...y, done: false } : y)) })) };

  const v = resolvedValues(x, placeholder);
  const problem = setProblem(e.kind, v);
  if (problem) return { ok: false, reason: problem };
  const filled: LogSet = {
    ...x,
    done: true,
    weight: v.weight !== undefined ? String(v.weight) : '',
    reps: v.reps !== undefined ? String(v.reps) : '',
    time: v.seconds !== undefined ? formatTime(v.seconds) : '',
    distance: v.distance !== undefined ? String(v.distance) : '',
  };
  let next: ActiveWorkout = { ...mapExercise(w, i, (ex) => ({ ...ex, sets: ex.sets.map((y, k) => (k === s ? filled : y)) })), lastDoneMs: nowMs };
  const nextInGroup = e.group !== undefined && w.exercises[i + 1]?.group === e.group;
  if (nextInGroup) return { ok: true, workout: skipRest(next) };
  // In a superset the rest uses the longest rest of the group, after its last exercise.
  const restSec = e.group !== undefined ? Math.max(0, ...w.exercises.filter((x) => x.group === e.group).map((x) => x.restSec)) : e.restSec;
  if (restSec > 0) next = { ...next, restEndsMs: nowMs + restSec * 1000, restTotalSec: restSec, restAfter: e.name, restSet: { key: e.key, s } };
  return { ok: true, workout: next };
}

export function restRemainingSec(w: ActiveWorkout, nowMs: number): number {
  if (!w.restEndsMs) return 0;
  return Math.max(0, Math.ceil((w.restEndsMs - nowMs) / 1000));
}

/** Add or take away rest time; going to zero ends the rest. */
export function adjustRest(w: ActiveWorkout, bySec: number, nowMs: number): ActiveWorkout {
  if (!w.restEndsMs) return w;
  const ends = w.restEndsMs + bySec * 1000;
  if (ends <= nowMs) return skipRest(w);
  return { ...w, restEndsMs: ends, restTotalSec: Math.max(1, (w.restTotalSec ?? 0) + bySec) };
}

export function skipRest(w: ActiveWorkout): ActiveWorkout {
  const { restEndsMs: _a, restTotalSec: _b, restAfter: _c, restSet: _d, ...rest } = w;
  return rest;
}

/** Start a rest timer by hand (the timer button at the top), not tied to a set. */
export function startRest(w: ActiveWorkout, seconds: number, nowMs: number): ActiveWorkout {
  const cleared = skipRest(w);
  if (seconds <= 0) return cleared;
  return { ...cleared, restEndsMs: nowMs + seconds * 1000, restTotalSec: seconds };
}

/** Idle time after which finishing asks whether the workout really ended at its last set. */
const FORGOTTEN_AFTER_MS = 20 * 60_000;

/** If the last set was ticked a while ago, when the workout probably ended; otherwise null. */
export function forgottenEnd(w: ActiveWorkout, nowMs: number): number | null {
  // A workout from before build 23 has no tick time: allow three minutes a set.
  const last = w.lastDoneMs ?? w.startedMs + doneSetCount(w) * 3 * 60_000;
  return nowMs - last > FORGOTTEN_AFTER_MS ? Math.max(last, w.startedMs + 60_000) : null;
}

export function doneSetCount(w: ActiveWorkout): number {
  return w.exercises.reduce((n, e) => n + e.sets.filter((x) => x.done).length, 0);
}

// ---------- finishing ----------

function cardioType(names: string[]): string {
  const n = names.map((x) => normalizeExercise(x)).join(' ');
  if (/swim/.test(n)) return 'SWIMMING_POOL';
  if (/treadmill|running|\brun\b/.test(n)) return 'RUNNING';
  if (/cycling|bike|spin/.test(n)) return 'BIKING';
  if (/walking|hiking/.test(n)) return 'WALKING';
  return 'OTHER_WORKOUT';
}

export interface FinishedWorkout {
  session: RawSession;
  sets: StrengthSet[];
  minutes: number;
}

/**
 * The finished workout as a session the game counts. Only ticked sets are kept. It runs from the moment you started
 * to now; the 20-minute minimum applies as for any other workout.
 */
export function finishWorkout(w: ActiveWorkout, endMs: number): { ok: true; result: FinishedWorkout } | { ok: false; reason: string } {
  const sets: StrengthSet[] = [];
  let distanceKm = 0;
  const cardioNames: string[] = [];
  let strengthSets = 0;
  for (const e of w.exercises) {
    for (const x of e.sets) {
      if (!x.done) continue;
      const v = resolvedValues(x, {});
      const weightKg = v.weight !== undefined ? round(kgFrom(v.weight, w.unit), 3) : 0;
      const set: StrengthSet = {
        exercise: e.name,
        weightKg: e.kind === 'assisted' ? 0 : weightKg,
        reps: v.reps ?? 0,
        ...(x.tag === 'warmup' ? { warmup: true } : {}),
        ...(x.tag === 'drop' || x.tag === 'failure' ? { tag: x.tag } : {}),
        ...(e.kind === 'assisted' && weightKg > 0 ? { assistKg: weightKg } : {}),
        ...(v.seconds ? { seconds: v.seconds } : {}),
        ...(v.distance ? { distanceKm: round(kmFrom(v.distance, w.unit), 3) } : {}),
      };
      sets.push(set);
      if (e.kind === 'cardio') {
        cardioNames.push(e.name);
        distanceKm += set.distanceKm ?? 0;
      } else strengthSets++;
    }
  }
  if (sets.length === 0) return { ok: false, reason: 'Tick at least one set, or discard the workout.' };
  const end = Math.max(endMs, w.startedMs + 60_000);
  const session: RawSession = {
    id: `log:${w.id}`,
    origin: BUFFNIK_ORIGIN,
    typeName: strengthSets > 0 ? 'STRENGTH_TRAINING' : cardioType(cardioNames),
    startMs: w.startedMs,
    endMs: end,
    sets,
    ...(distanceKm > 0 ? { distanceKm: round(distanceKm, 3) } : {}),
  };
  return { ok: true, result: { session, sets, minutes: Math.round((end - w.startedMs) / 60_000) } };
}

// ---------- routines ----------

/** A routine with this workout's exercises and set counts. Weights are left out, so last time's are suggested. */
export function routineFromWorkout(w: ActiveWorkout, name: string, id: string): Routine {
  return {
    id,
    name: name.trim() || w.name,
    exercises: w.exercises.map((e) => {
      const working = e.sets.filter((x) => x.tag !== 'warmup');
      const reps = working.map((x) => parseNumber(x.reps) ?? x.target?.reps).find((r) => r !== undefined);
      return {
        name: e.name,
        kind: e.kind,
        restSec: e.restSec,
        sets: Math.max(1, working.length),
        ...(e.sets.length - working.length > 0 ? { warmupSets: e.sets.length - working.length } : {}),
        ...(reps ? { reps: Math.round(reps) } : {}),
      };
    }),
  };
}

/** Whether the workout no longer matches the routine it came from (exercises added, removed or reordered, set counts changed). */
export function differsFromRoutine(w: ActiveWorkout, r: Routine): boolean {
  if (w.exercises.length !== r.exercises.length) return true;
  return w.exercises.some((e, i) => {
    const re = r.exercises[i];
    const warm = e.sets.filter((x) => x.tag === 'warmup').length;
    return normalizeExercise(e.name) !== normalizeExercise(re.name) || e.sets.length - warm !== re.sets || warm !== (re.warmupSets ?? 0) || e.restSec !== re.restSec;
  });
}

/** Update a routine's exercises and set counts from a workout, keeping its targets where the exercise is unchanged. */
export function updateRoutineFromWorkout(r: Routine, w: ActiveWorkout): Routine {
  const fresh = routineFromWorkout(w, r.name, r.id);
  return {
    ...r,
    exercises: fresh.exercises.map((fe) => {
      const old = r.exercises.find((x) => normalizeExercise(x.name) === normalizeExercise(fe.name));
      return old ? { ...old, sets: fe.sets, warmupSets: fe.warmupSets, restSec: fe.restSec } : fe;
    }),
  };
}

const KINDS: ExerciseKind[] = ['weight', 'bodyweight', 'assisted', 'duration', 'cardio'];

export function parseRoutines(raw: string | null): Routine[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return [];
    const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : undefined);
    return list.flatMap((r) => {
      const x = r as Partial<Routine>;
      if (typeof x.id !== 'string' || typeof x.name !== 'string' || !Array.isArray(x.exercises)) return [];
      const exercises = x.exercises.flatMap((e) => {
        const y = e as Partial<RoutineExercise>;
        if (typeof y.name !== 'string' || !y.name.trim() || !KINDS.includes(y.kind as ExerciseKind)) return [];
        const reps = num(y.reps, 1, 500);
        const weightKg = num(y.weightKg, 0.001, 1000);
        const seconds = num(y.seconds, 1, 86_400);
        const warmupSets = num(y.warmupSets, 1, 5);
        return [
          {
            name: y.name.trim(),
            kind: y.kind as ExerciseKind,
            restSec: num(y.restSec, 0, 3600) ?? CONFIG.training.defaultRestSec,
            sets: Math.round(num(y.sets, 1, 20) ?? 3),
            ...(reps ? { reps: Math.round(reps) } : {}),
            ...(weightKg ? { weightKg } : {}),
            ...(seconds ? { seconds } : {}),
            ...(warmupSets ? { warmupSets: Math.round(warmupSets) } : {}),
          },
        ];
      });
      return [{ id: x.id, name: x.name.trim() || 'Routine', exercises, ...(typeof x.note === 'string' && x.note ? { note: x.note } : {}) }];
    });
  } catch {
    return [];
  }
}

/** A saved workout in progress, or null if there is none or it cannot be read. */
export function parseActiveWorkout(raw: string | null): ActiveWorkout | null {
  if (!raw) return null;
  try {
    const w = JSON.parse(raw) as ActiveWorkout;
    if (typeof w.id !== 'string' || typeof w.startedMs !== 'number' || !Array.isArray(w.exercises)) return null;
    if (w.unit !== 'lb' && w.unit !== 'kg') w.unit = 'lb';
    w.exercises = w.exercises.filter((e) => typeof e?.name === 'string' && Array.isArray(e.sets) && KINDS.includes(e.kind));
    return w;
  } catch {
    return null;
  }
}
