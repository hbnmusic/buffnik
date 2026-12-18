import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';

import { fillRest, GROUP_LABEL, inferType, sessionTargets, workoutMeter, type FillPlan, type Meter } from '@/data/sessionMeter';
import { currentGym, defaultPlan, SESSION_LABEL, SESSION_TYPES, type SessionType } from '@/data/training';
import { addPlannedExercise, addPlannedSets, formatTime, type ActiveWorkout } from '@/data/workoutLog';
import type { ExerciseDef } from '@/data/exercises';
import { CONFIG } from '@/engine/config';
import { useGame } from '@/state/GameProvider';
import { useWorkout } from '@/state/WorkoutProvider';
import { useExercises } from './useExercises';
import { useTactics } from './useTactics';

const S = { bg: '#2A3036', card: '#262C32', text: '#FFFFFF', muted: '#9AA3AB', blue: '#3FA2F7', blueDark: '#2E4A63', green: '#2FD06F', gold: '#FFD166', orange: '#F5A623', input: '#3B4248' };
const bonusCoins = (points: number) => Math.round(points * CONFIG.weights.volume * CONFIG.coinsPerXp);
const LEVEL_COLOR = [S.muted, S.muted, S.blue, S.orange, S.green, S.gold];
/** The bar runs to 130% of the targets, the "blown out of the water" mark. */
const BAR_MAX = 1.3;

function Bar({ value, color, height = 8, mark }: { value: number; color: string; height?: number; mark?: number }) {
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: S.input, overflow: 'hidden', flex: 1 }}>
      <View style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, height, backgroundColor: color, borderRadius: height / 2 }} />
      {mark !== undefined && <View style={{ position: 'absolute', left: `${mark * 100}%`, top: 0, bottom: 0, width: 2, backgroundColor: S.text, opacity: 0.6 }} />}
    </View>
  );
}

/** How the workout is going against today's targets; fills as sets are ticked. Tap for detail and "Fill the rest". */
export function WorkoutMeter({ w }: { w: ActiveWorkout }) {
  const { loaded } = useGame();
  const { update } = useWorkout();
  const { library } = useExercises();
  const plan = loaded?.plan ?? defaultPlan();
  const { tactics } = useTactics(loaded?.plan, loaded);
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<{ plan: FillPlan; minutes: number; seed: number } | null>(null);

  const type = inferType(w, plan);
  const targets = useMemo(() => sessionTargets(plan, type, tactics), [plan, type, tactics]);
  const meter: Meter = workoutMeter(w, targets);
  const color = LEVEL_COLOR[meter.level];

  const makeFill = (minutes: number, seed: number) =>
    setPreview({
      minutes,
      seed,
      plan: fillRest({ workout: w, targets, plan, gym: currentGym(plan), library, history: loaded?.workouts ?? [], tactics, minutesLeft: minutes, seed }),
    });

  const defLookup = (name: string, kind: ExerciseDef['kind']): ExerciseDef => library.find((d) => d.name === name) ?? { name, kind, group: 'Other' };

  const apply = (p: FillPlan) =>
    update((cur) => {
      let out = cur;
      for (const a of p.actions) {
        if (a.kind === 'more' && a.index !== undefined && out.exercises[a.index]?.name === a.name) out = addPlannedSets(out, a.index, a.sets);
        else if (a.kind !== 'more') out = addPlannedExercise(out, defLookup(a.name, a.exerciseKind), a.sets, a.seconds !== undefined ? { seconds: a.seconds } : { reps: a.reps }, a.restSec);
      }
      return out;
    });

  const elapsedMin = (Date.now() - w.startedMs) / 60_000;
  const defaultLeft = Math.max(10, Math.round((plan.minutes - elapsedMin) / 5) * 5);

  return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: '#22282D' }}>
      <Pressable onPress={() => setOpen(!open)} accessibilityLabel="Workout meter" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8 }}>
        <Text style={{ color, fontSize: 14, fontWeight: '700', width: 112 }} numberOfLines={1}>
          {meter.label}
        </Text>
        <Bar value={meter.total / BAR_MAX} color={color} mark={1 / BAR_MAX} />
        <Text style={{ color: S.muted, fontSize: 14, width: 44, textAlign: 'right', fontVariant: ['tabular-nums'] }}>{Math.round(meter.total * 100)}%</Text>
      </Pressable>
      {open && (
        <View style={{ paddingHorizontal: 16, paddingBottom: 12, gap: 8 }}>
          <Text style={{ color: S.text, fontSize: 15 }}>{meter.detail}</Text>
          {meter.rows.map((r) => (
            <View key={r.group} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Text style={{ color: S.text, width: 76, fontSize: 14 }}>{GROUP_LABEL[r.group]}</Text>
              <Bar value={r.done / r.target} color={r.done >= r.target ? S.green : S.blue} height={6} />
              <Text style={{ color: S.muted, width: 104, fontSize: 13, textAlign: 'right', fontVariant: ['tabular-nums'] }} numberOfLines={1}>
                {r.group === 'cardio' ? `${Math.round(r.done)}/${r.target} min` : `${Math.round(r.done * 2) / 2}/${r.target}`}
                {r.planned > 0 ? ` +${r.group === 'cardio' ? Math.round(r.planned) : Math.round(r.planned * 2) / 2}` : ''}
              </Text>
            </View>
          ))}
          <Text style={{ color: S.muted, fontSize: 13 }}>
            Sets ticked / today&apos;s target (+ still planned). {targets.basis}.{tactics.notes.length ? ' Adjusted for your goals with a date.' : ''}
          </Text>
          <Text style={{ color: S.gold, fontSize: 13 }}>
            Bonus when you finish: Target hit +{bonusCoins(CONFIG.points.meterBonus.targetHit)} coins · Blown out of the water +{bonusCoins(CONFIG.points.meterBonus.blownOut)} coins. Every working set earns coins too.
          </Text>
          <Text style={{ color: S.muted, fontSize: 13 }}>Measuring against:</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {SESSION_TYPES.map((tp) => (
              <Pressable
                key={tp}
                onPress={() => update((cur) => ({ ...cur, sessionType: tp as SessionType }))}
                style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: tp === type ? S.blueDark : S.input }}
              >
                <Text style={{ color: tp === type ? S.blue : S.muted, fontSize: 13 }}>{SESSION_LABEL[tp]}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable onPress={() => makeFill(defaultLeft, Date.now() % 100_000)} style={{ backgroundColor: S.blueDark, borderRadius: 10, paddingVertical: 12, alignItems: 'center', marginTop: 4 }}>
            <Text style={{ color: S.blue, fontSize: 16, fontWeight: '700', letterSpacing: 1.4 }}>FILL THE REST OF MY WORKOUT</Text>
          </Pressable>
        </View>
      )}
      {preview && (
        <Modal transparent visible animationType="fade" onRequestClose={() => setPreview(null)} statusBarTranslucent>
          <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 16 }}>
            <View style={{ backgroundColor: S.card, borderRadius: 14, padding: 16, gap: 10, maxHeight: '85%' }}>
              <Text style={{ color: S.text, fontSize: 18, fontWeight: '700' }}>{preview.plan.enough ? 'Nothing to add' : 'Fill the rest'}</Text>
              <Text style={{ color: S.muted, fontSize: 14 }}>Time left:</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {[10, 20, 30, 45, 60].map((m) => (
                  <Pressable key={m} onPress={() => makeFill(m, preview.seed)} style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: m === preview.minutes ? S.blueDark : S.input }}>
                    <Text style={{ color: m === preview.minutes ? S.blue : S.muted }}>{m} min</Text>
                  </Pressable>
                ))}
              </View>
              <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 10 }}>
                {preview.plan.actions.map((a, k) => (
                  <View key={k} style={{ gap: 2 }}>
                    <Text style={{ color: S.text, fontSize: 16 }}>
                      {a.kind === 'more' ? `+${a.sets} set${a.sets > 1 ? 's' : ''} of ${a.name}` : a.kind === 'cardio' ? `${a.name} · ${formatTime(a.seconds ?? 0)}` : `${a.name} · ${a.sets} × ${a.seconds !== undefined ? formatTime(a.seconds) : a.reps}`}
                    </Text>
                    <Text style={{ color: S.muted, fontSize: 13 }}>{a.reason}</Text>
                  </View>
                ))}
              </ScrollView>
              <Text style={{ color: preview.plan.enough ? S.green : S.text, fontSize: 15 }}>{preview.plan.message}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', columnGap: 20, rowGap: 12, marginTop: 4 }}>
                <Pressable onPress={() => setPreview(null)} hitSlop={8}>
                  <Text style={{ color: S.muted, fontSize: 15, fontWeight: '700', letterSpacing: 1.2 }}>{preview.plan.actions.length ? 'CANCEL' : 'CLOSE'}</Text>
                </Pressable>
                {preview.plan.actions.length > 0 && (
                  <>
                    <Pressable onPress={() => makeFill(preview.minutes, preview.seed + 1)} hitSlop={8}>
                      <Text style={{ color: S.blue, fontSize: 15, fontWeight: '700', letterSpacing: 1.2 }}>SHUFFLE</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        apply(preview.plan);
                        setPreview(null);
                        setOpen(false);
                      }}
                      hitSlop={8}
                    >
                      <Text style={{ color: S.green, fontSize: 15, fontWeight: '700', letterSpacing: 1.2 }}>ADD TO WORKOUT</Text>
                    </Pressable>
                  </>
                )}
              </View>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}
