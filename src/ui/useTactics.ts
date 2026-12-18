import { useMemo } from 'react';

import { NO_TACTICS, tacticsFor, targetStatus, type TargetStatus, type Tactics } from '@/data/goals';
import type { TrainingPlan } from '@/data/training';
import type { Loaded } from '@/state/service';

export function computeTactics(plan: TrainingPlan | null | undefined, loaded: Loaded | null | undefined): { statuses: TargetStatus[]; tactics: Tactics } {
  if (!plan || !loaded || !plan.targets?.length) return { statuses: [], tactics: NO_TACTICS };
  const statuses = plan.targets.map((t) => targetStatus(t, loaded.body, loaded.workouts, loaded.today, loaded.strongUnit));
  return { statuses, tactics: tacticsFor(statuses) };
}

/** The dated targets' status and the tactics they call for, for a plan (the saved one by default). */
export function useTactics(plan: TrainingPlan | null | undefined, loaded: Loaded | null | undefined) {
  return useMemo(() => computeTactics(plan, loaded), [plan, loaded]);
}
