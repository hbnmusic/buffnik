/**
 * The workout in progress. Kept apart from the game state so typing a rep count does not redraw every screen.
 * Every change is saved (shortly after the last edit), so closing the app or a restart never loses a workout, and
 * the rest timer is mirrored by a notification that fires with the screen off.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import type { ActiveWorkout } from '../data/workoutLog';
import { useGame } from './GameProvider';
import { cancelRestAlert, scheduleRestAlert } from './notify';
import { finishLoggedWorkout, loadActiveWorkout, saveActiveWorkout, type FinishSummary } from './service';

interface WorkoutContextValue {
  active: ActiveWorkout | null;
  /** False until the saved workout (if any) has been read. */
  ready: boolean;
  start: (w: ActiveWorkout) => void;
  update: (fn: (w: ActiveWorkout) => ActiveWorkout) => void;
  discard: () => Promise<void>;
  /** Finish now, or at an earlier time if you forgot to. */
  finish: (endMs?: number) => Promise<FinishSummary>;
}

const WorkoutContext = createContext<WorkoutContextValue | null>(null);

export function useWorkout(): WorkoutContextValue {
  const ctx = useContext(WorkoutContext);
  if (!ctx) throw new Error('useWorkout must be used inside WorkoutProvider');
  return ctx;
}

export function WorkoutProvider({ children }: { children: ReactNode }) {
  const game = useGame();
  const [active, setActive] = useState<ActiveWorkout | null>(null);
  const [ready, setReady] = useState(false);
  const latest = useRef<ActiveWorkout | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const storeReady = game.loaded !== null;
  const loadStarted = useRef(false);

  useEffect(() => {
    if (!storeReady || loadStarted.current) return;
    loadStarted.current = true;
    (async () => {
      try {
        const w = await loadActiveWorkout(game.store());
        latest.current = w;
        setActive(w);
      } catch (e) {
        console.warn('Buffnik: could not read the saved workout', e);
      } finally {
        setReady(true);
      }
    })();
  }, [storeReady, game]);

  const persistNow = useCallback(async () => {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    try {
      await saveActiveWorkout(game.store(), latest.current);
    } catch {
      // The store is not open yet; the next change saves again.
    }
  }, [game]);

  const persistSoon = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void persistNow(), 400);
  }, [persistNow]);

  // Save straight away when the app goes to the background.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active' && saveTimer.current) void persistNow();
    });
    return () => sub.remove();
  }, [persistNow]);

  // Mirror the rest timer with a notification.
  const restEnds = active?.restEndsMs;
  const restAfter = active?.restAfter;
  useEffect(() => {
    if (restEnds && restEnds > Date.now()) void scheduleRestAlert(new Date(restEnds), restAfter ?? 'your next set');
    else void cancelRestAlert();
  }, [restEnds, restAfter]);

  const start = useCallback(
    (w: ActiveWorkout) => {
      latest.current = w;
      setActive(w);
      void persistNow();
    },
    [persistNow],
  );

  const update = useCallback(
    (fn: (w: ActiveWorkout) => ActiveWorkout) => {
      const cur = latest.current;
      if (!cur) return;
      const next = fn(cur);
      latest.current = next;
      setActive(next);
      persistSoon();
    },
    [persistSoon],
  );

  const discard = useCallback(async () => {
    latest.current = null;
    setActive(null);
    await cancelRestAlert();
    await persistNow();
  }, [persistNow]);

  const finish = useCallback(async (endMs?: number) => {
    const cur = latest.current;
    if (!cur) throw new Error('There is no workout in progress.');
    // A save still waiting would write the finished workout back as "in progress".
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    const summary = await finishLoggedWorkout(game.store(), cur, endMs);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    latest.current = null;
    setActive(null);
    await cancelRestAlert();
    await game.reload();
    return summary;
  }, [game]);

  return <WorkoutContext.Provider value={{ active, ready, start, update, discard, finish }}>{children}</WorkoutContext.Provider>;
}

/**
 * The emulator test build sets EXPO_PUBLIC_UI_TEST: its screen reader needs the screen to sit still for a second, so
 * there clocks redraw every 15 seconds instead of every second. Phone builds tick every second.
 */
export const CLOCK_TICK_MS = process.env.EXPO_PUBLIC_UI_TEST === '1' ? 15_000 : 1000;

/** The current time, updated every `ms`, on the boundary (so several clocks on screen tick together). */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    let id: ReturnType<typeof setTimeout>;
    const tick = () => {
      setNow(Date.now());
      id = setTimeout(tick, ms - (Date.now() % ms) + 5);
    };
    id = setTimeout(tick, ms - (Date.now() % ms) + 5);
    return () => clearTimeout(id);
  }, [ms]);
  return now;
}
