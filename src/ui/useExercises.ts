import { useMemo } from 'react';

import { exerciseLibrary, type ExerciseDef } from '@/data/exercises';
import { loggedExercises } from '@/data/exerciseStats';
import { useGame } from '@/state/GameProvider';

/** The exercise list (built-in, yours, and everything in your history) and the ones you did most recently. */
export function useExercises() {
  const { loaded, saveCustomExerciseList } = useGame();
  const logged = useMemo(() => loggedExercises(loaded?.workouts ?? []), [loaded?.workouts]);
  const library = useMemo(() => exerciseLibrary(loaded?.customExercises ?? [], logged.map((e) => e.name)), [loaded?.customExercises, logged]);
  const recent = useMemo(() => logged.slice(0, 15).map((e) => e.name), [logged]);
  const addCustom = async (def: ExerciseDef) => {
    await saveCustomExerciseList([...(loaded?.customExercises ?? []), def]);
  };
  return { library, recent, logged, addCustom };
}
