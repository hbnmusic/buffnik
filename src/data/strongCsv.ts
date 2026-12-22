/**
 * Parser for Strong's workout export (Settings → Export Strong Data → CSV).
 * Pure TypeScript so it is unit tested without a device.
 *
 * Expected columns (order may vary): Date, Workout Name, Duration,
 * Exercise Name, Set Order, Weight, Reps, Distance, Seconds, Notes,
 * Workout Notes, RPE. Newer exports put the unit in the header, for example
 * "Duration (sec)" and "Weight (kg)"; both spellings are accepted. The
 * delimiter (comma or semicolon) is detected from the header row.
 */
import { LB_PER_KG } from '../engine/config';
import type { StrengthSet } from '../engine/types';

export type WeightUnit = 'kg' | 'lb';

export interface StrongSession {
  /** Stable key: start timestamp + workout name. */
  key: string;
  /** Local date 'YYYY-MM-DD'. */
  date: string;
  /** Local start time as exported, e.g. '2026-10-30 18:05:00'. */
  startedAt: string;
  name: string;
  durationMin: number;
  sets: StrengthSet[];
  /** Minutes ahead of UTC where the workout happened, when the export says (newer exports have a Timezone column). */
  utcOffsetMin?: number;
  /** The export marked the zone "[device]": the phone's zone at export time, not where the workout happened. */
  zoneGuessed?: boolean;
}

export function detectDelimiter(headerLine: string): ',' | ';' {
  const commas = (headerLine.match(/,/g) ?? []).length;
  const semis = (headerLine.match(/;/g) ?? []).length;
  return semis > commas ? ';' : ',';
}

/** RFC 4180-style splitting with quoted fields and escaped quotes. */
export function parseCsv(text: string, delimiter: ',' | ';'): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const src = text.replace(/^﻿/, '');

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((f) => f.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field);
  if (row.some((f) => f.trim() !== '')) rows.push(row);
  return rows;
}

/** How a bare number in the Duration column is read. Newer exports say "Duration (sec)" in the header. */
export type DurationNumberUnit = 'min' | 'sec' | 'auto';

/**
 * Durations look like '1h 5m', '45m', '1h', '50s' or '1:05:00'. A bare number is read as minutes or
 * seconds as the header says; with no hint, numbers above 600 are seconds [inference: no one trains for
 * more than ten hours, and Strong has exported seconds].
 */
export function parseDurationMin(raw: string, numberUnit: DurationNumberUnit = 'auto'): number {
  const s = raw.trim().toLowerCase();
  if (s === '') return 0;
  const clock = s.match(/^(\d+):(\d{2}):(\d{2})$/);
  if (clock) return Math.round((+clock[1] * 60 + +clock[2] + +clock[3] / 60) * 10) / 10;
  let minutes = 0;
  const h = s.match(/(\d+(?:\.\d+)?)\s*h/);
  const m = s.match(/(\d+(?:\.\d+)?)\s*m(?!s)/);
  const sec = s.match(/(\d+(?:\.\d+)?)\s*s/);
  if (h) minutes += parseFloat(h[1]) * 60;
  if (m) minutes += parseFloat(m[1]);
  if (sec) minutes += parseFloat(sec[1]) / 60;
  if (!h && !m && !sec && /^\d+(\.\d+)?$/.test(s)) {
    const n = parseFloat(s);
    minutes = numberUnit === 'sec' || (numberUnit === 'auto' && n > 600) ? n / 60 : n;
  }
  return Math.round(minutes * 10) / 10;
}

function num(raw: string | undefined): number {
  if (raw === undefined) return 0;
  const n = parseFloat(raw.replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

export interface ParseResult {
  sessions: StrongSession[];
  skippedRows: number;
  /** The unit used to read weights: the file's own, when its header names one, otherwise the one passed in. */
  unit: WeightUnit;
  /** True when the header said kg or lb, so the caller's choice was not used. */
  unitFromFile: boolean;
  /** Sessions with no readable duration (no Duration column, or empty values). */
  withoutDuration: number;
}

export function parseStrongCsv(text: string, unit: WeightUnit): ParseResult {
  const firstLine = text.replace(/^﻿/, '').split(/\r?\n/, 1)[0] ?? '';
  const rows = parseCsv(text, detectDelimiter(firstLine));
  if (rows.length === 0) return { sessions: [], skippedRows: 0, unit, unitFromFile: false, withoutDuration: 0 };

  const header = rows[0].map((h) => h.trim().toLowerCase());
  // A column matches by its name, with or without a unit in brackets: "weight" and "weight (kg)".
  const col = (name: string) => header.findIndex((h) => h === name || h.startsWith(`${name} (`) || h.startsWith(`${name}(`));
  const first = (...names: string[]) => names.map(col).find((i) => i !== -1) ?? -1;
  const iDate = col('date');
  const iName = first('workout name', 'workout');
  // Newer exports: "Workout Duration (s)" for the workout and "Duration (s)" for a timed set. Older: "Duration"
  // for the workout and "Seconds" for a timed set.
  const iWorkoutDur = col('workout duration');
  const iDur = iWorkoutDur !== -1 ? iWorkoutDur : col('duration');
  const iSetSec = iWorkoutDur !== -1 ? col('duration') : col('seconds');
  const iEx = first('exercise name', 'exercise');
  const iOrder = first('set order', 'set');
  const iWeight = col('weight');
  const iReps = col('reps');
  const iDist = col('distance');
  const iTz = col('timezone');
  if (iDate === -1 || iEx === -1 || iReps === -1) {
    throw new Error('This does not look like a Strong export (missing Date, Exercise or Reps columns).');
  }
  const distKm = iDist === -1 ? 0 : kmFactor(header[iDist]);
  const durHeader = iDur === -1 ? '' : header[iDur];
  const durationUnit: DurationNumberUnit = /\(\s*sec|\(\s*s\s*\)/.test(durHeader) ? 'sec' : /\(\s*min/.test(durHeader) ? 'min' : 'auto';
  const weightHeader = iWeight === -1 ? '' : header[iWeight];
  const unitInFile: WeightUnit | null = /\(\s*kg/.test(weightHeader) ? 'kg' : /\(\s*lbs?\s*\)/.test(weightHeader) ? 'lb' : null;
  const effectiveUnit = unitInFile ?? unit;

  const toKg = effectiveUnit === 'lb' ? 1 / LB_PER_KG : 1;
  const byKey = new Map<string, StrongSession>();
  let skipped = 0;

  for (const r of rows.slice(1)) {
    const startedAt = (r[iDate] ?? '').trim();
    const date = startedAt.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      skipped++;
      continue;
    }
    const name = iName === -1 ? 'Workout' : (r[iName] ?? '').trim() || 'Workout';
    const key = `${startedAt}|${name}`;
    let session = byKey.get(key);
    if (!session) {
      const offset = iTz === -1 ? undefined : parseUtcOffset(r[iTz] ?? '');
      session = {
        key,
        date,
        startedAt,
        name,
        durationMin: iDur === -1 ? 0 : parseDurationMin(r[iDur] ?? '', durationUnit),
        sets: [],
        ...(offset !== undefined ? { utcOffsetMin: offset } : {}),
        ...(iTz !== -1 && /\[device\]/i.test(r[iTz] ?? '') ? { zoneGuessed: true } : {}),
      };
      byKey.set(key, session);
    }

    const exercise = (r[iEx] ?? '').trim();
    if (!exercise) continue;
    const reps = Math.round(num(r[iReps]));
    const seconds = iSetSec === -1 ? 0 : Math.round(num(r[iSetSec]));
    const distanceKm = iDist === -1 ? 0 : Math.round(num(r[iDist]) * distKm * 1000) / 1000;
    if (reps <= 0 && seconds <= 0) continue; // an empty row
    const order = iOrder === -1 ? '' : (r[iOrder] ?? '').trim().toUpperCase();
    const weight = num(iWeight === -1 ? '0' : r[iWeight]) * toKg;
    session.sets.push({
      exercise,
      // A negative weight is help from an assisted machine: a bodyweight set, with the help kept for charts.
      weightKg: weight > 0 ? Math.round(weight * 100) / 100 : 0,
      reps: Math.max(0, reps),
      warmup: order === 'W',
      ...(order === 'D' ? { tag: 'drop' as const } : order === 'F' ? { tag: 'failure' as const } : {}),
      ...(weight < 0 ? { assistKg: Math.round(-weight * 1000) / 1000 } : {}),
      ...(seconds > 0 ? { seconds } : {}),
      ...(distanceKm > 0 ? { distanceKm } : {}),
    });
  }

  const sessions = [...byKey.values()].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  return { sessions, skippedRows: skipped, unit: effectiveUnit, unitFromFile: unitInFile !== null, withoutDuration: sessions.filter((x) => x.durationMin <= 0).length };
}

/** Quick check that shared text or a file is a Strong export, before importing. */
export function looksLikeStrongCsv(text: string): boolean {
  const first = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? '';
  const cols = first.split(detectDelimiter(first)).map((c) => c.trim().replace(/^"|"$/g, '').toLowerCase().replace(/\s*\(.*\)$/, ''));
  return cols.includes('date') && cols.includes('reps') && (cols.includes('exercise name') || cols.includes('exercise'));
}

/** "Asia/Tokyo (+09:00) [device]" or "America/New_York (-05:00)" -> minutes ahead of UTC. */
export function parseUtcOffset(raw: string): number | undefined {
  const m = raw.match(/\(([+-])(\d{1,2}):(\d{2})\)/);
  if (!m) return undefined;
  return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
}

/** A distance column's unit (from its header) to kilometres. */
function kmFactor(header: string): number {
  if (/\(\s*ft|feet/.test(header)) return 0.0003048;
  if (/\(\s*mi/.test(header)) return 1.609344;
  if (/\(\s*km/.test(header)) return 1;
  if (/\(\s*m(eters?)?\s*\)/.test(header)) return 0.001;
  return 0.001; // older exports give metres
}
