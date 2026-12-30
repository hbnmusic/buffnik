/** How the wardrobe is divided. Pure, so it is unit tested. */
import { GEAR_SLOTS, isMixable, itemCoinPrice, missingZones, type GearSlot, type Look } from '../engine';
import type { Zone } from '../data/sheet/figure';

export const FILTERS = ['sets', 'head', 'top', 'legs', 'weapon', 'back', 'extra'] as const;
export type Filter = (typeof FILTERS)[number];

export const FILTER_LABEL: Record<Filter, string> = { sets: 'Outfits', head: 'Head', top: 'Top', legs: 'Legs', weapon: 'Weapon', back: 'Back', extra: 'Extra' };

/** The gear slots shown under each filter. */
export const FILTER_SLOTS: Record<Filter, GearSlot[]> = {
  sets: [],
  head: ['head', 'face'],
  top: ['body', 'hands'],
  legs: ['feet'],
  weapon: ['weapon'],
  back: ['back'],
  extra: ['accessory'],
};

export const filterOf = (look: Look): Filter => {
  if (look.piece) return look.piece.zone;
  if (look.slot) return FILTERS.find((f) => FILTER_SLOTS[f].includes(look.slot!)) ?? 'extra';
  return 'sets';
};

const RARITY_ORDER = ['common', 'rare', 'epic', 'legendary'];

/** What to list under a filter: your own art before drawn looks, clothes before gear, owned before not, then by rarity. */
export function wardrobe(catalog: Look[], filter: Filter, owned: ReadonlySet<string>): Look[] {
  const rank = (l: Look) => [l.pack ? 0 : 1, l.slot ? 1 + GEAR_SLOTS.indexOf(l.slot) : 0, owned.has(l.id) ? 0 : 1, RARITY_ORDER.indexOf(l.rarity)];
  return catalog
    .filter((l) => filterOf(l) === filter)
    .map((l, i) => ({ l, r: [...rank(l), i] }))
    .sort((a, b) => {
      const k = a.r.findIndex((v, i) => v !== b.r[i]);
      return k < 0 ? 0 : a.r[k] - b.r[k];
    })
    .map((x) => x.l);
}

export interface Offer {
  /** What has to be bought to own the look. */
  ids: string[];
  price: number;
  /** For an outfit collected in pieces. */
  missing: Zone[];
}

/** What it takes to own a look: itself, or the missing pieces of an outfit. Null when it is owned already. */
export function offerFor(look: Look, catalog: Look[], owned: ReadonlySet<string>): Offer | null {
  if (owned.has(look.id)) return null;
  if (!isMixable(look)) return { ids: [look.id], price: itemCoinPrice(look), missing: [] };
  const missing = missingZones(look, owned);
  const pieces = missing.map((z) => catalog.find((l) => l.piece?.outfitId === look.id && l.piece.zone === z)!);
  return { ids: pieces.map((p) => p.id), price: pieces.reduce((n, p) => n + itemCoinPrice(p), 0), missing };
}

export interface Collection {
  sets: { owned: number; total: number };
  items: { owned: number; total: number };
}

/** Progress shown in the shop. Pieces are counted through their outfits. */
export function collection(catalog: Look[], owned: ReadonlySet<string>): Collection {
  const count = (list: Look[]) => ({ owned: list.filter((l) => owned.has(l.id)).length, total: list.length });
  return { sets: count(catalog.filter((l) => !l.slot && !l.piece)), items: count(catalog.filter((l) => l.slot)) };
}
