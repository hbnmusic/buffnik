/**
 * App logic over a Store: sync, imports, manual entries, shopping, and building the game state.
 * Pure apart from the Store, so it is tested with the in-memory store.
 */
import {
  CONFIG,
  LB_PER_KG,
  addDays,
  applySets,
  daysBetween,
  checkRedeem,
  normalizeExercise,
  redeem,
  replay,
  type ActivityEvent,
  type ActivityKind,
  type BodyCompReading,
  type DailyRecovery,
  type GameInputs,
  type GameState,
  type LootDrop,
  type PrBook,
  type Purchase,
  type ShopItem,
} from '../engine';
import { planTactics } from '../data/goals';
import { inferType, meterLevelForSets, sessionTargets, workoutMeter } from '../data/sessionMeter';
import { defaultPlan } from '../data/training';
import { applyDurationOverrides, buildActivityEvents, deviceLocalDate, homeLocalDate, strongToRaw, withStepDays, type DurationOverrides, type RawSession } from '../data/ingest';
import { looksLikeStrongCsv, parseStrongCsv, type WeightUnit } from '../data/strongCsv';
import { looksLikeStrongShare, parseStrongShare } from '../data/strongShare';
import type { PackManifest } from '../data/packs';
import { parseCustomExercises, type ExerciseDef } from '../data/exercises';
import { finishWorkout, parseActiveWorkout, parseRoutines, type ActiveWorkout, type Routine } from '../data/workoutLog';
import { nextSession, parsePlan, SESSION_LABEL, type TrainingPlan } from '../data/training';
import { addCharacter, loadBook, MAX_CHARACTERS, repairLooks, saveBook, updateCharacter, type CharacterBook } from './characters';
import { fetchWishlist, type FetchLike } from '../data/steam';
import { loadCatalog, loadSteamCache, saveSteamCache, steamItems, type SteamCache } from './catalog';
import { addPack, packLookId, buildCatalog, loadPacks, itemCoinPrice, lookEvents, lookItemId, resolveLooks } from './looks';
import { loadSettings, type Settings } from './settings';
import type { Look } from '../engine';
import type { ScheduleContext } from './notifications';
import type { Store } from './store';

export const todayLocal = () => deviceLocalDate(Date.now());

export interface Loaded {
  startDate: string;
  today: string;
  state: GameState;
  /** Workouts that count, newest first. */
  workouts: ActivityEvent[];
  /** Steps so far today, if known. */
  stepsToday?: number;
  /** Walks that do not count as workouts. */
  walks: ActivityEvent[];
  latestWeightLb?: number;
  lastSync: string | null;
  /** Unit of the last Strong import, used by one-tap imports from the share sheet. */
  strongUnit: WeightUnit;
  settings: Settings;
  /** Days since a backup file was made, or null if never. */
  daysSinceBackup: number | null;
  /** Every look in the game (drawn starters and art packs), the ids owned, and the imported packs. */
  lookCatalog: Look[];
  ownedLookIds: string[];
  packs: PackManifest[];
  characters: CharacterBook;
  /** Everything buyable with money-backed or utility items: the editable catalog plus the cached Steam wishlist. */
  shopItems: ShopItem[];
  /** The editable treats (without Steam games). */
  catalog: ShopItem[];
  steam: SteamCache | null;
  /** Body readings (scale and hand-entered), oldest first. */
  body: BodyCompReading[];
  routines: Routine[];
  customExercises: ExerciseDef[];
  /** Sticky notes per exercise name: shown every time that exercise is in a workout. */
  stickyNotes: Record<string, string>;
  /** The training plan, or null until you set one up. */
  plan: TrainingPlan | null;
}

/** The game starts on the day the app first runs; everything earlier is baseline only. */
export async function ensureStartDate(store: Store, today: string): Promise<string> {
  const existing = await store.getMeta('startDate');
  if (existing) return existing;
  await store.setMeta('startDate', today);
  return today;
}

async function loadDurationOverrides(store: Store): Promise<DurationOverrides> {
  const raw = await store.getMeta('durationOverrides');
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: DurationOverrides = {};
    for (const [id, v] of Object.entries(parsed)) if (typeof v === 'number' && v > 0 && v <= 1440) out[id] = v;
    return out;
  } catch {
    return {};
  }
}

/** Set a workout's real length by hand (minutes), or pass null to go back to what the source recorded. */
export async function setWorkoutDuration(store: Store, workoutId: string, minutes: number | null): Promise<void> {
  if (minutes !== null && !(minutes > 0 && minutes <= 1440)) throw new Error('Enter how long it lasted, in minutes.');
  const overrides = await loadDurationOverrides(store);
  if (minutes === null) delete overrides[workoutId];
  else overrides[workoutId] = Math.round(minutes);
  await store.setMeta('durationOverrides', JSON.stringify(overrides));
}

/**
 * Once, on the update to build 23: workouts logged in Buffnik so far get the date they have now, for good. Others
 * without a recorded zone are dated at home (see homeLocalDate).
 */
async function fixSessionDates(store: Store): Promise<void> {
  if (await store.getMeta('sessionDatesFixed')) return;
  const undated = (await store.listSessions()).filter((s) => !s.date && (s.id.startsWith('log:') || s.id.startsWith('manual:')));
  if (undated.length) await store.upsertSessions('manual', undated.map((s) => ({ ...s, date: deviceLocalDate(s.startMs) })));
  await store.setMeta('sessionDatesFixed', '1');
}

export async function loadGame(store: Store, today = todayLocal()): Promise<Loaded> {
  const startDate = await ensureStartDate(store, today);
  await fixSessionDates(store);
  const [sessions, recovery, body, purchases, lastSync, strongUnit, settings, lastBackup, packs, book, catalog, steam, routinesRaw, customRaw, planRaw, stickyRaw] = await Promise.all([
    store.listSessions(),
    store.listRecovery(),
    store.listBody(),
    store.listPurchases(),
    store.getMeta('lastSync'),
    store.getMeta('strongUnit'),
    loadSettings(store),
    store.getMeta('lastBackup'),
    loadPacks(store),
    loadBook(store),
    loadCatalog(store),
    loadSteamCache(store),
    store.getMeta('routines'),
    store.getMeta('customExercises'),
    store.getMeta('trainingPlan'),
    store.getMeta('stickyNotes'),
  ]);
  const built = buildActivityEvents(sessions, homeLocalDate, settings.maxHr);
  const workouts = withStepDays(applyDurationOverrides(built.workouts, await loadDurationOverrides(store)), recovery, startDate);
  const walks = built.walks;
  const inputs: GameInputs = { startDate, today, activities: workouts, recovery, body, purchases };
  const latest = body[body.length - 1];
  const state = replay(inputs);
  const lookCatalog = buildCatalog(packs);
  const stored = await store.getMeta('lookPicks');
  let fixed: Record<string, string> = {};
  try {
    fixed = stored ? (JSON.parse(stored) as Record<string, string>) : {};
  } catch {
    fixed = {};
  }
  const { owned, picks } = resolveLooks(lookCatalog, lookEvents(state.looks, purchases), fixed);
  if (Object.keys(picks).length !== Object.keys(fixed).length) await store.setMeta('lookPicks', JSON.stringify(picks));
  return {
    startDate,
    today,
    state,
    workouts: [...workouts].reverse(),
    stepsToday: recovery.find((r) => r.date === today)?.steps,
    walks: [...walks].reverse(),
    latestWeightLb: latest ? Math.round(latest.weightKg * LB_PER_KG * 10) / 10 : undefined,
    lastSync,
    strongUnit: strongUnit === 'kg' ? 'kg' : 'lb',
    settings,
    daysSinceBackup: lastBackup ? Math.floor((Date.now() - Date.parse(lastBackup)) / 86_400_000) : null,
    lookCatalog,
    ownedLookIds: owned,
    packs,
    characters: repairLooks(book, owned),
    catalog,
    steam,
    shopItems: [...catalog, ...steamItems(steam?.games ?? [])],
    body: [...body].sort((a, b) => a.date.localeCompare(b.date)),
    routines: parseRoutines(routinesRaw),
    customExercises: parseCustomExercises(customRaw),
    plan: parsePlan(planRaw),
    stickyNotes: parseStickyNotes(stickyRaw),
  };
}

export async function savePlan(store: Store, plan: TrainingPlan | null): Promise<void> {
  await store.setMeta('trainingPlan', plan ? JSON.stringify(plan) : '');
}

// ---------- workout logger ----------

export async function saveRoutines(store: Store, routines: Routine[]): Promise<void> {
  await store.setMeta('routines', JSON.stringify(routines));
}

export function parseStickyNotes(raw: string | null): Record<string, string> {
  try {
    const v = raw ? (JSON.parse(raw) as unknown) : {};
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1].trim() !== ''));
  } catch {
    return {};
  }
}

export async function saveStickyNote(store: Store, exercise: string, note: string): Promise<void> {
  const all = parseStickyNotes(await store.getMeta('stickyNotes'));
  if (note.trim()) all[exercise] = note.trim();
  else delete all[exercise];
  await store.setMeta('stickyNotes', JSON.stringify(all));
}

export async function saveCustomExercises(store: Store, list: ExerciseDef[]): Promise<void> {
  await store.setMeta('customExercises', JSON.stringify(list.map(({ custom: _c, ...d }) => d)));
}

export async function loadActiveWorkout(store: Store): Promise<ActiveWorkout | null> {
  return parseActiveWorkout(await store.getMeta('activeWorkout'));
}

/** Keep the workout in progress, so closing the app or a restart never loses it. null clears it. */
export async function saveActiveWorkout(store: Store, w: ActiveWorkout | null): Promise<void> {
  await store.setMeta('activeWorkout', w ? JSON.stringify(w) : '');
}

export interface FinishSummary {
  minutes: number;
  sets: number;
  /** Long enough to count toward the week, XP and stats. */
  counted: boolean;
  xp: number;
  coins: number;
  levelBefore: number;
  levelAfter: number;
  prs: { exercise: string; previousKg: number; nextKg: number }[];
  loot: string[];
}

/** Save a finished workout into the game and report what it earned. */
export async function finishLoggedWorkout(store: Store, w: ActiveWorkout, endMs = Date.now(), today = todayLocal()): Promise<FinishSummary> {
  const done = finishWorkout(w, endMs);
  if (!done.ok) throw new Error(done.reason);
  const before = await loadGame(store, today);

  // Personal records against everything logged before this workout (estimated 1-rep max).
  let book: PrBook = {};
  for (const past of [...before.workouts].reverse()) if (past.sets?.length) book = applySets(book, past.sets, true).book;
  const prs = applySets(book, done.result.sets).prs.map((p) => ({ exercise: done.result.sets.find((x) => normalizeExercise(x.exercise) === p.exercise)?.exercise ?? p.exercise, previousKg: p.previous ?? 0, nextKg: p.next }));

  // The meter level is saved with the workout: changing the plan later does not change past rewards.
  const plan = before.plan ?? defaultPlan();
  const { tactics } = planTactics(plan.targets, before.body, before.workouts, today, before.strongUnit);
  const meterLevel = workoutMeter(w, sessionTargets(plan, inferType(w, plan), tactics)).level;
  await store.upsertSessions('manual', [{ ...done.result.session, date: deviceLocalDate(w.startedMs), meterLevel }]);
  await saveActiveWorkout(store, null);
  // A workout started from the plan's "next up" moves the plan on to the following session.
  if (w.planSlot !== undefined && before.plan) await savePlan(store, { ...before.plan, next: w.planSlot + 1 });
  const after = await loadGame(store, today);
  const event = after.workouts.find((x) => x.id === done.result.session.id);
  return {
    minutes: done.result.minutes,
    sets: done.result.sets.length,
    counted: !!event && event.durationMin >= CONFIG.minCreditedMinutes,
    xp: Math.round(after.state.totalXp - before.state.totalXp),
    coins: Math.round(after.state.coins - before.state.coins),
    levelBefore: before.state.level.level,
    levelAfter: after.state.level.level,
    prs,
    loot: after.state.drops.filter((d) => d.eventId === done.result.session.id).map((d) => describeDropShort(d.drop)),
  };
}

function describeDropShort(drop: LootDrop): string {
  const r = drop.reward;
  const what = r.type === 'coins' ? `${r.amount} coins` : r.type === 'freeze' ? 'a streak freeze' : r.type === 'voucher' ? `a $${r.usd} voucher` : `a ${r.rarity} look`;
  return `${drop.rarity} drop: ${what}`;
}

/** Inputs for the notification planner. */
export function scheduleContext(loaded: Loaded, now = new Date()): ScheduleContext {
  const { state, today } = loaded;
  return {
    now,
    today,
    credited: state.thisWeek.credited,
    required: state.thisWeek.required,
    trainedToday: loaded.workouts.some((w) => w.date === today),
    level: state.level.level,
    coins: state.coins,
    daysSinceBackup: loaded.daysSinceBackup,
    ...(loaded.plan && loaded.plan.remind
      ? {
          plan: {
            perWeek: loaded.plan.perWeek,
            nextUp: SESSION_LABEL[nextSession(loaded.plan)],
            daysSinceLast: loaded.workouts.length ? daysBetween(loaded.workouts[0].date, today) : null,
          },
        }
      : {}),
  };
}

export interface HealthData {
  /** Start of the window that was read, as epoch ms. */
  fromMs: number;
  /** null when the read failed: stored sessions are then left alone rather than wiped. */
  sessions: RawSession[] | null;
  recovery: DailyRecovery[];
  body: BodyCompReading[];
}

export async function applyHealthData(store: Store, data: HealthData, now = Date.now()): Promise<void> {
  if (data.sessions) {
    const known = new Map((await store.listSessions()).map((s) => [s.id, s]));
    const dated = data.sessions.map((s) => {
      const old = known.get(s.id);
      return { ...s, date: s.date ?? old?.date ?? (old ? homeLocalDate(s.startMs) : deviceLocalDate(s.startMs)) };
    });
    await store.replaceHcSessions(data.fromMs, dated);
  }
  // Health Connect cuts days by the phone's current zone, so after a flight it would re-cut past days. A day's steps
  // are kept as first counted once the day is two days old.
  const locked = addDays(deviceLocalDate(now), -2);
  const oldSteps = new Map((await store.listRecovery()).map((r) => [r.date, r.steps]));
  await store.upsertRecovery(data.recovery.map((r) => (r.date < locked && oldSteps.get(r.date) !== undefined ? { ...r, steps: oldSteps.get(r.date) } : r)));
  await store.upsertBody('hc', data.body);
  await store.setMeta('lastSync', new Date(now).toISOString());
}

export interface StrongImportSummary {
  /** Workouts in the file. */
  inFile: number;
  /** Workouts not imported before. */
  added: number;
  /** Workouts already imported earlier (re-importing is harmless). */
  alreadyImported: number;
  /** Imported workouts that Health Connect also recorded and that now count once. */
  matchedHealthConnect: number;
  /** Workouts dated before the game started: they set PR baselines but earn no XP. */
  beforeStart: number;
  skippedRows: number;
  /** The unit weights were read in, and whether the file's own header said so. */
  weightUnit: WeightUnit;
  unitFromFile: boolean;
  /** Workouts whose Strong timer was under the credit minimum but that count because of their sets. */
  countedBySets: number;
  /** Workouts still under the credit minimum: they are listed but earn nothing until their length is set by hand. */
  tooShort: number;
  /** Workouts with no readable duration in the file. */
  withoutDuration: number;
}

/** Import Strong data: the CSV from Export Strong Data, or the text from Share on one workout. */
export async function importStrong(store: Store, text: string, unit: WeightUnit, today = todayLocal()): Promise<StrongImportSummary> {
  let parsed;
  if (looksLikeStrongCsv(text)) parsed = parseStrongCsv(text, unit);
  else if (looksLikeStrongShare(text)) parsed = parseStrongShare(text, unit);
  else throw new Error('This is not a Strong export or a shared Strong workout.');
  if (parsed.unitFromFile || looksLikeStrongCsv(text)) await store.setMeta('strongUnit', parsed.unit);
  const before = await loadGame(store, today);
  const plan = before.plan ?? defaultPlan();
  const { tactics } = planTactics(plan.targets, before.body, before.workouts, today, parsed.unit);
  const stored = await store.listSessions();
  const raws = parsed.sessions.flatMap((s) => {
    const r = strongToRaw(s);
    if (!r) return [];
    // The same workout may have come in before under another clock (an export made in another zone, or a share): keep
    // its id, so it is not stored twice, and the rating it was given then.
    const minute = s.key.slice(0, 16);
    const old =
      stored.find((x) => x.id === r.id) ??
      stored.find((x) => x.id.startsWith('strong:') && x.id.split('|')[1] === s.name && (Math.abs(x.startMs - r.startMs) < 60_000 || x.id.slice(7, 23) === minute));
    return [{ ...r, id: old?.id ?? r.id, date: r.date ?? old?.date ?? homeLocalDate(r.startMs), meterLevel: old?.meterLevel ?? meterLevelForSets(s.sets, plan, tactics, parsed.unit) }];
  });
  const existing = await store.existingSessionIds(raws.map((r) => r.id));
  await store.upsertSessions('strong', raws);

  const startDate = await ensureStartDate(store, today);
  const { workouts } = buildActivityEvents(await store.listSessions(), homeLocalDate);
  const importedIds = new Set(raws.map((r) => r.id));
  const overrides = await loadDurationOverrides(store);
  const inGame = raws.filter((r) => r.date >= startDate);
  const matched = workouts.filter((w) => importedIds.has(w.id) && w.origins.some((o) => o !== 'io.strongapp.strong')).length;

  return {
    inFile: parsed.sessions.length,
    added: raws.filter((r) => !existing.has(r.id)).length,
    alreadyImported: existing.size,
    matchedHealthConnect: matched,
    beforeStart: raws.filter((r) => r.date < startDate).length,
    skippedRows: parsed.skippedRows,
    weightUnit: parsed.unit,
    unitFromFile: parsed.unitFromFile,
    countedBySets: inGame.filter((r) => r.estimated).length,
    tooShort: inGame.filter((r) => !overrides[r.id] && (r.endMs - r.startMs) / 60_000 < CONFIG.minCreditedMinutes).length,
    withoutDuration: parsed.withoutDuration,
  };
}

const TYPE_FOR_KIND: Record<ActivityKind, string> = {
  swim: 'SWIMMING_POOL',
  ride: 'BIKING',
  run: 'RUNNING',
  walk: 'WALKING',
  lift: 'STRENGTH_TRAINING',
  class: 'EXERCISE_CLASS',
  other: 'OTHER_WORKOUT',
};

export interface ManualWorkout {
  kind: ActivityKind;
  date: string;
  durationMin: number;
  distanceKm?: number;
}

function localTime(date: string, hour: number): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, hour, 0, 0).getTime();
}

/** A hand-entered workout. Fully credited; placed at a free slot in the day so it never merges with another. */
export async function logWorkout(store: Store, w: ManualWorkout): Promise<void> {
  if (!(w.durationMin > 0)) throw new Error('Enter how long it lasted.');
  const sameDay = (await store.listSessions()).filter((s) => s.manual && (s.date ?? deviceLocalDate(s.startMs)) === w.date).length;
  const startMs = localTime(w.date, 5 + (sameDay % 8) * 2);
  await store.upsertSessions('manual', [
    {
      id: `manual:${Date.now()}:${sameDay}:${Math.random().toString(36).slice(2, 6)}`,
      origin: 'com.buffnik.app',
      typeName: TYPE_FOR_KIND[w.kind],
      date: w.date,
      startMs,
      endMs: startMs + w.durationMin * 60_000,
      ...(w.distanceKm ? { distanceKm: w.distanceKm } : {}),
      manual: true,
    },
  ]);
}

export async function logWeight(store: Store, date: string, weightLb: number, bodyFatPct?: number): Promise<void> {
  if (!(weightLb > 50 && weightLb < 600)) throw new Error('That weight looks wrong. Enter it in pounds.');
  await store.upsertBody('manual', [
    { date, weightKg: Math.round((weightLb / LB_PER_KG) * 100) / 100, ...(bodyFatPct ? { bodyFatPct } : {}) },
  ]);
}

export type BuyResult = { ok: true; purchase: Purchase } | { ok: false; reason: string };

export async function buy(store: Store, itemId: string, today = todayLocal()): Promise<BuyResult> {
  const loaded = await loadGame(store, today);
  const item = loaded.shopItems.find((i) => i.id === itemId);
  if (!item) return { ok: false, reason: 'Unknown item.' };

  const { state } = loaded;
  if (item.id === 'freeze' && state.freezes >= CONFIG.week.maxBankedFreezes) {
    return { ok: false, reason: `You already hold the maximum of ${CONFIG.week.maxBankedFreezes} freezes.` };
  }
  const check = checkRedeem(item, state.wallet, state.budget);
  if (!check.ok) return { ok: false, reason: check.reason };
  const r = redeem(item, state.wallet, state.budget);

  let coverDate: string | undefined;
  if (item.id === 'pause-day') {
    const covered = new Set((await store.listPurchases()).flatMap((p) => (p.coverDate ? [p.coverDate] : [])));
    coverDate = today;
    while (covered.has(coverDate)) coverDate = addDays(coverDate, 1);
  }

  const purchase: Purchase = {
    id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    date: today,
    itemId: item.id,
    name: item.name,
    kind: item.kind,
    coinCost: check.coinCost,
    usdFromMonth: r.spentFromMonthUsd,
    usdFromVault: r.spentFromVaultUsd,
    ...(check.voucherIndex !== null ? { voucherUsd: state.wallet.vouchersUsd[check.voucherIndex] } : {}),
    ...(coverDate ? { coverDate } : {}),
  };
  await store.addPurchase(purchase);
  return { ok: true, purchase };
}

/** Buy a look from the wardrobe shop with coins. */
export async function buyLook(store: Store, lookId: string, today = todayLocal()): Promise<BuyResult> {
  const loaded = await loadGame(store, today);
  const look = loaded.lookCatalog.find((l) => l.id === lookId);
  if (!look) return { ok: false, reason: 'Unknown look.' };
  if (loaded.ownedLookIds.includes(lookId)) return { ok: false, reason: 'You already own this look.' };
  const price = itemCoinPrice(look);
  if (loaded.state.coins < price) return { ok: false, reason: 'Not enough coins.' };
  const purchase: Purchase = {
    id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    date: today,
    itemId: lookItemId(lookId),
    name: look.name,
    kind: 'cosmetic',
    coinCost: price,
    usdFromMonth: 0,
    usdFromVault: 0,
  };
  await store.addPurchase(purchase);
  return { ok: true, purchase };
}

export async function saveCharacters(store: Store, book: CharacterBook): Promise<void> {
  await saveBook(store, book);
}

/** Re-read the Steam wishlist and cache it. Never throws: problems are stored and shown in the shop. */
export async function refreshSteam(store: Store, f: FetchLike, now = Date.now()): Promise<SteamCache> {
  const settings = await loadSettings(store);
  const result = await fetchWishlist(settings.steamId, f);
  const previous = await loadSteamCache(store);
  // A failed refresh keeps the last good list.
  const keep = result.games.length === 0 && previous ? previous.games : result.games;
  const cache: SteamCache = { fetchedAt: new Date(now).toISOString(), games: keep, problem: result.problem, unpriced: result.unpriced };
  await saveSteamCache(store, cache);
  return cache;
}

/** After a sheet import: store the pack, and put the sheet's base character on a character slot (a new one if there is room). */
export async function adoptSheetPack(store: Store, manifest: PackManifest, base?: { lookId: string; name: string }): Promise<void> {
  await addPack(store, manifest);
  if (!base) return;
  let book = await loadBook(store);
  const lookId = packLookId(manifest.id, base.lookId);
  if (book.slots.length < MAX_CHARACTERS) {
    const id = `hero-${Date.now()}`;
    book = updateCharacter(addCharacter(book, base.name.slice(0, 20), id), id, { lookId });
  } else {
    book = updateCharacter(book, book.activeId, { lookId });
  }
  await saveBook(store, book);
}
