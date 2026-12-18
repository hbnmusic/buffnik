import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { routinePrompt } from '@/data/aiPrompts';
import type { Feeling } from '@/data/coaching';
import { defaultPlan, FOCUS_AREAS, FOCUS_LABEL, generateSession, nextSession, SESSION_LABEL, SESSION_TYPES, type FocusArea, type SessionType } from '@/data/training';
import { formatTime, workoutFromRoutine } from '@/data/workoutLog';
import { useGame } from '@/state/GameProvider';
import { useWorkout } from '@/state/WorkoutProvider';
import { sharePrompt } from '@/ui/sharePrompt';
import { Btn, C, Card, Chip, Row, Screen, t } from '@/ui/theme';
import { useExercises } from '@/ui/useExercises';
import { useTactics } from '@/ui/useTactics';

const MINUTES = [20, 30, 45, 60, 75, 90];

/** Build a session from the plan's goals for a session type, gym and time; or ask an AI for one. */
export default function Generate() {
  const params = useLocalSearchParams<{ type?: string; slot?: string }>();
  const { loaded, saveRoutineList } = useGame();
  const { active, start } = useWorkout();
  const { library } = useExercises();
  const plan = loaded?.plan ?? defaultPlan();
  const initialType = SESSION_TYPES.includes(params.type as SessionType) ? (params.type as SessionType) : nextSession(plan);
  const [type, setType] = useState<SessionType>(initialType);
  const [gymId, setGymId] = useState(plan.gymId);
  const [minutes, setMinutes] = useState(plan.minutes);
  const [focus, setFocus] = useState<FocusArea[]>(plan.focus);
  const [seed, setSeed] = useState(() => Math.floor(Date.now() / 86_400_000));
  const [message, setMessage] = useState<string | null>(null);
  const gym = plan.gyms.find((g) => g.id === gymId) ?? plan.gyms[0];
  const { tactics } = useTactics(loaded?.plan, loaded);

  const session = useMemo(
    () => (loaded ? generateSession({ type, gym, minutes, goals: plan.goals, focus, library, history: loaded.workouts, seed, tactics }) : null),
    [loaded, type, gym, minutes, plan.goals, focus, library, seed, tactics],
  );

  if (!loaded || !session) return <Screen><Text style={t.muted}>Loading…</Text></Screen>;
  const unit = loaded.strongUnit;
  // Starting the plan's next session moves the plan on when the workout is finished.
  const slot = loaded.plan && type === nextSession(loaded.plan) ? loaded.plan.next : undefined;

  const begin = () => {
    if (active) {
      setMessage('Finish or discard the workout in progress first.');
      return;
    }
    const w = workoutFromRoutine(session.routine, Date.now(), unit);
    start(slot !== undefined ? { ...w, planSlot: slot } : w);
    router.replace('/workout');
  };

  const askAi = (feeling: Feeling | undefined) =>
    sharePrompt(routinePrompt({ goals: plan.goals, focus, type, minutes, gym, unit, workouts: loaded.workouts, library, body: loaded.body, ...(feeling ? { feeling } : {}) }));

  return (
    <Screen>
      {!loaded.plan && <Text style={t.small}>No training plan yet, so this uses a strength goal. Set your goals under Train → Plan.</Text>}
      <Card title="Session">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {SESSION_TYPES.map((s) => (
            <Chip key={s} label={SESSION_LABEL[s]} selected={type === s} onPress={() => setType(s)} />
          ))}
        </View>
        <Text style={[t.small, { marginTop: 4 }]}>Where</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {plan.gyms.map((g) => (
            <Chip key={g.id} label={g.name} selected={g.id === gym.id} onPress={() => setGymId(g.id)} />
          ))}
        </View>
        <Text style={[t.small, { marginTop: 4 }]}>Time</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {MINUTES.map((m) => (
            <Chip key={m} label={`${m} min`} selected={minutes === m} onPress={() => setMinutes(m)} />
          ))}
          {type === 'cardio' && tactics.cardioSessionMin && !MINUTES.includes(tactics.cardioSessionMin) && (
            <Chip label={`${tactics.cardioSessionMin} min (event plan)`} selected={minutes === tactics.cardioSessionMin} onPress={() => setMinutes(tactics.cardioSessionMin!)} />
          )}
        </View>
        {type === 'cardio' && tactics.cardioSessionMin ? <Text style={t.small}>Your event plan suggests about {tactics.cardioSessionMin} minutes for this week&apos;s long session.</Text> : null}
        {tactics.notes.length > 0 && <Text style={t.small}>Adjusted for your goals with a date: {tactics.notes.filter((n) => !n.startsWith('⚠')).map((n) => n.split(':')[0]).join('; ')}.</Text>}
        <Text style={[t.small, { marginTop: 4 }]}>Extra focus</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {FOCUS_AREAS.map((f) => (
            <Chip key={f} label={FOCUS_LABEL[f]} selected={focus.includes(f)} onPress={() => setFocus(focus.includes(f) ? focus.filter((x) => x !== f) : [...focus, f])} />
          ))}
        </View>
      </Card>

      <Card title={`${session.routine.name} · about ${session.minutes} min`}>
        {session.routine.exercises.map((e) => (
          <Row
            key={e.name}
            left={e.name}
            right={
              e.kind === 'cardio' || e.kind === 'duration'
                ? `${e.sets} × ${formatTime(e.seconds ?? 0)}`
                : `${e.warmupSets ? `${e.warmupSets}W + ` : ''}${e.sets} × ${e.reps ?? ''}${e.restSec ? ` · rest ${formatTime(e.restSec)}` : ''}`
            }
          />
        ))}
        {session.routine.exercises.length === 0 && <Text style={t.muted}>Nothing fits this gym. Add equipment to it under Plan.</Text>}
        {session.missing.length > 0 && <Text style={t.small}>Left out (no equipment here): {session.missing.join(', ')}.</Text>}
        <Text style={t.small}>Weights are suggested from last time when you start. Tap Targets in the workout for today&apos;s progression.</Text>
      </Card>

      {message && <Text style={t.error}>{message}</Text>}
      <Btn label="Start this workout" onPress={begin} disabled={session.routine.exercises.length === 0} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Btn label="Shuffle" onPress={() => setSeed(seed + 1)} secondary />
        </View>
        <View style={{ flex: 1 }}>
          <Btn
            label="Save as routine"
            onPress={async () => {
              const r = { ...session.routine, id: `r${Date.now().toString(36)}` };
              await saveRoutineList([...loaded.routines, r]);
              setMessage(null);
              router.back();
            }}
            secondary
          />
        </View>
      </View>

      <Card title="Ask an AI instead">
        <Text style={t.small}>Shares a prompt with these choices, your goals and your recent workouts. Paste the answer back to start it or save it.</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Btn label="Share prompt" onPress={() => askAi(undefined)} secondary />
          </View>
          <View style={{ flex: 1 }}>
            <Btn label="Paste answer" onPress={() => router.push('/ai-import')} secondary />
          </View>
        </View>
      </Card>
      <Text style={[t.small, { color: C.faint }]}>Suggestions follow common training rules of thumb; adjust anything that does not suit you.</Text>
    </Screen>
  );
}
