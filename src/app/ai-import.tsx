import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, TextInput } from 'react-native';

import { parseAiAnswer, type AiAnswer } from '@/data/aiPrompts';
import { applyTargetList } from '@/data/coaching';
import { defaultPlan, SESSION_LABEL } from '@/data/training';
import { formatTime, setToValues, workoutFromRoutine } from '@/data/workoutLog';
import { useGame } from '@/state/GameProvider';
import { useWorkout } from '@/state/WorkoutProvider';
import { Btn, C, Card, inputStyle, Row, Screen, t } from '@/ui/theme';
import { useExercises } from '@/ui/useExercises';

/** Paste what an AI answered to one of Buffnik's prompts: a session, today's targets, or a weekly plan. */
export default function AiImport() {
  const { loaded, pendingAi, setPendingAi, saveRoutineList, saveTrainingPlan, saveCustomExerciseList } = useGame();
  const { active, start, update } = useWorkout();
  const { library } = useExercises();
  const [text, setText] = useState('');
  const [answer, setAnswer] = useState<AiAnswer | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (pendingAi) {
      setText(pendingAi);
      setPendingAi(null);
    }
  }, [pendingAi, setPendingAi]);

  if (!loaded) return <Screen><Text style={t.muted}>Loading…</Text></Screen>;
  const unit = loaded.strongUnit;

  const read = () => {
    setDone(null);
    setAnswer(parseAiAnswer(text, library, unit, active));
  };

  const addCreated = async (a: Extract<AiAnswer, { kind: 'routine' }>) => {
    if (a.created.length) await saveCustomExerciseList([...loaded.customExercises, ...a.created]);
  };

  return (
    <Screen>
      <Text style={t.small}>Paste the AI&apos;s whole answer. Buffnik reads the lines starting with ROUTINE, TARGETS or PLAN and ignores the rest.</Text>
      <TextInput
        style={[inputStyle, { minHeight: 160, textAlignVertical: 'top' }]}
        value={text}
        onChangeText={(v) => {
          setText(v);
          setAnswer(null);
        }}
        placeholder="Paste here"
        placeholderTextColor={C.faint}
        multiline
      />
      <Btn label="Read the answer" onPress={read} disabled={!text.trim()} />

      {answer?.kind === 'error' && <Text style={t.error}>{answer.message}</Text>}

      {answer?.kind === 'routine' && (
        <>
          <Card title={answer.routine.name}>
            {answer.routine.exercises.map((e, i) => (
              <Row
                key={i}
                left={e.name}
                right={`${e.sets} × ${e.seconds ? formatTime(e.seconds) : e.reps ?? ''}${e.weightKg ? ` @ ${setToValues({ exercise: e.name, weightKg: e.weightKg, reps: 1 }, unit).weight} ${unit}` : ''}${e.restSec ? ` · rest ${formatTime(e.restSec)}` : ''}`}
              />
            ))}
            {answer.note && <Text style={t.small}>Note: {answer.note}</Text>}
            {answer.created.length > 0 && <Text style={t.small}>New exercises that will be added to your list: {answer.created.map((d) => d.name).join(', ')}.</Text>}
            {answer.skipped.length > 0 && <Text style={t.small}>Lines not understood: {answer.skipped.join(' / ')}</Text>}
          </Card>
          <Btn
            label="Start this workout"
            onPress={async () => {
              if (active) {
                setDone('Finish or discard the workout in progress first.');
                return;
              }
              await addCreated(answer);
              start(workoutFromRoutine(answer.routine, Date.now(), unit));
              router.replace('/workout');
            }}
          />
          <Btn
            label="Save as routine"
            onPress={async () => {
              await addCreated(answer);
              await saveRoutineList([...loaded.routines, { ...answer.routine, id: `r${Date.now().toString(36)}` }]);
              setDone(`Saved as the routine "${answer.routine.name}".`);
            }}
            secondary
          />
        </>
      )}

      {answer?.kind === 'targets' && (
        <>
          <Card title="Targets">
            {[...answer.targets.entries()].map(([name, tg]) => (
              <Row key={name} left={active?.exercises.find((e) => e.name.toLowerCase() === name)?.name ?? name} right={tg.sets.map((s) => (s.seconds ? formatTime(s.seconds) : `${s.weight ?? 'bw'}×${s.reps ?? ''}`)).join(', ')} />
            ))}
            {answer.unknown.length > 0 && <Text style={t.small}>Not in today&apos;s workout, left out: {answer.unknown.join(', ')}.</Text>}
          </Card>
          {active ? (
            <Btn
              label="Apply to my workout"
              onPress={() => {
                update((w) => applyTargetList(w, answer.targets));
                router.back();
              }}
            />
          ) : (
            <Text style={t.muted}>Start a workout first; targets apply to the workout in progress.</Text>
          )}
        </>
      )}

      {answer?.kind === 'plan' && (
        <>
          <Card title={`Plan${answer.perWeek ? `: ${answer.perWeek} a week` : ''}`}>
            {answer.rotation.map((s, i) => (
              <Text key={i} style={t.body}>
                {i + 1}. {SESSION_LABEL[s]}
              </Text>
            ))}
            {answer.tips.map((tip, i) => (
              <Text key={`t${i}`} style={t.small}>
                • {tip}
              </Text>
            ))}
          </Card>
          <Btn
            label="Use this rotation and tips"
            onPress={async () => {
              const base = loaded.plan ?? defaultPlan();
              await saveTrainingPlan({ ...base, rotation: answer.rotation, next: 0, tips: answer.tips, ...(answer.perWeek ? { perWeek: answer.perWeek } : {}) });
              setDone('Plan updated. See Train → Plan.');
            }}
          />
        </>
      )}
      {done && <Text style={t.muted}>{done}</Text>}
    </Screen>
  );
}
