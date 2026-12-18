import Svg, { Circle, Line, Path, Polyline } from 'react-native-svg';

/** Line icons for the workout screen, drawn with SVG so no icon font is needed. */
export type IconName =
  | 'chevronDown'
  | 'timer'
  | 'dots'
  | 'check'
  | 'note'
  | 'pin'
  | 'warmup'
  | 'replace'
  | 'superset'
  | 'sliders'
  | 'close'
  | 'chart'
  | 'trash'
  | 'up'
  | 'down';

export function Icon({ name, size = 22, color, strokeWidth = 2 }: { name: IconName; size?: number; color: string; strokeWidth?: number }) {
  const p = { stroke: color, strokeWidth, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'chevronDown' && <Polyline points="5,9 12,16 19,9" {...p} />}
      {name === 'timer' && (
        <>
          <Path d="M12 4a8 8 0 1 1-7.4 5" {...p} />
          <Polyline points="4.6,4.5 4.6,9 9,9" {...p} />
          <Polyline points="12,8.5 12,12 14.5,14" {...p} />
        </>
      )}
      {name === 'dots' && (
        <>
          <Circle cx={5} cy={12} r={2} fill={color} />
          <Circle cx={12} cy={12} r={2} fill={color} />
          <Circle cx={19} cy={12} r={2} fill={color} />
        </>
      )}
      {name === 'check' && <Polyline points="5,12.5 10,17.5 19,7" {...p} />}
      {name === 'note' && (
        <>
          <Path d="M6 3h8l4 4v14H6z" {...p} />
          <Polyline points="14,3 14,7 18,7" {...p} />
        </>
      )}
      {name === 'pin' && (
        <>
          <Circle cx={12} cy={7.5} r={3.5} {...p} />
          <Line x1={12} y1={11} x2={12} y2={21} {...p} />
        </>
      )}
      {name === 'warmup' && (
        <>
          <Line x1={3} y1={12} x2={9} y2={12} {...p} />
          <Line x1={6} y1={9} x2={6} y2={15} {...p} />
          <Line x1={13} y1={12} x2={21} y2={12} {...p} />
        </>
      )}
      {name === 'replace' && (
        <>
          <Path d="M8 8h8a5 5 0 0 1 0 10H9" {...p} />
          <Polyline points="11,4 7,8 11,12" {...p} />
        </>
      )}
      {name === 'superset' && (
        <>
          <Line x1={5} y1={4} x2={5} y2={20} {...p} />
          <Line x1={10} y1={7} x2={20} y2={7} {...p} />
          <Line x1={10} y1={12} x2={20} y2={12} {...p} />
          <Line x1={10} y1={17} x2={20} y2={17} {...p} />
        </>
      )}
      {name === 'sliders' && (
        <>
          <Line x1={7} y1={3} x2={7} y2={21} {...p} />
          <Line x1={17} y1={3} x2={17} y2={21} {...p} />
          <Circle cx={7} cy={15} r={2.5} fill={color} stroke={color} />
          <Circle cx={17} cy={8} r={2.5} fill={color} stroke={color} />
        </>
      )}
      {name === 'close' && (
        <>
          <Line x1={6} y1={6} x2={18} y2={18} {...p} />
          <Line x1={18} y1={6} x2={6} y2={18} {...p} />
        </>
      )}
      {name === 'chart' && (
        <>
          <Polyline points="5,18 10,11 14,14 19,6" {...p} />
          <Circle cx={5} cy={18} r={2} fill={color} />
          <Circle cx={10} cy={11} r={2} fill={color} />
          <Circle cx={14} cy={14} r={2} fill={color} />
          <Circle cx={19} cy={6} r={2} fill={color} />
        </>
      )}
      {name === 'trash' && (
        <>
          <Line x1={4} y1={7} x2={20} y2={7} {...p} />
          <Path d="M9 7V4h6v3M6.5 7l1 13h9l1-13" {...p} />
        </>
      )}
      {name === 'up' && <Polyline points="6,15 12,9 18,15" {...p} />}
      {name === 'down' && <Polyline points="6,9 12,15 18,9" {...p} />}
    </Svg>
  );
}
