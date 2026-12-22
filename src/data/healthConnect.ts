/**
 * Health Connect adapter. Reads only; Buffnik never writes health data.
 */
import {
  aggregateGroupByPeriod,
  aggregateRecord,
  ExerciseType,
  getGrantedPermissions,
  getSdkStatus,
  initialize,
  openHealthConnectSettings,
  readRecords,
  requestPermission,
  SdkAvailabilityStatus,
  type Permission,
  type RecordResult,
  type RecordType,
} from 'react-native-health-connect';

import type { ActivityEvent, BodyCompReading, DailyRecovery } from '../engine/types';
import { buildActivityEvents, buildBodyComp, buildDailyRecovery, dateAtOffset, hrHistogram, type HrSample, type RawSession, type RawSleep } from './ingest';
import { invertConstants, originLabel, summarizeOrigins, type OriginCount } from './originSummary';

/** Record types Buffnik reads, in the order the diagnostics screen shows them. */
export const READ_TYPES = [
  'ExerciseSession',
  'Distance',
  'HeartRate',
  'RestingHeartRate',
  'HeartRateVariabilityRmssd',
  'SleepSession',
  'Steps',
  'Weight',
  'BodyFat',
  'LeanBodyMass',
  'BoneMass',
] as const satisfies readonly RecordType[];

export type ReadType = (typeof READ_TYPES)[number];

export const READ_PERMISSIONS: Permission[] = READ_TYPES.map((recordType) => ({ accessType: 'read', recordType }));

export type HcAvailability = 'available' | 'needs_update' | 'unavailable';

export async function availability(): Promise<HcAvailability> {
  const status = await getSdkStatus();
  if (status === SdkAvailabilityStatus.SDK_AVAILABLE) return 'available';
  if (status === SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) return 'needs_update';
  return 'unavailable';
}

export async function connect(): Promise<string[]> {
  const ok = await initialize();
  if (!ok) throw new Error('Health Connect could not be initialised.');
  // History lets Buffnik read past the default window, for Strong/PR baselines and weight averages.
  const granted = await requestPermission([...READ_PERMISSIONS, { accessType: 'read', recordType: 'ReadHealthDataHistory' }]);
  // Reading while the app is closed lets unlock alerts arrive on their own. Optional: the app works without it.
  try {
    await requestPermission([{ accessType: 'read', recordType: 'BackgroundAccessPermission' }]);
  } catch {
    // Not supported on this Health Connect version.
  }
  return granted.map((p) => p.recordType);
}

export async function grantedTypes(): Promise<string[]> {
  await initialize();
  const granted = await getGrantedPermissions();
  return granted.filter((p) => p.accessType === 'read').map((p) => p.recordType);
}

export { openHealthConnectSettings };

const exerciseName = invertConstants(ExerciseType as unknown as Record<string, number>);

const DAY_MS = 86_400_000;

/** The local date where a record was made, when the app that wrote it saved its time zone. */
function recordedDate(time: string, zone?: { totalSeconds?: number }): { date?: string } {
  return zone?.totalSeconds !== undefined ? { date: dateAtOffset(Date.parse(time), zone.totalSeconds / 60) } : {};
}

/** Read every page of a record type in a time range, up to maxPages x 1000 records. */
async function readAll<T extends RecordType>(
  recordType: T,
  startTime: string,
  endTime: string,
  maxPages: number,
): Promise<{ records: RecordResult<T>[]; truncated: boolean }> {
  const records: RecordResult<T>[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const res = await readRecords(recordType, {
      timeRangeFilter: { operator: 'between', startTime, endTime },
      pageSize: 1000,
      pageToken,
    });
    records.push(...res.records);
    pageToken = res.pageToken || undefined;
    if (!pageToken) return { records, truncated: false };
  }
  return { records, truncated: true };
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export interface TypeSummary {
  recordType: ReadType;
  granted: boolean;
  total: number;
  /** True when there were more records than the diagnostics read, so `total` is a floor. */
  truncated: boolean;
  origins: OriginCount[];
  /** Health Connect's own de-duplicated total for steps and distance. */
  dedupNote?: string;
  error?: string;
}

/** Health Connect merges overlapping records from several apps, so this is the number to trust. */
async function dedupNote(recordType: ReadType, startTime: string, endTime: string): Promise<string | undefined> {
  const timeRangeFilter = { operator: 'between', startTime, endTime } as const;
  if (recordType === 'Steps') {
    const r = await aggregateRecord({ recordType: 'Steps', timeRangeFilter });
    return `De-duplicated by Health Connect: ${Math.round(r.COUNT_TOTAL).toLocaleString()} steps (from ${r.dataOrigins.map(originLabel).join(', ') || 'no app'})`;
  }
  if (recordType === 'Distance') {
    const r = await aggregateRecord({ recordType: 'Distance', timeRangeFilter });
    return `De-duplicated by Health Connect: ${Math.round(r.DISTANCE.inKilometers).toLocaleString()} km (from ${r.dataOrigins.map(originLabel).join(', ') || 'no app'})`;
  }
  return undefined;
}

/** For each record type: which apps wrote records in the last `days` days. */
export async function diagnose(days = 30, now = new Date()): Promise<TypeSummary[]> {
  await initialize();
  const granted = new Set(await grantedTypes());
  const startTime = new Date(now.getTime() - days * DAY_MS).toISOString();
  const endTime = now.toISOString();

  const out: TypeSummary[] = [];
  for (const recordType of READ_TYPES) {
    if (!granted.has(recordType)) {
      out.push({ recordType, granted: false, total: 0, truncated: false, origins: [] });
      continue;
    }
    try {
      const { records, truncated } = await readAll(recordType, startTime, endTime, 10);
      const summary: TypeSummary = {
        recordType,
        granted: true,
        total: records.length,
        truncated,
        origins: summarizeOrigins(records, recordType === 'ExerciseSession' ? exerciseName : undefined),
      };
      try {
        summary.dedupNote = await dedupNote(recordType, startTime, endTime);
      } catch {
        // The aggregate is an extra; the raw counts above still stand.
      }
      out.push(summary);
    } catch (e) {
      out.push({ recordType, granted: true, total: 0, truncated: false, origins: [], error: errorText(e) });
    }
  }
  return out;
}

export interface HealthSnapshot {
  from: string;
  to: string;
  /** Raw sessions, for storing and for merging with other sources. */
  sessions: RawSession[];
  workouts: ActivityEvent[];
  /** Short walks: they feed steps and recovery but are not workouts. */
  walks: ActivityEvent[];
  recovery: DailyRecovery[];
  body: BodyCompReading[];
  /** Anything that failed to read, by record type. */
  errors: string[];
}

async function distanceKm(startTime: string, endTime: string): Promise<number | undefined> {
  try {
    const r = await aggregateRecord({ recordType: 'Distance', timeRangeFilter: { operator: 'between', startTime, endTime } });
    return r.DISTANCE.inKilometers > 0 ? r.DISTANCE.inKilometers : undefined;
  } catch {
    return undefined;
  }
}

/** Heart-rate samples recorded during a session, or undefined if none or unreadable. */
async function heartRateSamples(startTime: string, endTime: string): Promise<HrSample[] | undefined> {
  try {
    const { records } = await readAll('HeartRate', startTime, endTime, 3);
    const samples = records.flatMap((r) => (r.samples ?? []).map((x) => ({ timeMs: Date.parse(x.time), bpm: x.beatsPerMinute })));
    return samples.length > 0 ? samples : undefined;
  } catch {
    return undefined;
  }
}

/** Heart rate during a time window as minutes per bucket, or undefined if nothing recorded it (no ring worn, or not synced yet). */
export async function heartRateHistogramFor(startMs: number, endMs: number): Promise<Record<string, number> | undefined> {
  await initialize();
  const samples = await heartRateSamples(new Date(startMs).toISOString(), new Date(endMs).toISOString());
  return samples ? hrHistogram(samples, startMs, endMs) : undefined;
}

/** Read the last `days` days of Health Connect data and turn it into what the game counts. */
export async function readHealthSnapshot(days = 30, now = new Date()): Promise<HealthSnapshot> {
  await initialize();
  const startDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);
  const startTime = startDay.toISOString();
  const endTime = now.toISOString();
  const errors: string[] = [];
  const attempt = async <T,>(label: string, fn: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      return await fn();
    } catch (e) {
      errors.push(`${label}: ${errorText(e)}`);
      return fallback;
    }
  };

  const sessions = await attempt<RawSession[]>(
    'Workouts',
    async () => {
      const { records } = await readAll('ExerciseSession', startTime, endTime, 20);
      const raw: RawSession[] = records.map((r) => ({
        id: `hc:${r.metadata?.dataOrigin ?? 'unknown'}:${r.metadata?.id ?? r.startTime}`,
        origin: r.metadata?.dataOrigin ?? 'unknown',
        typeName: exerciseName(r.exerciseType),
        startMs: Date.parse(r.startTime),
        endMs: Date.parse(r.endTime),
        ...recordedDate(r.startTime, r.startZoneOffset),
      }));
      for (let i = 0; i < records.length; i += 10) {
        const batch = records.slice(i, i + 10);
        const dists = await Promise.all(batch.map((r) => distanceKm(r.startTime, r.endTime)));
        dists.forEach((d, j) => (raw[i + j].distanceKm = d));
        // Heart rate is only worth reading for sessions that could be workouts (not short walk fragments).
        const hrs = await Promise.all(batch.map((r, j) => (raw[i + j].typeName === 'WALKING' && raw[i + j].endMs - raw[i + j].startMs < 20 * 60_000 ? undefined : heartRateSamples(r.startTime, r.endTime))));
        hrs.forEach((samples, j) => {
          const h = samples ? hrHistogram(samples, raw[i + j].startMs, raw[i + j].endMs) : undefined;
          if (h) raw[i + j].hrHist = h;
        });
      }
      return raw;
    },
    [],
  );

  const sleep = await attempt<RawSleep[]>(
    'Sleep',
    async () => {
      const { records } = await readAll('SleepSession', startTime, endTime, 5);
      return records.map((r) => ({
        startMs: Date.parse(r.startTime),
        endMs: Date.parse(r.endTime),
        ...recordedDate(r.endTime, (r as { endZoneOffset?: { totalSeconds?: number } }).endZoneOffset),
        stages: r.stages?.map((s) => ({ startMs: Date.parse(s.startTime), endMs: Date.parse(s.endTime), stage: s.stage })),
      }));
    },
    [],
  );

  const hrv = await attempt(
    'HRV',
    async () => {
      const { records } = await readAll('HeartRateVariabilityRmssd', startTime, endTime, 20);
      return records.map((r) => ({ timeMs: Date.parse(r.time), rmssdMs: r.heartRateVariabilityMillis, ...recordedDate(r.time, r.zoneOffset) }));
    },
    [] as { timeMs: number; rmssdMs: number; date?: string }[],
  );

  const steps = await attempt(
    'Steps',
    async () => {
      const groups = await aggregateGroupByPeriod({
        recordType: 'Steps',
        timeRangeFilter: { operator: 'between', startTime, endTime },
        timeRangeSlicer: { period: 'DAYS', length: 1 },
      });
      return groups.map((g) => ({ date: g.startTime.slice(0, 10), count: Math.round(g.result.COUNT_TOTAL) }));
    },
    [] as { date: string; count: number }[],
  );

  const weights = await attempt(
    'Weight',
    async () => (await readAll('Weight', startTime, endTime, 5)).records.map((r) => ({ timeMs: Date.parse(r.time), kg: r.weight.inKilograms, ...recordedDate(r.time, r.zoneOffset) })),
    [] as { timeMs: number; kg: number; date?: string }[],
  );
  const bodyFat = await attempt(
    'Body fat',
    async () => (await readAll('BodyFat', startTime, endTime, 5)).records.map((r) => ({ timeMs: Date.parse(r.time), pct: r.percentage, ...recordedDate(r.time, r.zoneOffset) })),
    [] as { timeMs: number; pct: number; date?: string }[],
  );
  const leanMass = await attempt(
    'Lean mass',
    async () => (await readAll('LeanBodyMass', startTime, endTime, 5)).records.map((r) => ({ timeMs: Date.parse(r.time), kg: r.mass.inKilograms, ...recordedDate(r.time, r.zoneOffset) })),
    [] as { timeMs: number; kg: number; date?: string }[],
  );

  // Bone mass lets Buffnik show the muscle mass Renpho shows (fat-free mass minus bone). It is optional: a missing
  // permission or no data is not an error.
  let boneMass: { timeMs: number; kg: number; date?: string }[] = [];
  try {
    boneMass = (await readAll('BoneMass', startTime, endTime, 5)).records.map((r) => ({ timeMs: Date.parse(r.time), kg: r.mass.inKilograms, ...recordedDate(r.time, r.zoneOffset) }));
  } catch {
    boneMass = [];
  }

  const { workouts, walks } = buildActivityEvents(sessions);
  return {
    from: startTime,
    to: endTime,
    sessions,
    workouts,
    walks,
    recovery: buildDailyRecovery({ sleep, hrv, steps }),
    body: buildBodyComp({ weights, bodyFat, leanMass, boneMass }),
    errors,
  };
}
