import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { findExercise, guessKind } from '@/data/exercises';
import { exerciseRecords, exerciseSeries, inRange, METRIC_LABEL, metricsForKind, type ExerciseMetric } from '@/data/exerciseStats';
import { distanceUnit, exerciseHistory, formatTime, formatWeight, kmTo, setToValues } from '@/data/workoutLog';
import { useGame } from '@/state/GameProvider';
import { shortDate } from '@/ui/format';
import { LineChart } from '@/ui/LineChart';
import { RangeChips, rangeStart, type Range } from '@/ui/RangeChips';
import { Card, Chip, Row, Screen, t } from '@/ui/theme';
import { useExercises } from '@/ui/useExercises';

export default function ExerciseDetail() {
  const { name = '' } = useLocalSearchParams<{ name: string }>();
  const { loaded } = useGame();
  const { library } = useExercises();
  const unit = loaded?.strongUnit ?? 'lb';
  const kind = findExercise(library, name)?.kind ?? guessKind(name);
  const metrics = metricsForKind(kind);
  const [metric, setMetric] = useState<ExerciseMetric>(metrics[0]);
  const [range, setRange] = useState<Range>('all');
  const workouts = loaded?.workouts ?? [];

  const series = useMemo(() => exerciseSeries(workouts, name, metric), [workouts, name, metric]);
  const records = useMemo(() => exerciseRecords(workouts, name, kind), [workouts, name, kind]);
  const history = useMemo(() => exerciseHistory(workouts, name).slice(0, 30), [workouts, name]);

  const format = (m: ExerciseMetric) => (v: number) => {
    switch (m) {
      case 'e1rm':
      case 'heaviest':
      case 'assist':
        return `${formatWeight(v, unit)} ${unit}`;
      case 'volume':
        return `${Math.round(Number(formatWeight(v, unit))).toLocaleString()} ${unit}`;
      case 'reps':
        return `${v} reps`;
      case 'time':
        return formatTime(v);
      case 'distance':
        return `${Math.round(kmTo(v, unit) * 100) / 100} ${distanceUnit(unit)}`;
    }
  };

  if (!loaded) return <Screen><Text style={t.muted}>Loading…</Text></Screen>;
  const points = inRange(series, rangeStart(range, loaded.today));

  return (
    <Screen>
      <Stack.Screen options={{ title: name }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {metrics.map((m) => (
          <Chip key={m} label={METRIC_LABEL[m]} selected={metric === m} onPress={() => setMetric(m)} />
        ))}
      </View>
      <Card>
        <LineChart points={points} format={format(metric)} />
        <RangeChips value={range} onChange={setRange} />
        {metric === 'e1rm' && <Text style={t.small}>Estimated from your best working set each day (Epley formula; sets over 12 reps are left out). Tap the chart to read a day.</Text>}
        {metric === 'assist' && <Text style={t.small}>Lower is better: less help from the machine.</Text>}
      </Card>
      {records.length > 0 && (
        <Card title="Records">
          {records.map((r) => (
            <Row key={r.metric} left={METRIC_LABEL[r.metric]} right={`${format(r.metric)(r.value)} · ${shortDate(r.date)} ${r.date.slice(0, 4)}`} />
          ))}
        </Card>
      )}
      <Card title="History">
        {history.length === 0 && <Text style={t.muted}>Not logged yet.</Text>}
        {history.map((h) => (
          <View key={h.workout.id} style={{ gap: 2 }}>
            <Text style={t.body}>
              {shortDate(h.workout.date)} {h.workout.date.slice(0, 4)}
            </Text>
            <Text style={t.small}>
              {h.sets
                .map((s) => {
                  const v = setToValues(s, unit);
                  const tag = s.warmup ? 'W ' : s.tag === 'drop' ? 'D ' : s.tag === 'failure' ? 'F ' : '';
                  if (kind === 'duration' || kind === 'cardio') return `${tag}${v.seconds ? formatTime(v.seconds) : ''}${v.distance ? ` ${v.distance} ${distanceUnit(unit)}` : ''}`.trim();
                  if (kind === 'assisted') return `${tag}${v.weight ? `−${v.weight}` : 'bw'} × ${v.reps ?? 0}`;
                  return `${tag}${v.weight ?? 0} × ${v.reps ?? 0}`;
                })
                .join(',  ')}
            </Text>
          </View>
        ))}
      </Card>
    </Screen>
  );
}
