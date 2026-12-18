/**
 * Training plan and coaching rules: goals with weightings, focus areas, gyms and their equipment, the weekly
 * rotation, an exercise's muscle and equipment, and the session generator. Pure TypeScript, unit tested.
 *
 * Everything here is a rule of thumb from common strength-training practice (rep ranges by goal, double
 * progression, full-body vs split by frequency), not a medical or personalised prescription. [inference]
 */
import { normalizeExercise } from '../engine/prs';
import type { ActivityEvent } from '../engine/types';
import type { ExerciseDef } from './exercises';
import { NO_TACTICS, parseTargets, type DatedTarget, type Sport, type Tactics } from './goals';
import type { Routine, RoutineExercise } from './workoutLog';

// ---------- goals ----------

export type GoalId = 'lose_weight' | 'build_strength' | 'build_muscle' | 'improve_cardio' | 'general_fitness';
export const GOALS: GoalId[] = ['lose_weight', 'build_strength', 'build_muscle', 'improve_cardio', 'general_fitness'];
export const GOAL_LABEL: Record<GoalId, string> = {
  lose_weight: 'Lose weight',
  build_strength: 'Build strength',
  build_muscle: 'Build muscle (size)',
  improve_cardio: 'Improve cardio',
  general_fitness: 'General fitness',
};

export type FocusArea = 'chest' | 'back' | 'shoulders' | 'arms' | 'core' | 'legs' | 'glutes';
export const FOCUS_AREAS: FocusArea[] = ['chest', 'back', 'shoulders', 'arms', 'core', 'legs', 'glutes'];
export const FOCUS_LABEL: Record<FocusArea, string> = { chest: 'Chest', back: 'Back', shoulders: 'Shoulders', arms: 'Arms', core: 'Core / six-pack', legs: 'Legs', glutes: 'Glutes' };

export interface GoalWeight {
  goal: GoalId;
  /** Any positive number; shares are worked out from the total. */
  weight: number;
}

export type SessionType = 'full' | 'upper' | 'lower' | 'push' | 'pull' | 'legs' | 'arms' | 'core' | 'cardio';
export const SESSION_TYPES: SessionType[] = ['full', 'upper', 'lower', 'push', 'pull', 'legs', 'arms', 'core', 'cardio'];
export const SESSION_LABEL: Record<SessionType, string> = {
  full: 'Full body',
  upper: 'Upper body',
  lower: 'Lower body',
  push: 'Push',
  pull: 'Pull',
  legs: 'Legs',
  arms: 'Arms',
  core: 'Core',
  cardio: 'Cardio',
};

// ---------- gyms ----------

export type Equipment =
  | 'barbell'
  | 'dumbbell'
  | 'kettlebell'
  | 'cable'
  | 'machine'
  | 'smith'
  | 'bench'
  | 'pullup_bar'
  | 'dip_station'
  | 'treadmill'
  | 'bike'
  | 'rower'
  | 'stairmaster'
  | 'elliptical'
  | 'pool'
  | 'outdoors';

export const EQUIPMENT: Equipment[] = ['barbell', 'dumbbell', 'kettlebell', 'cable', 'machine', 'smith', 'bench', 'pullup_bar', 'dip_station', 'treadmill', 'bike', 'rower', 'stairmaster', 'elliptical', 'pool', 'outdoors'];
export const EQUIPMENT_LABEL: Record<Equipment, string> = {
  barbell: 'Barbell & rack',
  dumbbell: 'Dumbbells',
  kettlebell: 'Kettlebells',
  cable: 'Cable station',
  machine: 'Weight machines',
  smith: 'Smith machine',
  bench: 'Bench',
  pullup_bar: 'Pull-up bar',
  dip_station: 'Dip station',
  treadmill: 'Treadmill',
  bike: 'Exercise bike',
  rower: 'Rowing machine',
  stairmaster: 'Stair climber',
  elliptical: 'Elliptical',
  pool: 'Pool',
  outdoors: 'Outdoors (run, walk, ride)',
};

export interface Gym {
  id: string;
  name: string;
  equipment: Equipment[];
}

export const PRESET_GYMS: Gym[] = [
  { id: 'equinox', name: 'Equinox', equipment: EQUIPMENT.filter((e) => e !== 'outdoors') },
  { id: 'home', name: 'Home', equipment: ['dumbbell', 'bench'] },
  { id: 'hotel', name: 'Hotel gym', equipment: ['dumbbell', 'bench', 'cable', 'treadmill', 'bike', 'elliptical'] },
  { id: 'outside', name: 'Outside', equipment: ['outdoors', 'pullup_bar'] },
];

// ---------- the plan ----------

export interface TrainingPlan {
  goals: GoalWeight[];
  focus: FocusArea[];
  /** Sessions a week (flexible: any days). */
  perWeek: number;
  /** Typical session length in minutes. */
  minutes: number;
  rotation: SessionType[];
  /** Where in the rotation you are: the next session is rotation[next % length]. */
  next: number;
  gyms: Gym[];
  gymId: string;
  /** Remind me when I am falling behind the weekly count. */
  remind: boolean;
  /** Advice pasted back from an AI, shown on the plan screen. */
  tips?: string[];
  /** Goals with a date; their pace sets the tactics (see goals.ts). */
  targets?: DatedTarget[];
}

export function defaultPlan(): TrainingPlan {
  const goals: GoalWeight[] = [{ goal: 'build_strength', weight: 1 }];
  return { goals, focus: [], perWeek: recommendedPerWeek(goals), minutes: 45, rotation: recommendedRotation(goals, recommendedPerWeek(goals)), next: 0, gyms: PRESET_GYMS, gymId: 'equinox', remind: true };
}

export function goalShares(goals: GoalWeight[]): Record<GoalId, number> {
  const total = goals.reduce((s, g) => s + Math.max(0, g.weight), 0);
  const out = Object.fromEntries(GOALS.map((g) => [g, 0])) as Record<GoalId, number>;
  if (total <= 0) return { ...out, general_fitness: 1 };
  for (const g of goals) out[g.goal] += Math.max(0, g.weight) / total;
  return out;
}

export function dominantGoal(goals: GoalWeight[]): GoalId {
  const s = goalShares(goals);
  return GOALS.reduce((best, g) => (s[g] > s[best] ? g : best), 'general_fitness' as GoalId);
}

/** Share of sessions that should be cardio: all of the cardio goal, half of the weight-loss goal. */
export function cardioShare(goals: GoalWeight[]): number {
  const s = goalShares(goals);
  return s.improve_cardio + s.lose_weight * 0.5;
}

const BASE_PER_WEEK: Record<GoalId, number> = { lose_weight: 4, build_strength: 3, build_muscle: 4, improve_cardio: 4, general_fitness: 3 };

export function recommendedPerWeek(goals: GoalWeight[]): number {
  const s = goalShares(goals);
  return Math.max(2, Math.min(6, Math.round(GOALS.reduce((sum, g) => sum + s[g] * BASE_PER_WEEK[g], 0))));
}

function liftingSplit(n: number, goal: GoalId): SessionType[] {
  if (n <= 0) return [];
  if (n === 1) return ['full'];
  if (n === 2) return ['full', 'full'];
  if (n === 3) return goal === 'build_muscle' ? ['push', 'pull', 'legs'] : goal === 'build_strength' ? ['full', 'full', 'full'] : ['upper', 'lower', 'full'];
  if (n === 4) return ['upper', 'lower', 'upper', 'lower'];
  if (n === 5) return ['push', 'pull', 'legs', 'upper', 'lower'];
  return (['push', 'pull', 'legs', 'push', 'pull', 'legs'] as SessionType[]).slice(0, n);
}

/** A rotation for this many sessions a week: lifting split plus cardio sessions spread between. */
export function recommendedRotation(goals: GoalWeight[], perWeek: number): SessionType[] {
  const n = Math.max(1, Math.min(7, Math.round(perWeek)));
  const share = cardioShare(goals);
  const liftingWanted = 1 - goalShares(goals).improve_cardio > 0.05;
  let cardio = Math.round(n * share);
  if (liftingWanted) cardio = Math.min(cardio, n - 1);
  const lifts = liftingSplit(n - cardio, dominantGoal(goals.filter((g) => g.goal !== 'improve_cardio').length ? goals.filter((g) => g.goal !== 'improve_cardio') : goals));
  const out: SessionType[] = [];
  let c = cardio;
  for (let i = 0; i < lifts.length; i++) {
    out.push(lifts[i]);
    if (c > 0 && (i % 2 === 0 || lifts.length - i - 1 < c)) {
      out.push('cardio');
      c--;
    }
  }
  while (c-- > 0) out.push('cardio');
  return out;
}

export function nextSession(plan: TrainingPlan): SessionType {
  return plan.rotation.length ? plan.rotation[((plan.next % plan.rotation.length) + plan.rotation.length) % plan.rotation.length] : 'full';
}

export function currentGym(plan: TrainingPlan): Gym {
  return plan.gyms.find((g) => g.id === plan.gymId) ?? plan.gyms[0] ?? PRESET_GYMS[0];
}

// ---------- rep schemes ----------

export interface Scheme {
  sets: number;
  reps: [number, number];
  restSec: number;
}

export interface GoalScheme {
  compound: Scheme;
  accessory: Scheme;
  /** Minutes of cardio to finish a lifting session, 0 for none. */
  finisherMin: number;
}

const SCHEMES: Record<GoalId, GoalScheme> = {
  build_strength: { compound: { sets: 4, reps: [3, 6], restSec: 180 }, accessory: { sets: 3, reps: [6, 10], restSec: 90 }, finisherMin: 0 },
  build_muscle: { compound: { sets: 3, reps: [6, 10], restSec: 120 }, accessory: { sets: 3, reps: [8, 12], restSec: 75 }, finisherMin: 0 },
  lose_weight: { compound: { sets: 3, reps: [8, 12], restSec: 75 }, accessory: { sets: 3, reps: [10, 15], restSec: 45 }, finisherMin: 10 },
  improve_cardio: { compound: { sets: 3, reps: [10, 15], restSec: 60 }, accessory: { sets: 2, reps: [12, 15], restSec: 45 }, finisherMin: 15 },
  general_fitness: { compound: { sets: 3, reps: [8, 12], restSec: 90 }, accessory: { sets: 3, reps: [10, 12], restSec: 60 }, finisherMin: 0 },
};

/** The rep scheme of the main lifting goal; a cardio finisher when cardio and weight loss are a quarter or more. */
export function schemeFor(goals: GoalWeight[]): GoalScheme {
  const lifting = goals.filter((g) => g.goal !== 'improve_cardio' && g.goal !== 'lose_weight');
  const main = lifting.length ? dominantGoal(lifting) : dominantGoal(goals);
  const base = SCHEMES[main];
  const share = cardioShare(goals);
  const finisherMin = share >= 0.25 ? Math.max(base.finisherMin, share >= 0.5 ? 15 : 10) : base.finisherMin;
  // Weight loss as a strong second goal shortens rest a little.
  const fast = goalShares(goals).lose_weight >= 0.3;
  const trim = (s: Scheme): Scheme => (fast ? { ...s, restSec: Math.max(45, Math.round((s.restSec * 0.75) / 15) * 15) } : s);
  return { compound: trim(base.compound), accessory: trim(base.accessory), finisherMin };
}

/** The goals' scheme adjusted for dated targets: finisher, rest, and sets. */
export function schemeWithTactics(goals: GoalWeight[], tactics: Tactics = NO_TACTICS): GoalScheme {
  const base = schemeFor(goals);
  const rest = (sec: number) => Math.max(30, Math.round((sec * tactics.restFactor) / 15) * 15);
  const sets = (n: number, bump: number) => Math.max(2, n + bump);
  const v = tactics.volumeFactor;
  return {
    compound: { ...base.compound, restSec: rest(base.compound.restSec), sets: sets(base.compound.sets, v >= 1.15 ? 1 : v < 0.9 ? -1 : 0) },
    accessory: { ...base.accessory, restSec: rest(base.accessory.restSec), sets: sets(base.accessory.sets, v >= 1.3 ? 1 : v < 0.9 ? -1 : 0) },
    finisherMin: Math.max(base.finisherMin, tactics.finisherMin),
  };
}

// ---------- exercise metadata ----------

export type Muscle = 'chest' | 'lats' | 'row' | 'shoulders' | 'rear_delts' | 'biceps' | 'triceps' | 'quads' | 'hinge' | 'hamstrings' | 'glutes' | 'calves' | 'core' | 'full' | 'cardio' | 'other';

export interface ExerciseMeta {
  muscle: Muscle;
  compound: boolean;
  needs: Equipment[];
}

export function exerciseMeta(def: Pick<ExerciseDef, 'name' | 'kind'>): ExerciseMeta {
  const n = normalizeExercise(def.name);
  const needs = new Set<Equipment>();
  const has = (re: RegExp) => re.test(n);

  let muscle: Muscle = 'other';
  if (def.kind === 'cardio') muscle = 'cardio';
  else if (has(/crunch|plank|leg raise|twist|ab wheel|sit up|hollow|pallof|mountain climber|torso rotation|dead bug|knee raise/)) muscle = 'core';
  else if (has(/leg curl/)) muscle = 'hamstrings';
  else if (has(/calf/)) muscle = 'calves';
  else if (has(/hip thrust|glute|abductor|kickback|bridge/)) muscle = 'glutes';
  else if (has(/romanian|deadlift|back extension|good morning/)) muscle = 'hinge';
  else if (has(/squat|leg press|lunge|step up|leg extension|adductor|box jump|wall sit/)) muscle = 'quads';
  else if (has(/close grip|tricep|skullcrusher|diamond push|triceps dip|\bdip \(machine\)/)) muscle = 'triceps';
  else if (has(/curl/)) muscle = 'biceps';
  else if (has(/reverse fly|face pull|rear delt/)) muscle = 'rear_delts';
  else if (has(/pulldown|pull up|chin up|pullover|straight arm|dead hang/)) muscle = 'lats';
  else if (has(/\brow\b|t bar|shrug|inverted row/) && !has(/upright row|rowing/)) muscle = 'row';
  else if (has(/overhead press|shoulder press|arnold|lateral raise|front raise|upright row/)) muscle = 'shoulders';
  else if (has(/bench|chest|fly|pec|push up|crossover|dip/)) muscle = 'chest';
  else if (has(/swing|clean|thruster|burpee|farmer|sled|jumping jack/)) muscle = 'full';

  const compound = muscle !== 'core' && muscle !== 'cardio' && has(/squat|deadlift|press|\brow\b|pull up|chin up|dip|lunge|thrust|clean|pulldown|step up|swing|thruster|push up/) && !has(/fly|raise|curl|extension|kickback|pushdown|crossover/);

  if (has(/\(barbell\)|ez bar|power clean|t bar/)) needs.add('barbell');
  if (has(/\(dumbbell\)/)) needs.add('dumbbell');
  if (has(/\(kettlebell\)|kettlebell/)) needs.add('kettlebell');
  if (has(/\(cable|cable crunch|cable crossover/)) needs.add('cable');
  if (has(/\(machine\)|leg press|hack squat|sled|\(assisted\)|pec deck|t bar/)) needs.add('machine');
  if (has(/smith/)) needs.add('smith');
  if (has(/bench press|incline|decline|skullcrusher|preacher curl \(dumbbell\)|pullover/) && !has(/machine|smith/)) needs.add('bench');
  if (def.kind !== 'assisted' && has(/pull up|chin up|hanging|dead hang/)) needs.add('pullup_bar');
  if (def.kind !== 'assisted' && has(/^chest dip$|^triceps dip$|^dip$/)) needs.add('dip_station');
  if (def.kind === 'cardio') {
    if (has(/treadmill/)) needs.add('treadmill');
    else if (has(/indoor|spin/)) needs.add('bike');
    else if (has(/stair/)) needs.add('stairmaster');
    else if (has(/rowing|ski erg/)) needs.add('rower');
    else if (has(/elliptical/)) needs.add('elliptical');
    else if (has(/swim/)) needs.add('pool');
    else if (has(/running|walking|cycling|hiking/)) needs.add('outdoors');
  }
  return { muscle, compound, needs: [...needs] };
}

export function availableAt(meta: ExerciseMeta, gym: Gym): boolean {
  return meta.needs.every((e) => gym.equipment.includes(e));
}

// ---------- the session generator ----------

interface Slot {
  muscle: Muscle;
  compound?: boolean;
}

const C = (muscle: Muscle): Slot => ({ muscle, compound: true });
const A = (muscle: Muscle): Slot => ({ muscle });

const TEMPLATES: Record<Exclude<SessionType, 'cardio'>, Slot[]> = {
  full: [C('quads'), C('chest'), C('row'), C('hinge'), C('shoulders'), A('lats'), A('core')],
  upper: [C('chest'), C('row'), C('shoulders'), C('lats'), A('biceps'), A('triceps'), A('rear_delts')],
  lower: [C('quads'), C('hinge'), C('quads'), A('hamstrings'), A('glutes'), A('calves'), A('core')],
  push: [C('chest'), C('shoulders'), A('chest'), A('shoulders'), A('triceps'), A('triceps')],
  pull: [C('lats'), C('row'), A('rear_delts'), A('biceps'), A('row'), A('biceps')],
  legs: [C('quads'), C('hinge'), C('quads'), A('hamstrings'), A('glutes'), A('calves')],
  arms: [A('biceps'), A('triceps'), A('biceps'), A('triceps'), A('shoulders'), A('core')],
  core: [A('core'), A('core'), A('core'), A('core'), A('core')],
};

const FOCUS_SLOTS: Record<FocusArea, { slots: Slot[]; on: SessionType[] }> = {
  chest: { slots: [A('chest')], on: ['full', 'upper', 'push'] },
  back: { slots: [A('row')], on: ['full', 'upper', 'pull'] },
  shoulders: { slots: [A('shoulders')], on: ['full', 'upper', 'push', 'arms'] },
  arms: { slots: [A('biceps'), A('triceps')], on: ['full', 'upper', 'push', 'pull'] },
  core: { slots: [A('core')], on: ['full', 'upper', 'lower', 'push', 'pull', 'legs', 'arms'] },
  legs: { slots: [A('quads')], on: ['full', 'lower', 'legs'] },
  glutes: { slots: [A('glutes')], on: ['full', 'lower', 'legs'] },
};

export interface GenerateInput {
  type: SessionType;
  gym: Gym;
  minutes: number;
  goals: GoalWeight[];
  focus: FocusArea[];
  library: ExerciseDef[];
  history: ActivityEvent[];
  /** Changes the picks; the same seed gives the same session. */
  seed: number;
  /** From dated targets: denser sessions, more sets, lifts to put first, cardio to prefer. */
  tactics?: Tactics;
}

/** Minutes a block of sets takes: about 45 seconds a set plus the rest, plus a minute to set up. */
export function blockMinutes(sets: number, restSec: number): number {
  return sets * (0.75 + restSec / 60) + 1;
}

function rand(seed: number): () => number {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return ((x >>> 0) % 10_000) / 10_000;
  };
}

/** How many times each exercise appears in your history (by workout). */
function familiarity(history: ActivityEvent[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const w of history) {
    const seen = new Set<string>();
    for (const s of w.sets ?? []) {
      const k = normalizeExercise(s.exercise);
      if (seen.has(k)) continue;
      seen.add(k);
      m.set(k, (m.get(k) ?? 0) + 1);
    }
  }
  return m;
}

export function pickExercise(candidates: ExerciseDef[], used: Set<string>, familiar: Map<string, number>, wantCompound: boolean | undefined, r: () => number): ExerciseDef | undefined {
  return pick(candidates, used, familiar, wantCompound, r);
}

export { familiarity, rand };

function pick(candidates: ExerciseDef[], used: Set<string>, familiar: Map<string, number>, wantCompound: boolean | undefined, r: () => number): ExerciseDef | undefined {
  let best: ExerciseDef | undefined;
  let bestScore = -Infinity;
  for (const d of candidates) {
    const key = normalizeExercise(d.name);
    if (used.has(key)) continue;
    const meta = exerciseMeta(d);
    let score = r() * 3;
    score += Math.min(4, familiar.get(key) ?? 0) * 0.8;
    if (wantCompound && meta.compound) score += 3;
    if (wantCompound === undefined && !meta.compound) score += 1;
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

const SPORT_RE: Record<Sport, RegExp> = { ride: /cycl|bike|spin/i, run: /run|treadmill|jog/i, swim: /swim/i, other: /./ };

export function cardioPick(input: Pick<GenerateInput, 'library' | 'gym' | 'tactics'>, used: Set<string>, familiar: Map<string, number>, r: () => number): ExerciseDef | undefined {
  const options = input.library.filter((d) => d.kind === 'cardio' && availableAt(exerciseMeta(d), input.gym));
  const prefer = input.tactics?.cardioPrefer;
  const preferred = prefer ? options.filter((d) => SPORT_RE[prefer].test(d.name)) : [];
  return pick(preferred.length ? preferred : options, used, familiar, undefined, r);
}

export interface GeneratedSession {
  routine: Routine;
  /** Estimated minutes. */
  minutes: number;
  /** Slots that had no exercise for this gym's equipment. */
  missing: Muscle[];
}

/** Build a session for the type, gym, time and goals. Fills the most important slots first until time runs out. */
export function generateSession(input: GenerateInput): GeneratedSession {
  const r = rand(input.seed);
  const familiar = familiarity(input.history);
  const used = new Set<string>();
  const scheme = schemeWithTactics(input.goals, input.tactics);
  const exercises: RoutineExercise[] = [];
  const missing: Muscle[] = [];
  let minutes = 0;
  const lifting = input.library.filter((d) => d.kind !== 'cardio' && availableAt(exerciseMeta(d), input.gym));

  const addCardio = (mins: number) => {
    const d = cardioPick(input, used, familiar, r);
    if (!d) return false;
    used.add(normalizeExercise(d.name));
    exercises.push({ name: d.name, kind: 'cardio', restSec: 0, sets: 1, seconds: Math.round(mins) * 60 });
    minutes += mins;
    return true;
  };

  if (input.type === 'cardio') {
    const core = input.focus.includes('core') ? Math.min(10, Math.round(input.minutes * 0.2)) : 0;
    if (!addCardio(input.minutes - core)) missing.push('cardio');
    if (core > 0) {
      const d = pick(lifting.filter((x) => exerciseMeta(x).muscle === 'core'), used, familiar, undefined, r);
      if (d) {
        exercises.push({ name: d.name, kind: d.kind, restSec: 45, sets: 3, ...(d.kind === 'duration' ? { seconds: 45 } : { reps: 15 }) });
        minutes += blockMinutes(3, 45);
      }
    }
  } else {
    const base = TEMPLATES[input.type];
    const compounds = base.filter((s) => s.compound);
    const extras = input.focus.flatMap((f) => (FOCUS_SLOTS[f].on.includes(input.type) ? FOCUS_SLOTS[f].slots : []));
    const accessories = base.filter((s) => !s.compound);
    // Lifts with a dated target go first, in the slot for their muscle, with extra sets.
    const priority = (input.tactics?.priority ?? [])
      .map((p) => ({ ...p, def: input.library.find((d) => normalizeExercise(d.name) === normalizeExercise(p.exercise)) }))
      .filter((p): p is typeof p & { def: ExerciseDef } => !!p.def && availableAt(exerciseMeta(p.def), input.gym));
    const ordered = [...compounds, ...extras, ...accessories];
    const first = new Set<number>();
    for (const p of priority) {
      const k = ordered.findIndex((sl, j) => !first.has(j) && sl.muscle === exerciseMeta(p.def).muscle);
      if (k !== -1) first.add(k);
    }
    const slots = [...[...first].map((k) => ordered[k]), ...ordered.filter((_, k) => !first.has(k))];
    // Time for the session minus the cardio finisher and a few minutes of warm-up sets on the first lift.
    const budget = Math.max(15, input.minutes - scheme.finisherMin - 3);
    for (const slot of slots) {
      const s = slot.compound ? scheme.compound : scheme.accessory;
      const cost = blockMinutes(s.sets, s.restSec);
      if (exercises.length >= 3 && minutes + cost > budget) continue;
      const pr = priority.find((p) => exerciseMeta(p.def).muscle === slot.muscle && !used.has(normalizeExercise(p.def.name)));
      const candidates = lifting.filter((d) => exerciseMeta(d).muscle === slot.muscle);
      const d = pr ? pr.def : pick(candidates, used, familiar, slot.compound, r);
      if (!d) {
        missing.push(slot.muscle);
        continue;
      }
      const meta = exerciseMeta(d);
      let sc = slot.compound && meta.compound ? scheme.compound : scheme.accessory;
      if (pr) sc = { ...scheme.compound, sets: scheme.compound.sets + pr.extraSets };
      // The first three exercises always go in; if time is short, with fewer sets (at least two).
      while (sc.sets > 2 && minutes + blockMinutes(sc.sets, sc.restSec) > budget) sc = { ...sc, sets: sc.sets - 1 };
      used.add(normalizeExercise(d.name));
      const timed = d.kind === 'duration';
      exercises.push({
        name: d.name,
        kind: d.kind,
        restSec: sc.restSec,
        sets: sc.sets,
        ...(timed ? { seconds: 45 } : { reps: sc.reps[0] === sc.reps[1] ? sc.reps[0] : Math.round((sc.reps[0] + sc.reps[1]) / 2) }),
        ...(exercises.length === 0 && meta.needs.includes('barbell') ? { warmupSets: 2 } : {}),
      });
      minutes += blockMinutes(sc.sets, sc.restSec);
    }
    if (scheme.finisherMin > 0) addCardio(scheme.finisherMin);
    minutes += 3;
  }

  return {
    routine: { id: `gen-${input.seed.toString(36)}`, name: `${SESSION_LABEL[input.type]} · ${input.gym.name}`, exercises },
    minutes: Math.round(minutes),
    missing: [...new Set(missing)],
  };
}

// ---------- written advice ----------

/** Plain advice for the plan screen, from the goals, focus and frequency. */
export function planAdvice(plan: TrainingPlan): string[] {
  const s = goalShares(plan.goals);
  const scheme = schemeFor(plan.goals);
  const rec = recommendedPerWeek(plan.goals);
  const out: string[] = [];
  out.push(`Sessions: ${rec} a week suits these goals${plan.perWeek !== rec ? ` (you chose ${plan.perWeek})` : ''}. Leave at least a day before training the same muscles hard again.`);
  out.push(`Main lifts: ${scheme.compound.sets} sets of ${scheme.compound.reps[0]}–${scheme.compound.reps[1]} reps, about ${Math.round(scheme.compound.restSec / 15) * 15} s rest. Other exercises: ${scheme.accessory.sets} × ${scheme.accessory.reps[0]}–${scheme.accessory.reps[1]}.`);
  out.push(`Progress: add reps each session until every set reaches ${scheme.accessory.reps[1]} (${scheme.compound.reps[1]} on main lifts), then add weight and start again at the bottom of the range.`);
  if (s.build_strength > 0.2) out.push('Strength: keep the big lifts (squat, bench, deadlift, rows, presses) first in the session, when you are fresh.');
  if (s.build_muscle > 0.2) out.push('Size: about 10–20 hard sets a week for each muscle you want bigger, spread over two or more sessions.');
  if (s.lose_weight > 0.2) out.push('Weight loss: lifting keeps muscle while you lose fat; the loss itself comes mostly from eating a little less than you burn. Daily steps add up.');
  if (s.improve_cardio > 0.2) out.push('Cardio: most sessions at an easy, conversational pace, one a week harder (intervals). Your swims count.');
  if (plan.focus.includes('core')) out.push('Core: a visible six-pack depends mostly on body fat; core work makes the muscles stronger and thicker underneath.');
  if (plan.focus.length) out.push(`Focus (${plan.focus.map((f) => FOCUS_LABEL[f]).join(', ')}): generated sessions add extra exercises for these on the days that train them.`);
  if (scheme.finisherMin > 0) out.push(`Lifting days end with about ${scheme.finisherMin} minutes of cardio.`);
  return out;
}

// ---------- saving ----------

export function parsePlan(raw: string | null): TrainingPlan | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<TrainingPlan>;
    const goals = Array.isArray(p.goals) ? p.goals.filter((g) => GOALS.includes(g?.goal) && typeof g.weight === 'number' && g.weight > 0) : [];
    if (goals.length === 0) return null;
    const gyms = Array.isArray(p.gyms) && p.gyms.length
      ? p.gyms.filter((g) => typeof g?.id === 'string' && typeof g.name === 'string' && Array.isArray(g.equipment)).map((g) => ({ ...g, equipment: g.equipment.filter((e) => EQUIPMENT.includes(e)) }))
      : PRESET_GYMS;
    const rotation = Array.isArray(p.rotation) ? p.rotation.filter((t) => SESSION_TYPES.includes(t)) : [];
    const perWeek = typeof p.perWeek === 'number' && p.perWeek >= 1 && p.perWeek <= 14 ? Math.round(p.perWeek) : recommendedPerWeek(goals);
    return {
      goals,
      focus: Array.isArray(p.focus) ? p.focus.filter((f) => FOCUS_AREAS.includes(f)) : [],
      perWeek,
      minutes: typeof p.minutes === 'number' && p.minutes >= 10 && p.minutes <= 240 ? p.minutes : 45,
      rotation: rotation.length ? rotation : recommendedRotation(goals, perWeek),
      next: typeof p.next === 'number' && Number.isFinite(p.next) ? Math.max(0, Math.floor(p.next)) : 0,
      gyms: gyms.length ? gyms : PRESET_GYMS,
      gymId: typeof p.gymId === 'string' ? p.gymId : gyms[0]?.id ?? 'equinox',
      remind: p.remind !== false,
      ...(Array.isArray(p.tips) ? { tips: p.tips.filter((t) => typeof t === 'string').slice(0, 20) } : {}),
      ...(Array.isArray(p.targets) ? { targets: parseTargets(p.targets) } : {}),
    };
  } catch {
    return null;
  }
}
