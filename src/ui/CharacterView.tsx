import { Directory, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import { type ReactElement } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { isMixable, type Look } from '../engine';
import { legsCentre, mixLayers, zoneCrop, ZONES, type Zone } from '../data/sheet/figure';
import { wornZones, type Character, type WornZones } from '../state/characters';
import { RARITY_BACKGROUND, RARITY_COLOR, buildFigure, type El } from './characterSpec';
import { isShown, placeGear, wornGear, type WornItem } from './gearPlacement';

const camel = (k: string) => k.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

function render(el: El, key: number): ReactElement {
  const props: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(el.p)) props[camel(k)] = v;
  const kids = el.c?.map(render);
  switch (el.t) {
    case 'g':
      return <G key={key} {...props}>{kids}</G>;
    case 'rect':
      return <Rect key={key} {...(props as object)} />;
    case 'circle':
      return <Circle key={key} {...(props as object)} />;
    case 'ellipse':
      return <Ellipse key={key} {...(props as object)} />;
    default:
      return <Path key={key} {...(props as object)} />;
  }
}

/** File URI of an image inside an imported art pack. */
export function packImageUri(packId: string, path: string): string {
  const dir = new Directory(Paths.document, 'packs', packId);
  return `${dir.uri}${path}`;
}

const OUTLINE = '#15151B';
const SILHOUETTE = '#0B0914';

/** One row range of a figure picture, placed on the standing line in the middle of its parent. */
function Slice({ uri, height, center, x, y, w, rows, from, to, tint }: { uri: string; height: number; center: number; x: number; y: number; w: number; rows: [number, number]; from: number; to: number; tint?: string }) {
  return (
    <View style={{ position: 'absolute', left: center + x * height, top: (y + from) * height, width: w * height, height: (to - from) * height, overflow: 'hidden' }}>
      <Image
        source={{ uri }}
        contentFit="fill"
        cachePolicy="memory"
        tintColor={tint}
        style={{ position: 'absolute', left: 0, top: (rows[0] - from) * height, width: w * height, height: (rows[1] - rows[0]) * height }}
      />
    </View>
  );
}

/** Three outfits' zones stacked into one figure. */
function MixedFigure({ zones, height, center }: { zones: WornZones; height: number; center: number }) {
  const fig = (z: Zone) => zones[z].pack!.figure!;
  const layers = mixLayers(fig('head').shape, fig('top').shape, fig('legs').shape);
  return (
    <>
      {layers.map((l, i) => {
        const pack = zones[l.zone].pack!;
        const path = l.picture === 'whole' ? pack.image : pack.figure![l.picture];
        return <Slice key={`${l.zone}-${i}`} uri={packImageUri(pack.packId, path)} height={height} center={center} x={l.x} y={l.y} w={l.w} rows={l.rows} from={l.from} to={l.to} tint={l.cuff ? OUTLINE : undefined} />;
      })}
    </>
  );
}

function GearLayer({ items, height, center, behind }: { items: WornItem[]; height: number; center: number; behind: boolean }) {
  return (
    <>
      {items.map((g) => {
        const p = placeGear(g.slot, g.fit, height);
        if (p.behind !== behind || !g.look.pack) return null;
        return (
          <Image
            key={g.look.id}
            source={{ uri: packImageUri(g.look.pack.packId, g.look.pack.image) }}
            contentFit="contain"
            cachePolicy="memory"
            style={{ position: 'absolute', left: center + p.cx - p.size / 2, top: p.cy - p.size / 2, width: p.size, height: p.size, transform: [{ rotate: `${p.rot}deg` }, { scaleX: p.flip ? -1 : 1 }] }}
          />
        );
      })}
    </>
  );
}

/** The drawn figure stands between these rows of its 320-high canvas. */
const DRAWN_TOP = 18;
const DRAWN_BOTTOM = 310;

export interface FigureProps {
  character: Character;
  catalog: Look[];
  tier: number;
  /** Size of the figure from head to feet. The box around it is as wide as `width`, with the figure in the middle. */
  height: number;
  width: number;
  gear?: WornItem[];
}

/** The character with a clear background: imported art (mixed from pieces if worn so) or the drawn figure, with gear. */
export function Figure({ character, catalog, tier, height, width, gear }: FigureProps) {
  const look = catalog.find((l) => l.id === character.lookId) ?? catalog[0];
  const zones = wornZones(character, catalog);
  const worn = (gear ?? wornGear(character.gear, character.fit, catalog)).filter((g) => isShown(g.slot, g.fit));
  const center = width / 2;
  let body: ReactElement;
  if (zones) {
    body = <MixedFigure zones={zones} height={height} center={center} />;
  } else if (look.pack) {
    const path = look.pack.tiers?.[String(Math.min(5, Math.max(1, tier)))] ?? look.pack.image;
    body = <Image source={{ uri: packImageUri(look.pack.packId, path) }} contentFit="contain" contentPosition="bottom" cachePolicy="memory" style={{ width, height }} />;
  } else {
    const k = height / (DRAWN_BOTTOM - DRAWN_TOP);
    const els = buildFigure({
      tier,
      skin: character.skin,
      hairStyle: character.hairStyle,
      hairColor: character.hairColor,
      eyeColor: character.eyeColor,
      look: { style: look.style, primary: look.primary, secondary: look.secondary, accent: look.accent, accessory: look.accessory },
      bare: true,
    });
    body = (
      <View style={{ position: 'absolute', left: center - 100 * k, top: 0 }}>
        <Svg width={200 * k} height={height} viewBox={`0 ${DRAWN_TOP} 200 ${DRAWN_BOTTOM - DRAWN_TOP}`}>
          {els.map(render)}
        </Svg>
      </View>
    );
  }
  return (
    <View style={{ width, height }}>
      <GearLayer items={worn} height={height} center={center} behind />
      {body}
      <GearLayer items={worn} height={height} center={center} behind={false} />
    </View>
  );
}

/** Soft light behind the character in the rarity's colour, and a shadow on the ground under the feet. */
export function Backdrop({ width, height, rarity, ground, id, bright = false }: { width: number; height: number; rarity: string; ground: number; id: string; bright?: boolean }) {
  const color = RARITY_COLOR[rarity] ?? RARITY_COLOR.common;
  const feet = Math.min(width * 0.3, height * 0.2);
  return (
    <Svg width={width} height={height} style={{ position: 'absolute' }}>
      <Defs>
        {/* Gradients in units of the shape they fill, so they stretch with it into ellipses. */}
        <LinearGradient id={`${id}-wall`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#1B1730" />
          <Stop offset="0.8" stopColor="#2B2547" />
          <Stop offset="1" stopColor="#1C1930" />
        </LinearGradient>
        <RadialGradient id={`${id}-light`} cx="0.5" cy="0.5" r="0.62">
          <Stop offset="0" stopColor={color} stopOpacity={bright ? 0.85 : 0.5} />
          <Stop offset="0.5" stopColor={color} stopOpacity={bright ? 0.35 : 0.2} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id={`${id}-floor`} cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor="#000000" stopOpacity={0.6} />
          <Stop offset="0.5" stopColor="#000000" stopOpacity={0.3} />
          <Stop offset="1" stopColor="#000000" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      {bright ? null : <Rect x={0} y={0} width={width} height={height} fill={`url(#${id}-wall)`} />}
      <Rect x={0} y={0} width={width} height={height} fill={`url(#${id}-light)`} />
      {bright ? null : <Ellipse cx={width / 2} cy={ground} rx={feet * 1.5} ry={feet * 0.34} fill={`url(#${id}-floor)`} />}
    </Svg>
  );
}

/** The rarest thing on show sets the colour of the light. */
export function wornRarity(character: Character, catalog: Look[]): string {
  const order = ['common', 'rare', 'epic', 'legendary'];
  const zones = wornZones(character, catalog);
  const looks = zones ? Object.values(zones) : [catalog.find((l) => l.id === character.lookId) ?? catalog[0]];
  return looks.map((l) => l.rarity as string).sort((a, b) => order.indexOf(b) - order.indexOf(a))[0];
}

/** The character on a small card. */
export function CharacterView({ character, catalog, tier, width = 92 }: { character: Character; catalog: Look[]; tier: number; width?: number }) {
  const height = Math.round(width * 1.55);
  const figure = Math.round(height * 0.88);
  const top = Math.round((height - figure) * 0.45);
  return (
    <View style={{ width, height, borderRadius: 16, overflow: 'hidden' }}>
      <Backdrop width={width} height={height} rarity={wornRarity(character, catalog)} ground={top + figure - 3} id="card" />
      <View style={{ position: 'absolute', top }}>
        <Figure character={character} catalog={catalog} tier={tier} height={figure} width={width} />
      </View>
    </View>
  );
}

/** What fits a square of `size`: a gear icon, one zone of an outfit, or a whole outfit (missing zones as silhouettes). */
export function ItemPicture({ look, size, character, missing = [] }: { look: Look; size: number; character?: Character; missing?: Zone[] }) {
  const pack = look.pack;
  if (!pack) {
    // A drawn outfit, on the current character.
    const h = size * 0.92;
    return character ? (
      <View style={{ position: 'absolute', top: (size - h) / 2 }}>
        <Figure character={{ ...character, lookId: look.id, mix: {}, gear: {} }} catalog={[look]} tier={3} height={h} width={size} />
      </View>
    ) : null;
  }
  const uri = packImageUri(pack.packId, pack.image);
  if (look.piece && pack.figure) {
    const { shape } = pack.figure;
    const { zone } = look.piece;
    const crop = zoneCrop(shape, zone);
    // Fit the zone's rows, and for the head and legs (narrower than the arms) let them fill the square.
    const height = (size * 0.9) / Math.max(crop.to - crop.from, zone === 'top' ? shape.w * 0.98 : 0);
    const x = zone === 'head' ? shape.neckX : zone === 'top' ? shape.w / 2 : legsCentre(shape);
    const top = (size - (crop.to - crop.from) * height) / 2 - crop.from * height;
    const picture = zone === 'legs' ? uri : packImageUri(pack.packId, pack.figure[zone]);
    const rows: [number, number] = zone === 'legs' ? [0, 1] : zone === 'head' ? [0, shape.neckY + 0.002] : [shape.neckY - 0.002, 1];
    return (
      <View style={{ position: 'absolute', top, left: 0, width: size, height }}>
        <Slice uri={picture} height={height} center={size / 2} x={-x} y={0} w={shape.w} rows={rows} from={Math.max(crop.from, rows[0])} to={Math.min(crop.to, rows[1])} tint={missing.includes(zone) ? SILHOUETTE : undefined} />
      </View>
    );
  }
  if (isMixable(look) && missing.length > 0) {
    const h = size * 0.94;
    const parts: Record<Zone, [number, number]> = { head: [0, pack.figure!.shape.neckY], top: [pack.figure!.shape.neckY, pack.figure!.shape.hemY], legs: [pack.figure!.shape.hemY, 1] };
    return (
      <View style={{ position: 'absolute', top: (size - h) / 2, width: size, height: h }}>
        {ZONES.map((z) => (
          <Slice key={z} uri={uri} height={h} center={size / 2} x={-pack.figure!.shape.w / 2} y={0} w={pack.figure!.shape.w} rows={[0, 1]} from={parts[z][0]} to={parts[z][1]} tint={missing.includes(z) ? SILHOUETTE : undefined} />
        ))}
      </View>
    );
  }
  return <Image source={{ uri }} contentFit="contain" cachePolicy="memory" style={{ width: size * 0.88, height: size * 0.88 }} />;
}

/** A collectible in a framed square: rarity colour around it, dimmed while it is not owned. */
export function ItemIcon({ look, size = 56, character, missing, dim = false, selected = false }: { look: Look; size?: number; character?: Character; missing?: Zone[]; dim?: boolean; selected?: boolean }) {
  const border = selected ? 3 : 1.5;
  const inner = size - border * 2;
  return (
    <View style={{ width: size, height: size, borderRadius: 14, borderWidth: border, borderColor: selected ? '#FFFFFF' : `${RARITY_COLOR[look.rarity]}${dim ? '55' : 'BB'}`, backgroundColor: RARITY_BACKGROUND[look.rarity], overflow: 'hidden' }}>
      <View style={{ width: inner, height: inner, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', opacity: dim ? 0.45 : 1 }}>
        <ItemPicture look={look} size={inner} character={character} missing={missing} />
      </View>
    </View>
  );
}
