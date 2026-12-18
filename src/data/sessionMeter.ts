/**
 * Today's targets for a session (hard sets per muscle group, plus cardio minutes), the workout meter that fills as
 * you tick sets, and "fill the rest of my workout": what to add, given what you have done and still have planned.
 * All of it comes from the plan's goals, focus and rotation, adjusted by the dated targets' tactics.
 */
import { normalizeExercise } from '../engine/prs';
import type { ActivityEvent } from '../engine/types';
import type { ExerciseDef, ExerciseKind } from './exercises';
import { NO_TACTICS, type Tactics } from './goals';
import {
  availableAt,
  blockMinutes,
  cardioPick,
  exerciseMeta,
  familiarity,
  goalShares,
  nextSession,
  pickExercise,
  rand,
  schemeWithTactics,
  SESSION_LABEL,
  type FocusArea,
  type GoalId,
  type Gym,
  type Muscle,
  type SessionType,
  type TrainingPlan,
} from './training';
import { guessKind } from './exercises';
import type { WeightUnit } from './strongCsv';
import { formatTime, parseTime, type ActiveWorkout, type LogExercise } from './workoutLog';
import type { StrengthSet } from '../engine/types';

export type Group = 'chest' | 'back' | 'shoulders' | 'arms' | 'legs' | 'core';
export const GROUPS: Group[] = ['chest', 'back', 'shoulders', 'arms', 'legs', 'core'];
export const GROUP_LABEL: Record<Group | 'cardio', string> = { chest: 'Chest', back: 'Back', shoulders: 'Shoulders', arms: 'Arms', legs: 'Legs', core: 'Core', cardio: 'Cardio' };

/** How one set of an exercise for each muscle counts toward the groups. */
const MUSCLE_GROUP: Record<Muscle, Partial<Record<Group, number>>> = {
  chest: { chest: 1 },
  lats: { back: 1 },
  row: { back: 1 },
  rear_delts: { shoulders: 0.5, back: 0.5 },
  shoulders: { shoulders: 1 },
  biceps: { arms: 1 },
  triceps: { arms: 1 },
  quads: { legs: 1 },
  hinge: { legs: 1 },
  hamstrings: { legs: 1 },
  glutes: { legs: 1 },
  calves: { legs: 0.5 },
  core: { core: 1 },
  full: { legs: 0.5, back: 0.5 },
  cardio: {},
  other: {},
};

/** Which muscles to pick from when a group is short, compound-friendly ones first. */
const GROUP_MUSCLES: Record<Group, Muscle[]> = {
  chest: ['chest'],
  back: ['row', 'lats', 'rear_delts'],
  shoulders: ['shoulders', 'rear_delts'],
  arms: ['biceps', 'triceps'],
  legs: ['quads', 'hinge', 'hamstrings', 'glutes', 'calves'],
  core: ['core'],
};

/** How much of each group a session type trains (1 = a main focus). */
const TYPE_GROUPS: Record<SessionType, Partial<Record<Group, number>>> = {
  full: { chest: 1, back: 1, shoulders: 0.5, legs: 1, core: 0.5, arms: 0.25 },
  upper: { chest: 1, back: 1, shoulders: 1, arms: 1 },
  lower: { legs: 1, core: 0.5 },
  legs: { legs: 1, core: 0.25 },
  push: { chest: 1, shoulders: 1, arms: 0.5 },
  pull: { back: 1, arms: 0.5, shoulders: 0.25 },
  arms: { arms: 1, shoulders: 0.5, core: 0.25 },
  core: { core: 1 },
  cardio: {},
};

/** Hard sets a week per group for each goal (blended by the goals' weights). */
const WEEKLY_SETS: Record<GoalId, Record<Group, number>> = {
  build_muscle: { chest: 12, back: 14, shoulders: 10, arms: 10, legs: 14, core: 6 },
  build_strength: { chest: 9, back: 10, shoulders: 6, arms: 4, legs: 10, core: 4 },
  lose_weight: { chest: 8, back: 9, shoulders: 6, arms: 5, legs: 9, core: 6 },
  improve_cardio: { chest: 4, back: 5, shoulders: 3, arms: 2, legs: 5, core: 4 },
  general_fitness: { chest: 8, back: 9, shoulders: 6, arms: 5, legs: 9, core: 5 },
};

const FOCUS_GROUP: Record<FocusArea, Group> = { chest: 'chest', back: 'back', shoulders: 'shoulders', arms: 'arms', core: 'core', legs: 'legs', glutes: 'legs' };

/** One cardio "set" for the meter: 5 minutes, so a 10-minute finisher weighs like two sets. */
const CARDIO_MIN_PER_UNIT = 5;

export interface SessionTargets {
  type: SessionType;
  sets: Partial<Record<Group, number>>;
  cardioMin: number;
  /** Why the targets are what they are. */
  basis: string;
}

export function weeklySets(plan: TrainingPlan, tactics: Tactics = NO_TACTICS): Record<Group, number> {
  const shares = goalShares(plan.goals);
  const out = Object.fromEntries(GROUPS.map((g) => [g, 0])) as Record<Group, number>;
  for (const [goal, share] of Object.entries(shares) as [GoalId, number][]) for (const g of GROUPS) out[g] += share * WEEKLY_SETS[goal][g];
  const focus = new Set(plan.focus.map((f) => FOCUS_GROUP[f]));
  for (const g of GROUPS) out[g] = out[g] * tactics.volumeFactor * (focus.has(g) ? 1.3 : 1);
  return out;
}

/** Today's targets: the week's sets for each group, shared over the sessions in the rotation that train it. */
export function sessionTargets(plan: TrainingPlan, type: SessionType, tactics: Tactics = NO_TACTICS): SessionTargets {
  const scheme = schemeWithTactics(plan.goals, tactics);
  if (type === 'cardio') {
    const min = Math.max(plan.minutes, tactics.cardioSessionMin ?? 0);
    return { type, sets: {}, cardioMin: min, basis: `${min} minutes of cardio${tactics.cardioSessionMin ? ' (your event plan)' : ''}` };
  }
  const weekly = weeklySets(plan, tactics);
  const rotation = plan.rotation.length ? plan.rotation : [type];
  const sets: Partial<Record<Group, number>> = {};
  for (const g of GROUPS) {
    const here = TYPE_GROUPS[type][g] ?? 0;
    if (here <= 0) continue;
    const across = rotation.reduce((sum, t) => sum + (TYPE_GROUPS[t][g] ?? 0), 0);
    const perSession = across > 0 ? (weekly[g] * here) / across : (weekly[g] * here) / Math.max(1, plan.perWeek);
    // Past about 8 hard sets for one muscle group in a session, extra sets do little.
    sets[g] = Math.min(8, perSession);
  }
  // Lifts with a dated target add their extra sets to their group.
  for (const p of tactics.priority) {
    const muscle = exerciseMeta({ name: p.exercise, kind: 'weight' }).muscle;
    for (const [g, w] of Object.entries(MUSCLE_GROUP[muscle]) as [Group, number][]) if (sets[g] !== undefined) sets[g]! += p.extraSets * w;
  }
  // Fit the session length: about 45 s a set plus rest, a few minutes of warm-up, and the cardio finisher.
  const restMin = (scheme.compound.restSec + scheme.accessory.restSec) / 2 / 60;
  const perSet = 0.75 + restMin;
  const room = Math.max(10, plan.minutes - 3 - scheme.finisherMin);
  const total = Object.values(sets).reduce((a, b) => a + (b ?? 0), 0);
  const fit = total * perSet > room ? room / (total * perSet) : 1;
  for (const g of Object.keys(sets) as Group[]) sets[g] = Math.max(1, Math.round(sets[g]! * fit));
  return {
    type,
    sets,
    cardioMin: scheme.finisherMin,
    basis: `${SESSION_LABEL[type]}: your weekly sets for each muscle, shared across the ${rotation.length} sessions in your rotation${fit < 1 ? `, trimmed to fit ${plan.minutes} minutes` : ''}`,
  };
}

// ---------- counting the workout ----------

export interface Counted {
  done: Record<Group | 'cardio', number>;
  planned: Record<Group | 'cardio', number>;
}

const zero = (): Record<Group | 'cardio', number> => ({ chest: 0, back: 0, shoulders: 0, arms: 0, legs: 0, core: 0, cardio: 0 });

/** Hard (working) sets per group, ticked and still planned; cardio in minutes. */
export function countWorkout(w: ActiveWorkout): Counted {
  const done = zero();
  const planned = zero();
  for (const e of w.exercises) {
    const meta = exerciseMeta({ name: e.name, kind: e.kind });
    for (const x of e.sets) {
      if (x.tag === 'warmup') continue;
      const into = x.done ? done : planned;
      if (e.kind === 'cardio') {
        const sec = parseTime(x.time) ?? x.target?.seconds ?? 0;
        into.cardio += sec / 60;
        continue;
      }
      for (const [g, k] of Object.entries(MUSCLE_GROUP[meta.muscle]) as [Group, number][]) into[g] += k;
    }
  }
  return { done, planned };
}

/** Guess the session type from what is in the workout, when it did not come from the plan. */
export function inferType(w: ActiveWorkout, plan: TrainingPlan): SessionType {
  if (w.sessionType) return w.sessionType;
  if (w.planSlot !== undefined && plan.rotation.length) return plan.rotation[w.planSlot % plan.rotation.length];
  const { done, planned } = countWorkout(w);
  const have = GROUPS.map((g) => done[g] + planned[g]);
  const lifting = have.reduce((a, b) => a + b, 0);
  if (lifting === 0) return done.cardio + planned.cardio > 0 ? 'cardio' : nextSession(plan);
  let best: SessionType = nextSession(plan);
  let bestScore = -Infinity;
  const candidates: SessionType[] = [...new Set([...plan.rotation, 'full', 'upper', 'lower', 'push', 'pull', 'legs', 'arms', 'core'] as SessionType[])];
  for (const t of candidates) {
    if (t === 'cardio') continue;
    const tg = TYPE_GROUPS[t];
    let score = 0;
    GROUPS.forEach((g, k) => {
      const share = have[k] / lifting;
      score += (tg[g] ?? 0) > 0 ? share : -share * 1.5;
    });
    // Each main group of the type that is missing costs a little: "push" fits a chest+shoulders day better than "full".
    score -= GROUPS.filter((g, k) => (tg[g] ?? 0) >= 1 && have[k] === 0).length * 0.15;
    if (plan.rotation.includes(t)) score += 0.05;
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

// ---------- the meter ----------

export interface MeterRow {
  group: Group | 'cardio';
  target: number;
  done: number;
  planned: number;
}

export interface Meter {
  type: SessionType;
  rows: MeterRow[];
  /** Share of the targets covered, each group capped at its target: 0..1. */
  coverage: number;
  /** Everything done against everything targeted, uncapped: 1.3 = 30% over. */
  total: number;
  level: 0 | 1 | 2 | 3 | 4 | 5;
  label: string;
  detail: string;
}

export const METER_LABELS = ['Not started', 'Warming up', 'Building', 'Almost there', 'Target hit', 'Blown out of the water'] as const;

const unitsOf = (row: MeterRow, v: number) => (row.group === 'cardio' ? v / CARDIO_MIN_PER_UNIT : v);
const fmtRow = (row: MeterRow, v: number) => (row.group === 'cardio' ? `${Math.round(v)} min` : `${Math.round(v * 2) / 2} set${Math.round(v * 2) / 2 === 1 ? '' : 's'}`);

export function workoutMeter(w: ActiveWorkout, targets: SessionTargets): Meter {
  const { done, planned } = countWorkout(w);
  const rows: MeterRow[] = [
    ...(Object.entries(targets.sets) as [Group, number][]).map(([group, target]) => ({ group, target, done: done[group], planned: planned[group] })),
    ...(targets.cardioMin > 0 ? [{ group: 'cardio' as const, target: targets.cardioMin, done: done.cardio, planned: planned.cardio }] : []),
  ];
  const want = rows.reduce((a, r) => a + unitsOf(r, r.target), 0);
  const covered = rows.reduce((a, r) => a + unitsOf(r, Math.min(r.done, r.target)), 0);
  const doneAll = rows.reduce((a, r) => a + unitsOf(r, r.done), 0) + GROUPS.filter((g) => targets.sets[g] === undefined).reduce((a, g) => a + done[g], 0);
  const coverage = want > 0 ? covered / want : 0;
  const total = want > 0 ? doneAll / want : 0;
  const level: Meter['level'] = doneAll === 0 ? 0 : coverage < 0.35 ? 1 : coverage < 0.7 ? 2 : coverage < 0.9 ? 3 : total >= 1.3 ? 5 : 4;
  const short = rows.filter((r) => r.target - r.done >= (r.group === 'cardio' ? 2.5 : 0.75)).sort((a, b) => unitsOf(b, b.target - b.done) - unitsOf(a, a.target - a.done));
  let detail: string;
  if (level >= 4) detail = level === 5 ? `${Math.round((total - 1) * 100)}% over today's targets. Anything more is a bonus.` : "Every muscle group is at today's target: you've done enough.";
  else if (doneAll === 0) detail = `Today's targets: ${rows.map((r) => `${GROUP_LABEL[r.group]} ${fmtRow(r, r.target)}`).join(', ')}.`;
  else detail = `Still short: ${short.slice(0, 3).map((r) => `${GROUP_LABEL[r.group]} ${fmtRow(r, r.target - r.done)}`).join(', ')}.`;
  return { type: targets.type, rows, coverage, total, level, label: METER_LABELS[level], detail };
}

/** The meter level a finished or imported workout reached, from its logged sets. */
export function meterLevelForSets(sets: StrengthSet[], plan: TrainingPlan, tactics: Tactics, unit: WeightUnit): Meter['level'] {
  const exercises: LogExercise[] = [];
  for (const x of sets) {
    let e = exercises.at(-1);
    if (!e || e.name !== x.exercise) {
      e = { key: String(exercises.length), name: x.exercise, kind: guessKind(x.exercise), restSec: 0, sets: [] };
      exercises.push(e);
    }
    e.sets.push({
      weight: '',
      reps: x.reps > 0 ? String(x.reps) : '',
      time: x.seconds ? formatTime(x.seconds) : '',
      distance: '',
      done: true,
      ...(x.warmup ? { tag: 'warmup' as const } : {}),
    });
  }
  const w: ActiveWorkout = { id: 'meter', name: '', startedMs: 0, unit, exercises };
  return workoutMeter(w, sessionTargets(plan, inferType(w, plan), tactics)).level;
}

// ---------- fill the rest ----------

export interface FillAction {
  /** more = add sets to an exercise already in the workout; new = add an exercise; cardio = add a cardio block. */
  kind: 'more' | 'new' | 'cardio';
  /** For `more`: the exercise's index in the workout. */
  index?: number;
  name: string;
  exerciseKind: ExerciseKind;
  sets: number;
  reps?: number;
  seconds?: number;
  restSec: number;
  group: Group | 'cardio';
  reason: string;
}

export interface FillPlan {
  actions: FillAction[];
  minutes: number;
  message: string;
  /** Nothing to add: the targets are met (or will be, with the sets already planned). */
  enough: boolean;
}

export interface FillInput {
  workout: ActiveWorkout;
  targets: SessionTargets;
  plan: TrainingPlan;
  gym: Gym;
  library: ExerciseDef[];
  history: ActivityEvent[];
  tactics: Tactics;
  minutesLeft: number;
  seed: number;
}

const MAX_SETS_PER_EXERCISE = 5;

export function fillRest(input: FillInput): FillPlan {
  const { workout: w, targets } = input;
  const { done, planned } = countWorkout(w);
  const scheme = schemeWithTactics(input.plan.goals, input.tactics);
  const r = rand(input.seed);
  const familiar = familiarity(input.history);
  const used = new Set(w.exercises.map((e) => normalizeExercise(e.name)));
  const actions: FillAction[] = [];

  // Time the planned (unticked) sets will take comes off the time left.
  const plannedSets = GROUPS.reduce((a, g) => a + planned[g], 0);
  let budget = input.minutesLeft - plannedSets * (0.75 + scheme.accessory.restSec / 60) - planned.cardio;

  const deficits = (Object.entries(targets.sets) as [Group, number][])
    .map(([group, target]) => ({ group, short: target - done[group] - planned[group], target }))
    .filter((d) => d.short >= 0.75)
    .sort((a, b) => b.short - a.short);
  const cardioShort = targets.cardioMin - done.cardio - planned.cardio;

  if (deficits.length === 0 && cardioShort < 2.5) {
    const anyPlanned = plannedSets > 0 || planned.cardio > 0;
    return {
      actions: [],
      minutes: 0,
      enough: true,
      message: anyPlanned ? "The sets you still have planned cover today's targets. Finish those and you're done." : "You've done enough for today: every muscle group is at its target. Anything more is extra.",
    };
  }

  const lifting = input.library.filter((d) => d.kind !== 'cardio' && availableAt(exerciseMeta(d), input.gym));
  // When time is short, every short group gets its share rather than the first ones taking it all.
  const perSetMin = 0.75 + scheme.accessory.restSec / 60;
  const cardioWant = cardioShort >= 2.5 ? Math.min(cardioShort, Math.max(5, budget * 0.25)) : 0;
  const liftingRoom = Math.max(0, budget - cardioWant);
  const wanted = deficits.reduce((a, d) => a + Math.round(d.short), 0);
  const ratio = wanted > 0 ? Math.min(1, liftingRoom / (wanted * perSetMin + deficits.length)) : 1;
  // Lifting works within its share; whatever it leaves goes to cardio below.
  const reserve = budget - liftingRoom;
  budget = liftingRoom;
  for (const d of deficits) {
    let need = Math.max(1, Math.round(d.short * ratio));
    if (need <= 0 || budget < 3) continue;
    const reason = `${GROUP_LABEL[d.group]}: ${Math.round((done[d.group] + planned[d.group]) * 2) / 2} of today's ${d.target} sets`;
    // First, more sets on an exercise already in the workout for this group.
    w.exercises.forEach((e, index) => {
      if (need <= 0 || e.kind === 'cardio') return;
      const meta = exerciseMeta({ name: e.name, kind: e.kind });
      if ((MUSCLE_GROUP[meta.muscle][d.group] ?? 0) < 1) return;
      const working = e.sets.filter((x) => x.tag !== 'warmup').length;
      const add = Math.min(need, MAX_SETS_PER_EXERCISE - working);
      if (add <= 0) return;
      const rest = e.restSec || scheme.accessory.restSec;
      const fits = Math.min(add, Math.floor(budget / blockMinutes(1, rest)));
      if (fits <= 0) return;
      actions.push({ kind: 'more', index, name: e.name, exerciseKind: e.kind, sets: fits, restSec: rest, group: d.group, reason });
      budget -= blockMinutes(fits, rest) - 1;
      need -= fits;
    });
    // Then new exercises, starting with the group's muscle that has had the least work today.
    let guard = 0;
    while (need > 0 && budget >= 3 && guard++ < 3) {
      const hasCompound = w.exercises.some((e) => {
        const m = exerciseMeta({ name: e.name, kind: e.kind });
        return m.compound && (MUSCLE_GROUP[m.muscle][d.group] ?? 0) >= 1;
      }) || actions.some((a) => a.kind === 'new' && a.group === d.group);
      let def: ExerciseDef | undefined;
      for (const muscle of GROUP_MUSCLES[d.group]) {
        const candidates = lifting.filter((x) => exerciseMeta(x).muscle === muscle);
        def = pickExercise(candidates, used, familiar, hasCompound ? undefined : true, r);
        if (def) break;
      }
      if (!def) break;
      used.add(normalizeExercise(def.name));
      const meta = exerciseMeta(def);
      const sc = meta.compound && !hasCompound ? scheme.compound : scheme.accessory;
      let sets = Math.min(need, sc.sets, MAX_SETS_PER_EXERCISE);
      while (sets > 1 && blockMinutes(sets, sc.restSec) > budget) sets--;
      if (blockMinutes(sets, sc.restSec) > budget + 1) break;
      const reps = Math.round((sc.reps[0] + sc.reps[1]) / 2);
      actions.push({
        kind: 'new',
        name: def.name,
        exerciseKind: def.kind,
        sets,
        ...(def.kind === 'duration' ? { seconds: 45 } : { reps }),
        restSec: sc.restSec,
        group: d.group,
        reason,
      });
      budget -= blockMinutes(sets, sc.restSec);
      need -= sets;
    }
  }

  budget += reserve;
  if (cardioShort >= 2.5 && budget >= 5) {
    const def = cardioPick({ library: input.library, gym: input.gym, tactics: input.tactics }, used, familiar, r);
    const mins = Math.round(Math.min(cardioShort, budget) / 5) * 5 || 5;
    if (def) {
      actions.push({
        kind: 'cardio',
        name: def.name,
        exerciseKind: 'cardio',
        sets: 1,
        seconds: mins * 60,
        restSec: 0,
        group: 'cardio',
        reason: `Cardio: ${Math.round(done.cardio + planned.cardio)} of today's ${targets.cardioMin} minutes${input.tactics.finisherMin > 0 ? ' (your dated targets ask for it)' : ''}`,
      });
      budget -= mins;
    }
  }

  const minutes = Math.round(input.minutesLeft - Math.max(0, budget));
  const leftOver = deficits.some((d) => !actions.some((a) => a.group === d.group));
  const message =
    actions.length === 0
      ? 'Not enough time left to add anything useful. Finish what you have planned.'
      : leftOver
        ? `This fills what fits in about ${Math.round(input.minutesLeft)} minutes; some groups will stay a little short.`
        : `About ${minutes} more minutes to reach today's targets.`;
  return { actions, minutes, message, enough: false };
}
