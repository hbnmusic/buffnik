import { exerciseLibrary, type ExerciseDef } from '@/data/exercises';
import { loggedExercises, type ExerciseSummary } from '@/data/exerciseStats';
import type { ActivityEvent } from '@/engine';
import { useGame } from '@/state/GameProvider';

const NO_WORKOUTS: ActivityEvent[] = [];
const NO_CUSTOM: ExerciseDef[] = [];

interface Shared {
  workouts: ActivityEvent[];
  custom: ExerciseDef[];
  logged: ExerciseSummary[];
  library: ExerciseDef[];
  recent: string[];
}
let shared: Shared | null = null;

/** Built once per change of the data and shared: the Train tab alone has over a hundred cards that use it. */
function build(workouts: ActivityEvent[], custom: ExerciseDef[]): Shared {
  if (shared && shared.workouts === workouts && shared.custom === custom) return shared;
  const logged = loggedExercises(workouts);
  shared = { workouts, custom, logged, library: exerciseLibrary(custom, logged.map((e) => e.name)), recent: logged.slice(0, 15).map((e) => e.name) };
  return shared;
}

/** The exercise list (built-in, yours, and everything in your history) and the ones you did most recently. */
export function useExercises() {
  const { loaded, saveCustomExerciseList } = useGame();
  const { library, recent, logged } = build(loaded?.workouts ?? NO_WORKOUTS, loaded?.customExercises ?? NO_CUSTOM);
  const addCustom = async (def: ExerciseDef) => {
    await saveCustomExerciseList([...(loaded?.customExercises ?? []), def]);
  };
  return { library, recent, logged, addCustom };
}
