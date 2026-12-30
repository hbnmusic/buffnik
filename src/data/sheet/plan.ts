/**
 * Turn sliced pieces plus the text list from Gemini into an art pack: a manifest and image files.
 * Pure; the device layer writes the files and stores the manifest.
 */
import { GEAR_SLOTS, type GearSlot } from '../../engine/wardrobe';
import { ART_VERSION, packPaths, RARITIES, validateManifest, type PackFile, type PackLook, type PackManifest, type PackRarity } from '../packs';
import { parseSheetPath, pieceFiles, sheetPath, type SheetPath } from './polish';
import { DEFAULT_SLICE, prepareSheet, sliceSheet, type Piece, type SliceOptions, type SliceResult } from './slicer';

export interface ListedItem {
  number: number;
  name: string;
  slot?: GearSlot;
  rarity?: PackRarity;
}

export interface SheetList {
  character?: string;
  outfits: { name: string; rarity?: PackRarity }[];
  items: ListedItem[];
}

const SLOT_WORDS: Record<string, GearSlot> = {
  head: 'head', hat: 'head', helmet: 'head', hair: 'head',
  face: 'face', mask: 'face', eyes: 'face',
  body: 'body', torso: 'body', chest: 'body', clothing: 'body', top: 'body', legs: 'body', pants: 'body',
  hands: 'hands', hand: 'hands', gloves: 'hands', arms: 'hands',
  feet: 'feet', foot: 'feet', shoes: 'feet', boots: 'feet',
  back: 'back', cape: 'back',
  weapon: 'weapon', weapons: 'weapon', tool: 'weapon',
  accessory: 'accessory', accessories: 'accessory', jewelry: 'accessory', jewellery: 'accessory', prop: 'accessory', other: 'accessory',
};

const normSlot = (s: string): GearSlot | undefined => SLOT_WORDS[s.trim().toLowerCase().replace(/[^a-z]/g, '')];
const normRarity = (s: string): PackRarity | undefined => {
  const r = s.trim().toLowerCase().replace(/[^a-z]/g, '');
  return (RARITIES as readonly string[]).includes(r) ? (r as PackRarity) : undefined;
};

/** Parse the reply Gemini was asked to give. Lines it cannot read are ignored. */
export function parseSheetList(text: string): SheetList {
  const out: SheetList = { outfits: [], items: [] };
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.replace(/^[\s>*`]+|[\s*`]+$/g, '').replace(/\*\*/g, '');
    if (!line) continue;
    line = line.replace(/^(\d{1,3})[.):]\s+/, '$1 | '); // "3. Name" -> "3 | Name"
    let cells = line.split(/\s*[|\t]\s*/).map((c) => c.trim());
    const head = cells[0].toLowerCase();
    if (head === 'character' && cells[1]) out.character = cells[1];
    else if (head === 'outfit' && cells[1]) out.outfits.push({ name: cells[1], rarity: cells[2] ? normRarity(cells[2]) : undefined });
    else if (/^\d{1,3}$/.test(cells[0]) && cells[1]) {
      // "12 | Name - slot - rarity" is read like the pipe form.
      if (cells.length === 2) cells = [cells[0], ...cells[1].split(/\s+[-–—]\s+/).map((c) => c.trim())];
      out.items.push({ number: Number(cells[0]), name: cells[1], slot: cells[2] ? normSlot(cells[2]) : undefined, rarity: cells[3] ? normRarity(cells[3]) : undefined });
    }
  }
  return out;
}

const slug = (s: string, max: number) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/, '');

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h;
}

/** Spread items over rarities (60 / 25 / 10 / 5) when the list did not say. Stable for the same pack and item. */
export function defaultRarity(seed: string): PackRarity {
  const r = hash(seed) % 100;
  return r < 60 ? 'common' : r < 85 ? 'rare' : r < 95 ? 'epic' : 'legendary';
}

export interface PlanOptions {
  packId: string;
  packName: string;
  list: SheetList;
  /** Item numbers to leave out (deleted in the preview). */
  skipItems?: number[];
  /** Outfit numbers (1-based) to leave out. */
  skipOutfits?: number[];
  skipCharacter?: boolean;
  /** The pack so far, when adding another sheet to it. */
  existing?: PackManifest;
  /** Put new pictures on this sheet's looks instead of adding looks: the same sheet cut again, or a sharper copy. */
  replaceSheet?: number;
}

export interface SheetPlan {
  manifest: PackManifest;
  /** Files to write for this sheet (earlier sheets' files are already on the device). */
  files: PackFile[];
  added: { character: boolean; outfits: number; items: number };
  /** Looks that got a new picture. */
  replaced: number;
  /** Files nothing uses any more. */
  obsolete: string[];
  /** Id of the base character look, if this sheet added one. */
  baseLookId?: string;
  baseLookName?: string;
}

export type SheetPlanResult = { ok: true; plan: SheetPlan } | { ok: false; errors: string[] };

export function planSheetPack(pieces: Piece[], o: PlanOptions): SheetPlanResult {
  const existing = o.existing?.looks ?? [];
  const taken = new Set(existing.map((l) => l.id));
  const sheetNo = 1 + Math.max(0, ...existing.map((l) => Number(l.image.match(/^s(\d+)\//)?.[1] ?? 0)));
  const dir = `s${sheetNo}`;
  const swap = o.replaceSheet;
  const updated = new Map<string, PackLook>();
  const obsolete: string[] = [];
  const unique = (base: string): string => {
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base.slice(0, 36)}-${n}`;
    taken.add(id);
    return id;
  };

  const looks: PackLook[] = [];
  const files: PackFile[] = [];
  const added = { character: false, outfits: 0, items: 0 };
  let baseLookId: string | undefined;
  let baseLookName: string | undefined;
  const store = (p: Piece, path: string) => {
    const f = pieceFiles(p.image, path, p.kind !== 'item');
    files.push(...f.files);
    return { image: f.image, ...(f.figure ? { figure: f.figure } : {}) };
  };
  /** With replaceSheet: give the look this piece belongs to its new picture. Its id, price and owner stay. */
  const replace = (p: Piece, listed?: { name?: string; slot?: GearSlot }): boolean => {
    if (swap === undefined) return false;
    const kind: SheetPath['kind'] = p.kind === 'character' ? 'base' : p.kind;
    const number = p.kind === 'outfit' ? p.outfit : p.number;
    for (const l of existing) {
      const at = parseSheetPath(l.image);
      if (!at || at.sheet !== swap || at.kind !== kind || at.number !== number) continue;
      obsolete.push(l.image, ...(l.figure ? [l.figure.head, l.figure.top] : []));
      const { figure: _old, ...rest } = l;
      updated.set(l.id, { ...rest, ...store(p, sheetPath({ ...at, round: at.round + 1 })), ...(listed?.name ? { name: listed.name } : {}), ...(listed?.slot ? { slot: listed.slot } : {}) });
      return true;
    }
    return false;
  };

  for (const p of pieces) {
    if (p.kind === 'character' && !o.skipCharacter) {
      if (replace(p, { name: o.list.character })) continue;
      const id = unique('base');
      const name = o.list.character ?? o.packName;
      looks.push({ id, name, rarity: 'common', ...store(p, `${dir}/base.png`), starter: true });
      added.character = true;
      baseLookId = id;
      baseLookName = name;
    } else if (p.kind === 'outfit' && !(o.skipOutfits ?? []).includes(p.outfit)) {
      const listed = o.list.outfits[p.outfit - 1];
      if (replace(p, { name: listed?.name })) continue;
      const name = listed?.name ?? `Outfit ${p.outfit}`;
      const id = unique(`outfit-${sheetNo}-${p.outfit}-${slug(name, 16)}`.replace(/-+$/, ''));
      looks.push({ id, name, rarity: listed?.rarity ?? 'rare', ...store(p, `${dir}/outfit-${p.outfit}.png`) });
      added.outfits++;
    } else if (p.kind === 'item' && !(o.skipItems ?? []).includes(p.number)) {
      const listed = o.list.items.find((i) => i.number === p.number);
      if (replace(p, listed)) continue;
      const name = listed?.name ?? `Item ${p.number}`;
      const num = String(p.number).padStart(2, '0');
      const id = unique(`i${sheetNo}-${num}-${slug(name, 20)}`.replace(/-+$/, ''));
      looks.push({
        id,
        name,
        rarity: listed?.rarity ?? defaultRarity(`${o.packId}:${sheetNo}:${p.number}`),
        ...store(p, `${dir}/item-${num}.png`),
        slot: listed?.slot ?? 'accessory',
      });
      added.items++;
    }
  }
  if (looks.length === 0 && updated.size === 0) return { ok: false, errors: ['Nothing to import: every piece was removed.'] };

  const manifest: PackManifest = { format: 1, id: o.packId, name: o.existing?.name ?? o.packName, looks: [...existing.map((l) => updated.get(l.id) ?? l), ...looks], ...(!o.existing || o.existing.art === ART_VERSION ? { art: ART_VERSION } : {}) };
  const v = validateManifest(manifest);
  if (!v.ok) return v;
  return { ok: true, plan: { manifest: v.manifest, files, added, replaced: updated.size, obsolete: unused(obsolete, v.manifest), baseLookId, baseLookName } };
}

export { GEAR_SLOTS };

/** How the list lines up with what was found, in words. Empty when everything matches. */
export function listWarnings(list: SheetList, pieces: Piece[]): string[] {
  const out: string[] = [];
  const items = pieces.filter((p) => p.kind === 'item').length;
  const outfits = pieces.filter((p) => p.kind === 'outfit').length;
  if (list.items.length === 0) out.push('No item list was pasted, so items are named "Item 1", "Item 2" and so on and treated as accessories.');
  else if (list.items.length !== items) out.push(`The list has ${list.items.length} items but ${items} pieces were found. Names follow the list numbers in reading order, so check the preview.`);
  if (list.outfits.length > 0 && list.outfits.length !== outfits) out.push(`The list has ${list.outfits.length} outfits but ${outfits} were found.`);
  return out;
}

/** Merge distances tried by auto mode, from the most joined to none. */
export const AUTO_GAPS = [DEFAULT_SLICE.mergeGap, 0.003, 0];

/**
 * Cut the sheet at each merge distance and keep the cut whose piece counts best match the pasted list
 * (items, and outfits when listed). On a tie the more joined cut wins, so parts of one item stay together.
 * With no list there is nothing to compare against, so the finest cut is used: generated sheets usually
 * leave less space between items than asked for. Returns the merge distance used.
 */
export function sliceAuto(source: Parameters<typeof prepareSheet>[0], list: SheetList, opt: Partial<SliceOptions> = {}): { result: SliceResult; gap: number } {
  const img = prepareSheet(source); // key the background once for all the cuts
  if (list.items.length === 0) return { result: sliceSheet(img, { ...opt, mergeGap: 0 }), gap: 0 };
  let best: { result: SliceResult; gap: number; miss: number } | null = null;
  for (const gap of AUTO_GAPS) {
    const result = sliceSheet(img, { ...opt, mergeGap: gap });
    const items = result.pieces.filter((p) => p.kind === 'item').length;
    const outfits = result.pieces.filter((p) => p.kind === 'outfit').length;
    const miss = Math.abs(items - list.items.length) + (list.outfits.length > 0 ? Math.abs(outfits - list.outfits.length) : 0);
    if (!best || miss < best.miss) best = { result, gap, miss };
    if (miss === 0) break;
  }
  return { result: best!.result, gap: best!.gap };
}

/** Of the files a change leaves behind, the ones the pack really does not use any more. */
function unused(paths: string[], manifest: PackManifest): string[] {
  const used = packPaths(manifest);
  return paths.filter((p) => !used.has(p));
}

export interface SheetInPack {
  sheet: number;
  figures: number;
  items: number;
  /** The highest item number, which counts items left out at import too. */
  last: number;
}

/** The sheets a pack was made from. */
export function sheetsInPack(pack: PackManifest | undefined): SheetInPack[] {
  const by = new Map<number, SheetInPack>();
  for (const l of pack?.looks ?? []) {
    const at = parseSheetPath(l.image);
    if (!at) continue;
    const s = by.get(at.sheet) ?? { sheet: at.sheet, figures: 0, items: 0, last: 0 };
    if (at.kind === 'item') {
      s.items++;
      s.last = Math.max(s.last, at.number);
    } else s.figures++;
    by.set(at.sheet, s);
  }
  return [...by.values()].sort((a, b) => a.sheet - b.sheet);
}

/** The sheet these pieces look like a new cut of: the same figures, and items within a couple. */
export function sameSheet(pack: PackManifest | undefined, pieces: Piece[]): number | null {
  const items = pieces.filter((p) => p.kind === 'item').length;
  const figures = pieces.length - items;
  return sheetsInPack(pack).find((s) => s.figures === figures && Math.abs(s.items - items) <= 2)?.sheet ?? null;
}

export type FigureTarget = { kind: 'character'; packId: string; packName: string } | { kind: 'outfit'; pack: PackManifest; name: string; rarity: PackRarity } | { kind: 'sharper'; pack: PackManifest; lookId: string };

/** One big picture of a single figure: a new character, a new outfit for one, or a sharper picture of a look. */
export function planFigure(piece: Piece, target: FigureTarget): SheetPlanResult {
  const figure: Piece = { ...piece, kind: 'outfit', number: 0, outfit: 1 };
  if (target.kind === 'character') return planSheetPack([{ ...piece, kind: 'character' }], { packId: target.packId, packName: target.packName, list: { character: target.packName, outfits: [], items: [] } });
  if (target.kind === 'outfit') return planSheetPack([figure], { packId: target.pack.id, packName: target.pack.name, existing: target.pack, list: { outfits: [{ name: target.name, rarity: target.rarity }], items: [] } });
  const look = target.pack.looks.find((l) => l.id === target.lookId);
  if (!look) return { ok: false, errors: ['That outfit is no longer in the pack.'] };
  const at = parseSheetPath(look.image) ?? { sheet: 0, kind: 'outfit' as const, number: target.pack.looks.indexOf(look) + 1, round: 0 };
  const f = pieceFiles(piece.image, sheetPath({ ...at, round: at.round + 1 }), true);
  const { figure: old, ...rest } = look;
  const next: PackLook = { ...rest, image: f.image, ...(f.figure ? { figure: f.figure } : {}) };
  const v = validateManifest({ ...target.pack, looks: target.pack.looks.map((l) => (l === look ? next : l)) });
  if (!v.ok) return v;
  return { ok: true, plan: { manifest: v.manifest, files: f.files, added: { character: false, outfits: 0, items: 0 }, replaced: 1, obsolete: unused([look.image, ...(old ? [old.head, old.top] : [])], v.manifest) } };
}
