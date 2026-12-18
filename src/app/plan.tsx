import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { planPrompt } from '@/data/aiPrompts';
import {
  defaultPlan,
  EQUIPMENT,
  EQUIPMENT_LABEL,
  FOCUS_AREAS,
  FOCUS_LABEL,
  GOAL_LABEL,
  goalShares,
  GOALS,
  nextSession,
  planAdvice,
  recommendedPerWeek,
  recommendedRotation,
  SESSION_LABEL,
  SESSION_TYPES,
  type GoalId,
  type TrainingPlan,
} from '@/data/training';
import { useGame } from '@/state/GameProvider';
import { sharePrompt } from '@/ui/sharePrompt';
import { Btn, C, Card, Chip, inputStyle, Row, Screen, t } from '@/ui/theme';
import { useExercises } from '@/ui/useExercises';
import { DatedTargets } from '@/ui/DatedTargets';
import { useTactics } from '@/ui/useTactics';

function Stepper({ value, onChange, min, max, step = 1, suffix = '' }: { value: number; onChange: (v: number) => void; min: number; max: number; step?: number; suffix?: string }) {
  const b = (label: string, v: number) => (
    <Pressable onPress={() => onChange(Math.max(min, Math.min(max, v)))} style={{ backgroundColor: C.card2, borderRadius: 8, width: 34, height: 34, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: C.text, fontSize: 18, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      {b('−', value - step)}
      <Text style={{ color: C.text, fontSize: 16, minWidth: 44, textAlign: 'center', fontWeight: '600' }}>
        {value}
        {suffix}
      </Text>
      {b('+', value + step)}
    </View>
  );
}

/** Long-term strategy: goals with weightings, focus areas, sessions a week, rotation, gyms, reminders and advice. */
export default function PlanScreen() {
  const { loaded, saveTrainingPlan } = useGame();
  const { library } = useExercises();
  const [plan, setPlan] = useState<TrainingPlan | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [editGym, setEditGym] = useState(false);

  useEffect(() => {
    if (loaded && !plan) setPlan(loaded.plan ?? defaultPlan());
  }, [loaded, plan]);
  // A plan saved elsewhere (an AI answer pasted in) replaces what is shown here.
  const savedPlan = loaded?.plan;
  useEffect(() => {
    if (savedPlan) setPlan(savedPlan);
  }, [savedPlan]);

  const { statuses, tactics } = useTactics(plan, loaded);
  if (!loaded || !plan) return <Screen><Text style={t.muted}>Loading…</Text></Screen>;

  const change = (p: Partial<TrainingPlan>) => {
    setSaved(null);
    setPlan({ ...plan, ...p });
  };
  const shares = goalShares(plan.goals);
  const rec = recommendedPerWeek(plan.goals);
  const gym = plan.gyms.find((g) => g.id === plan.gymId) ?? plan.gyms[0];

  const toggleGoal = (g: GoalId) => {
    const has = plan.goals.some((x) => x.goal === g);
    const goals = has ? plan.goals.filter((x) => x.goal !== g) : [...plan.goals, { goal: g, weight: 50 }];
    if (goals.length === 0) return;
    change({ goals });
  };

  const save = async () => {
    await saveTrainingPlan(plan);
    setSaved(loaded.plan ? 'Plan saved.' : 'Plan saved. The Train tab now shows your next session.');
  };

  return (
    <Screen>
      <Card title="Goals">
        <Text style={t.small}>Pick one or more. With several, set how much each matters; the plan blends them.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {GOALS.map((g) => (
            <Chip key={g} label={GOAL_LABEL[g]} selected={plan.goals.some((x) => x.goal === g)} onPress={() => toggleGoal(g)} />
          ))}
        </View>
        {plan.goals.length > 1 &&
          plan.goals.map((g) => (
            <View key={g.goal} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={t.body}>
                {GOAL_LABEL[g.goal]} <Text style={{ color: C.muted }}>({Math.round(shares[g.goal] * 100)}%)</Text>
              </Text>
              <Stepper value={g.weight} min={10} max={100} step={10} onChange={(v) => change({ goals: plan.goals.map((x) => (x.goal === g.goal ? { ...x, weight: v } : x)) })} />
            </View>
          ))}
      </Card>

      <DatedTargets targets={plan.targets ?? []} statuses={statuses} loaded={loaded} onChange={(targets) => change({ targets })} />

      <Card title="Focus areas">
        <Text style={t.small}>Generated sessions add extra work for these on the days that train them.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {FOCUS_AREAS.map((f) => (
            <Chip key={f} label={FOCUS_LABEL[f]} selected={plan.focus.includes(f)} onPress={() => change({ focus: plan.focus.includes(f) ? plan.focus.filter((x) => x !== f) : [...plan.focus, f] })} />
          ))}
        </View>
      </Card>

      <Card title="How often">
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={t.body}>Sessions a week</Text>
          <Stepper value={plan.perWeek} min={1} max={7} onChange={(v) => change({ perWeek: v })} />
        </View>
        <Text style={t.small}>
          {rec + tactics.extraPerWeek} a week suits these goals{tactics.extraPerWeek ? ' and dates' : ''}. Any days: Buffnik reminds you when you are falling behind.
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={t.body}>Minutes a session</Text>
          <Stepper value={plan.minutes} min={20} max={120} step={5} suffix=" min" onChange={(v) => change({ minutes: v })} />
        </View>
        <Chip label={plan.remind ? 'Reminders on' : 'Reminders off'} selected={plan.remind} onPress={() => change({ remind: !plan.remind })} />
        <Text style={t.small}>Reminders come at the daily nudge time set in Settings, and say what is next.</Text>
      </Card>

      <Card title="Rotation">
        <Text style={t.small}>Sessions in order. Whenever you train, do the next one. Tap a session to change its type.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {plan.rotation.map((type, i) => (
            <Chip
              key={i}
              label={`${i + 1}. ${SESSION_LABEL[type]}${i === plan.next % plan.rotation.length ? ' ← next' : ''}`}
              selected={i === plan.next % plan.rotation.length}
              onPress={() => change({ rotation: plan.rotation.map((x, j) => (j === i ? SESSION_TYPES[(SESSION_TYPES.indexOf(x) + 1) % SESSION_TYPES.length] : x)) })}
            />
          ))}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Chip label="+ Add" selected={false} onPress={() => change({ rotation: [...plan.rotation, 'full'] })} />
          {plan.rotation.length > 1 && <Chip label="− Remove last" selected={false} onPress={() => change({ rotation: plan.rotation.slice(0, -1) })} />}
          <Chip label="Next one" selected={false} onPress={() => change({ next: plan.next + 1 })} />
          <Chip label="Use the suggested rotation" selected={false} onPress={() => change({ rotation: recommendedRotation(plan.goals, plan.perWeek), next: 0 })} />
        </View>
        <Row left="Next up" right={SESSION_LABEL[nextSession(plan)]} />
      </Card>

      <Card title="Gyms and equipment">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {plan.gyms.map((g) => (
            <Chip key={g.id} label={g.name} selected={g.id === plan.gymId} onPress={() => change({ gymId: g.id })} />
          ))}
          <Chip
            label="+ New gym"
            selected={false}
            onPress={() => {
              const id = `gym${Date.now().toString(36)}`;
              change({ gyms: [...plan.gyms, { id, name: 'New gym', equipment: ['dumbbell', 'bench'] }], gymId: id });
              setEditGym(true);
            }}
          />
        </View>
        <Text style={t.small}>Generated sessions use only what the chosen gym has. You can pick another gym when you build a session.</Text>
        <Btn label={editGym ? `Done editing ${gym.name}` : `Edit ${gym.name}`} onPress={() => setEditGym(!editGym)} secondary />
        {editGym && (
          <View style={{ gap: 8 }}>
            <TextInput
              style={inputStyle}
              value={gym.name}
              onChangeText={(v) => change({ gyms: plan.gyms.map((g) => (g.id === gym.id ? { ...g, name: v } : g)) })}
              placeholder="Gym name"
              placeholderTextColor={C.faint}
            />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {EQUIPMENT.map((e) => (
                <Chip
                  key={e}
                  label={EQUIPMENT_LABEL[e]}
                  selected={gym.equipment.includes(e)}
                  onPress={() =>
                    change({ gyms: plan.gyms.map((g) => (g.id === gym.id ? { ...g, equipment: g.equipment.includes(e) ? g.equipment.filter((x) => x !== e) : [...g.equipment, e] } : g)) })
                  }
                />
              ))}
            </View>
            {plan.gyms.length > 1 && (
              <Btn
                label={`Delete ${gym.name}`}
                onPress={() => {
                  const gyms = plan.gyms.filter((g) => g.id !== gym.id);
                  change({ gyms, gymId: gyms[0].id });
                  setEditGym(false);
                }}
                secondary
              />
            )}
          </View>
        )}
      </Card>

      <Card title="Recommendations">
        {planAdvice(plan).map((line, i) => (
          <Text key={i} style={t.body}>
            • {line}
          </Text>
        ))}
        {tactics.notes.length > 0 && (
          <>
            <Text style={[t.h2, { marginTop: 6 }]}>From your goals with a date</Text>
            {tactics.notes.map((line, i) => (
              <Text key={`g${i}`} style={[t.body, line.startsWith('⚠') ? { color: C.gold } : null]}>
                • {line}
              </Text>
            ))}
          </>
        )}
        {plan.tips && plan.tips.length > 0 && (
          <>
            <Text style={[t.h2, { marginTop: 6 }]}>From your AI</Text>
            {plan.tips.map((tip, i) => (
              <Text key={`t${i}`} style={t.body}>
                • {tip}
              </Text>
            ))}
          </>
        )}
      </Card>

      <Card title="Ask an AI">
        <Text style={t.small}>
          Sends a prompt with your goals, gyms and recent workouts to an AI app of your choice (or copy it). Paste the answer back here to use its rotation and tips. Nothing leaves Buffnik unless you share it.
        </Text>
        <Btn label="Share a planning prompt" onPress={() => sharePrompt(planPrompt(plan, loaded.workouts, library, loaded.strongUnit, loaded.body))} secondary />
        <Btn label="Paste the AI's answer" onPress={() => router.push('/ai-import')} secondary />
      </Card>

      {saved && <Text style={t.muted}>{saved}</Text>}
      <Btn label="Save plan" onPress={save} />
    </Screen>
  );
}
