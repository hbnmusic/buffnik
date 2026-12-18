/**
 * Copy-and-paste AI: Buffnik writes a prompt you paste into any AI app (Gemini, Claude, ChatGPT), and reads the
 * answer you paste back. Nothing goes over the network from Buffnik. Pure TypeScript, unit tested.
 */
import { normalizeExercise } from '../engine/prs';
import type { ActivityEvent, BodyCompReading } from '../engine/types';
import { findExercise, guessKind, type ExerciseDef, type ExerciseKind } from './exercises';
import { targetTitle } from './goals';
import type { WeightUnit } from './strongCsv';
import { FEELING_LABEL, repRange, type Feeling } from './coaching';
import {
  EQUIPMENT_LABEL,
  FOCUS_LABEL,
  GOAL_LABEL,
  goalShares,
  GOALS,
  SESSION_LABEL,
  SESSION_TYPES,
  type FocusArea,
  type GoalWeight,
  type Gym,
  type SessionType,
  type TrainingPlan,
} from './training';
import { formatTime, kgFrom, kgTo, parseNumber, parseTime, setToValues, type ActiveWorkout, type Routine, type RoutineExercise, type SetValues } from './workoutLog';

// ---------- what Buffnik tells the AI ----------

function goalsLine(goals: GoalWeight[]): string {
  const s = goalShares(goals);
  return GOALS.filter((g) => s[g] > 0)
    .map((g) => `${GOAL_LABEL[g]} ${Math.round(s[g] * 100)}%`)
    .join(', ');
}

function setsText(values: SetValues[], kind: ExerciseKind): string {
  return values
    .map((v) => {
      if (kind === 'duration') return v.seconds ? formatTime(v.seconds) : '?';
      if (kind === 'cardio') return [v.seconds ? formatTime(v.seconds) : null, v.distance ? `${v.distance} dist` : null].filter(Boolean).join(' ');
      if (kind === 'assisted') return `-${v.weight ?? 0}x${v.reps ?? 0}`;
      if (kind === 'bodyweight') return v.weight ? `+${v.weight}x${v.reps ?? 0}` : `bw x${v.reps ?? 0}`;
      return `${v.weight ?? 0}x${v.reps ?? 0}`;
    })
    .join(', ');
}

/** The last few workouts, newest first, one line each, for the AI to see what you have been doing. */
export function historySummary(workouts: ActivityEvent[], library: ExerciseDef[], unit: WeightUnit, max = 12): string {
  const recent = workouts.slice(0, max);
  if (recent.length === 0) return '(no workouts logged yet)';
  return recent
    .map((w) => {
      const byEx = new Map<string, { name: string; sets: SetValues[]; kind: ExerciseKind }>();
      for (const s of w.sets ?? []) {
        if (s.warmup) continue;
        const k = normalizeExercise(s.exercise);
        const e = byEx.get(k) ?? { name: s.exercise, sets: [], kind: findExercise(library, s.exercise)?.kind ?? guessKind(s.exercise) };
        e.sets.push(setToValues(s, unit));
        byEx.set(k, e);
      }
      const parts = [...byEx.values()].map((e) => `${e.name} ${setsText(e.sets, e.kind)}`);
      return `- ${w.date}: ${w.kind}, ${w.durationMin} min${parts.length ? `: ${parts.join('; ')}` : ''}`;
    })
    .join('\n');
}

function bodyLine(body: BodyCompReading[], unit: WeightUnit): string | null {
  const b = body[body.length - 1];
  if (!b) return null;
  const w = Math.round(kgTo(b.weightKg, unit) * 10) / 10;
  return `Latest weigh-in (${b.date}): ${w} ${unit}${b.bodyFatPct ? `, ${b.bodyFatPct}% body fat` : ''}`;
}

const NAMING =
  'Name exercises the way the Strong app does: "Exercise Name (Equipment)", for example "Bench Press (Dumbbell)", "Lat Pulldown (Cable)", "Squat (Barbell)", "Pull Up", "Plank", "Running (Treadmill)".';

export interface RoutinePromptInput {
  goals: GoalWeight[];
  focus: FocusArea[];
  type: SessionType;
  minutes: number;
  gym: Gym;
  unit: WeightUnit;
  workouts: ActivityEvent[];
  library: ExerciseDef[];
  body: BodyCompReading[];
  feeling?: Feeling;
}

export function routinePrompt(i: RoutinePromptInput): string {
  const body = bodyLine(i.body, i.unit);
  return [
    'You are an experienced strength and conditioning coach. Design ONE training session for me.',
    '',
    'About me:',
    `- Goals: ${goalsLine(i.goals)}`,
    `- Focus areas: ${i.focus.length ? i.focus.map((f) => FOCUS_LABEL[f]).join(', ') : 'none in particular'}`,
    `- Session: ${SESSION_LABEL[i.type]}, ${i.minutes} minutes including rest`,
    i.feeling ? `- How I feel today: ${FEELING_LABEL[i.feeling]}` : null,
    `- Equipment available (${i.gym.name}): ${i.gym.equipment.map((e) => EQUIPMENT_LABEL[e]).join(', ') || 'bodyweight only'}`,
    `- Weights in ${i.unit}`,
    body ? `- ${body}` : null,
    '',
    'My recent workouts, newest first:',
    historySummary(i.workouts, i.library, i.unit),
    '',
    'Rules:',
    '- Use only the equipment listed.',
    `- ${NAMING}`,
    '- Fit the time, counting rest. Put the hardest lifts first.',
    '',
    'Reply with ONLY these lines, no other text and no formatting:',
    'ROUTINE | <short name for the session>',
    `<exercise name> | <sets>x<reps> | <weight in ${i.unit}, or - to use my last weight> | rest <seconds>`,
    'For timed exercises write the time instead of reps, for example: Plank | 3x0:45 | - | rest 45',
    'For cardio: Running (Treadmill) | 1x20:00 | - | rest 0',
    'You may end with one line: NOTE | <one sentence of advice>',
  ]
    .filter((l) => l !== null)
    .join('\n');
}

export function targetsPrompt(w: ActiveWorkout, workouts: ActivityEvent[], goals: GoalWeight[], feeling: Feeling, library: ExerciseDef[]): string {
  const lines = w.exercises.map((e) => {
    const history = workouts.flatMap((ev) => {
      const sets = (ev.sets ?? []).filter((s) => !s.warmup && normalizeExercise(s.exercise) === normalizeExercise(e.name));
      return sets.length ? [`${ev.date}: ${setsText(sets.map((s) => setToValues(s, w.unit)), e.kind)}`] : [];
    });
    const working = e.sets.filter((x) => x.tag !== 'warmup').length;
    const [lo, hi] = repRange(e.name, e.kind, goals);
    return `- ${e.name} (${working} sets planned, usual range ${lo}-${hi} reps): ${history.slice(0, 3).join(' | ') || 'never done before'}`;
  });
  return [
    'You are an experienced strength coach. Give me targets for each exercise in today\'s workout.',
    '',
    `My goals: ${goalsLine(goals)}`,
    `How I feel today: ${FEELING_LABEL[feeling]}`,
    `Weights in ${w.unit}. For assisted exercises the weight is the help from the machine (less is harder).`,
    '',
    'Today\'s exercises with my last sessions (newest first):',
    ...lines,
    '',
    'Use progressive overload that fits my goals and how I feel. Reply with ONLY these lines, no other text and no formatting:',
    'TARGETS',
    `<exercise name exactly as written above> | <weight>x<reps>, <weight>x<reps>, ... (one per planned set) | <short reason>`,
    'Bodyweight: bw x12. Assisted: -60x8 (60 of help). Timed: 0:45. Cardio: 20:00.',
  ].join('\n');
}

export function planPrompt(plan: TrainingPlan, workouts: ActivityEvent[], library: ExerciseDef[], unit: WeightUnit, body: BodyCompReading[]): string {
  const b = bodyLine(body, unit);
  return [
    'You are an experienced strength and conditioning coach. Plan my training week.',
    '',
    'About me:',
    `- Goals: ${goalsLine(plan.goals)}`,
    `- Focus areas: ${plan.focus.length ? plan.focus.map((f) => FOCUS_LABEL[f]).join(', ') : 'none in particular'}`,
    ...(plan.targets ?? []).map((t) => `- Dated goal: ${targetTitle(t, unit)} (set on ${t.setOn})`),
    `- I can train about ${plan.perWeek} times a week, about ${plan.minutes} minutes each, on any days (I travel a lot).`,
    `- Gyms: ${plan.gyms.map((g) => `${g.name} (${g.equipment.map((e) => EQUIPMENT_LABEL[e]).join(', ')})`).join('; ')}`,
    '- I also swim and do cycling classes; those count as cardio.',
    b ? `- ${b}` : null,
    '',
    'My recent workouts, newest first:',
    historySummary(workouts, library, unit),
    '',
    'Give me a rotation of sessions to do in order (any days, the next one whenever I train), and a few tips.',
    'Reply with ONLY these lines, no other text and no formatting:',
    'PLAN | <sessions per week>',
    `<number> | <one of: ${SESSION_TYPES.join(', ')}> | <what the session is about>`,
    'TIP | <one short tip> (up to 5 lines)',
  ]
    .filter((l) => l !== null)
    .join('\n');
}

// ---------- reading the answer ----------

/** Lines of the answer without markdown decoration, split on "|". */
function rows(text: string): string[][] {
  return text
    .replace(/```[a-z]*\n?/gi, '\n')
    .split(/\r?\n/)
    .map((l) => l.replace(/\*\*|__|`/g, '').replace(/^\s*(?:[-*•>]\s+)/, '').trim())
    .filter((l) => l.length > 0)
    .map((l) => l.split('|').map((c) => c.trim()));
}

function exerciseFor(name: string, library: ExerciseDef[], created: ExerciseDef[]): ExerciseDef {
  const found = findExercise(library, name) ?? findExercise(created, name);
  if (found) return found;
  // Same words without the equipment in brackets, if exactly one exercise matches.
  const bare = normalizeExercise(name.replace(/\(.*?\)/g, ''));
  const loose = library.filter((d) => normalizeExercise(d.name.replace(/\(.*?\)/g, '')) === bare);
  if (loose.length === 1) return loose[0];
  const def: ExerciseDef = { name: name.trim(), kind: guessKind(name), group: 'Other', custom: true };
  created.push(def);
  return def;
}

function secondsFrom(text: string): number | undefined {
  const m = text.match(/(\d+)\s*(s|sec|secs|seconds|min|mins|minutes)?/i);
  if (!m) return undefined;
  const n = Number(m[1]);
  return /^m/i.test(m[2] ?? '') ? n * 60 : n;
}

export type AiAnswer =
  | { kind: 'routine'; routine: Routine; created: ExerciseDef[]; note?: string; skipped: string[] }
  | { kind: 'targets'; targets: Map<string, { sets: SetValues[]; note?: string }>; unknown: string[] }
  | { kind: 'plan'; perWeek?: number; rotation: SessionType[]; tips: string[] }
  | { kind: 'error'; message: string };

export function looksLikeAiAnswer(text: string): boolean {
  return rows(text).some((r) => /^(ROUTINE|TARGETS|PLAN)\b/i.test(r[0]));
}

function parseValue(item: string, unit: WeightUnit): SetValues | null {
  const s = item.trim().toLowerCase();
  if (!s) return null;
  if (/\d+:\d{2}/.test(s)) {
    const [time, dist] = s.split('/').map((x) => x.trim());
    const seconds = parseTime(time.match(/\d+(?::\d{2}){1,2}/)?.[0] ?? '');
    const d = dist ? parseNumber(dist) : undefined;
    return seconds ? { seconds, ...(d ? { distance: d } : {}) } : null;
  }
  const wr = s.match(/([+-]?\d+(?:[.,]\d+)?)?\s*(?:lbs?|kg)?\s*(?:bw)?\s*[x×*]\s*(\d+)/);
  if (wr) {
    const weight = wr[1] !== undefined ? Math.abs(parseFloat(wr[1].replace(',', '.'))) : undefined;
    return { ...(weight ? { weight } : {}), reps: Number(wr[2]) };
  }
  const reps = s.match(/^(\d+)(?:\s*reps?)?$/);
  if (reps) return { reps: Number(reps[1]) };
  void unit;
  return null;
}

/** Read what the AI answered. `workout` is needed to match target lines to today's exercises. */
export function parseAiAnswer(text: string, library: ExerciseDef[], unit: WeightUnit, workout?: ActiveWorkout | null): AiAnswer {
  const all = rows(text);
  const start = all.findIndex((r) => /^(ROUTINE|TARGETS|PLAN)\b/i.test(r[0]));
  if (start === -1) return { kind: 'error', message: 'This does not look like an answer to a Buffnik prompt. It should start with ROUTINE, TARGETS or PLAN.' };
  const head = all[start];
  const body = all.slice(start + 1);
  const keyword = head[0].toUpperCase().split(/\s/)[0];

  if (keyword === 'ROUTINE') {
    const created: ExerciseDef[] = [];
    const skipped: string[] = [];
    const exercises: RoutineExercise[] = [];
    let note: string | undefined;
    for (const r of body) {
      if (/^NOTE$/i.test(r[0])) {
        note = r.slice(1).join(' | ');
        continue;
      }
      if (r.length < 2) {
        skipped.push(r.join(' | '));
        continue;
      }
      const spec = r[1].match(/^(\d+)\s*[x×*]\s*(.+)$/i);
      if (!spec) {
        skipped.push(r.join(' | '));
        continue;
      }
      const def = exerciseFor(r[0], library, created);
      const sets = Math.max(1, Math.min(20, Number(spec[1])));
      const amount = spec[2].trim();
      const seconds = /\d+:\d{2}/.test(amount) ? parseTime(amount.match(/\d+(?::\d{2}){1,2}/)![0]) : undefined;
      const reps = seconds ? undefined : parseNumber(amount.match(/\d+/)?.[0] ?? '');
      const weight = r[2] && /\d/.test(r[2]) ? Math.abs(parseNumber(r[2].replace(/[^\d.,-]/g, '')) ?? 0) : undefined;
      const rest = r[3] ? secondsFrom(r[3]) : undefined;
      if (def.custom && seconds && def.kind !== 'cardio') def.kind = 'duration';
      const kind: ExerciseKind = def.kind;
      exercises.push({
        name: def.name,
        kind,
        restSec: rest ?? (kind === 'cardio' ? 0 : 90),
        sets,
        ...(reps ? { reps: Math.round(reps) } : {}),
        ...(seconds ? { seconds } : {}),
        ...(weight ? { weightKg: Math.round(kgFrom(weight, unit) * 1000) / 1000 } : {}),
      });
    }
    if (exercises.length === 0) return { kind: 'error', message: 'No exercise lines could be read. Each should look like: Bench Press (Barbell) | 3x8 | 135 | rest 120' };
    const name = head[1] || 'AI session';
    return { kind: 'routine', routine: { id: `ai-${Date.now().toString(36)}`, name, exercises }, created, ...(note ? { note } : {}), skipped };
  }

  if (keyword === 'TARGETS') {
    const targets = new Map<string, { sets: SetValues[]; note?: string }>();
    const unknown: string[] = [];
    const names = new Map((workout?.exercises ?? []).map((e) => [normalizeExercise(e.name), e.name]));
    for (const r of body) {
      if (r.length < 2) continue;
      let key = normalizeExercise(r[0]);
      if (!names.has(key)) {
        const bare = normalizeExercise(r[0].replace(/\(.*?\)/g, ''));
        const match = [...names.keys()].filter((k) => normalizeExercise(k.replace(/\(.*?\)/g, '')) === bare);
        if (match.length === 1) key = match[0];
      }
      if (workout && !names.has(key)) {
        unknown.push(r[0]);
        continue;
      }
      const sets = r[1].split(/,|;/).map((x) => parseValue(x, unit)).filter((x): x is SetValues => x !== null);
      if (sets.length) targets.set(key, { sets, ...(r[2] ? { note: r[2] } : {}) });
    }
    if (targets.size === 0) return { kind: 'error', message: 'No target lines could be read. Each should look like: Bench Press (Barbell) | 135x8, 135x8, 135x7 | reason' };
    return { kind: 'targets', targets, unknown };
  }

  // PLAN
  const perWeek = parseNumber(head[1] ?? '');
  const rotation: SessionType[] = [];
  const tips: string[] = [];
  for (const r of body) {
    if (/^TIP$/i.test(r[0])) {
      if (r[1]) tips.push(r.slice(1).join(' | '));
      continue;
    }
    const typeText = (r.length >= 2 && /^\d+\.?$/.test(r[0]) ? r[1] : r[0]).toLowerCase();
    const t = sessionTypeFrom(typeText);
    if (t) rotation.push(t);
  }
  if (rotation.length === 0) return { kind: 'error', message: 'No session lines could be read. Each should look like: 1 | upper | heavy presses and rows' };
  return { kind: 'plan', ...(perWeek && perWeek >= 1 && perWeek <= 14 ? { perWeek: Math.round(perWeek) } : {}), rotation, tips: tips.slice(0, 8) };
}

export function sessionTypeFrom(text: string): SessionType | null {
  const s = text.toLowerCase();
  if (/cardio|swim|run|cycl|bike|conditioning|zone 2|interval|hiit/.test(s)) return 'cardio';
  if (/full/.test(s)) return 'full';
  if (/upper/.test(s)) return 'upper';
  if (/lower/.test(s)) return 'lower';
  if (/push/.test(s)) return 'push';
  if (/pull/.test(s)) return 'pull';
  if (/leg/.test(s)) return 'legs';
  if (/arm/.test(s)) return 'arms';
  if (/core|abs/.test(s)) return 'core';
  return null;
}
