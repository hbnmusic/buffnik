import { View } from 'react-native';

import { addDays } from '@/engine';
import { Chip } from './theme';

export type Range = '3m' | '1y' | 'all';

const LABEL: Record<Range, string> = { '3m': '3 months', '1y': '1 year', all: 'All' };

export function rangeStart(range: Range, today: string): string | null {
  return range === '3m' ? addDays(today, -91) : range === '1y' ? addDays(today, -365) : null;
}

export function RangeChips({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {(Object.keys(LABEL) as Range[]).map((r) => (
        <Chip key={r} label={LABEL[r]} selected={value === r} onPress={() => onChange(r)} />
      ))}
    </View>
  );
}
