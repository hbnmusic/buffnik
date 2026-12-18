import { useMemo } from 'react';

import { planTactics } from '@/data/goals';
import type { TrainingPlan } from '@/data/training';
import type { Loaded } from '@/state/service';

/** The dated targets' status and the tactics they call for, for a plan (the saved one by default). */
export function useTactics(plan: TrainingPlan | null | undefined, loaded: Loaded | null | undefined) {
  return useMemo(() => planTactics(plan?.targets, loaded?.body ?? [], loaded?.workouts ?? [], loaded?.today ?? '', loaded?.strongUnit ?? 'lb'), [plan, loaded]);
}
