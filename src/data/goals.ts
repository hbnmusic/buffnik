/**
 * Goals with a date ("lose 10 lb by April 15", "bench 225 by June", "Five Boro Bike Tour on May 2"): how far along
 * you are, the pace still needed, and the training tactics that pace calls for. The tactics feed the session builder,
 * the workout meter and "fill the rest of my workout".
 */
import { LB_PER_KG } from '../engine/config';
import type { ActivityEvent, BodyCompReading } from '../engine/types';
import { exerciseSeries, muscleKg } from './exerciseStats';
import type { WeightUnit } from './strongCsv';

export type TargetKind = 'weight' | 'bodyFat' | 'muscle' | 'lift' | 'event';
export const TARGET_KINDS: TargetKind[] = ['weight', 'bodyFat', 'muscle', 'lift', 'event'];
export const TARGET_LABEL: Record<TargetKind, string> = { weight: 'Body weight', bodyFat: 'Body fat', muscle: 'Muscle mass', lift: 'A lift', event: 'An event' };

export type Sport = 'ride' | 'run' | 'swim' | 'other';
export const SPORT_LABEL: Record<Sport, string> = { ride: 'Ride', run: 'Run', swim: 'Swim', other: 'Other' };

export interface DatedTarget {
  id: string;
  kind: TargetKind;
  /** weight, muscle, lift: kg (a lift is its estimated 1-rep max); bodyFat: %; event: distance in km (0 = not set). */
  to: number;
  /** The value when the target was set, same unit as `to`. */
  from?: number;
  /** YYYY-MM-DD the target was set. */
  setOn: string;
  /** YYYY-MM-DD: the deadline, or the day of the event. */
  by: string;
  /** For a lift. */
  exercise?: string;
  /** For an event. */
  name?: string;
  sport?: Sport;
}

/** How hard the date pushes training: steady (plenty of time), focused, or aggressive (faster than usually advised). */
export type Pace = 'steady' | 'focused' | 'aggressive';
export type Phase = 'base' | 'build' | 'peak' | 'taper' | 'done';

export interface TargetStatus {
  target: DatedTarget;
  current?: number;
  weeksLeft: number;
  /** Change still needed, in the target's unit (negative = down). */
  remaining?: number;
  /** Change needed each week from now, in the target's unit. */
  perWeek?: number;
  pace: Pace;
  done: boolean;
  /** Where a straight line from the start to the target says you should be today. */
  expectedNow?: number;
  onTrack?: boolean;
  /** For an event. */
  phase?: Phase;
  title: string;
  summary: string;
  warning?: string;
  /** When the usual safe pace would reach the target, for targets set faster than that. */
  saferBy?: string;
}

const DAY_MS = 86_400_000;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
const r1 = (n: number) => Math.round(n * 10) / 10;

export function formatMass(kg: number, unit: WeightUnit): string {
  return unit === 'lb' ? `${r1(kg * LB_PER_KG)} lb` : `${r1(kg)} kg`;
}

function formatValue(t: DatedTarget, v: number, unit: WeightUnit): string {
  if (t.kind === 'bodyFat') return `${r1(v)}%`;
  if (t.kind === 'event') return unit === 'lb' ? `${r1(v / 1.609344)} mi` : `${r1(v)} km`;
  return formatMass(v, unit);
}

function shortDate(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

/** The latest value for the target, from scale readings or lift history. */
export function currentValue(t: DatedTarget, body: BodyCompReading[], workouts: ActivityEvent[]): number | undefined {
  const latest = [...body].sort((a, b) => a.date.localeCompare(b.date)).at(-1);
  switch (t.kind) {
    case 'weight':
      return latest?.weightKg;
    case 'bodyFat':
      return [...body].sort((a, b) => a.date.localeCompare(b.date)).filter((b) => b.bodyFatPct !== undefined).at(-1)?.bodyFatPct;
    case 'muscle': {
      const withMuscle = [...body].sort((a, b) => a.date.localeCompare(b.date)).filter((b) => muscleKg(b) !== undefined).at(-1);
      return withMuscle ? muscleKg(withMuscle)!.kg : undefined;
    }
    case 'lift': {
      if (!t.exercise) return undefined;
      // Best estimated 1-rep max of the last three sessions: one off day does not reset the target.
      const series = exerciseSeries(workouts, t.exercise, 'e1rm').slice(-3);
      return series.length ? Math.max(...series.map((p) => p.value)) : undefined;
    }
    case 'event':
      return undefined;
  }
}

/** Pace bands. Each is [steady below, aggressive above] in the unit that `rate` is measured in. */
function band(rate: number, steadyBelow: number, aggressiveAbove: number): Pace {
  if (rate <= steadyBelow) return 'steady';
  return rate > aggressiveAbove ? 'aggressive' : 'focused';
}

function phaseFor(weeksLeft: number): Phase {
  if (weeksLeft < 0) return 'done';
  if (weeksLeft < 2) return 'taper';
  if (weeksLeft < 4) return 'peak';
  if (weeksLeft <= 12) return 'build';
  return 'base';
}

export function targetTitle(t: DatedTarget, unit: WeightUnit): string {
  const by = shortDate(t.by);
  switch (t.kind) {
    case 'weight':
      return `Weight ${formatMass(t.to, unit)} by ${by}`;
    case 'bodyFat':
      return `Body fat ${r1(t.to)}% by ${by}`;
    case 'muscle':
      return `Muscle ${formatMass(t.to, unit)} by ${by}`;
    case 'lift':
      return `${t.exercise ?? 'Lift'} ${formatMass(t.to, unit)} (1-rep max) by ${by}`;
    case 'event':
      return `${t.name || 'Event'} on ${by}${t.to > 0 ? ` (${formatValue(t, t.to, unit)} ${SPORT_LABEL[t.sport ?? 'other'].toLowerCase()})` : ''}`;
  }
}

export function targetStatus(t: DatedTarget, body: BodyCompReading[], workouts: ActivityEvent[], today: string, unit: WeightUnit): TargetStatus {
  const weeksLeft = daysBetween(today, t.by) / 7;
  const title = targetTitle(t, unit);

  if (t.kind === 'event') {
    const phase = phaseFor(weeksLeft);
    const pace: Pace = phase === 'peak' ? 'aggressive' : phase === 'build' ? 'focused' : 'steady';
    const PHASE_TEXT: Record<Phase, string> = {
      base: 'Base phase: steady cardio, building the habit and an easy longer session each week.',
      build: 'Build phase: the weekly long session gets longer, plus one harder session a week.',
      peak: 'Peak phase: the longest sessions now, close to event length.',
      taper: 'Taper: cut back so you arrive fresh; keep a little intensity.',
      done: 'The event day has passed.',
    };
    return { target: t, weeksLeft, pace, phase, done: phase === 'done', title, summary: `${Math.max(0, Math.ceil(weeksLeft))} weeks to go. ${PHASE_TEXT[phase]}` };
  }

  const current = currentValue(t, body, workouts);
  if (current === undefined) {
    const need: Record<Exclude<TargetKind, 'event'>, string> = {
      weight: 'No weigh-ins yet: connect Renpho or log your weight.',
      bodyFat: 'No body-fat readings yet: connect Renpho or import its export.',
      muscle: 'No muscle-mass readings yet: connect Renpho or import its export.',
      lift: `No ${t.exercise ?? 'lift'} history yet: log it once to start tracking.`,
    };
    return { target: t, weeksLeft, pace: 'focused', done: false, title, summary: need[t.kind] };
  }

  const remaining = t.to - current;
  const down = remaining < 0;
  const reached = t.from !== undefined ? (t.to < t.from ? current <= t.to : current >= t.to) : Math.abs(remaining) < 0.05;
  if (reached) return { target: t, current, weeksLeft, remaining: 0, perWeek: 0, pace: 'steady', done: true, title, summary: `Reached: now ${formatValue(t, current, unit)}. Set a new target to keep the plan pushing.` };

  const weeks = Math.max(weeksLeft, 0.5);
  const perWeek = remaining / weeks;
  const rate = Math.abs(perWeek);
  let pace: Pace;
  let warning: string | undefined;
  let saferBy: string | undefined;
  const safer = (safeRatePerWeek: number) => addDays(today, Math.ceil((Math.abs(remaining) / safeRatePerWeek) * 7));

  switch (t.kind) {
    case 'weight': {
      const pct = (rate / current) * 100;
      if (down) {
        pace = band(pct, 0.5, 1);
        if (pace === 'aggressive') {
          saferBy = safer(current * 0.01);
          warning = `Needs ${formatMass(rate, unit)} a week (${r1(pct)}% of your weight). The usual advice is 0.5–1% a week; faster loss tends to cost muscle. At 1% a week you would reach it around ${shortDate(saferBy)}.`;
        }
      } else {
        pace = band(pct, 0.25, 0.5);
        if (pace === 'aggressive') {
          saferBy = safer(current * 0.005);
          warning = `Needs ${formatMass(rate, unit)} a week (${r1(pct)}% of your weight). Gaining faster than about 0.5% a week is mostly fat. At 0.5% a week you would reach it around ${shortDate(saferBy)}.`;
        }
      }
      break;
    }
    case 'bodyFat': {
      pace = down ? band(rate, 0.25, 0.5) : 'steady';
      if (pace === 'aggressive') {
        saferBy = safer(0.5);
        warning = `Needs ${r1(rate)} points of body fat a week. About 0.5 a week (2 a month) is a fast but sustainable fat-loss pace. At that pace you would reach it around ${shortDate(saferBy)}.`;
      }
      break;
    }
    case 'muscle': {
      const perMonth = rate * (30 / 7);
      pace = down ? 'steady' : band(perMonth, 0.25, 0.5);
      if (pace === 'aggressive') {
        saferBy = safer(0.5 / (30 / 7));
        warning = `Needs ${formatMass(perMonth, unit)} of muscle a month. After the first year or two of training, about ${formatMass(0.25, unit)}–${formatMass(0.5, unit)} a month is typical. At the top of that range you would reach it around ${shortDate(saferBy)}.`;
      }
      break;
    }
    case 'lift': {
      const pct = (rate / current) * 100;
      pace = down ? 'steady' : band(pct, 0.5, 1);
      if (pace === 'aggressive') {
        saferBy = safer(current * 0.01);
        warning = `Needs ${r1(pct)}% more each week. Past the beginner stage, a lift usually climbs about 0.5–1% a week. At 1% a week you would reach it around ${shortDate(saferBy)}.`;
      }
      break;
    }
  }

  let expectedNow: number | undefined;
  let onTrack: boolean | undefined;
  if (t.from !== undefined) {
    const total = daysBetween(t.setOn, t.by);
    const gone = Math.min(Math.max(daysBetween(t.setOn, today), 0), total);
    if (total > 0) {
      expectedNow = t.from + ((t.to - t.from) * gone) / total;
      // A little slack (15% of the whole change): day-to-day scale noise is not "behind".
      const slack = Math.abs(t.to - t.from) * 0.15;
      onTrack = t.to < t.from ? current <= expectedNow + slack : current >= expectedNow - slack;
    }
  }

  const PACE_TEXT: Record<Pace, string> = { steady: 'steady pace', focused: 'focused pace', aggressive: 'aggressive pace' };
  const verb = t.kind === 'bodyFat' ? `${r1(rate)} points` : t.kind === 'lift' ? `${formatMass(rate, unit)} on your 1-rep max` : formatMass(rate, unit);
  const summary = [
    `Now ${formatValue(t, current, unit)}; ${verb} a week ${down ? 'down' : 'up'} for ${Math.max(0, Math.ceil(weeksLeft))} weeks (${PACE_TEXT[pace!]}).`,
    onTrack === undefined ? '' : onTrack ? 'On track.' : `Behind the line: about ${formatValue(t, expectedNow!, unit)} expected by today.`,
  ]
    .filter(Boolean)
    .join(' ');
  return { target: t, current, weeksLeft, remaining, perWeek, pace: pace!, done: false, expectedNow, onTrack, title, summary, ...(warning ? { warning } : {}), ...(saferBy ? { saferBy } : {}) };
}

// ---------- tactics ----------

export interface Tactics {
  /** Minutes of cardio to end a lifting session with (at least). */
  finisherMin: number;
  /** Multiplies rest between sets: below 1 makes sessions denser. */
  restFactor: number;
  /** Multiplies weekly lifting sets. */
  volumeFactor: number;
  /** Extra sessions a week the targets ask for. */
  extraPerWeek: number;
  /** Lifts to put first, with extra sets. */
  priority: { exercise: string; extraSets: number }[];
  /** Cardio of this kind is picked first (for an event). */
  cardioPrefer?: Sport;
  /** Length of a cardio session (the weekly long one, for an event), in minutes. */
  cardioSessionMin?: number;
  /** Plain-language notes: why sessions look the way they do. */
  notes: string[];
}

export const NO_TACTICS: Tactics = { finisherMin: 0, restFactor: 1, volumeFactor: 1, extraPerWeek: 0, priority: [], notes: [] };

const SPEED_KMH: Record<Sport, number> = { ride: 18, run: 9, swim: 2.5, other: 8 };

/** Combine every live target into one set of tactics: the most demanding target wins on each setting. */
export function tacticsFor(statuses: TargetStatus[]): Tactics {
  const t: Tactics = { ...NO_TACTICS, priority: [], notes: [] };
  for (const s of statuses) {
    if (s.done) continue;
    const g = s.target;
    const losing = (g.kind === 'weight' || g.kind === 'bodyFat') && (s.remaining ?? 0) < 0;
    const gaining = (g.kind === 'weight' && (s.remaining ?? 0) > 0) || (g.kind === 'muscle' && (s.remaining ?? 0) > 0);
    if (losing) {
      const finisher = { steady: 10, focused: 15, aggressive: 20 }[s.pace];
      const rest = { steady: 1, focused: 0.85, aggressive: 0.75 }[s.pace];
      t.finisherMin = Math.max(t.finisherMin, finisher);
      t.restFactor = Math.min(t.restFactor, rest);
      if (s.pace === 'aggressive') t.extraPerWeek = Math.max(t.extraPerWeek, 1);
      t.notes.push(
        `${s.title}: ${finisher} minutes of cardio after lifting${rest < 1 ? ', shorter rests' : ''}${s.pace === 'aggressive' ? ', one more session a week' : ''}. Lifting keeps the muscle while you lose; the loss itself comes mostly from eating a little less. Aim for ${{ steady: '8,000', focused: '10,000', aggressive: '12,000' }[s.pace]} steps a day.`,
      );
    } else if (gaining) {
      const vol = { steady: 1, focused: 1.15, aggressive: 1.3 }[s.pace];
      t.volumeFactor = Math.max(t.volumeFactor, vol);
      t.notes.push(`${s.title}: ${vol > 1 ? `about ${Math.round((vol - 1) * 100)}% more weekly sets` : 'the usual weekly sets'}, rest long enough to keep the weights up. Gaining also needs eating a little more than you burn, with plenty of protein.`);
    } else if (g.kind === 'lift' && g.exercise && (s.remaining ?? 0) > 0) {
      const extra = { steady: 0, focused: 1, aggressive: 2 }[s.pace];
      t.priority.push({ exercise: g.exercise, extraSets: extra });
      t.notes.push(`${s.title}: ${g.exercise} goes first on days that train it${extra ? `, with ${extra} extra set${extra > 1 ? 's' : ''}` : ''}.`);
    } else if (g.kind === 'event' && s.phase) {
      const eventMin = g.to > 0 ? (g.to / SPEED_KMH[g.sport ?? 'other']) * 60 : 120;
      const share = { base: 0.4, build: 0.4 + 0.35 * Math.min(1, Math.max(0, (12 - s.weeksLeft) / 8)), peak: 0.8, taper: 0.4, done: 0 }[s.phase];
      const long = Math.round(Math.min(180, Math.max(30, eventMin * share)) / 5) * 5;
      t.cardioPrefer = g.sport ?? t.cardioPrefer;
      t.cardioSessionMin = Math.max(t.cardioSessionMin ?? 0, long);
      if (s.phase === 'taper') t.volumeFactor = Math.min(t.volumeFactor, 0.7);
      t.finisherMin = Math.max(t.finisherMin, s.phase === 'base' ? 0 : 10);
      t.notes.push(`${s.title}: ${s.summary} Cardio days run about ${long} minutes${g.sport && g.sport !== 'other' ? ` (${SPORT_LABEL[g.sport].toLowerCase()} first)` : ''}.`);
    }
    if (s.warning) t.notes.push(`⚠ ${s.warning}`);
  }
  return t;
}

/** Status of a plan's dated targets and the tactics they call for. */
export function planTactics(
  targets: DatedTarget[] | undefined,
  body: BodyCompReading[],
  workouts: ActivityEvent[],
  today: string,
  unit: WeightUnit,
): { statuses: TargetStatus[]; tactics: Tactics } {
  if (!targets?.length) return { statuses: [], tactics: NO_TACTICS };
  const statuses = targets.map((t) => targetStatus(t, body, workouts, today, unit));
  return { statuses, tactics: tacticsFor(statuses) };
}

export function parseTargets(raw: unknown): DatedTarget[] {
  if (!Array.isArray(raw)) return [];
  const date = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  return raw
    .filter((x): x is DatedTarget => !!x && typeof x === 'object' && TARGET_KINDS.includes((x as DatedTarget).kind) && typeof (x as DatedTarget).to === 'number' && date((x as DatedTarget).by) && date((x as DatedTarget).setOn) && typeof (x as DatedTarget).id === 'string')
    .map((x) => ({
      id: x.id,
      kind: x.kind,
      to: x.to,
      setOn: x.setOn,
      by: x.by,
      ...(typeof x.from === 'number' ? { from: x.from } : {}),
      ...(typeof x.exercise === 'string' ? { exercise: x.exercise } : {}),
      ...(typeof x.name === 'string' ? { name: x.name } : {}),
      ...(x.sport && x.sport in SPORT_LABEL ? { sport: x.sport } : {}),
    }));
}
