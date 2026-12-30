import Svg, { Circle, Line, Path } from 'react-native-svg';

import type { Filter } from './wardrobeFilters';

/** Line drawings for empty equipment slots. */
export function SlotGlyph({ slot, size = 26, color }: { slot: Filter; size?: number; color: string }) {
  const p = { stroke: color, strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {(slot === 'head' || slot === 'sets') && (
        <>
          <Path d="M5 14v-3a7 7 0 0 1 14 0v3" {...p} />
          <Path d="M3.5 14h17l-1.5 3.5H5z" {...p} />
        </>
      )}
      {slot === 'top' && <Path d="M9 4 4 6.5 5.5 11 8 10v10h8V10l2.5 1L20 6.5 15 4a3 3 0 0 1-6 0z" {...p} />}
      {slot === 'legs' && <Path d="M7 3h10l1 18h-4.5L12 9l-1.5 12H6z" {...p} />}
      {slot === 'weapon' && (
        <>
          <Path d="M20 4 9.5 14.5M20 4h-3.5L7.5 13M20 4v3.5L11 16.5" {...p} />
          <Line x1={5.5} y1={12} x2={12} y2={18.5} {...p} />
          <Line x1={8} y1={16} x2={4} y2={20} {...p} />
        </>
      )}
      {slot === 'back' && (
        <>
          <Path d="M6 21V10a6 6 0 0 1 12 0v11z" {...p} />
          <Path d="M9 21v-6h6v6M10 4.5a2 2 0 0 1 4 0" {...p} />
        </>
      )}
      {slot === 'extra' && (
        <>
          <Circle cx={12} cy={15} r={6} {...p} />
          <Path d="M9 9 7.5 4h9L15 9" {...p} />
        </>
      )}
    </Svg>
  );
}
