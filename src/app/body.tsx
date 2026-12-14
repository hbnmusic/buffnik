import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { bodySeries, fatFreeKg, inRange, muscleKg, type BodyMetric } from '@/data/exerciseStats';
import { formatWeight } from '@/data/workoutLog';
import { useGame } from '@/state/GameProvider';
import { shortDate } from '@/ui/format';
import { LineChart } from '@/ui/LineChart';
import { RangeChips, rangeStart, type Range } from '@/ui/RangeChips';
import { Btn, Card, Chip, Row, Screen, t } from '@/ui/theme';

const LABEL: Record<BodyMetric, string> = { weight: 'Weight', bodyFat: 'Body fat', muscle: 'Muscle mass', fatFree: 'Fat-free mass' };

/** Scale readings over time: weight, body fat, muscle and fat-free mass. */
export default function Body() {
  const { loaded } = useGame();
  const [metric, setMetric] = useState<BodyMetric>('weight');
  const [range, setRange] = useState<Range>('3m');
  const unit = loaded?.strongUnit ?? 'lb';
  const body = loaded?.body ?? [];
  const series = useMemo(() => bodySeries(body, metric), [body, metric]);

  if (!loaded) return <Screen><Text style={t.muted}>Loading…</Text></Screen>;

  const points = inRange(series, rangeStart(range, loaded.today));
  const format = (v: number) => (metric === 'bodyFat' ? `${Math.round(v * 10) / 10}%` : `${formatWeight(v, unit)} ${unit}`);
  const latest = body[body.length - 1];
  const muscle = latest ? muscleKg(latest) : undefined;
  const ff = latest ? fatFreeKg(latest) : undefined;
  const anyEstimated = metric === 'muscle' && points.some((p) => p.estimated);

  return (
    <Screen>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(Object.keys(LABEL) as BodyMetric[]).map((m) => (
          <Chip key={m} label={LABEL[m]} selected={metric === m} onPress={() => setMetric(m)} />
        ))}
      </View>
      <Card>
        <LineChart points={points} format={format} />
        <RangeChips value={range} onChange={setRange} />
        {anyEstimated && (
          <Text style={t.small}>
            Hollow points are estimates: the scale&apos;s bone mass did not reach Buffnik that day, so muscle mass is taken as 95% of fat-free mass.
          </Text>
        )}
      </Card>
      {latest ? (
        <Card title={`Latest: ${shortDate(latest.date)} ${latest.date.slice(0, 4)}`}>
          <Row left="Weight" right={`${formatWeight(latest.weightKg, unit)} ${unit}`} />
          {latest.bodyFatPct !== undefined && <Row left="Body fat" right={`${latest.bodyFatPct}%`} />}
          {muscle && <Row left={muscle.estimated ? 'Muscle mass (estimated)' : 'Muscle mass'} right={`${formatWeight(muscle.kg, unit)} ${unit}`} />}
          {ff !== undefined && <Row left="Fat-free mass" right={`${formatWeight(ff, unit)} ${unit}`} />}
          {latest.boneMassKg !== undefined && <Row left="Bone mass" right={`${formatWeight(latest.boneMassKg, unit)} ${unit}`} />}
        </Card>
      ) : (
        <Text style={t.muted}>No weigh-ins yet.</Text>
      )}
      <Text style={t.small}>
        Readings come from Health Connect. For your Renpho scale: in Renpho Health, tap Me, then Apps, then Health Connect, and allow access. Then sync in Buffnik and allow bone mass when asked, so muscle mass matches Renpho&apos;s.
      </Text>
      <Btn label="Log a weigh-in by hand" onPress={() => router.push('/log-weight')} secondary />
    </Screen>
  );
}
