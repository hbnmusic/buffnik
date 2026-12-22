import { router, Stack } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Alert, Keyboard, KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, TextInput, View, type HostInstance } from 'react-native';

import type { ExerciseKind } from '@/data/exercises';
import {
  addExercise,
  addSet,
  addWarmups,
  adjustRest,
  differsFromRoutine,
  distanceUnit,
  doneSetCount,
  formatTime,
  formatWeight,
  leaveSuperset,
  makeSuperset,
  moveExercise,
  previousValues,
  removeExercise,
  removeSet,
  replaceExercise,
  resolvedValues,
  restRemainingSec,
  routineFromWorkout,
  setExerciseNote,
  setLabel,
  setRest,
  setTag,
  skipRest,
  startRest,
  suggestionFor,
  forgottenEnd,
  toggleSet,
  updateRoutineFromWorkout,
  updateSet,
  warmupSets,
  type ActiveWorkout,
  type PreviousSet,
  type LogExercise,
  type SetValues,
} from '@/data/workoutLog';
import { CONFIG } from '@/engine';
import type { WeightUnit } from '@/data/strongCsv';
import { useGame } from '@/state/GameProvider';
import type { FinishSummary } from '@/state/service';
import { CLOCK_TICK_MS, useNow, useWorkout } from '@/state/WorkoutProvider';
import { ExercisePicker } from '@/ui/ExercisePicker';
import { Btn, C, Card, Chip, Row, t } from '@/ui/theme';
import { Icon } from '@/ui/icons';
import { WorkoutMeter } from '@/ui/WorkoutMeter';
import { useTactics } from '@/ui/useTactics';
import { inferType, sessionTargets, workoutMeter } from '@/data/sessionMeter';
import { measure, MENU_BG, PopMenu, type Anchor, type MenuItem } from '@/ui/PopMenu';
import { weightStep } from '@/data/coaching';
import { applyTargets, FEELING_LABEL, type Feeling } from '@/data/coaching';
import { targetsPrompt } from '@/data/aiPrompts';
import { defaultPlan } from '@/data/training';
import { sharePrompt } from '@/ui/sharePrompt';
import { useExercises } from '@/ui/useExercises';

/** Strong's workout-screen colours, used on this screen only. */
const S = {
  bg: '#2A3036',
  line: '#22282D',
  text: '#FFFFFF',
  muted: '#9AA3AB',
  faint: '#7D868E',
  blue: '#3FA2F7',
  blueDark: '#2E4A63',
  green: '#2FD06F',
  greenRow: '#2C5A45',
  greenLine: '#2F6B50',
  input: '#3B4248',
  red: '#FF5A5F',
  warmup: '#F5A623',
  drop: '#B48CFF',
};

const TAG_COLOR: Record<string, string> = { warmup: S.warmup, drop: S.drop, failure: S.red };

/** "135 lb × 8", "-70 lb × 6", "8 reps", "5:00 · 1.2 mi": the PREVIOUS column. */
function describe(v: SetValues, kind: ExerciseKind, unit: WeightUnit): string {
  if (kind === 'duration') return v.seconds ? formatTime(v.seconds) : '—';
  if (kind === 'cardio') return [v.seconds ? formatTime(v.seconds) : null, v.distance ? `${v.distance} ${distanceUnit(unit)}` : null].filter(Boolean).join(' · ') || '—';
  if (!v.reps) return '—';
  if (kind === 'assisted') return v.weight ? `-${v.weight} ${unit} × ${v.reps}` : `${v.reps} reps`;
  if (kind === 'bodyweight') return v.weight ? `+${v.weight} ${unit} × ${v.reps}` : `${v.reps} reps`;
  return `${v.weight ?? 0} ${unit} × ${v.reps}`;
}

function columns(kind: ExerciseKind, unit: WeightUnit): [string, string | null] {
  const u = unit.toUpperCase();
  switch (kind) {
    case 'weight':
      return [u, 'REPS'];
    case 'bodyweight':
      return [`(+${u})`, 'REPS'];
    case 'assisted':
      return [`(-${u})`, 'REPS'];
    case 'duration':
      return ['TIME', null];
    case 'cardio':
      return ['TIME', distanceUnit(unit).toUpperCase()];
  }
}

const restChoices = CONFIG.training.restChoicesSec as readonly number[];
const restLabel = (sec: number) => (sec > 0 ? formatTime(sec) : 'Off');

type OpenMenu = { anchor: Anchor; items: MenuItem[] } | null;
type Editing = { title: string; initial: string; onSave: (text: string) => void } | null;

const cellBox = { flex: 1, height: 38, borderRadius: 8, color: S.text, fontSize: 19, textAlign: 'center' as const, paddingVertical: 0 };
const caps = { color: S.text, fontSize: 13, fontWeight: '700' as const, letterSpacing: 1.6 };

/** The thin line under a set with its rest time; under the set that started the rest, the live countdown. */
function RestLine({ w, e, s, done, onMenu }: { w: ActiveWorkout; e: LogExercise; s: number; done: boolean; onMenu: (m: OpenMenu) => void }) {
  const { update } = useWorkout();
  const ref = useRef<HostInstance>(null);
  const live = w.restEndsMs !== undefined && w.restSet?.key === e.key && w.restSet.s === s;
  if (live) return <LiveRest w={w} />;
  const color = done ? S.green : S.blue;
  const lineColor = done ? S.greenLine : S.blueDark;
  return (
    <Pressable
      ref={ref}
      hitSlop={4}
      onPress={() =>
        measure(ref.current, (anchor) =>
          onMenu({
            anchor,
            items: restChoices.map((sec) => ({
              label: `${restLabel(sec)}${sec === e.restSec ? '  ✓' : ''}`,
              onPress: () => update((cur) => setRest(cur, cur.exercises.findIndex((x) => x.key === e.key), sec)),
            })),
          }),
        )
      }
      style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, height: 24 }}
    >
      <View style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: lineColor }} />
      <Text style={{ color, fontSize: 15, fontVariant: ['tabular-nums'] }}>{formatTime(e.restSec)}</Text>
      <View style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: lineColor }} />
    </Pressable>
  );
}

/** The running rest: a blue bar that empties, with the time left. Tap for −15 s, +15 s or skip. */
function LiveRest({ w }: { w: ActiveWorkout }) {
  const { update } = useWorkout();
  const now = useNow(process.env.EXPO_PUBLIC_UI_TEST === '1' ? CLOCK_TICK_MS : 250);
  const left = restRemainingSec(w, now);
  const [menu, setMenu] = useState<Anchor | null>(null);
  const ref = useRef<HostInstance>(null);
  useEffect(() => {
    if (w.restEndsMs && left === 0) update((cur) => skipRest(cur));
  }, [left, w.restEndsMs, update]);
  if (!w.restEndsMs || left === 0) return null;
  const total = w.restTotalSec ?? left;
  const share = Math.max(0, Math.min(1, ((w.restEndsMs - now) / 1000) / total));
  return (
    <View style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
      <Pressable ref={ref} onPress={() => measure(ref.current, setMenu)} style={{ height: 40, borderRadius: 8, backgroundColor: S.blueDark, overflow: 'hidden', justifyContent: 'center' }}>
        <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${share * 100}%`, backgroundColor: S.blue }} />
        <Text importantForAccessibility="no-hide-descendants" style={{ color: S.text, fontSize: 24, fontWeight: '600', textAlign: 'center', fontVariant: ['tabular-nums'], textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 3 }}>
          {formatTime(left)}
        </Text>
      </Pressable>
      <PopMenu anchor={menu} onClose={() => setMenu(null)} items={restControls(update)} />
    </View>
  );
}

function restControls(update: (fn: (cur: ActiveWorkout) => ActiveWorkout) => void): MenuItem[] {
  return [
    { label: '−15 seconds', onPress: () => update((cur) => adjustRest(cur, -15, Date.now())) },
    { label: '+15 seconds', onPress: () => update((cur) => adjustRest(cur, 15, Date.now())) },
    { label: 'Skip rest', icon: 'close', danger: true, divider: true, onPress: () => update((cur) => skipRest(cur)) },
  ];
}

function SetRow({
  w,
  i,
  s,
  previous,
  onError,
  onMenu,
  showRest,
}: {
  w: ActiveWorkout;
  i: number;
  s: number;
  previous: PreviousSet[];
  onError: (msg: string | null) => void;
  onMenu: (m: OpenMenu) => void;
  showRest: boolean;
}) {
  const { update } = useWorkout();
  const labelRef = useRef<HostInstance>(null);
  const e = w.exercises[i];
  const x = e.sets[s];
  const { prev, placeholder: ph } = suggestionFor(e, s, previous);
  const timed = e.kind === 'duration' || e.kind === 'cardio';
  const firstKey = timed ? 'time' : 'weight';
  const firstValue = timed ? x.time : x.weight;
  const firstPh = timed ? (ph.seconds ? formatTime(ph.seconds) : '0:00') : ph.weight !== undefined ? String(ph.weight) : e.kind === 'weight' ? '0' : '';
  const second = e.kind !== 'duration';
  const secondKey = e.kind === 'cardio' ? 'distance' : 'reps';
  const secondValue = e.kind === 'cardio' ? x.distance : x.reps;
  const secondPh = e.kind === 'cardio' ? (ph.distance !== undefined ? String(ph.distance) : '') : ph.reps !== undefined ? String(ph.reps) : '0';
  const live = w.restEndsMs !== undefined && w.restSet?.key === e.key && w.restSet.s === s;
  const box = { ...cellBox, backgroundColor: x.done ? 'transparent' : S.input };

  const tagMenu = () =>
    measure(labelRef.current, (anchor) =>
      onMenu({
        anchor,
        items: [
          { label: 'Warm-up set', onPress: () => update((cur) => setTag(cur, i, s, 'warmup')) },
          { label: 'Drop set', onPress: () => update((cur) => setTag(cur, i, s, 'drop')) },
          { label: 'Failure set', onPress: () => update((cur) => setTag(cur, i, s, 'failure')) },
          ...(x.tag ? [{ label: 'Normal set', onPress: () => update((cur) => setTag(cur, i, s, undefined)) }] : []),
          { label: 'Remove set', icon: 'close' as const, danger: true, divider: true, onPress: () => update((cur) => removeSet(cur, i, s)) },
        ],
      }),
    );

  const tick = () => {
    Keyboard.dismiss();
    let reason: string | null = null;
    update((cur) => {
      const r = toggleSet(cur, i, s, ph, Date.now());
      if (r.ok) return r.workout;
      reason = r.reason;
      return cur;
    });
    onError(reason ? `${e.name}, set ${setLabel(e, s)}: ${reason}` : null);
  };

  return (
    <>
      <View style={{ backgroundColor: x.done ? S.greenRow : 'transparent' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, height: 52 }}>
          <Pressable ref={labelRef} onPress={tagMenu} hitSlop={6} style={{ width: 34, alignItems: 'center' }} accessibilityLabel={`Set ${setLabel(e, s)} options`}>
            <Text style={{ color: x.tag ? TAG_COLOR[x.tag] : S.text, fontSize: 19, fontWeight: x.tag ? '700' : '400' }}>{setLabel(e, s)}</Text>
          </Pressable>
          <Text style={{ flex: 1.25, color: x.done ? S.text : S.faint, fontSize: 17, textAlign: 'center' }} numberOfLines={1}>
            {prev ? describe(prev, e.kind, w.unit) : '—'}
          </Text>
          <TextInput
            style={box}
            value={firstValue}
            onChangeText={(v) => update((cur) => updateSet(cur, i, s, { [firstKey]: v }))}
            placeholder={firstPh}
            placeholderTextColor={x.done ? S.text : S.muted}
            keyboardType={firstKey === 'time' ? 'numbers-and-punctuation' : 'decimal-pad'}
            selectTextOnFocus
          />
          {second && (
            <TextInput
              style={box}
              value={secondValue}
              onChangeText={(v) => update((cur) => updateSet(cur, i, s, { [secondKey]: v }))}
              placeholder={secondPh}
              placeholderTextColor={x.done ? S.text : S.muted}
              keyboardType={secondKey === 'reps' ? 'number-pad' : 'decimal-pad'}
              selectTextOnFocus
            />
          )}
          <Pressable
            onPress={tick}
            style={{ width: 40, height: 38, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: x.done ? S.green : S.input }}
            accessibilityLabel={x.done ? 'Untick set' : 'Tick set'}
          >
            <Icon name="check" size={24} color={x.done ? '#FFFFFF' : S.muted} strokeWidth={2.4} />
          </Pressable>
        </View>
        {showRest && !live && <RestLine w={w} e={e} s={s} done={x.done} onMenu={onMenu} />}
      </View>
      {showRest && live && <RestLine w={w} e={e} s={s} done={x.done} onMenu={onMenu} />}
    </>
  );
}

function ExerciseBlock({
  w,
  i,
  previous,
  sticky,
  onError,
  onMenu,
  onEdit,
  onReplace,
}: {
  w: ActiveWorkout;
  i: number;
  previous: PreviousSet[];
  sticky?: string;
  onError: (msg: string | null) => void;
  onMenu: (m: OpenMenu) => void;
  onEdit: (e: Editing) => void;
  onReplace: (i: number) => void;
}) {
  const { update } = useWorkout();
  const { saveSticky } = useGame();
  const dotsRef = useRef<HostInstance>(null);
  const e: LogExercise = w.exercises[i];
  const [first, second] = columns(e.kind, w.unit);
  const nextInGroup = e.group !== undefined && w.exercises[i + 1]?.group === e.group;
  const groupLetter = e.group !== undefined ? String.fromCharCode(65 + new Set(w.exercises.slice(0, i + 1).map((x) => x.group).filter(Boolean)).size - 1) : null;
  const openCharts = () => router.push({ pathname: '/exercise', params: { name: e.name } });

  const remove = () => {
    if (!e.sets.some((x) => x.done)) return update((cur) => removeExercise(cur, i));
    Alert.alert('Remove exercise?', `${e.name} has ticked sets. They will not be saved.`, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => update((cur) => removeExercise(cur, i)) },
    ]);
  };

  const warmups = () => {
    if (e.kind !== 'weight') return onError('Warm-up sets are worked out from a working weight, so they are for weighted exercises.');
    const k = e.sets.findIndex((x) => x.tag !== 'warmup');
    if (k === -1) return onError('Add a working set first.');
    const v = resolvedValues(e.sets[k], suggestionFor(e, k, previous).placeholder);
    if (!v.weight) return onError(`Enter the working weight for ${e.name} first.`);
    const sets = warmupSets(v.weight, e.name, w.unit, weightStep(e.name, w.unit));
    if (sets.length === 0) return onError('The working weight is too light for warm-up sets.');
    onError(null);
    update((cur) => addWarmups(cur, i, sets));
  };

  const at = (then: (a: Anchor) => void) => measure(dotsRef.current, then);
  const sub = (items: MenuItem[]) => at((anchor) => onMenu({ anchor, items }));
  const others = w.exercises.map((x, k) => ({ x, k })).filter(({ k }) => k !== i);

  const openMenu = () =>
    at((anchor) =>
      onMenu({
        anchor,
        items: [
          {
            label: e.note ? 'Edit note' : 'Add note',
            icon: 'note',
            onPress: () => onEdit({ title: `Note for ${e.name} (this workout)`, initial: e.note ?? '', onSave: (text) => update((cur) => setExerciseNote(cur, i, text)) }),
          },
          {
            label: sticky ? 'Edit sticky note' : 'Add sticky note',
            icon: 'pin',
            onPress: () => onEdit({ title: `Sticky note for ${e.name} (shown every time)`, initial: sticky ?? '', onSave: (text) => void saveSticky(e.name, text) }),
          },
          { label: 'Add warm-up sets', icon: 'warmup', onPress: warmups },
          {
            label: 'Update rest timers',
            icon: 'timer',
            onPress: () =>
              sub(restChoices.map((sec) => ({ label: `${restLabel(sec)}${sec === e.restSec ? '  ✓' : ''}`, onPress: () => update((cur) => setRest(cur, i, sec)) }))),
          },
          { label: 'Replace exercise', icon: 'replace', divider: true, onPress: () => onReplace(i) },
          {
            label: e.group !== undefined ? 'Remove from superset' : 'Create superset',
            icon: 'superset',
            onPress: () => {
              if (e.group !== undefined) return update((cur) => leaveSuperset(cur, i));
              if (others.length === 0) return onError('Add another exercise first, then pair them as a superset.');
              sub(others.map(({ x, k }) => ({ label: x.name, onPress: () => update((cur) => makeSuperset(cur, i, k)) })));
            },
          },
          {
            label: 'Preferences',
            icon: 'sliders',
            divider: true,
            onPress: () =>
              sub([
                ...(i > 0 ? [{ label: 'Move up', icon: 'up' as const, onPress: () => update((cur) => moveExercise(cur, i, -1)) }] : []),
                ...(i < w.exercises.length - 1 ? [{ label: 'Move down', icon: 'down' as const, onPress: () => update((cur) => moveExercise(cur, i, 1)) }] : []),
                { label: 'Charts and records', icon: 'chart' as const, onPress: openCharts },
              ]),
          },
          { label: 'Remove exercise', icon: 'close', danger: true, divider: true, onPress: remove },
        ],
      }),
    );

  return (
    <View style={{ marginTop: 18, borderLeftWidth: e.group !== undefined ? 3 : 0, borderLeftColor: S.drop }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, paddingRight: 8 }}>
        <Pressable onPress={openCharts} style={{ flex: 1 }}>
          <Text style={{ color: S.blue, fontSize: 21, fontWeight: '600' }}>
            {groupLetter ? <Text style={{ color: S.drop }}>{groupLetter}{'  '}</Text> : null}
            {e.name}
          </Text>
        </Pressable>
        <Pressable onPress={openCharts} accessibilityLabel={`${e.name} charts`} style={{ backgroundColor: '#2F3E4C', borderRadius: 10, width: 48, height: 32, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="chart" size={20} color={S.blue} />
        </Pressable>
        <Pressable ref={dotsRef} onPress={openMenu} hitSlop={8} accessibilityLabel={`${e.name} options`} style={{ width: 44, height: 32, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="dots" size={22} color={S.blue} />
        </Pressable>
      </View>
      {sticky ? (
        <Text style={{ color: S.warmup, fontSize: 15, paddingHorizontal: 16, paddingTop: 6 }}>📌 {sticky}</Text>
      ) : null}
      {e.note ? <Text style={{ color: S.muted, fontSize: 15, paddingHorizontal: 16, paddingTop: 6 }}>{e.note}</Text> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, height: 40, marginTop: 6 }}>
        <Text style={[caps, { width: 34, textAlign: 'center' }]}>SET</Text>
        <Text style={[caps, { flex: 1.25, textAlign: 'center' }]} numberOfLines={1} adjustsFontSizeToFit>
          PREVIOUS
        </Text>
        <Text style={[caps, { flex: 1, textAlign: 'center' }]}>{first}</Text>
        {second && <Text style={[caps, { flex: 1, textAlign: 'center' }]}>{second}</Text>}
        <View style={{ width: 40, alignItems: 'center' }}>
          <Icon name="check" size={20} color={S.text} />
        </View>
      </View>
      {e.sets.map((_, s) => (
        <SetRow key={s} w={w} i={i} s={s} previous={previous} onError={onError} onMenu={onMenu} showRest={e.restSec > 0 && !nextInGroup} />
      ))}
      <Pressable onPress={() => update((cur) => addSet(cur, i))} style={{ paddingVertical: 14, alignItems: 'center' }}>
        <Text style={{ color: S.blue, fontSize: 17, fontWeight: '700', letterSpacing: 1.6 }}>{e.restSec > 0 && !nextInGroup ? `ADD SET (${formatTime(e.restSec)})` : 'ADD SET'}</Text>
      </Pressable>
    </View>
  );
}

/** How long the workout has been going (m:ss, or h:mm:ss past an hour). It redraws only itself. */
function Clock({ startedMs, style }: { startedMs: number; style: object }) {
  const now = useNow(CLOCK_TICK_MS);
  return <Text style={[{ fontVariant: ['tabular-nums'] }, style]}>{formatTime(Math.floor((now - startedMs) / 1000))}</Text>;
}

/** The timer button at the top: shows the rest left while one runs; otherwise starts a rest by hand. */
function TimerButton({ w, onMenu }: { w: ActiveWorkout; onMenu: (m: OpenMenu) => void }) {
  const { update } = useWorkout();
  const ref = useRef<HostInstance>(null);
  const now = useNow(process.env.EXPO_PUBLIC_UI_TEST === '1' ? CLOCK_TICK_MS : 500);
  const left = restRemainingSec(w, now);
  const running = left > 0;
  return (
    <Pressable
      ref={ref}
      accessibilityLabel="Rest timer"
      onPress={() =>
        measure(ref.current, (anchor) =>
          onMenu({
            anchor,
            items: running
              ? restControls(update)
              : restChoices.filter((x) => x > 0).map((sec) => ({ label: `Rest ${formatTime(sec)}`, onPress: () => update((cur) => startRest(cur, sec, Date.now())) })),
          }),
        )
      }
      style={{ minWidth: 52, height: 44, paddingHorizontal: 10, borderRadius: 10, backgroundColor: running ? S.blueDark : S.input, alignItems: 'center', justifyContent: 'center' }}
    >
      {running ? (
        <Text style={{ color: S.blue, fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{formatTime(left)}</Text>
      ) : (
        <Icon name="timer" size={24} color={S.text} />
      )}
    </Pressable>
  );
}

/** A small editor for notes (exercise note, sticky note, workout note). */
function NoteEditor({ editing, onClose }: { editing: Editing; onClose: () => void }) {
  const [text, setText] = useState('');
  useEffect(() => setText(editing?.initial ?? ''), [editing]);
  if (!editing) return null;
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 }}>
        <View style={{ backgroundColor: MENU_BG, borderRadius: 14, padding: 16, gap: 12 }}>
          <Text style={{ color: S.text, fontSize: 17, fontWeight: '600' }}>{editing.title}</Text>
          <TextInput
            value={text}
            onChangeText={setText}
            autoFocus
            multiline
            placeholder="Note"
            placeholderTextColor={S.muted}
            style={{ backgroundColor: S.input, color: S.text, borderRadius: 8, padding: 10, fontSize: 16, minHeight: 80, textAlignVertical: 'top' }}
          />
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 24 }}>
            <Pressable onPress={onClose} hitSlop={8}>
              <Text style={{ color: S.muted, fontSize: 16, fontWeight: '700', letterSpacing: 1.2 }}>CANCEL</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                editing.onSave(text);
                onClose();
              }}
              hitSlop={8}
            >
              <Text style={{ color: S.blue, fontSize: 16, fontWeight: '700', letterSpacing: 1.2 }}>SAVE</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function TargetsCard({ w, onClose }: { w: ActiveWorkout; onClose: () => void }) {
  const { loaded } = useGame();
  const { update } = useWorkout();
  const { library } = useExercises();
  const [feeling, setFeeling] = useState<Feeling>('maintain');
  const goals = (loaded?.plan ?? defaultPlan()).goals;
  if (!loaded || w.exercises.length === 0) return null;
  return (
    <Card title="Targets for today" style={{ marginHorizontal: 16, marginTop: 12 }}>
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
          onClose();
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
  const { tactics } = useTactics(loaded?.plan, loaded);
  const rating = useMemo(() => {
    if (!loaded) return null;
    const plan = loaded.plan ?? defaultPlan();
    return workoutMeter(finished, sessionTargets(plan, inferType(finished, plan), tactics));
  }, [loaded, finished, tactics]);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }}>
      <Card title="Workout saved">
        <Row left="Length" right={`${s.minutes} min`} />
        <Row left="Sets" right={String(s.sets)} />
        {rating && <Row left="Rating" right={`${rating.label} (${Math.round(rating.total * 100)}%)`} rightColor={rating.level >= 4 ? C.good : C.body} />}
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
  const [picking, setPicking] = useState<{ replace?: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<{ s: FinishSummary; w: ActiveWorkout } | null>(null);
  const [menu, setMenu] = useState<OpenMenu>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [targets, setTargets] = useState(false);
  const titleDots = useRef<HostInstance>(null);
  const insets = useSafeAreaInsets();
  useKeepAwake();

  const names = active?.exercises.map((e) => e.name).join('|') ?? '';
  const previous = useMemo(() => {
    const out: Record<string, PreviousSet[]> = {};
    if (!active || !loaded) return out;
    for (const e of active.exercises) out[e.name] = previousValues(loaded.workouts, e.name, active.unit);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [names, loaded?.workouts, active?.unit]);

  if (summary) {
    return (
      <>
        <Stack.Screen options={{ headerShown: true, title: 'Workout saved', headerRight: () => null }} />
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

  const doFinish = async (endMs?: number) => {
    setBusy(true);
    setError(null);
    const copy = active;
    try {
      const s = await finish(endMs);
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
      setError('Tick at least one set, or cancel the workout.');
      return;
    }
    const now = Date.now();
    const ended = forgottenEnd(active, now);
    if (ended !== null) {
      const len = (ms: number) => formatTime(Math.round((ms - active.startedMs) / 60_000) * 60);
      Alert.alert(
        'When did you finish?',
        `Your last set was ${formatTime(Math.round((now - ended) / 60_000) * 60)} ago.${unticked > 0 ? ` ${unticked} unticked set${unticked === 1 ? '' : 's'} will not be saved.` : ''}`,
        [
          { text: 'Keep going', style: 'cancel' },
          { text: `Now (${len(now)})`, onPress: () => void doFinish() },
          { text: `At my last set (${len(ended)})`, onPress: () => void doFinish(ended) },
        ],
      );
      return;
    }
    if (unticked === 0) return void doFinish();
    Alert.alert('Finish workout?', `${unticked} set${unticked === 1 ? ' is' : 's are'} not ticked and will not be saved.`, [
      { text: 'Keep going', style: 'cancel' },
      { text: 'Finish', onPress: () => void doFinish() },
    ]);
  };

  const askDiscard = () =>
    Alert.alert('Cancel workout?', 'Nothing from this workout will be saved.', [
      { text: 'Keep going', style: 'cancel' },
      {
        text: 'Cancel workout',
        style: 'destructive',
        onPress: async () => {
          await discard();
          router.back();
        },
      },
    ]);

  const workoutMenu = () =>
    measure(titleDots.current, (anchor) =>
      setMenu({
        anchor,
        items: [
          {
            label: active.note ? 'Edit workout note' : 'Add workout note',
            icon: 'note',
            onPress: () =>
              setEditing({
                title: 'Workout note',
                initial: active.note ?? '',
                onSave: (text) =>
                  update((cur) => {
                    const { note: _n, ...rest } = cur;
                    return text.trim() ? { ...rest, note: text } : rest;
                  }),
              }),
          },
          ...(active.exercises.length > 0 ? [{ label: 'Targets for today', icon: 'chart' as const, onPress: () => setTargets(true) }] : []),
          { label: 'Cancel workout', icon: 'close', danger: true, divider: true, onPress: askDiscard },
        ],
      }),
    );

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: S.bg }}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={{ paddingTop: insets.top, backgroundColor: S.bg, borderBottomWidth: 1, borderBottomColor: S.line }}>
        <View style={{ height: 60, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 12 }}>
          <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel="Minimise workout" style={{ width: 40, alignItems: 'center' }}>
            <Icon name="chevronDown" size={28} color={S.text} />
          </Pressable>
          <TimerButton w={active} onMenu={setMenu} />
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Clock startedMs={active.startedMs} style={{ color: '#C9D0D6', fontSize: 19 }} />
          </View>
          <Pressable onPress={askFinish} disabled={busy} hitSlop={10} style={{ paddingHorizontal: 6 }}>
            <Text style={{ color: S.blue, fontSize: 19, fontWeight: '700', letterSpacing: 1.6 }}>FINISH</Text>
          </Pressable>
        </View>
      </View>
      <WorkoutMeter w={active} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 16, paddingBottom: 200 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 8 }}>
          <TextInput
            style={{ flexShrink: 1, color: S.text, fontSize: 26, fontWeight: '700', padding: 0 }}
            value={active.name}
            onChangeText={(v) => update((cur) => ({ ...cur, name: v }))}
            placeholder="Workout name"
            placeholderTextColor={S.muted}
          />
          <Pressable ref={titleDots} onPress={workoutMenu} hitSlop={8} accessibilityLabel="Workout options" style={{ paddingHorizontal: 8, paddingVertical: 6 }}>
            <Icon name="dots" size={22} color={S.blue} />
          </Pressable>
        </View>
        <Clock startedMs={active.startedMs} style={{ color: S.muted, fontSize: 19, paddingHorizontal: 16, marginTop: 6 }} />
        {active.note ? (
          <Pressable onPress={() => workoutMenu()}>
            <Text style={{ color: S.muted, fontSize: 15, paddingHorizontal: 16, marginTop: 8 }}>{active.note}</Text>
          </Pressable>
        ) : null}
        {error && <Text style={{ color: S.red, fontSize: 15, paddingHorizontal: 16, marginTop: 10 }}>{error}</Text>}
        {targets && <TargetsCard w={active} onClose={() => setTargets(false)} />}
        {active.exercises.map((e, i) => (
          <ExerciseBlock
            key={e.key}
            w={active}
            i={i}
            previous={previous[e.name] ?? []}
            sticky={loaded?.stickyNotes[e.name]}
            onError={setError}
            onMenu={setMenu}
            onEdit={setEditing}
            onReplace={(k) => setPicking({ replace: k })}
          />
        ))}
        <View style={{ paddingHorizontal: 16, gap: 12, marginTop: 24 }}>
          <Pressable onPress={() => setPicking({})} style={{ backgroundColor: S.blueDark, borderRadius: 10, paddingVertical: 14, alignItems: 'center' }}>
            <Text style={{ color: S.blue, fontSize: 17, fontWeight: '700', letterSpacing: 1.6 }}>ADD EXERCISES</Text>
          </Pressable>
          <Pressable onPress={askDiscard} style={{ backgroundColor: '#4A2D32', borderRadius: 10, paddingVertical: 14, alignItems: 'center' }}>
            <Text style={{ color: S.red, fontSize: 17, fontWeight: '700', letterSpacing: 1.6 }}>CANCEL WORKOUT</Text>
          </Pressable>
        </View>
      </ScrollView>
      <PopMenu anchor={menu?.anchor ?? null} items={menu?.items ?? []} onClose={() => setMenu(null)} />
      <NoteEditor editing={editing} onClose={() => setEditing(null)} />
      <ExercisePicker
        visible={picking !== null}
        library={library}
        recent={recent}
        onClose={() => setPicking(null)}
        onCreate={addCustom}
        onPick={(def) => {
          const k = picking?.replace;
          if (k !== undefined) update((cur) => replaceExercise(cur, k, def));
          else
            update((cur) => {
              const last = loaded ? previousValues(loaded.workouts, def.name, cur.unit) : [];
              const warm = last.filter((x) => x.warmup).length;
              return addExercise(cur, def, last.length - warm, undefined, warm);
            });
        }}
      />
    </KeyboardAvoidingView>
  );
}
