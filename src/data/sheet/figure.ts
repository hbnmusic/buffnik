/**
 * Mix and match. Outfits of one character are drawn in the same pose, so a figure can be put together from three
 * zones, each from a different outfit: the head (down to the neck), the top (neck to hem, arms included) and the legs.
 *
 *  - The neck is where the figure narrows below the head.
 *  - The hem is where a skirt or coat ends, found as a sudden step in width going up from the shins.
 *  - Top and legs meet at the lower of their two hems. Above it the top's picture shows its whole garment and its own
 *    legs, below it the other picture has nothing but legs, so the join is always leg to leg.
 *
 * measureFigure works on pixels once, at import; everything after that is arithmetic on its result.
 */
import type { Rgba } from './png';

export const ZONES = ['head', 'top', 'legs'] as const;
export type Zone = (typeof ZONES)[number];

/** Measurements of a trimmed figure picture. All positions are fractions of the picture's height. */
export interface FigureShape {
  /** Width of the picture. */
  w: number;
  neckY: number;
  neckX: number;
  hemY: number;
  /** Middle of the legs from LEG_FROM down, every LEG_STEP, and the width across both. */
  legX: number[];
  legW: number[];
}

const LEG_FROM = 0.56;
const LEG_STEP = 0.03;
const LEG_COUNT = 12;
const HIGHEST_HEM = 0.6;

const r4 = (v: number) => Math.round(v * 10000) / 10000;

export function measureFigure(img: Rgba): FigureShape {
  const { width: w, height: h, data } = img;
  const left = new Float64Array(h);
  const width = new Float64Array(h);
  const mean = new Float64Array(h);
  const count = new Float64Array(h);
  for (let y = 0; y < h; y++) {
    let a = -1;
    let b = -1;
    let sum = 0;
    let n = 0;
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] < 110) continue;
      if (a < 0) a = x;
      b = x;
      sum += x;
      n++;
    }
    left[y] = a < 0 ? (y > 0 ? left[y - 1] : 0) : a;
    width[y] = a < 0 ? 0 : b - a + 1;
    mean[y] = n ? sum / n : w / 2;
    count[y] = n;
  }
  const at = (f: number) => Math.min(h - 1, Math.max(0, Math.round(f * h)));

  // Neck: the first clear waist below the widest part of the head, with shoulders widening under it.
  let neck = -1;
  let widest = at(0.06);
  for (let y = widest; y < at(0.45); y++) {
    if (width[y] > width[widest]) widest = y;
    if (width[y] >= 0.8 * width[widest]) continue;
    let wider = 0;
    for (let k = y; k < Math.min(h, y + at(0.06)); k++) wider = Math.max(wider, width[k]);
    if (wider <= 1.15 * width[y]) continue;
    neck = y;
    for (let k = y; k < Math.min(h, y + at(0.06)); k++) if (width[k] < width[neck]) neck = k;
    break;
  }
  if (neck < 0) neck = at(0.17);

  // Hem: going up from the shins, the lowest place where the figure suddenly gets wider.
  const step = Math.max(2, at(0.012));
  let hem = at(HIGHEST_HEM);
  for (let y = at(0.86); y > at(HIGHEST_HEM); y--) {
    if (width[y - step] - width[y] > 0.03 * h) {
      hem = Math.min(h - 1, y + at(0.013));
      break;
    }
  }
  // A coat tail can hang a little lower between the legs: the hem is where that is over too.
  for (let y = hem; y < Math.min(h - at(0.03) - 1, hem + at(0.06)); y++) {
    if (count[y] - count[y + at(0.03)] > 0.02 * h) hem = y + Math.max(1, at(0.003));
  }

  const legX: number[] = [];
  const legW: number[] = [];
  for (let k = 0; k < LEG_COUNT; k++) {
    const y = at(LEG_FROM + k * LEG_STEP);
    legX.push(r4((left[y] + width[y] / 2) / h));
    legW.push(r4(width[y] / h));
  }
  return { w: r4(w / h), neckY: r4(neck / h), neckX: r4(mean[neck] / h), hemY: r4(hem / h), legX, legW };
}

function legAt(list: number[], y: number): number {
  const f = Math.min(LEG_COUNT - 1, Math.max(0, (y - LEG_FROM) / LEG_STEP));
  const k = Math.floor(f);
  const next = Math.min(LEG_COUNT - 1, k + 1);
  return list[k] + (list[next] - list[k]) * (f - k);
}

/** How far a head picture reaches below the neck line, and how much of a wide collar a top's picture gives up. */
const CURVE = 0.02;
const NECK_HALF = 0.036;

/**
 * The head and top as pictures of their own. A bare neck is cut straight, which does not show. Where a hood or a high
 * collar crosses the neck line, its edge is rounded off and gets a dark outline, like the rest of the drawing.
 */
export function zonePictures(img: Rgba, s: FigureShape): { head: Rgba; top: Rgba } {
  const { width: w, height: h, data } = img;
  const neck = Math.round(s.neckY * h);
  const line = Math.max(1.5, h * 0.0028);
  const curve = (x: number) => {
    const u = (Math.abs(x - s.neckX * h) / h - NECK_HALF) / 0.05;
    return u <= 0 ? 0 : Math.min(1, u) ** 1.5 * CURVE * h;
  };
  const make = (from: number, to: number, inside: (x: number, y: number) => number): Rgba => {
    const out = new Uint8Array(w * (to - from) * 4);
    for (let y = from; y < to; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (data[i + 3] === 0) continue;
        const depth = inside(x, y); // pixels from the cut, negative outside
        if (depth < 0) continue;
        const o = ((y - from) * w + x) * 4;
        const shade = depth < line && Math.abs(x - s.neckX * h) > NECK_HALF * h ? 0.22 : 1;
        out[o] = data[i] * shade;
        out[o + 1] = data[i + 1] * shade;
        out[o + 2] = data[i + 2] * shade;
        out[o + 3] = depth < 1 ? data[i + 3] * Math.max(0, depth) : data[i + 3];
      }
    }
    return { width: w, height: to - from, data: out };
  };
  const pad = Math.max(1, Math.round(h * 0.002));
  return {
    head: make(0, Math.min(h, neck + pad + 1), (x, y) => neck + pad - curve(x) - y + 1),
    top: make(Math.max(0, neck - pad), h, (x, y) => y - (neck - pad + curve(x)) + 1),
  };
}

/** The line a figure stands on: halfway between neck and feet, so outfits do not jump sideways when swapped. */
export const standX = (s: FigureShape): number => (s.neckX + s.legX[LEG_COUNT - 1]) / 2;

export interface Layer {
  zone: Zone;
  /** Which picture: the zone's own (see zonePictures), or the whole figure. */
  picture: 'head' | 'top' | 'whole';
  /** Rows of the figure this picture holds, as fractions of its height. */
  rows: [number, number];
  /** Rows shown. */
  from: number;
  to: number;
  /** Where the figure's left edge and top go, in figure heights, with x = 0 on the standing line; and its width. */
  x: number;
  y: number;
  w: number;
  /** Draw as a dark outline (the cuff where other legs begin). */
  cuff?: boolean;
}

/** How to stack three outfits' pictures into one figure, bottom layer first. */
export function mixLayers(head: FigureShape, top: FigureShape, legs: FigureShape): Layer[] {
  const topX = -standX(top);
  const out: Layer[] = [];
  let join = 1;
  if (top !== legs) {
    join = Math.min(0.92, Math.max(top.hemY, legs.hemY));
    // Fit the other legs' width to the ones above the join, within what does not look stretched.
    const fit = Math.min(1.09, Math.max(0.92, legAt(top.legW, join) / Math.max(0.01, legAt(legs.legW, join))));
    const at = { zone: 'legs' as const, picture: 'whole' as const, rows: [0, 1] as [number, number], x: topX + legAt(top.legX, join) - legAt(legs.legX, join) * fit, y: 0, w: legs.w * fit };
    out.push({ ...at, from: join, to: 1 }, { ...at, from: join - 0.0035, to: join + 0.0005, cuff: true });
  }
  if (head === top) {
    out.push({ zone: 'top', picture: 'whole', rows: [0, 1], from: 0, to: join, x: topX, y: 0, w: top.w });
  } else {
    out.push({ zone: 'top', picture: 'top', rows: [top.neckY - 0.002, 1], from: top.neckY - 0.002, to: join, x: topX, y: 0, w: top.w });
    out.push({ zone: 'head', picture: 'head', rows: [0, head.neckY + 0.002], from: 0, to: head.neckY + 0.002, x: topX + top.neckX - head.neckX, y: top.neckY - head.neckY, w: head.w });
  }
  // The cuff goes over the legs above it.
  return [...out.filter((l) => !l.cuff), ...out.filter((l) => l.cuff)];
}

/** The part of a figure to show on a zone's icon, as fractions of its height, padded a little. */
export function zoneCrop(s: FigureShape, zone: Zone): { from: number; to: number } {
  if (zone === 'head') return { from: 0, to: Math.min(1, s.neckY + 0.05) };
  if (zone === 'top') return { from: Math.max(0, s.neckY - 0.02), to: Math.min(1, s.hemY + 0.01) };
  return { from: Math.max(0, s.hemY - 0.02), to: 1 };
}

/** The middle of everything below the hem, feet included. */
export function legsCentre(s: FigureShape): number {
  const rows = s.legX.map((x, k) => ({ x, w: s.legW[k], y: LEG_FROM + k * LEG_STEP })).filter((r) => r.y > s.hemY);
  return (Math.min(...rows.map((r) => r.x - r.w / 2)) + Math.max(...rows.map((r) => r.x + r.w / 2))) / 2;
}

export function isFigureShape(v: unknown): v is FigureShape {
  const s = v as FigureShape;
  return !!s && [s.w, s.neckY, s.neckX, s.hemY].every((n) => typeof n === 'number' && Number.isFinite(n)) && [s.legX, s.legW].every((l) => Array.isArray(l) && l.length === LEG_COUNT);
}
