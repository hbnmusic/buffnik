/**
 * Where worn gear is drawn on a character, and how fingers move it. Pure, so it is unit tested.
 *
 * Positions are measured from the line the figure stands on, in figure heights, so an item stays put when the outfit
 * under it changes. Weapons, bags and accessories show on the character; clothing icons do not unless asked to, since
 * a flat picture of a glove looks stuck on. Clothes are worn by mixing outfits instead (see data/sheet/figure.ts).
 */
import type { GearSlot, Look } from '../engine';
import { GEAR_SLOTS } from '../engine';

/** A per-item adjustment. dx and dy move it, scale resizes it, rot turns it (degrees). */
export interface GearFit {
  dx: number;
  dy: number;
  scale: number;
  rot?: number;
  flip?: boolean;
  /** In front of or behind the character; unset follows the slot. */
  behind?: boolean;
  /** Drawn on the character at all; unset follows the slot. */
  show?: boolean;
}

export const NO_FIT: GearFit = { dx: 0, dy: 0, scale: 1 };

export interface Placement {
  /** Centre: x from the standing line, y from the top, in figure heights. */
  x: number;
  y: number;
  /** Side of the square the icon is fitted into, in figure heights. */
  size: number;
  behind?: boolean;
  show?: boolean;
}

/** dx was once a fraction of the figure's width; keeping that unit keeps saved positions where they were. */
const ASPECT = 0.45;

/** Saved adjustments are relative to these, so changing one would move items people placed by hand. */
export const DEFAULT_PLACEMENT: Record<GearSlot, Placement> = {
  head: { x: 0, y: 0.06, size: 0.14 },
  face: { x: 0, y: 0.1, size: 0.11 },
  body: { x: 0, y: 0.32, size: 0.3 },
  hands: { x: 0, y: 0.44, size: 0.28 },
  feet: { x: 0, y: 0.92, size: 0.24 },
  back: { x: 0.18, y: 0.4, size: 0.3, behind: true, show: true },
  weapon: { x: 0.18, y: 0.62, size: 0.36, show: true },
  accessory: { x: -0.19, y: 0.2, size: 0.2, show: true },
};

/** A fit without `show` was made by placing the item, so the item is meant to be seen. */
export const isShown = (slot: GearSlot, fit?: GearFit): boolean => (fit ? (fit.show ?? true) : (DEFAULT_PLACEMENT[slot].show ?? false));
export const isBehind = (slot: GearSlot, fit?: GearFit): boolean => fit?.behind ?? DEFAULT_PLACEMENT[slot].behind ?? false;

export interface Placed {
  /** Centre, in pixels from the standing line and the top of the figure. */
  cx: number;
  cy: number;
  size: number;
  rot: number;
  flip: boolean;
  behind: boolean;
}

export function placeGear(slot: GearSlot, fit: GearFit | undefined, figureHeight: number): Placed {
  const p = DEFAULT_PLACEMENT[slot];
  const f = fit ?? NO_FIT;
  return {
    cx: (p.x + f.dx * ASPECT) * figureHeight,
    cy: (p.y + f.dy) * figureHeight,
    size: p.size * f.scale * figureHeight,
    rot: f.rot ?? 0,
    flip: !!f.flip,
    behind: isBehind(slot, fit),
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round = (v: number) => Math.round(v * 1000) / 1000;
const turn = (deg: number) => Math.round((((deg % 360) + 540) % 360) - 180);

/** Change a fit by a step, keeping the item within reach. */
export function adjustFit(fit: GearFit | undefined, step: { dx?: number; dy?: number; scaleBy?: number; rotBy?: number }): GearFit {
  const f = fit ?? NO_FIT;
  return {
    ...f,
    dx: round(clamp(f.dx + (step.dx ?? 0), -1.2, 1.2)),
    dy: round(clamp(f.dy + (step.dy ?? 0), -0.9, 0.9)),
    scale: round(clamp(f.scale * (step.scaleBy ?? 1), 0.25, 3.5)),
    ...(step.rotBy !== undefined || f.rot !== undefined ? { rot: turn((f.rot ?? 0) + (step.rotBy ?? 0)) } : {}),
  };
}

export interface Finger {
  x: number;
  y: number;
}

/** The fit after fingers moved from `a` to `b`: one finger drags; two also resize and turn. */
export function gestureFit(start: GearFit | undefined, a: Finger[], b: Finger[], figureHeight: number): GearFit {
  const n = Math.min(a.length, b.length, 2);
  if (n === 0 || figureHeight <= 0) return start ?? NO_FIT;
  const mid = (t: Finger[]) => (n === 1 ? t[0] : { x: (t[0].x + t[1].x) / 2, y: (t[0].y + t[1].y) / 2 });
  const from = mid(a);
  const to = mid(b);
  const step: Parameters<typeof adjustFit>[1] = { dx: (to.x - from.x) / figureHeight / ASPECT, dy: (to.y - from.y) / figureHeight };
  if (n === 2) {
    const arm = (t: Finger[]) => ({ len: Math.hypot(t[1].x - t[0].x, t[1].y - t[0].y), angle: Math.atan2(t[1].y - t[0].y, t[1].x - t[0].x) });
    const u = arm(a);
    const v = arm(b);
    if (u.len > 10 && v.len > 10) {
      step.scaleBy = v.len / u.len;
      step.rotBy = ((v.angle - u.angle) * 180) / Math.PI;
    }
  }
  return adjustFit(start, step);
}

export interface WornItem {
  look: Look;
  slot: GearSlot;
  fit?: GearFit;
}

/** The gear a character wears, in slot order, with its fit. Items that no longer exist are skipped. */
export function wornGear(gear: Partial<Record<GearSlot, string>> | undefined, fits: Record<string, GearFit> | undefined, catalog: Look[]): WornItem[] {
  return GEAR_SLOTS.flatMap((slot) => {
    const look = catalog.find((l) => l.id === gear?.[slot]);
    return look && look.pack ? [{ look, slot, fit: fits?.[look.id] }] : [];
  });
}
