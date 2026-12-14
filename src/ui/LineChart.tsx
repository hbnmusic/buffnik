/**
 * A single-series line chart over dates, drawn with react-native-svg. Tap anywhere on it to read the nearest point.
 * One series, so no legend; the screen's title names it.
 */
import { useState } from 'react';
import { Pressable, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { shortDate } from './format';
import { C, t } from './theme';

export interface ChartPoint {
  date: string;
  value: number;
  /** Drawn hollow, for estimated values. */
  estimated?: boolean;
}

const LINE = C.accentSoft;
const GRID = '#2E2949';
const PAD = { left: 46, right: 12, top: 12, bottom: 22 };

const dayNumber = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) / 86_400_000;

/** Round numbers for the value axis: three lines spanning the data. */
function ticks(min: number, max: number): number[] {
  if (min === max) return [min];
  const span = max - min;
  const step0 = span / 2;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) ?? step0;
  const lo = Math.floor(min / step) * step;
  const out: number[] = [];
  for (let v = lo; v <= max + step * 0.001; v += step) out.push(Math.round(v * 1000) / 1000);
  return out.length >= 2 ? out : [lo, lo + step];
}

export function LineChart({ points, format, height = 190 }: { points: ChartPoint[]; format: (v: number) => string; height?: number }) {
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  if (points.length === 0) {
    return <Text style={t.muted}>Nothing to chart yet in this range.</Text>;
  }

  const values = points.map((p) => p.value);
  const tk = ticks(Math.min(...values), Math.max(...values));
  const yMin = Math.min(tk[0], ...values);
  const yMax = Math.max(tk[tk.length - 1], ...values);
  const days = points.map((p) => dayNumber(p.date));
  const xMin = days[0];
  const xMax = days[days.length - 1];
  const plotW = Math.max(1, width - PAD.left - PAD.right);
  const plotH = height - PAD.top - PAD.bottom;
  const x = (d: number) => PAD.left + (xMax === xMin ? plotW / 2 : ((d - xMin) / (xMax - xMin)) * plotW);
  const y = (v: number) => PAD.top + (yMax === yMin ? plotH / 2 : (1 - (v - yMin) / (yMax - yMin)) * plotH);
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(days[i]).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const sel = picked !== null && picked < points.length ? picked : points.length - 1;
  const showDots = points.length <= 40;

  const pick = (locationX: number) => {
    let best = 0;
    let bestDist = Infinity;
    days.forEach((d, i) => {
      const dist = Math.abs(x(d) - locationX);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    });
    setPicked(best);
  };

  return (
    <View style={{ gap: 6 }}>
      <Text style={t.body}>
        <Text style={{ color: C.text, fontWeight: '700' }}>{format(points[sel].value)}</Text>
        <Text style={{ color: C.muted }}>
          {'  '}
          {shortDate(points[sel].date)} {points[sel].date.slice(0, 4)}
          {points[sel].estimated ? ' · estimated' : ''}
        </Text>
      </Text>
      <Pressable onLayout={onLayout} onPress={(e) => pick(e.nativeEvent.locationX)} style={{ height }} accessibilityLabel="Chart. Tap to read a point.">
        {width > 0 && (
          <Svg width={width} height={height}>
            {tk.map((v) => (
              <Line key={`g${v}`} x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} stroke={GRID} strokeWidth={1} />
            ))}
            {tk.map((v) => (
              <SvgText key={`l${v}`} x={PAD.left - 6} y={y(v) + 4} fill={C.faint} fontSize={11} textAnchor="end">
                {format(v)}
              </SvgText>
            ))}
            <SvgText x={PAD.left} y={height - 4} fill={C.faint} fontSize={11} textAnchor="start">
              {shortDate(points[0].date)}
            </SvgText>
            {points.length > 1 && (
              <SvgText x={width - PAD.right} y={height - 4} fill={C.faint} fontSize={11} textAnchor="end">
                {shortDate(points[points.length - 1].date)}
              </SvgText>
            )}
            <Line x1={x(days[sel])} x2={x(days[sel])} y1={PAD.top} y2={PAD.top + plotH} stroke={C.faint} strokeWidth={1} strokeDasharray="3,3" />
            {points.length > 1 && <Path d={path} stroke={LINE} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />}
            {(showDots ? points.map((_, i) => i) : [sel]).map((i) => (
              <Circle
                key={`p${i}`}
                cx={x(days[i])}
                cy={y(points[i].value)}
                r={i === sel ? 6 : 4}
                fill={points[i].estimated ? C.card : LINE}
                stroke={i === sel ? C.text : points[i].estimated ? LINE : C.card}
                strokeWidth={2}
              />
            ))}
          </Svg>
        )}
      </Pressable>
    </View>
  );
}
