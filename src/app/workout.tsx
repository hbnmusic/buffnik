import { router, Stack } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Alert, Keyboard, KeyboardAvoidingView, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import type { ExerciseKind } from '@/data/exercises';
import {
  addExercise,
  addSet,
  adjustRest,
  cycleTag,
  differsFromRoutine,
  distanceUnit,
  doneSetCount,
  formatTime,
  formatWeight,
  moveExercise,
  placeholderFor,
  previousValues,
  removeExercise,
  removeSet,
  resolvedValues,
  restRemainingSec,
  routineFromWorkout,
  setLabel,
  setRest,
  skipRest,
  toggleSet,
  updateRoutineFromWorkout,
  updateSet,
  type ActiveWorkout,
  type LogExercise,
  type SetValues,
} from '@/data/workoutLog';
import { CONFIG } from '@/engine';
import type { WeightUnit } from '@/data/strongCsv';
import { useGame } from '@/state/GameProvider';
import type { FinishSummary } from '@/state/service';
import { CLOCK_TICK_MS, useNow, useWorkout } from '@/state/WorkoutProvider';
import { ExercisePicker } from '@/ui/ExercisePicker';
import { Bar, Btn, C, Card, Chip, inputStyle, Row, t } from '@/ui/theme';
import { applyTargets, FEELING_LABEL, type Feeling } from '@/data/coaching';
import { targetsPrompt } from '@/data/aiPrompts';
import { defaultPlan } from '@/data/training';
import { sharePrompt } from '@/ui/sharePrompt';
import { useExercises } from '@/ui/useExercises';

const DONE_BG = '#1F3A2E';

function describe(v: SetValues, kind: ExerciseKind, unit: WeightUnit): string {
  if (kind === 'duration') return v.seconds ? formatTime(v.seconds) : '—';
  if (kind === 'cardio') return [v.seconds ? formatTime(v.seconds) : null, v.distance ? `${v.distance} ${distanceUnit(unit)}` : null].filter(Boolean).join(' · ') || '—';
  if (!v.reps) return '—';
  if (kind === 'assisted') return v.weight ? `−${v.weight} × ${v.reps}` : `${v.reps} reps`;
  if (kind === 'bodyweight') return v.weight ? `+${v.weight} × ${v.reps}` : `${v.reps} reps`;
  return `${v.weight ?? 0} × ${v.reps}`;
}

function columns(kind: ExerciseKind, unit: WeightUnit): [string, string | null] {
  switch (kind) {
    case 'weight':
      return [unit, 'Reps'];
    case 'bodyweight':
      return [`+${unit}`, 'Reps'];
    case 'assisted':
      return [`−${unit}`, 'Reps'];
    case 'duration':
      return ['Time', null];
    case 'cardio':
      return ['Time', distanceUnit(unit)];
  }
}

const cell = { ...inputStyle, paddingHorizontal: 6, paddingVertical: 8, textAlign: 'center' as const, flex: 1 };

function ExerciseCard({ w, i, previous, onError }: { w: ActiveWorkout; i: number; previous: SetValues[]; onError: (msg: string | null) => void }) {
  const { update } = useWorkout();
  const e: LogExercise = w.exercises[i];
  const [first, second] = columns(e.kind, w.unit);
  const restIdx = (CONFIG.training.restChoicesSec as readonly number[]).indexOf(e.restSec);

  const remove = () => {
    const done = e.sets.some((x) => x.done);
    if (!done) return update((cur) => removeExercise(cur, i));
    Alert.alert('Remove exercise?', `${e.name} has ticked sets. They will not be saved.`, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => update((cur) => removeExercise(cur, i)) },
    ]);
  };

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={[t.h2, { flex: 1, fontSize: 16 }]}>{e.name}</Text>
        <Pressable onPress={() => update((cur) => moveExercise(cur, i, -1))} hitSlop={8}>
          <Text style={{ color: C.muted, fontSize: 16 }}>▲</Text>
        </Pressable>
        <Pressable onPress={() => update((cur) => moveExercise(cur, i, 1))} hitSlop={8}>
          <Text style={{ color: C.muted, fontSize: 16 }}>▼</Text>
        </Pressable>
        <Pressable onPress={remove} hitSlop={8}>
          <Text style={{ color: C.bad, fontSize: 16 }}>✕</Text>
        </Pressable>
      </View>
      <Pressable
        onPress={() => {
          const choices = CONFIG.training.restChoicesSec;
          update((cur) => setRest(cur, i, choices[(restIdx + 1) % choices.length]));
        }}
        style={{ alignSelf: 'flex-start' }}
        hitSlop={6}
      >
        <Text style={{ color: C.accentSoft, fontSize: 13 }}>{e.restSec > 0 ? `Rest ${formatTime(e.restSec)} (tap to change)` : 'No rest timer (tap to change)'}</Text>
      </Pressable>
      {e.note ? <Text style={[t.small, { color: C.body }]}>{e.note}</Text> : null}

      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
        <Text style={[t.small, { width: 30, textAlign: 'center' }]}>Set</Text>
        <Text style={[t.small, { width: 78 }]}>Previous</Text>
        <Text style={[t.small, { flex: 1, textAlign: 'center' }]}>{first}</Text>
        {second && <Text style={[t.small, { flex: 1, textAlign: 'center' }]}>{second}</Text>}
        <View style={{ width: 40 }} />
      </View>

      {e.sets.map((x, s) => {
        const prev = previous[s];
        const above = s > 0 ? resolvedValues(e.sets[s - 1], placeholderFor(e.sets[s - 1], previous[s - 1])) : undefined;
        const ph = placeholderFor(x, prev, x.tag === 'warmup' ? undefined : above);
        const firstValue = e.kind === 'duration' || e.kind === 'cardio' ? x.time : x.weight;
        const firstPh = e.kind === 'duration' || e.kind === 'cardio' ? (ph.seconds ? formatTime(ph.seconds) : '0:00') : ph.weight !== undefined ? String(ph.weight) : e.kind === 'weight' ? '0' : '';
        const firstKey = e.kind === 'duration' || e.kind === 'cardio' ? 'time' : 'weight';
        const secondValue = e.kind === 'cardio' ? x.distance : x.reps;
        const secondPh = e.kind === 'cardio' ? (ph.distance !== undefined ? String(ph.distance) : '') : ph.reps !== undefined ? String(ph.reps) : '0';
        const secondKey = e.kind === 'cardio' ? 'distance' : 'reps';
        return (
          <View key={s} style={{ flexDirection: 'row', gap: 6, alignItems: 'center', backgroundColor: x.done ? DONE_BG : 'transparent', borderRadius: 10, paddingVertical: 2 }}>
            <Pressable
              onPress={() => update((cur) => cycleTag(cur, i, s))}
              onLongPress={() => update((cur) => removeSet(cur, i, s))}
              style={{ width: 30, alignItems: 'center' }}
              hitSlop={6}
            >
              <Text style={{ color: x.tag === 'warmup' ? C.gold : x.tag ? C.bad : C.text, fontWeight: '700' }}>{setLabel(e, s)}</Text>
            </Pressable>
            <Text style={[t.small, { width: 78 }]} numberOfLines={1}>
              {prev ? describe(prev, e.kind, w.unit) : '—'}
            </Text>
            <TextInput
              style={cell}
              value={firstValue}
              onChangeText={(v) => update((cur) => updateSet(cur, i, s, { [firstKey]: v }))}
              placeholder={firstPh}
              placeholderTextColor={C.faint}
              keyboardType={firstKey === 'time' ? 'numbers-and-punctuation' : 'decimal-pad'}
              selectTextOnFocus
            />
            {second && (
              <TextInput
                style={cell}
                value={secondValue}
                onChangeText={(v) => update((cur) => updateSet(cur, i, s, { [secondKey]: v }))}
                placeholder={secondPh}
                placeholderTextColor={C.faint}
                keyboardType={secondKey === 'reps' ? 'number-pad' : 'decimal-pad'}
                selectTextOnFocus
              />
            )}
            <Pressable
              onPress={() => {
                Keyboard.dismiss();
                let reason: string | null = null;
                update((cur) => {
                  const r = toggleSet(cur, i, s, ph, Date.now());
                  if (r.ok) return r.workout;
                  reason = r.reason;
                  return cur;
                });
                onError(reason ? `${e.name}, set ${setLabel(e, s)}: ${reason}` : null);
              }}
              style={{ width: 40, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: x.done ? C.good : C.card2 }}
              accessibilityLabel={x.done ? 'Untick set' : 'Tick set'}
            >
              <Text style={{ color: x.done ? '#0B2016' : C.muted, fontWeight: '800', fontSize: 16 }}>✓</Text>
            </Pressable>
          </View>
        );
      })}
      <Pressable onPress={() => update((cur) => addSet(cur, i))} style={{ paddingVertical: 8, alignItems: 'center', backgroundColor: C.card2, borderRadius: 10 }}>
        <Text style={{ color: C.body, fontWeight: '600' }}>+ Add set</Text>
      </Pressable>
    </Card>
  );
}

/** How long the workout has been going (m:ss, or h:mm:ss past an hour). It redraws only itself. */
function Clock({ startedMs }: { startedMs: number }) {
  const now = useNow(CLOCK_TICK_MS);
  return <Text style={{ color: C.muted, fontSize: 15, fontVariant: ['tabular-nums'] }}>{formatTime(Math.floor((now - startedMs) / 1000))}</Text>;
}

function RestBanner({ w }: { w: ActiveWorkout }) {
  const { update } = useWorkout();
  const now = useNow(process.env.EXPO_PUBLIC_UI_TEST === '1' ? CLOCK_TICK_MS : 500);
  const left = restRemainingSec(w, now);
  useEffect(() => {
    if (w.restEndsMs && left === 0) update((cur) => skipRest(cur));
  }, [left, w.restEndsMs, update]);
  if (!w.restEndsMs || left === 0) return null;
  return (
    <View style={{ backgroundColor: C.card, padding: 12, gap: 8, borderBottomWidth: 1, borderBottomColor: C.card2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text importantForAccessibility="no-hide-descendants" style={{ color: C.text, fontSize: 26, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
          {formatTime(left)}
        </Text>
        <Text style={[t.small, { flex: 1 }]} numberOfLines={2}>
          Rest. Next: {w.restAfter}
        </Text>
        {([['−15', -15], ['+15', 15]] as const).map(([label, by]) => (
          <Pressable key={label} onPress={() => update((cur) => adjustRest(cur, by, Date.now()))} style={{ backgroundColor: C.card2, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 }}>
            <Text style={{ color: C.body, fontWeight: '600' }}>{label}</Text>
          </Pressable>
        ))}
        <Pressable onPress={() => update((cur) => skipRest(cur))} style={{ backgroundColor: C.accent, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 }}>
          <Text style={{ color: '#FFFFFF', fontWeight: '600' }}>Skip</Text>
        </Pressable>
      </View>
      <View importantForAccessibility="no-hide-descendants">
        <Bar value={left} max={w.restTotalSec ?? left} />
      </View>
    </View>
  );
}

function TargetsCard({ w }: { w: ActiveWorkout }) {
  const { loaded } = useGame();
  const { update } = useWorkout();
  const { library } = useExercises();
  const [feeling, setFeeling] = useState<Feeling>('maintain');
  const [open, setOpen] = useState(false);
  const goals = (loaded?.plan ?? defaultPlan()).goals;
  if (!loaded || w.exercises.length === 0) return null;
  if (!open) return <Btn label="Targets for today" onPress={() => setOpen(true)} secondary />;
  return (
    <Card title="Targets for today">
      <Text style={t.small}>How do you feel? Targets come from your last session of each exercise and your plan&apos;s goals.</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(Object.keys(FEELING_LABEL) as Feeling[]).map((f) => (
          <Chip key={f} label={FEELING_LABEL[f]} selected={feeling === f} onPress={() => setFeeling(f)} />
        ))}
      </View>
      <Btn
        label="Set targets"
        onPress={() => {
          update((cur) => applyTargets(cur, loaded.workouts, goals, feeling));
          setOpen(false);
        }}
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Btn label="Ask an AI" onPress={() => sharePrompt(targetsPrompt(w, loaded.workouts, goals, feeling, library))} secondary />
        </View>
        <View style={{ flex: 1 }}>
          <Btn label="Paste answer" onPress={() => router.push('/ai-import')} secondary />
        </View>
      </View>
    </Card>
  );
}

function Summary({ s, finished, onDone }: { s: FinishSummary; finished: ActiveWorkout; onDone: () => void }) {
  const { loaded, saveRoutineList } = useGame();
  const [saved, setSaved] = useState<string | null>(null);
  const routine = loaded?.routines.find((r) => r.id === finished.routineId);
  const unit = finished.unit;
  const fmt = (kg: number) => `${formatWeight(kg, unit)} ${unit}`;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }}>
      <Card title="Workout saved">
        <Row left="Length" right={`${s.minutes} min`} />
        <Row left="Sets" right={String(s.sets)} />
        {s.counted ? (
          <>
            <Row left="XP" right={`+${s.xp}`} rightColor={C.good} />
            {s.coins !== 0 && <Row left="Coins" right={`${s.coins > 0 ? '+' : ''}${s.coins}`} rightColor={C.gold} />}
            {s.levelAfter > s.levelBefore && <Row left="Level up!" right={`Level ${s.levelAfter}`} rightColor={C.gold} />}
          </>
        ) : (
          <Text style={[t.small, { color: C.gold }]}>
            Under {CONFIG.minCreditedMinutes} minutes, so it does not count toward the week or earn XP. If it was longer, set its real length on the Train tab.
          </Text>
        )}
      </Card>
      {s.prs.length > 0 && (
        <Card title="New personal records">
          {s.prs.map((p) => (
            <Row key={p.exercise} left={p.exercise} right={`${fmt(p.nextKg)} est. 1RM (was ${fmt(p.previousKg)})`} rightColor={C.good} />
          ))}
        </Card>
      )}
      {s.loot.length > 0 && (
        <Card title="Loot">
          {s.loot.map((l, k) => (
            <Text key={k} style={t.body}>
              {l}
            </Text>
          ))}
        </Card>
      )}
      {routine && differsFromRoutine(finished, routine) && !saved && (
        <Btn
          label={`Update "${routine.name}" with today's exercises and sets`}
          onPress={async () => {
            await saveRoutineList((loaded?.routines ?? []).map((r) => (r.id === routine.id ? updateRoutineFromWorkout(r, finished) : r)));
            setSaved(`"${routine.name}" updated.`);
          }}
          secondary
        />
      )}
      {!routine && !saved && (
        <Btn
          label="Save as a routine"
          onPress={async () => {
            const r = routineFromWorkout(finished, finished.name, `r${Date.now().toString(36)}`);
            await saveRoutineList([...(loaded?.routines ?? []), r]);
            setSaved(`Saved as the routine "${r.name}". Rename it on the Train tab.`);
          }}
          secondary
        />
      )}
      {saved && <Text style={t.muted}>{saved}</Text>}
      <Btn label="Done" onPress={onDone} />
    </ScrollView>
  );
}

export default function WorkoutScreen() {
  const { loaded } = useGame();
  const { active, ready, update, discard, finish } = useWorkout();
  const { library, recent, addCustom } = useExercises();
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<{ s: FinishSummary; w: ActiveWorkout } | null>(null);
  const insets = useSafeAreaInsets();

  const names = active?.exercises.map((e) => e.name).join('|') ?? '';
  const previous = useMemo(() => {
    const out: Record<string, SetValues[]> = {};
    if (!active || !loaded) return out;
    for (const e of active.exercises) out[e.name] = previousValues(loaded.workouts, e.name, active.unit);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [names, loaded?.workouts, active?.unit]);

  if (summary) {
    return (
      <>
        <Stack.Screen options={{ title: 'Workout saved', headerRight: () => null }} />
        <Summary s={summary.s} finished={summary.w} onDone={() => router.back()} />
      </>
    );
  }

  if (!ready || !active) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, padding: 16, gap: 12 }}>
        <Stack.Screen options={{ title: 'Workout' }} />
        <Text style={t.muted}>{ready ? 'No workout in progress. Start one from the Train tab.' : 'Loading…'}</Text>
        {ready && <Btn label="Back" onPress={() => router.back()} secondary />}
      </View>
    );
  }

  const doFinish = async () => {
    setBusy(true);
    setError(null);
    const copy = active;
    try {
      const s = await finish();
      setSummary({ s, w: copy });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const askFinish = () => {
    const unticked = active.exercises.reduce((n, e) => n + e.sets.filter((x) => !x.done).length, 0);
    if (doneSetCount(active) === 0) {
      setError('Tick at least one set, or discard the workout.');
      return;
    }
    if (unticked === 0) return void doFinish();
    Alert.alert('Finish workout?', `${unticked} set${unticked === 1 ? ' is' : 's are'} not ticked and will not be saved.`, [
      { text: 'Keep going', style: 'cancel' },
      { text: 'Finish', onPress: () => void doFinish() },
    ]);
  };

  const askDiscard = () =>
    Alert.alert('Discard workout?', 'Nothing from this workout will be saved.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: async () => {
          await discard();
          router.back();
        },
      },
    ]);

  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={insets.top + 56} style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen
        options={{
          title: 'Workout',
          headerRight: () => (
            <Pressable onPress={askFinish} disabled={busy} hitSlop={10} style={{ backgroundColor: C.good, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 6 }}>
              <Text style={{ color: '#0B2016', fontWeight: '700' }}>Finish</Text>
            </Pressable>
          ),
        }}
      />
      <RestBanner w={active} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 160 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={t.muted}>Time</Text>
          <Clock startedMs={active.startedMs} />
        </View>
        <TextInput
          style={[inputStyle, { fontSize: 18, fontWeight: '600' }]}
          value={active.name}
          onChangeText={(v) => update((cur) => ({ ...cur, name: v }))}
          placeholder="Workout name"
          placeholderTextColor={C.faint}
        />
        <Text style={t.small}>
          Tap ✓ to tick a set; empty fields use the grey value (the routine&apos;s target, or last time). Tap a set number to mark it warm-up (W), drop (D) or failure (F); hold it to delete the set.
        </Text>
        {error && <Text style={t.error}>{error}</Text>}
        <TargetsCard w={active} />
        {active.exercises.map((e, i) => (
          <ExerciseCard key={e.key} w={active} i={i} previous={previous[e.name] ?? []} onError={setError} />
        ))}
        <Btn label="+ Add exercise" onPress={() => setPicking(true)} />
        <Btn label="Finish workout" onPress={askFinish} disabled={busy} />
        <Btn label="Discard workout" onPress={askDiscard} secondary />
      </ScrollView>
      <ExercisePicker
        visible={picking}
        library={library}
        recent={recent}
        onClose={() => setPicking(false)}
        onCreate={addCustom}
        onPick={(def) => update((cur) => addExercise(cur, def, loaded ? previousValues(loaded.workouts, def.name, cur.unit).length : 1))}
      />
    </KeyboardAvoidingView>
  );
}
