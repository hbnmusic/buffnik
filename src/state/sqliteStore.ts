/** SQLite implementation of Store (on the phone). Rows are JSON documents keyed by id or date. */
import * as SQLite from 'expo-sqlite';

import type { BodyCompReading, DailyRecovery, Purchase } from '../engine';
import type { RawSession } from '../data/ingest';
import type { BodySource, SessionSource, Store } from './store';

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, source TEXT NOT NULL, start_ms INTEGER NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS recovery (date TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS body (date TEXT NOT NULL, source TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY (date, source));
CREATE TABLE IF NOT EXISTS purchases (id TEXT PRIMARY KEY, date TEXT NOT NULL, json TEXT NOT NULL);
`;

let opened: Promise<Store> | null = null;

/** The app and the background sync share one connection, so their writes queue instead of colliding. */
export function openSqliteStore(): Promise<Store> {
  opened ??= open().catch((e) => {
    opened = null;
    throw e;
  });
  return opened;
}

async function open(): Promise<Store> {
  const db = await SQLite.openDatabaseAsync('buffnik.db');
  await db.execAsync(SCHEMA);

  // One write at a time: SQLite cannot start a transaction inside another, and a failed one would undo its neighbours.
  let tail: Promise<unknown> = Promise.resolve();
  const queued = <T,>(job: () => Promise<T>): Promise<T> => {
    const run = tail.then(job, job);
    tail = run.catch(() => undefined);
    return run;
  };
  const transaction = (job: () => Promise<void>) => queued(() => db.withTransactionAsync(job));

  const docs = async <T,>(sql: string, ...params: (string | number)[]): Promise<T[]> =>
    (await db.getAllAsync<{ json: string }>(sql, ...params)).map((r) => JSON.parse(r.json) as T);

  return {
    async dumpAll() {
      const meta = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM meta');
      const sessions = await db.getAllAsync<{ source: string; json: string }>('SELECT source, json FROM sessions');
      const body = await db.getAllAsync<{ source: string; json: string }>('SELECT source, json FROM body');
      return {
        meta: Object.fromEntries(meta.map((m) => [m.key, m.value])),
        sessions: sessions.map((r) => ({ source: r.source as SessionSource, session: JSON.parse(r.json) as RawSession })),
        recovery: await docs<DailyRecovery>('SELECT json FROM recovery ORDER BY date'),
        body: body.map((r) => ({ source: r.source as BodySource, row: JSON.parse(r.json) as BodyCompReading })),
        purchases: await docs<Purchase>('SELECT json FROM purchases ORDER BY date, id'),
      };
    },
    async restoreAll(d) {
      await transaction(async () => {
        for (const t of ['meta', 'sessions', 'recovery', 'body', 'purchases']) await db.runAsync(`DELETE FROM ${t}`);
        for (const [k, v] of Object.entries(d.meta)) await db.runAsync('INSERT INTO meta (key, value) VALUES (?, ?)', k, v);
        for (const s of d.sessions) await db.runAsync('INSERT OR REPLACE INTO sessions (id, source, start_ms, json) VALUES (?, ?, ?, ?)', s.session.id, s.source, s.session.startMs, JSON.stringify(s.session));
        for (const r of d.recovery) await db.runAsync('INSERT OR REPLACE INTO recovery (date, json) VALUES (?, ?)', r.date, JSON.stringify(r));
        for (const b of d.body) await db.runAsync('INSERT OR REPLACE INTO body (date, source, json) VALUES (?, ?, ?)', b.row.date, b.source, JSON.stringify(b.row));
        for (const p of d.purchases) await db.runAsync('INSERT OR REPLACE INTO purchases (id, date, json) VALUES (?, ?, ?)', p.id, p.date, JSON.stringify(p));
      });
    },
    async getMeta(key) {
      const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', key);
      return row?.value ?? null;
    },
    async setMeta(key, value) {
      await queued(() => db.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', key, value));
    },

    async replaceHcSessions(sinceMs, sessions) {
      await transaction(async () => {
        await db.runAsync("DELETE FROM sessions WHERE source = 'hc' AND start_ms >= ?", sinceMs);
        for (const s of sessions) {
          await db.runAsync('INSERT OR REPLACE INTO sessions (id, source, start_ms, json) VALUES (?, ?, ?, ?)', s.id, 'hc', s.startMs, JSON.stringify(s));
        }
      });
    },
    async upsertSessions(source, sessions) {
      await transaction(async () => {
        for (const s of sessions) {
          await db.runAsync('INSERT OR REPLACE INTO sessions (id, source, start_ms, json) VALUES (?, ?, ?, ?)', s.id, source, s.startMs, JSON.stringify(s));
        }
      });
    },
    listSessions: () => docs<RawSession>('SELECT json FROM sessions ORDER BY start_ms'),
    async existingSessionIds(ids) {
      const found = new Set<string>();
      for (const id of ids) {
        if (await db.getFirstAsync('SELECT 1 FROM sessions WHERE id = ?', id)) found.add(id);
      }
      return found;
    },

    async upsertRecovery(rows) {
      await transaction(async () => {
        for (const r of rows) await db.runAsync('INSERT OR REPLACE INTO recovery (date, json) VALUES (?, ?)', r.date, JSON.stringify(r));
      });
    },
    listRecovery: () => docs<DailyRecovery>('SELECT json FROM recovery ORDER BY date'),

    async upsertBody(source, rows) {
      await transaction(async () => {
        for (const r of rows) await db.runAsync('INSERT OR REPLACE INTO body (date, source, json) VALUES (?, ?, ?)', r.date, source, JSON.stringify(r));
      });
    },
    // 'manual' sorts after 'hc', so it wins when both exist for a date.
    async listBody() {
      const rows = await db.getAllAsync<{ date: string; json: string }>('SELECT date, json FROM body ORDER BY date, source');
      const byDate = new Map<string, BodyCompReading>();
      for (const r of rows) byDate.set(r.date, JSON.parse(r.json) as BodyCompReading);
      return [...byDate.values()];
    },

    async addPurchase(p) {
      await queued(() => db.runAsync('INSERT OR REPLACE INTO purchases (id, date, json) VALUES (?, ?, ?)', p.id, p.date, JSON.stringify(p)));
    },
    listPurchases: () => docs<Purchase>('SELECT json FROM purchases ORDER BY date, id'),
  };
}
