/** Character slots: each has its own look and appearance. Stored as one JSON document. */
import { ZONES, type Zone } from '../data/sheet/figure';
import { isMixable, pieceId, type GearSlot, type Look } from '../engine/wardrobe';
import type { GearFit } from '../ui/gearPlacement';
import type { Store } from './store';

export const MAX_CHARACTERS = 5;

export interface Character {
  id: string;
  name: string;
  skin: string;
  hairStyle: number;
  hairColor: string;
  eyeColor: string;
  /** Equipped look id (starter look ids, or 'packId:lookId' for art packs). */
  lookId: string;
  /** Zones worn from another outfit of the same art pack (outfit look ids). */
  mix?: Partial<Record<Zone, string>>;
  /** Gear item worn in each slot (catalog ids). */
  gear?: Partial<Record<GearSlot, string>>;
  /** How each worn item is placed on this character, by item id. */
  fit?: Record<string, GearFit>;
}

export interface CharacterBook {
  slots: Character[];
  activeId: string;
}

export function defaultCharacter(id = 'hero-1', name = 'Buffnik'): Character {
  return { id, name, skin: '#F4C7A1', hairStyle: 0, hairColor: '#5B3A29', eyeColor: '#4C7DD9', lookId: 'gym-tee' };
}

export function defaultBook(): CharacterBook {
  const c = defaultCharacter();
  return { slots: [c], activeId: c.id };
}

export const activeCharacter = (book: CharacterBook): Character => book.slots.find((c) => c.id === book.activeId) ?? book.slots[0];

export function addCharacter(book: CharacterBook, name: string, id: string): CharacterBook {
  if (book.slots.length >= MAX_CHARACTERS) throw new Error(`You can have up to ${MAX_CHARACTERS} characters.`);
  const base = activeCharacter(book);
  const c: Character = { ...base, id, mix: {}, name: name.trim() || `Hero ${book.slots.length + 1}`, gear: {}, fit: {} };
  return { slots: [...book.slots, c], activeId: c.id };
}

export function updateCharacter(book: CharacterBook, id: string, patch: Partial<Omit<Character, 'id'>>): CharacterBook {
  return { ...book, slots: book.slots.map((c) => (c.id === id ? { ...c, ...patch } : c)) };
}

export function removeCharacter(book: CharacterBook, id: string): CharacterBook {
  if (book.slots.length <= 1) throw new Error('Keep at least one character.');
  const slots = book.slots.filter((c) => c.id !== id);
  return { slots, activeId: book.activeId === id ? slots[0].id : book.activeId };
}

export const setActive = (book: CharacterBook, id: string): CharacterBook => (book.slots.some((c) => c.id === id) ? { ...book, activeId: id } : book);

/** If a character wears a look that is no longer owned (or no longer exists), put them back in a safe one. */
export function repairLooks(book: CharacterBook, ownedIds: string[]): CharacterBook {
  const fallback = ownedIds[0] ?? 'gym-tee';
  return {
    ...book,
    slots: book.slots.map((c) => {
      const lookId = ownedIds.includes(c.lookId) ? c.lookId : fallback;
      const mixed = Object.entries(c.mix ?? {}) as [Zone, string][];
      const keepMix = lookId === c.lookId ? mixed.filter(([zone, outfit]) => ownedIds.includes(pieceId(outfit, zone))) : [];
      const worn = Object.entries(c.gear ?? {}) as [GearSlot, string][];
      const keep = worn.filter(([, id]) => ownedIds.includes(id));
      if (lookId === c.lookId && keep.length === worn.length && keepMix.length === mixed.length) return c;
      return { ...c, lookId, mix: Object.fromEntries(keepMix), gear: Object.fromEntries(keep) };
    }),
  };
}

export type WornZones = Record<Zone, Look>;

/** The outfit each zone comes from, or null when the look is a drawn one or a picture that cannot be mixed. */
export function wornZones(c: Pick<Character, 'lookId' | 'mix'>, catalog: Look[]): WornZones | null {
  const base = catalog.find((l) => l.id === c.lookId);
  if (!base || !isMixable(base)) return null;
  const from = (zone: Zone): Look => {
    const o = c.mix?.[zone] ? catalog.find((l) => l.id === c.mix![zone]) : undefined;
    return o && isMixable(o) && o.pack!.packId === base.pack!.packId ? o : base;
  };
  return { head: from('head'), top: from('top'), legs: from('legs') };
}

/** Wear a whole outfit. */
export const wearOutfit = (book: CharacterBook, id: string, lookId: string): CharacterBook => updateCharacter(book, id, { lookId, mix: {} });

/** Wear one zone of an outfit, keeping the other two. Coming from another pack, the rest is that pack's base character. */
export function wearPiece(book: CharacterBook, id: string, zone: Zone, outfitId: string, catalog: Look[]): CharacterBook {
  const c = book.slots.find((s) => s.id === id);
  const outfit = catalog.find((l) => l.id === outfitId);
  if (!c || !outfit || !isMixable(outfit)) return book;
  const packId = outfit.pack!.packId;
  let zones = wornZones(c, catalog);
  let lookId = c.lookId;
  if (!zones || zones.head.pack!.packId !== packId) {
    const base = catalog.find((l) => isMixable(l) && l.starter && l.pack!.packId === packId);
    if (!base) return wearOutfit(book, id, outfitId);
    lookId = base.id;
    zones = { head: base, top: base, legs: base };
  }
  const next = { ...zones, [zone]: outfit };
  if (next.head.id === next.top.id && next.top.id === next.legs.id) return wearOutfit(book, id, next.head.id);
  const mix = Object.fromEntries(ZONES.filter((z) => next[z].id !== lookId).map((z) => [z, next[z].id]));
  return updateCharacter(book, id, { lookId, mix });
}

/** Wear a gear item in its slot, or take the slot's item off with `null`. */
export function equipGear(book: CharacterBook, id: string, slot: GearSlot, itemId: string | null): CharacterBook {
  return {
    ...book,
    slots: book.slots.map((c) => {
      if (c.id !== id) return c;
      const gear = { ...(c.gear ?? {}) };
      if (itemId === null) delete gear[slot];
      else gear[slot] = itemId;
      return { ...c, gear };
    }),
  };
}

/** Wear any look: a whole outfit, one piece of an outfit, or a gear item. */
export function wearLook(book: CharacterBook, id: string, look: Look, catalog: Look[]): CharacterBook {
  if (look.slot) return equipGear(book, id, look.slot, look.id);
  if (look.piece) return wearPiece(book, id, look.piece.zone, look.piece.outfitId, catalog);
  return wearOutfit(book, id, look.id);
}

/** Whether the character is wearing this look right now. */
export function isWearing(c: Character, look: Look, catalog: Look[]): boolean {
  if (look.slot) return c.gear?.[look.slot] === look.id;
  const zones = wornZones(c, catalog);
  if (!zones) return c.lookId === look.id;
  if (look.piece) return zones[look.piece.zone].id === look.piece.outfitId;
  return ZONES.every((z) => zones[z].id === look.id);
}

export async function loadBook(store: Store): Promise<CharacterBook> {
  const raw = await store.getMeta('characters');
  if (!raw) return defaultBook();
  try {
    const b = JSON.parse(raw) as CharacterBook;
    return b.slots?.length ? b : defaultBook();
  } catch {
    return defaultBook();
  }
}

export async function saveBook(store: Store, book: CharacterBook): Promise<void> {
  await store.setMeta('characters', JSON.stringify(book));
}
