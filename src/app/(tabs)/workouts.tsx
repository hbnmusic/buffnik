import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';

import { CONFIG, normalizeExercise, type ActivityEvent } from '@/engine';
import { originLabel } from '@/data/originSummary';
import { formatTime, newWorkout, workoutFromRoutine, workoutNameFor, type Routine } from '@/data/workoutLog';
import { workoutFromHistory } from '@/data/coaching';
import { currentGym, nextSession, SESSION_LABEL } from '@/data/training';
import { useExercises } from '@/ui/useExercises';
import { useGame } from '@/state/GameProvider';
import { CLOCK_TICK_MS, useNow, useWorkout } from '@/state/WorkoutProvider';
import { shortDate } from '@/ui/format';
import { Btn, C, Card, inputStyle, Row, Screen, t } from '@/ui/theme';

/** Exercise names in a workout, in order, without repeats. */
function exerciseNames(w: ActivityEvent): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of w.sets ?? []) {
    const k = normalizeExercise(s.exercise);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(s.exercise);
    }
  }
  return out;
}

function ActiveCard() {
  const { active } = useWorkout();
  const now = useNow(CLOCK_TICK_MS);
  if (!active) return null;
  const done = active.exercises.reduce((n, e) => n + e.sets.filter((x) => x.done).length, 0);
  return (
    <Pressable onPress={() => router.push('/workout')}>
      <Card style={{ borderWidth: 1, borderColor: C.good }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
          <Text style={[t.body, { flexShrink: 1 }]}>In progress: {active.name}</Text>
          <Text style={[t.body, { color: C.good, fontVariant: ['tabular-nums'] }]}>{formatTime(Math.floor((now - active.startedMs) / 1000))}</Text>
        </View>
        <Text style={t.small}>
          {done} set{done === 1 ? '' : 's'} ticked · tap to go back to it
        </Text>
      </Card>
    </Pressable>
  );
}

function TrainSection() {
  const { loaded } = useGame();
  const { active, ready, start } = useWorkout();
  if (!loaded) return null;
  const unit = loaded.strongUnit;

  const begin = (make: () => ReturnType<typeof newWorkout>) => {
    if (active) {
      Alert.alert('Workout in progress', `Finish or discard "${active.name}" first.`, [
        { text: 'Go to it', onPress: () => router.push('/workout') },
        { text: 'OK', style: 'cancel' },
      ]);
      return;
    }
    start(make());
    router.push('/workout');
  };
  const startEmpty = () => begin(() => newWorkout(Date.now(), unit, workoutNameFor(Date.now())));
  const startRoutine = (r: Routine) => begin(() => workoutFromRoutine(r, Date.now(), unit));

  return (
    <>
      {ready && active ? (
        <ActiveCard />
      ) : (
        <>
          {loaded.plan ? (
            <Card title={`Next up: ${SESSION_LABEL[nextSession(loaded.plan)]}`}>
              <Text style={t.small}>
                {loaded.state.thisWeek.credited} of {loaded.plan.perWeek} sessions this week · {currentGym(loaded.plan).name}
              </Text>
              <Btn label="Build it" onPress={() => router.push({ pathname: '/generate', params: { type: nextSession(loaded.plan!) } })} />
            </Card>
          ) : (
            <Card title="Set your long-term goals">
              <Text style={t.small}>Goals (lose weight, build strength, size, cardio) with focus areas give you a weekly plan, generated sessions and targets.</Text>
              <Btn label="Set up a plan" onPress={() => router.push('/plan')} />
            </Card>
          )}
          <Btn label="Start an empty workout" onPress={startEmpty} disabled={!ready} secondary />
        </>
      )}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Btn label="Build a session" onPress={() => router.push('/generate')} secondary />
        </View>
        <View style={{ flex: 1 }}>
          <Btn label="Plan" onPress={() => router.push('/plan')} secondary />
        </View>
      </View>
      <Card title="Routines">
        {loaded.routines.length === 0 && <Text style={t.muted}>No routines yet. Make one, or save a finished workout as one.</Text>}
        {loaded.routines.map((r) => (
          <View key={r.id} style={{ gap: 6, paddingVertical: 4 }}>
            <Pressable onPress={() => router.push({ pathname: '/routine', params: { id: r.id } })}>
              <Text style={t.h2}>{r.name}</Text>
              <Text style={t.small} numberOfLines={2}>
                {r.exercises.map((e) => `${e.sets} × ${e.name}`).join(', ') || 'No exercises'}
              </Text>
            </Pressable>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Btn label="Start" onPress={() => startRoutine(r)} disabled={!ready || r.exercises.length === 0} />
              </View>
              <View style={{ flex: 1 }}>
                <Btn label="Edit" onPress={() => router.push({ pathname: '/routine', params: { id: r.id } })} secondary />
              </View>
            </View>
          </View>
        ))}
        <Btn label="+ New routine" onPress={() => router.push('/routine')} secondary />
      </Card>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Btn label="Exercises & charts" onPress={() => router.push('/exercises')} secondary />
        </View>
        <View style={{ flex: 1 }}>
          <Btn label="Body" onPress={() => router.push('/body')} secondary />
        </View>
      </View>
      <Btn label="Log a swim, class or other activity" onPress={() => router.push('/log-workout')} secondary />
      <Btn label="Import your Strong history" onPress={() => router.push('/import-strong')} secondary />
      <Text style={[t.h2, { marginTop: 8 }]}>History</Text>
      <Text style={t.small}>Tap a workout to do it again or set its real length.</Text>
    </>
  );
}

function WorkoutCard({ w, editable }: { w: ActivityEvent; editable: boolean }) {
  const { setWorkoutLength, loaded } = useGame();
  const { active, start } = useWorkout();
  const { library } = useExercises();
  const repeatable = (w.sets?.length ?? 0) > 0;
  const [open, setOpen] = useState(false);
  const [minutes, setMinutes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const tooShort = w.durationMin < CONFIG.minCreditedMinutes;
  const workingSets = w.sets ? w.sets.filter((s) => !s.warmup).length : 0;
  const note = tooShort
    ? `Not counted: under ${CONFIG.minCreditedMinutes} minutes.${editable ? ' Tap to set how long it really took.' : ''}`
    : w.edited
      ? 'Length set by you.'
      : w.estimated
        ? `Length estimated from ${workingSets} working sets. Tap to change it.`
        : null;

  const save = async (value: number | null) => {
    setError(null);
    setBusy(true);
    try {
      await setWorkoutLength(w.id, value);
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Pressable
      disabled={!editable && !repeatable}
      onPress={() => {
        setMinutes(String(w.durationMin));
        setOpen((v) => !v);
      }}
    >
      <Card>
        <Row left={w.steps ? `Step day · ${w.steps.toLocaleString()} steps` : `${w.kind[0].toUpperCase()}${w.kind.slice(1)} · ${w.durationMin} min`} right={shortDate(w.date)} />
        <Text style={t.small}>
          {[w.distanceKm ? `${w.distanceKm} km` : null, w.sets ? `${w.sets.length} sets` : null, w.zone3PlusMin ? `${w.zone3PlusMin} min hard` : null, w.steps ? 'counts as one workout' : w.manual ? 'logged by hand' : w.origins.map(originLabel).join(' + ')]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {w.sets && w.sets.length > 0 && (
          <Text style={t.small} numberOfLines={2}>
            {exerciseNames(w).join(', ')}
          </Text>
        )}
        {note && <Text style={[t.small, tooShort && { color: C.gold }]}>{note}</Text>}
        {open && repeatable && (
          <Btn
            label="Do this workout again"
            onPress={() => {
              if (active) {
                setError('Finish or discard the workout in progress first.');
                return;
              }
              start(workoutFromHistory(w, library, loaded?.strongUnit ?? 'lb', Date.now()));
              router.push('/workout');
            }}
          />
        )}
        {open && !editable && error && <Text style={t.error}>{error}</Text>}
        {open && editable && (
          <View style={{ gap: 8, marginTop: 4 }}>
            <Text style={t.small}>How long did it take (minutes)?</Text>
            <TextInput style={inputStyle} value={minutes} onChangeText={setMinutes} keyboardType="decimal-pad" placeholder="45" placeholderTextColor={C.faint} />
            {error && <Text style={t.error}>{error}</Text>}
            <Btn label="Save length" onPress={() => save(parseFloat(minutes.replace(',', '.')))} disabled={busy} />
            {w.edited && <Btn label="Back to the recorded length" onPress={() => save(null)} secondary disabled={busy} />}
          </View>
        )}
      </Card>
    </Pressable>
  );
}

export default function Workouts() {
  const { loaded } = useGame();
  if (!loaded) return <Screen><Text style={t.muted}>Loading…</Text></Screen>;

  const counted = loaded.workouts.filter((w) => w.date >= loaded.startDate);
  const history = loaded.workouts.filter((w) => w.date < loaded.startDate);

  return (
    <Screen>
      <TrainSection />
      {counted.length === 0 && <Text style={t.muted}>No workouts yet this game. Start one above, sync, or import from Strong.</Text>}
      {counted.length > 0 && (
        <Text style={t.small}>
          A workout counts when it lasts {CONFIG.minCreditedMinutes} minutes or more. Tap a workout to set its real length.
        </Text>
      )}
      {counted.slice(0, 100).map((w) => <WorkoutCard key={w.id} w={w} editable={!w.steps} />)}
      {history.length > 0 && (
        <>
          <Text style={[t.h2, { marginTop: 8 }]}>Before the game started</Text>
          <Text style={t.small}>These earn no XP. Lifts here set your PR baselines.</Text>
          {history.slice(0, 50).map((w) => <WorkoutCard key={w.id} w={w} editable={false} />)}
        </>
      )}
      <Text style={t.small}>{loaded.walks.length} short or slow walks are not counted as workouts. Their steps still count toward a step day (10,000 or more).</Text>
    </Screen>
  );
}
