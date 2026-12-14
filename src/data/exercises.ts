/**
 * The exercise list for the workout logger: a built-in list of common exercises, named the way Strong names them
 * ("Name (Equipment)") so they line up with imported Strong history, plus every exercise in your history and any
 * you add yourself. Pure TypeScript, unit tested.
 */
import { normalizeExercise } from '../engine/prs';

/**
 * How an exercise is logged.
 * weight: weight × reps. bodyweight: reps (optionally added weight). assisted: assistance weight × reps (less is
 * better). duration: time only (planks). cardio: time and optional distance.
 */
export type ExerciseKind = 'weight' | 'bodyweight' | 'assisted' | 'duration' | 'cardio';

export type MuscleGroup = 'Chest' | 'Back' | 'Legs' | 'Shoulders' | 'Arms' | 'Core' | 'Full body' | 'Cardio' | 'Other';

export interface ExerciseDef {
  name: string;
  kind: ExerciseKind;
  group: MuscleGroup;
  /** Added by you in Buffnik. */
  custom?: boolean;
}

const w = (group: MuscleGroup, ...names: string[]): ExerciseDef[] => names.map((name) => ({ name, kind: 'weight', group }));
const bw = (group: MuscleGroup, ...names: string[]): ExerciseDef[] => names.map((name) => ({ name, kind: 'bodyweight', group }));
const as = (group: MuscleGroup, ...names: string[]): ExerciseDef[] => names.map((name) => ({ name, kind: 'assisted', group }));
const du = (group: MuscleGroup, ...names: string[]): ExerciseDef[] => names.map((name) => ({ name, kind: 'duration', group }));
const ca = (...names: string[]): ExerciseDef[] => names.map((name) => ({ name, kind: 'cardio', group: 'Cardio' }));

export const BUILT_IN_EXERCISES: ExerciseDef[] = [
  ...w(
    'Chest',
    'Bench Press (Barbell)',
    'Bench Press (Dumbbell)',
    'Bench Press (Smith Machine)',
    'Incline Bench Press (Barbell)',
    'Incline Bench Press (Dumbbell)',
    'Decline Bench Press (Barbell)',
    'Chest Press (Machine)',
    'Incline Chest Press (Machine)',
    'Chest Fly (Dumbbell)',
    'Chest Fly (Machine)',
    'Cable Crossover',
    'Pec Deck (Machine)',
  ),
  ...bw('Chest', 'Push Up', 'Chest Dip'),
  ...as('Chest', 'Chest Dip (Assisted)'),
  ...w(
    'Back',
    'Deadlift (Barbell)',
    'Bent Over Row (Barbell)',
    'Bent Over Row (Dumbbell)',
    'Incline Row (Dumbbell)',
    'Seated Row (Cable)',
    'Seated Row (Machine)',
    'T Bar Row',
    'Lat Pulldown (Cable)',
    'Lat Pulldown (Machine)',
    'Straight Arm Pulldown (Cable)',
    'Pullover (Dumbbell)',
    'Back Extension (Weighted)',
  ),
  ...bw('Back', 'Pull Up', 'Chin Up', 'Inverted Row', 'Back Extension'),
  ...as('Back', 'Pull Up (Assisted)', 'Chin Up (Assisted)'),
  ...w(
    'Legs',
    'Squat (Barbell)',
    'Front Squat (Barbell)',
    'Squat (Smith Machine)',
    'Goblet Squat (Kettlebell)',
    'Hack Squat (Machine)',
    'Leg Press',
    'Lunge (Dumbbell)',
    'Walking Lunge (Dumbbell)',
    'Bulgarian Split Squat (Dumbbell)',
    'Romanian Deadlift (Barbell)',
    'Romanian Deadlift (Dumbbell)',
    'Hip Thrust (Barbell)',
    'Glute Kickback (Cable)',
    'Leg Extension (Machine)',
    'Seated Leg Curl (Machine)',
    'Lying Leg Curl (Machine)',
    'Hip Abductor (Machine)',
    'Hip Adductor (Machine)',
    'Standing Calf Raise (Machine)',
    'Seated Calf Raise (Machine)',
    'Step Up (Dumbbell)',
  ),
  ...bw('Legs', 'Squat (Bodyweight)', 'Lunge (Bodyweight)', 'Glute Bridge', 'Box Jump'),
  ...w(
    'Shoulders',
    'Overhead Press (Barbell)',
    'Overhead Press (Dumbbell)',
    'Shoulder Press (Machine)',
    'Arnold Press (Dumbbell)',
    'Lateral Raise (Dumbbell)',
    'Lateral Raise (Cable)',
    'Lateral Raise (Machine)',
    'Front Raise (Dumbbell)',
    'Reverse Fly (Dumbbell)',
    'Reverse Fly (Machine)',
    'Face Pull (Cable)',
    'Upright Row (Barbell)',
    'Shrug (Barbell)',
    'Shrug (Dumbbell)',
  ),
  ...w(
    'Arms',
    'Bicep Curl (Barbell)',
    'Bicep Curl (Dumbbell)',
    'Bicep Curl (Cable)',
    'EZ Bar Curl',
    'Hammer Curl (Dumbbell)',
    'Preacher Curl (Machine)',
    'Preacher Curl (Dumbbell)',
    'Concentration Curl (Dumbbell)',
    'Triceps Pushdown (Cable - Straight Bar)',
    'Triceps Pushdown (Cable - Rope)',
    'Triceps Extension (Dumbbell)',
    'Triceps Extension (Cable)',
    'Skullcrusher (Barbell)',
    'Close Grip Bench Press (Barbell)',
    'Triceps Dip (Machine)',
    'Wrist Curl (Dumbbell)',
  ),
  ...bw('Arms', 'Triceps Dip', 'Diamond Push Up'),
  ...bw('Core', 'Crunch', 'Bicycle Crunch', 'Hanging Leg Raise', 'Lying Leg Raise', 'Russian Twist', 'Sit Up', 'Ab Wheel', 'Mountain Climber'),
  ...w('Core', 'Cable Crunch', 'Crunch (Machine)', 'Torso Rotation (Machine)', 'Pallof Press (Cable)'),
  ...du('Core', 'Plank', 'Side Plank', 'Hollow Hold', 'Dead Hang', 'Wall Sit'),
  ...w('Full body', 'Kettlebell Swing', 'Clean and Press (Barbell)', 'Power Clean', 'Thruster (Barbell)', "Farmer's Walk (Dumbbell)", 'Sled Push'),
  ...bw('Full body', 'Burpee', 'Jumping Jack'),
  ...ca(
    'Running',
    'Running (Treadmill)',
    'Walking',
    'Walking (Treadmill)',
    'Cycling',
    'Cycling (Indoor)',
    'Stairmaster',
    'Rowing (Machine)',
    'Elliptical Trainer',
    'Swimming',
    'Jump Rope',
    'Hiking',
    'Ski Erg',
  ),
];

/** A best guess at how an exercise from history is logged, from its name. */
export function guessKind(name: string): ExerciseKind {
  const n = normalizeExercise(name);
  if (/\(assisted\)|assisted /.test(n)) return 'assisted';
  if (/\b(plank|hold|hang|wall sit|stretch)\b/.test(n)) return 'duration';
  if (/\b(run|running|walk|walking|cycling|bike|biking|stairmaster|stair|rowing|row machine|elliptical|swim|swimming|jump rope|hiking|erg|treadmill|spin)\b/.test(n) && !/\b(row|walk)\b.*\((barbell|dumbbell|cable|kettlebell)\)/.test(n)) {
    return 'cardio';
  }
  if (/\(bodyweight\)|\bpush up\b|\bpull up\b|\bchin up\b|\bdip\b|\bburpee\b|\bsit up\b|\bcrunch\b(?!.*\((cable|machine)\))|\bleg raise\b/.test(n)) return 'bodyweight';
  return 'weight';
}

function guessGroup(name: string): MuscleGroup {
  const n = normalizeExercise(name);
  if (/bench|chest|fly|pec|push up|dip/.test(n)) return 'Chest';
  if (/row|pull|lat |deadlift|chin|back ext/.test(n)) return 'Back';
  if (/squat|lunge|leg|calf|hip|glute|step up/.test(n)) return 'Legs';
  if (/shoulder|overhead|lateral|raise|face pull|shrug|arnold|reverse fly/.test(n)) return 'Shoulders';
  if (/curl|tricep|skull/.test(n)) return 'Arms';
  if (/crunch|plank|ab |twist|core/.test(n)) return 'Core';
  return 'Other';
}

/**
 * The full list: built-in, then your own, then anything from history that is in neither. Names that differ only in
 * case or spacing are the same exercise; the first spelling wins, except that history spelling is kept when the
 * built-in list has no entry for it.
 */
export function exerciseLibrary(custom: ExerciseDef[], historyNames: string[]): ExerciseDef[] {
  const out: ExerciseDef[] = [];
  const seen = new Set<string>();
  const add = (d: ExerciseDef) => {
    const key = normalizeExercise(d.name);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(d);
  };
  BUILT_IN_EXERCISES.forEach(add);
  custom.forEach((c) => add({ ...c, custom: true }));
  historyNames.forEach((name) => add({ name: name.trim(), kind: guessKind(name), group: guessGroup(name) }));
  return out;
}

export function findExercise(library: ExerciseDef[], name: string): ExerciseDef | undefined {
  const key = normalizeExercise(name);
  return library.find((d) => normalizeExercise(d.name) === key);
}

/** Search by words in any order: "row db" finds "Bent Over Row (Dumbbell)". */
export function searchExercises(library: ExerciseDef[], query: string): ExerciseDef[] {
  const words = normalizeExercise(query)
    .split(' ')
    .filter(Boolean)
    .map((x) => (x === 'db' ? 'dumbbell' : x === 'bb' ? 'barbell' : x === 'kb' ? 'kettlebell' : x));
  if (words.length === 0) return library;
  return library.filter((d) => {
    const n = normalizeExercise(d.name);
    return words.every((x) => n.includes(x));
  });
}

export function parseCustomExercises(raw: string | null): ExerciseDef[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return [];
    const kinds: ExerciseKind[] = ['weight', 'bodyweight', 'assisted', 'duration', 'cardio'];
    return list.flatMap((d) => {
      const x = d as Partial<ExerciseDef>;
      if (typeof x.name !== 'string' || !x.name.trim() || !kinds.includes(x.kind as ExerciseKind)) return [];
      return [{ name: x.name.trim().slice(0, 80), kind: x.kind as ExerciseKind, group: (x.group as MuscleGroup) ?? 'Other', custom: true }];
    });
  } catch {
    return [];
  }
}
