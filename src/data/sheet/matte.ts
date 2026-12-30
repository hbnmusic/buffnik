/**
 * Remove a saturated flat background (magenta, green...) from a picture, like a chroma key.
 *
 * Every pixel near the background is a blend p = a * colour + (1 - a) * background. How much of the background's own
 * tint a pixel carries gives a; solving for the colour takes the tint out. That leaves clean edges, turns glows into
 * real see-through glows, and opens the gaps inside bag handles and gears. Pure functions on RGBA pixels.
 */
import type { Rgba } from './png';

export interface Key {
  color: [number, number, number];
  /** Channels that are high and low in the background colour. */
  hi: number[];
  lo: number[];
  /** Tint of a pure background pixel. */
  full: number;
}

/** How to key on this background, or null if it is too grey to tell apart from the art. */
export function keyFor(color: [number, number, number]): Key | null {
  const mid = (Math.max(...color) + Math.min(...color)) / 2;
  const hi = [0, 1, 2].filter((c) => color[c] > mid);
  const lo = [0, 1, 2].filter((c) => color[c] <= mid);
  if (hi.length === 0 || lo.length === 0) return null;
  const full = Math.min(...hi.map((c) => color[c])) - Math.max(...lo.map((c) => color[c]));
  return full >= 110 ? { color, hi, lo, full } : null;
}

/** How much background tint a pixel carries, 0 to `key.full`. */
export function tintAt(d: Uint8Array, i: number, key: Key): number {
  const { hi, lo } = key;
  const h = hi.length === 1 ? d[i + hi[0]] : Math.min(d[i + hi[0]], d[i + hi[1]]);
  const l = lo.length === 1 ? d[i + lo[0]] : Math.max(d[i + lo[0]], d[i + lo[1]]);
  return h > l ? h - l : 0;
}

/** Colour distance within which a pixel simply is background. */
const SAME = 95;
/** Steps without the tint fading after which a colour counts as the art's own. */
const LEVEL = 5;
/** Alpha below this is noise from the image's compression. */
const FLOOR = 0.09;

/**
 * The picture with its background made transparent. Works inward from the background: only pixels connected to it
 * through tinted pixels are changed, so a purple coat on a magenta sheet keeps its colour behind its outline.
 * Pixels that are already transparent count as background, which is how pieces cut by an older version are repaired;
 * for those, `anyGap` opens enclosed areas in the background's hue whatever their size.
 */
export function matte(img: Rgba, key: Key, anyGap = false): Rgba {
  const { width: w, height: h, data: d } = img;
  const n = w * h;
  const out = new Uint8Array(d);
  const seen = new Uint8Array(n);
  const queue = new Int32Array(n);
  let tail = 0;
  const [br, bg, bb] = key.color;
  const near = key.full * 0.03;
  const push = (p: number) => {
    seen[p] = 1;
    queue[tail++] = p;
  };

  for (let p = 0, i = 0; p < n; p++, i += 4) {
    if (d[i + 3] < 8) push(p);
    else {
      const dr = d[i] - br;
      const dg = d[i + 1] - bg;
      const db = d[i + 2] - bb;
      if (dr * dr + dg * dg + db * db < SAME * SAME) push(p);
    }
  }
  if (tail === 0) return { width: w, height: h, data: out };

  const skew = key.hi.length === 2 ? key.color[key.hi[0]] - key.color[key.hi[1]] : 0;
  const hueGap = (p: number) => (key.hi.length === 2 ? Math.abs(d[p * 4 + key.hi[0]] - d[p * 4 + key.hi[1]] - skew) : 0);
  const sameHue = (p: number) => hueGap(p) < 24;

  // Small enclosed slivers (between fingers, under a strap) are darker than the background but the same hue.
  const smallest = anyGap ? n : Math.max(40, Math.round(n * 0.00012));
  const strong = key.full * 0.36;
  const mark = new Uint8Array(n);
  const comp: number[] = [];
  for (let start = 0; start < n; start++) {
    if (seen[start] || mark[start] || tintAt(d, start * 4, key) <= strong) continue;
    comp.length = 0;
    comp.push(start);
    mark[start] = 1;
    let touchesBackground = false;
    for (let k = 0; k < comp.length; k++) {
      const p = comp[k];
      const x = p % w;
      const visit = (q: number) => {
        if (seen[q]) touchesBackground = true;
        else if (!mark[q] && tintAt(d, q * 4, key) > strong) {
          mark[q] = 1;
          comp.push(q);
        }
      };
      if (x > 0) visit(p - 1);
      if (x < w - 1) visit(p + 1);
      if (p >= w) visit(p - w);
      if (p < n - w) visit(p + w);
    }
    if (touchesBackground || comp.length > smallest) continue;
    let sum = 0;
    for (const p of comp) sum += hueGap(p);
    if (sum / comp.length < 24) for (const p of comp) push(p);
  }

  // Breadth first, in rings, so a run of tinted pixels is followed only as far as a glow reaches. The tint of a real
  // edge or glow fades on the way in. Where it stays level for LEVEL steps, the colour is the art's own (a purple
  // coat), so the walk stops there and gives those pixels back.
  const reach = Math.max(6, Math.round(Math.max(w, h) * (anyGap ? 0.25 : 0.028)));
  const low = new Uint8Array(n).fill(255);
  const level = new Uint8Array(n);
  // 1: level colour found, 2: the art's own, 3: a small patch, so background, 4: background to begin with.
  const own = new Uint8Array(n);
  for (let k = 0; k < tail; k++) own[queue[k]] = 4;
  const step = key.full * 0.02;
  let depth = 0;
  const enter = (q: number, from: number) => {
    const tint = tintAt(d, q * 4, key);
    if (tint <= near) {
      seen[q] = 1; // the last, barely tinted pixel: cleaned, but not walked past
      queue[tail++] = q;
      level[q] = 255;
      return;
    }
    push(q);
    if (tint < low[from] - step) {
      low[q] = tint;
      return;
    }
    low[q] = low[from];
    level[q] = level[from] + 1;
    // Strongly tinted is background in shade (the slots of a gear) or a bright glow, however level.
    // So is a colour that took a while to settle: a garment starts right at its edge, a glow comes in slowly.
    if (level[q] < LEVEL || depth - LEVEL > 4 || tint > key.full * 0.5 || (tint > strong && sameHue(q))) return;
    level[q] = 254; // the art's own colour
    own[q] = 1;
  };
  let head = 0;
  for (; head < tail && depth < reach; ) {
    depth++;
    const end = tail;
    for (; head < end; head++) {
      const p = queue[head];
      if (own[p] === 1 || level[p] === 255) continue;
      const x = p % w;
      if (x > 0 && !seen[p - 1]) enter(p - 1, p);
      if (x < w - 1 && !seen[p + 1]) enter(p + 1, p);
      if (p >= w && !seen[p - w]) enter(p - w, p);
      if (p < n - w && !seen[p + w]) enter(p + w, p);
    }
  }

  // Give back the rest of each such colour, up to where it starts to blend with the background. A small patch is
  // background showing through a gap after all, and so is a larger one in exactly the background's hue.
  const patch: number[] = [];
  for (let k = 0; k < tail; k++) {
    if (own[queue[k]] !== 1) continue;
    patch.length = 0;
    patch.push(queue[k]);
    own[queue[k]] = 2;
    let gap = 0;
    for (let m = 0; m < patch.length; m++) {
      const p = patch[m];
      gap += hueGap(p);
      const most = tintAt(d, p * 4, key) + key.full * 0.06;
      const x = p % w;
      const visit = (q: number) => {
        if (own[q] > 1 || !seen[q]) return;
        const tint = tintAt(d, q * 4, key);
        if (tint <= near || tint > most || tint > key.full * 0.5 || tint < most - key.full * 0.12) return;
        own[q] = 2;
        patch.push(q);
      };
      if (x > 0) visit(p - 1);
      if (x < w - 1) visit(p + 1);
      if (p >= w) visit(p - w);
      if (p < n - w) visit(p + w);
    }
    const enough = gap / patch.length < 24 ? n * 0.003 : n * 0.0004;
    if (patch.length < enough) for (const p of patch) own[p] = 3;
  }

  for (let k = 0; k < tail; k++) {
    const p = queue[k];
    const i = p * 4;
    if (own[p] === 2) continue;
    if (d[i + 3] < 8) {
      out[i + 3] = 0;
      continue;
    }
    const a = 1 - tintAt(d, i, key) / (key.full * 0.985);
    if (a <= FLOOR) out[i + 3] = 0;
    else if (a < 1) {
      for (let c = 0; c < 3; c++) {
        const v = (d[i + c] - (1 - a) * key.color[c]) / a;
        out[i + c] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
      out[i + 3] = ((a - FLOOR) / (1 - FLOOR)) * d[i + 3];
    }
  }
  return { width: w, height: h, data: out };
}

/** Backgrounds the prompts ask for, tried when repairing pieces whose sheet is gone. */
const KNOWN: [number, number, number][] = [
  [255, 0, 255],
  [0, 255, 0],
];

/** The background an already cut piece was cut from, judged by the tint left on its edge; null if the edge is clean. */
export function leftoverKey(img: Rgba): Key | null {
  const { width: w, height: h, data: d } = img;
  const tinted = KNOWN.map(() => 0);
  const keys = KNOWN.map((c) => keyFor(c)!);
  let edge = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] < 8) continue;
      const open = x === 0 || y === 0 || x === w - 1 || y === h - 1 || d[i - 1] < 8 || d[i + 7] < 8 || d[i - w * 4 + 3] < 8 || d[i + w * 4 + 3] < 8;
      if (!open) continue;
      edge++;
      keys.forEach((k, q) => {
        if (tintAt(d, i, k) > 25) tinted[q]++;
      });
    }
  }
  const best = tinted[0] >= tinted[1] ? 0 : 1;
  return edge > 0 && tinted[best] / edge > 0.3 ? keys[best] : null;
}
