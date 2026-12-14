import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import type { ExerciseKind } from '@/data/exercises';
import { formatTime, kgFrom, kgTo, parseNumber, parseTime, workoutFromRoutine, type Routine, type RoutineExercise } from '@/data/workoutLog';
import { CONFIG } from '@/engine';
import { useGame } from '@/state/GameProvider';
import { useWorkout } from '@/state/WorkoutProvider';
import { ExercisePicker } from '@/ui/ExercisePicker';
import { Btn, C, Card, inputStyle, t } from '@/ui/theme';
import { useExercises } from '@/ui/useExercises';

interface EditExercise {
  key: string;
  name: string;
  kind: ExerciseKind;
  restSec: number;
  sets: number;
  warmupSets: number;
  reps: string;
  weight: string;
  time: string;
}

let n = 0;
const key = () => `e${Date.now().toString(36)}${n++}`;

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const btn = (text: string, v: number) => (
    <Pressable onPress={() => onChange(Math.max(min, Math.min(max, v)))} style={{ backgroundColor: C.card2, borderRadius: 8, width: 34, height: 34, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: C.text, fontSize: 18, fontWeight: '700' }}>{text}</Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Text style={[t.muted, { width: 78 }]}>{label}</Text>
      {btn('−', value - 1)}
      <Text style={{ color: C.text, fontSize: 16, minWidth: 22, textAlign: 'center', fontWeight: '600' }}>{value}</Text>
      {btn('+', value + 1)}
    </View>
  );
}

export default function RoutineEditor() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { loaded, saveRoutineList } = useGame();
  const { active, start } = useWorkout();
  const { library, recent, addCustom } = useExercises();
  const unit = loaded?.strongUnit ?? 'lb';
  const existing = loaded?.routines.find((r) => r.id === id);
  const [name, setName] = useState('');
  const [items, setItems] = useState<EditExercise[]>([]);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [initialised, setInitialised] = useState(false);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (initialised || !loaded) return;
    if (existing) {
      setName(existing.name);
      setItems(
        existing.exercises.map((e) => ({
          key: key(),
          name: e.name,
          kind: e.kind,
          restSec: e.restSec,
          sets: e.sets,
          warmupSets: e.warmupSets ?? 0,
          reps: e.reps ? String(e.reps) : '',
          weight: e.weightKg ? String(Math.round(kgTo(e.weightKg, unit) * 10) / 10) : '',
          time: e.seconds ? formatTime(e.seconds) : '',
        })),
      );
    }
    setInitialised(true);
  }, [initialised, loaded, existing, unit]);

  const patch = (k: string, p: Partial<EditExercise>) => setItems((list) => list.map((x) => (x.key === k ? { ...x, ...p } : x)));
  const move = (i: number, by: number) =>
    setItems((list) => {
      const j = i + by;
      if (j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const build = (): Routine | null => {
    if (!name.trim()) {
      setError('Give the routine a name.');
      return null;
    }
    if (items.length === 0) {
      setError('Add at least one exercise.');
      return null;
    }
    const exercises: RoutineExercise[] = items.map((x) => {
      const reps = parseNumber(x.reps);
      const weight = parseNumber(x.weight);
      const seconds = parseTime(x.time);
      return {
        name: x.name,
        kind: x.kind,
        restSec: x.restSec,
        sets: x.sets,
        ...(x.warmupSets > 0 ? { warmupSets: x.warmupSets } : {}),
        ...(reps && reps > 0 ? { reps: Math.round(reps) } : {}),
        ...(weight && weight > 0 ? { weightKg: Math.round(kgFrom(weight, unit) * 1000) / 1000 } : {}),
        ...(seconds && seconds > 0 ? { seconds } : {}),
      };
    });
    return { id: existing?.id ?? `r${Date.now().toString(36)}`, name: name.trim(), exercises, ...(existing?.note ? { note: existing.note } : {}) };
  };

  const save = async (): Promise<Routine | null> => {
    const r = build();
    if (!r || !loaded) return null;
    const others = loaded.routines.filter((x) => x.id !== r.id);
    const idx = loaded.routines.findIndex((x) => x.id === r.id);
    const list = idx === -1 ? [...others, r] : loaded.routines.map((x) => (x.id === r.id ? r : x));
    await saveRoutineList(list);
    return r;
  };

  const del = () =>
    Alert.alert('Delete routine?', `"${existing?.name}" will be removed. Past workouts are kept.`, [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await saveRoutineList((loaded?.routines ?? []).filter((x) => x.id !== existing?.id));
          router.back();
        },
      },
    ]);

  const startIt = async () => {
    if (active) {
      setError('Finish or discard the workout in progress first.');
      return;
    }
    const r = await save();
    if (!r) return;
    start(workoutFromRoutine(r, Date.now(), unit));
    router.replace('/workout');
  };

  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={insets.top + 56} style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ title: existing ? 'Edit routine' : 'New routine' }} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 120 }}>
        <TextInput style={[inputStyle, { fontSize: 18, fontWeight: '600' }]} value={name} onChangeText={setName} placeholder="Routine name, e.g. Push day" placeholderTextColor={C.faint} />
        <Text style={t.small}>Leave the weight empty to be offered last time&apos;s weight for each set.</Text>
        {items.map((x, i) => {
          const timed = x.kind === 'duration' || x.kind === 'cardio';
          const restIdx = (CONFIG.training.restChoicesSec as readonly number[]).indexOf(x.restSec);
          return (
            <Card key={x.key}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Text style={[t.h2, { flex: 1, fontSize: 16 }]}>{x.name}</Text>
                <Pressable onPress={() => move(i, -1)} hitSlop={8}>
                  <Text style={{ color: C.muted, fontSize: 16 }}>▲</Text>
                </Pressable>
                <Pressable onPress={() => move(i, 1)} hitSlop={8}>
                  <Text style={{ color: C.muted, fontSize: 16 }}>▼</Text>
                </Pressable>
                <Pressable onPress={() => setItems((list) => list.filter((y) => y.key !== x.key))} hitSlop={8}>
                  <Text style={{ color: C.bad, fontSize: 16 }}>✕</Text>
                </Pressable>
              </View>
              <Stepper label="Sets" value={x.sets} min={1} max={20} onChange={(v) => patch(x.key, { sets: v })} />
              {!timed && <Stepper label="Warm-ups" value={x.warmupSets} min={0} max={5} onChange={(v) => patch(x.key, { warmupSets: v })} />}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {timed ? (
                  <TextInput style={[inputStyle, { flex: 1 }]} value={x.time} onChangeText={(v) => patch(x.key, { time: v })} placeholder="Time, e.g. 1:00" placeholderTextColor={C.faint} keyboardType="numbers-and-punctuation" />
                ) : (
                  <>
                    <TextInput style={[inputStyle, { flex: 1 }]} value={x.reps} onChangeText={(v) => patch(x.key, { reps: v })} placeholder="Reps" placeholderTextColor={C.faint} keyboardType="number-pad" />
                    {x.kind !== 'bodyweight' && (
                      <TextInput
                        style={[inputStyle, { flex: 1 }]}
                        value={x.weight}
                        onChangeText={(v) => patch(x.key, { weight: v })}
                        placeholder={x.kind === 'assisted' ? `Help (${unit})` : `Weight (${unit})`}
                        placeholderTextColor={C.faint}
                        keyboardType="decimal-pad"
                      />
                    )}
                  </>
                )}
              </View>
              <Pressable
                onPress={() => {
                  const choices = CONFIG.training.restChoicesSec;
                  patch(x.key, { restSec: choices[(restIdx + 1) % choices.length] });
                }}
                hitSlop={6}
              >
                <Text style={{ color: C.accentSoft, fontSize: 13 }}>{x.restSec > 0 ? `Rest ${formatTime(x.restSec)} (tap to change)` : 'No rest timer (tap to change)'}</Text>
              </Pressable>
            </Card>
          );
        })}
        <Btn label="+ Add exercise" onPress={() => setPicking(true)} secondary />
        {error && <Text style={t.error}>{error}</Text>}
        <Btn
          label="Save routine"
          onPress={async () => {
            setError(null);
            if (await save()) router.back();
          }}
        />
        <Btn label="Save and start workout" onPress={startIt} secondary />
        {existing && <Btn label="Delete routine" onPress={del} secondary />}
      </ScrollView>
      <ExercisePicker
        visible={picking}
        library={library}
        recent={recent}
        onClose={() => setPicking(false)}
        onCreate={addCustom}
        onPick={(def) =>
          setItems((list) => [
            ...list,
            { key: key(), name: def.name, kind: def.kind, restSec: def.kind === 'cardio' ? 0 : CONFIG.training.defaultRestSec, sets: def.kind === 'cardio' ? 1 : 3, warmupSets: 0, reps: '', weight: '', time: '' },
          ])
        }
      />
    </KeyboardAvoidingView>
  );
}
