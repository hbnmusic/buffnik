import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import { addDays, currentValue, SPORT_LABEL, TARGET_KINDS, TARGET_LABEL, type DatedTarget, type Sport, type TargetKind, type TargetStatus } from '@/data/goals';
import { LB_PER_KG } from '@/engine/config';
import type { WeightUnit } from '@/data/strongCsv';
import type { Loaded } from '@/state/service';
import { ExercisePicker } from './ExercisePicker';
import { Btn, C, Card, Chip, inputStyle, t } from './theme';
import { useExercises } from './useExercises';

const MONTHS = [1, 2, 3, 4, 6, 12];

/** Goals with a date: list with status and pace warnings, and a form to add one. */
export function DatedTargets({ targets, statuses, onChange, loaded }: { targets: DatedTarget[]; statuses: TargetStatus[]; onChange: (t: DatedTarget[]) => void; loaded: Loaded }) {
  const unit: WeightUnit = loaded.strongUnit;
  const { library, recent, addCustom } = useExercises();
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<TargetKind>('weight');
  const [value, setValue] = useState('');
  const [by, setBy] = useState(addDays(loaded.today, 120));
  const [exercise, setExercise] = useState('');
  const [name, setName] = useState('');
  const [sport, setSport] = useState<Sport>('ride');
  const [picking, setPicking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const massUnit = unit === 'lb' ? 'lb' : 'kg';
  const valueLabel = kind === 'bodyFat' ? 'Target body fat (%)' : kind === 'event' ? `Distance (${unit === 'lb' ? 'mi' : 'km'}, optional)` : kind === 'lift' ? `Target 1-rep max (${massUnit})` : `Target (${massUnit})`;

  const add = () => {
    const n = Number(value.replace(',', '.'));
    if (kind !== 'event' && !(n > 0)) return setProblem('Enter the target value.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(by) || by <= loaded.today) return setProblem('Pick a date in the future (YYYY-MM-DD).');
    if (kind === 'lift' && !exercise) return setProblem('Pick the exercise.');
    if (kind === 'event' && !name.trim()) return setProblem('Name the event.');
    const to = kind === 'bodyFat' ? n : kind === 'event' ? (n > 0 ? (unit === 'lb' ? n * 1.609344 : n) : 0) : unit === 'lb' ? n / LB_PER_KG : n;
    const draft: DatedTarget = {
      id: `t${Date.now().toString(36)}`,
      kind,
      to,
      setOn: loaded.today,
      by,
      ...(kind === 'lift' ? { exercise } : {}),
      ...(kind === 'event' ? { name: name.trim(), sport } : {}),
    };
    const from = currentValue(draft, loaded.body, loaded.workouts);
    onChange([...targets, from !== undefined ? { ...draft, from } : draft]);
    setAdding(false);
    setValue('');
    setProblem(null);
  };

  return (
    <Card title="Goals with a date">
      <Text style={t.small}>
        A date sets the pace. Lose 10 lb in 4 months and sessions stay as they are; in 1 month they get denser, with more cardio and shorter rests. The session builder, the workout meter and &quot;Fill the rest&quot; all follow these.
      </Text>
      {statuses.map((s) => (
        <View key={s.target.id} style={{ gap: 4, paddingVertical: 6, borderTopWidth: 1, borderTopColor: C.card2 }}>
          <Text style={[t.body, { fontWeight: '700' }]}>{s.title}</Text>
          <Text style={t.small}>{s.summary}</Text>
          {s.warning && <Text style={[t.small, { color: C.gold }]}>⚠ {s.warning}</Text>}
          <Chip label="Remove" selected={false} onPress={() => onChange(targets.filter((x) => x.id !== s.target.id))} />
        </View>
      ))}
      {!adding && <Btn label="+ Add a goal with a date" onPress={() => setAdding(true)} secondary />}
      {adding && (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {TARGET_KINDS.map((k) => (
              <Chip key={k} label={TARGET_LABEL[k]} selected={kind === k} onPress={() => setKind(k)} />
            ))}
          </View>
          {kind === 'lift' && <Btn label={exercise || 'Pick the exercise'} onPress={() => setPicking(true)} secondary />}
          {kind === 'event' && (
            <>
              <TextInput style={inputStyle} value={name} onChangeText={setName} placeholder="Event name (e.g. Five Boro Bike Tour)" placeholderTextColor={C.faint} />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {(Object.keys(SPORT_LABEL) as Sport[]).map((sp) => (
                  <Chip key={sp} label={SPORT_LABEL[sp]} selected={sport === sp} onPress={() => setSport(sp)} />
                ))}
              </View>
            </>
          )}
          <Text style={t.small}>{valueLabel}</Text>
          <TextInput style={inputStyle} value={value} onChangeText={setValue} keyboardType="decimal-pad" placeholder={kind === 'weight' ? (unit === 'lb' ? '175' : '80') : ''} placeholderTextColor={C.faint} />
          <Text style={t.small}>{kind === 'event' ? 'Event day' : 'By'} (YYYY-MM-DD)</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {MONTHS.map((m) => {
              const d = addDays(loaded.today, Math.round(m * 30.44));
              return <Chip key={m} label={`${m} month${m > 1 ? 's' : ''}`} selected={by === d} onPress={() => setBy(d)} />;
            })}
          </View>
          <TextInput style={inputStyle} value={by} onChangeText={setBy} placeholder="2027-04-15" placeholderTextColor={C.faint} />
          {problem && <Text style={t.error}>{problem}</Text>}
          <Btn label="Add" onPress={add} />
          <Btn label="Cancel" onPress={() => setAdding(false)} secondary />
          <ExercisePicker
            visible={picking}
            library={library}
            recent={recent}
            onClose={() => setPicking(false)}
            onCreate={addCustom}
            onPick={(def) => {
              setExercise(def.name);
              setPicking(false);
            }}
          />
        </View>
      )}
    </Card>
  );
}
