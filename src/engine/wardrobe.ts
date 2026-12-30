/**
 * Looks (full outfits) and how they are unlocked. A look is owned if it is a starter,
 * was bought, or dropped as loot. Loot picks are deterministic: the same drop always
 * gives the same look, so replaying the game never changes the wardrobe.
 */
import { CONFIG } from './config';
import { ZONES, type FigureShape, type Zone } from '../data/sheet/figure';
import type { Rarity } from './loot';
import { hashSeed } from './replay';

export type LookStyle = 'tee' | 'tank' | 'hoodie' | 'jersey' | 'jacket' | 'gi' | 'armor' | 'robe' | 'suit';
/** Where a gear item is worn. A character wears at most one item per slot. */
export const GEAR_SLOTS = ['head', 'face', 'body', 'hands', 'feet', 'back', 'weapon', 'accessory'] as const;
export type GearSlot = (typeof GEAR_SLOTS)[number];

export type Accessory = 'none' | 'headband' | 'glasses' | 'cape' | 'scarf';

export interface Look {
  id: string;
  name: string;
  rarity: Rarity;
  style: LookStyle;
  /** Main garment colour, bottoms colour, accent colour (trim, belt, armour highlights). */
  primary: string;
  secondary: string;
  accent: string;
  accessory: Accessory;
  /** Owned from the start. */
  starter?: boolean;
  /** Set for gear items (an icon worn in a slot). Looks without a slot are full outfits. */
  slot?: GearSlot;
  /** Set for looks from an imported art pack: images replace the drawn figure. */
  pack?: { packId: string; image: string; tiers?: Record<string, string>; figure?: PackFigure };
  /** One zone of an outfit, collected and worn on its own. Owning all three owns the outfit. */
  piece?: { outfitId: string; zone: Zone };
}

/** An outfit picture that can be mixed: its measurements, and the head and top cut out as pictures of their own. */
export interface PackFigure {
  shape: FigureShape;
  head: string;
  top: string;
}

/** An outfit that is collected in pieces. */
export const isMixable = (l: Look): boolean => !l.slot && !l.piece && !!l.pack?.figure;
export const pieceId = (outfitId: string, zone: Zone): string => `${outfitId}#${zone}`;
export const ZONE_LABEL: Record<Zone, string> = { head: 'Head', top: 'Top', legs: 'Legs' };

/** Zones of a mixable outfit that are not owned yet. */
export const missingZones = (outfit: Look, owned: ReadonlySet<string>): Zone[] => (isMixable(outfit) ? ZONES.filter((z) => !owned.has(pieceId(outfit.id, z))) : []);

/** The three pieces of every mixable outfit. A starter outfit's pieces are owned from the start too. */
export function outfitPieces(catalog: Look[]): Look[] {
  return catalog.filter(isMixable).flatMap((o) =>
    ZONES.map((zone) => ({ ...o, id: pieceId(o.id, zone), name: `${o.name} · ${ZONE_LABEL[zone]}`, piece: { outfitId: o.id, zone } })),
  );
}

const L = (
  id: string,
  name: string,
  rarity: Rarity,
  style: LookStyle,
  primary: string,
  secondary: string,
  accent: string,
  accessory: Accessory = 'none',
  starter = false,
): Look => ({ id, name, rarity, style, primary, secondary, accent, accessory, ...(starter ? { starter: true } : {}) });

export const STARTER_LOOKS: Look[] = [
  L('gym-tee', 'Gym Tee', 'common', 'tee', '#8A93A6', '#3B4258', '#C9CFDD', 'none', true),
  L('navy-tee', 'Navy Tee', 'common', 'tee', '#2F4B8F', '#232A45', '#7FA0E8', 'none', true),
  L('red-tank', 'Red Tank', 'common', 'tank', '#D9534F', '#2B2B3A', '#FFB4AE', 'none', true),
  L('trail-hoodie', 'Trail Hoodie', 'common', 'hoodie', '#3E8E6B', '#2C3345', '#8FE0B9'),
  L('clean-white', 'Clean White', 'common', 'tee', '#E9E6F5', '#4A4F6A', '#FFFFFF'),
  L('blackout-tank', 'Blackout Tank', 'common', 'tank', '#22222B', '#3A3A4A', '#7C5CFF'),
  L('court-jersey', 'Court Jersey', 'common', 'jersey', '#E8B930', '#2A2A3A', '#FFF1B8'),
  L('night-hoodie', 'Night Hoodie', 'common', 'hoodie', '#6A4CD6', '#2A2540', '#B9A7FF'),
  L('dojo-gi', 'Dojo Gi', 'rare', 'gi', '#F1EEF8', '#2B2B3A', '#1B1B1B', 'headband'),
  L('track-jacket', 'Track Jacket', 'rare', 'jacket', '#1FA59B', '#23303D', '#B8FFF6'),
  L('sunrise-singlet', 'Sunrise Singlet', 'rare', 'tank', '#F08A3C', '#2C2A3D', '#FFD9B0', 'headband'),
  L('crimson-hoodie', 'Crimson Hoodie', 'rare', 'hoodie', '#B3263E', '#2A2233', '#FF9DB0', 'scarf'),
  L('harbor-jersey', 'Harbor Jersey', 'rare', 'jersey', '#2F7DD1', '#1F2A40', '#BFE0FF'),
  L('neon-tee', 'Neon Tee', 'rare', 'tee', '#E64FA8', '#2B2340', '#FFC2E6', 'glasses'),
  L('steel-plate', 'Steel Plate', 'epic', 'armor', '#9AA7BD', '#4B566B', '#F2C14E'),
  L('indigo-robe', 'Indigo Robe', 'epic', 'robe', '#3A3FA8', '#252A66', '#9DA3FF', 'scarf'),
  L('midnight-suit', 'Midnight Suit', 'epic', 'suit', '#1B1D2E', '#12131F', '#C7A8FF', 'glasses'),
  L('crimson-gi', 'Crimson Gi', 'epic', 'gi', '#C23B3B', '#2B1F2B', '#FFD27A', 'cape'),
  L('golden-champion', 'Golden Champion', 'legendary', 'armor', '#F2C14E', '#7A5A1E', '#FFF3C4', 'cape'),
  L('aurora-mantle', 'Aurora Mantle', 'legendary', 'robe', '#7C5CFF', '#2E7D7A', '#7FFFE0', 'cape'),
];

export function lookCoinPrice(rarity: Rarity): number {
  return CONFIG.economy.lookCoinPrices[rarity];
}

/** Coin price of a catalog entry: gear is cheaper than a full outfit of the same rarity, and a piece is a third of one. */
export function itemCoinPrice(item: Pick<Look, 'rarity' | 'slot' | 'piece'>): number {
  if (item.piece) return CONFIG.economy.pieceCoinPrices[item.rarity];
  return item.slot ? CONFIG.economy.gearCoinPrices[item.rarity] : CONFIG.economy.lookCoinPrices[item.rarity];
}

export interface LookEvent {
  date: string;
  /** A loot drop that rolled a look of this rarity, or a purchase of a specific look. */
  kind: 'drop' | 'purchase';
  /** Stable id: the drop's event id, or the purchase id. */
  eventId: string;
  rarity?: Rarity;
  lookId?: string;
}

const ORDER: Rarity[] = ['common', 'rare', 'epic', 'legendary'];

export interface LookResolution {
  /** Ids of every look owned, in catalog order. */
  owned: string[];
  /** Which look each loot drop gave, by drop event id. Store these: they keep past drops stable when the catalog grows. */
  picks: Record<string, string>;
}

/**
 * Work out the wardrobe. `fixed` holds picks made earlier; they are kept even if the catalog changed since
 * (for example an art pack was added), and only drops without a stored pick are rolled.
 */
export function resolveLooks(catalog: Look[], events: LookEvent[], fixed: Record<string, string> = {}): LookResolution {
  const owned = new Set(catalog.filter((l) => l.starter).map((l) => l.id));
  const picks: Record<string, string> = { ...fixed };
  const mixable = catalog.filter(isMixable);
  const known = new Set(catalog.map((l) => l.id));
  /** Owning an outfit owns its pieces; owning the last piece completes the outfit. */
  const settle = () => {
    for (const o of mixable) {
      const parts = ZONES.map((z) => pieceId(o.id, z)).filter((id) => known.has(id));
      if (owned.has(o.id)) parts.forEach((id) => owned.add(id));
      else if (parts.length > 0 && parts.every((id) => owned.has(id))) owned.add(o.id);
    }
  };
  // With imported art, drops come from it while any of that rarity is left; the drawn looks fill in after.
  const droppable = catalog.filter((l) => !isMixable(l));
  settle();
  const sorted = [...events].sort((a, b) => a.date.localeCompare(b.date) || a.eventId.localeCompare(b.eventId));

  for (const e of sorted) {
    if (e.kind === 'purchase') {
      if (e.lookId && known.has(e.lookId)) owned.add(e.lookId);
      settle();
      continue;
    }
    if (!e.rarity) continue;
    const existing = picks[e.eventId];
    if (existing) {
      if (known.has(existing)) owned.add(existing);
      settle();
      continue;
    }
    // Prefer the rolled rarity, then lower ones, then higher, so a drop is never wasted while looks remain.
    const start = ORDER.indexOf(e.rarity);
    const tryOrder = [...ORDER.slice(0, start + 1).reverse(), ...ORDER.slice(start + 1)];
    for (const rarity of tryOrder) {
      const left = droppable.filter((l) => l.rarity === rarity && !owned.has(l.id)).sort((a, b) => a.id.localeCompare(b.id));
      const art = left.filter((l) => l.pack);
      const pool = art.length > 0 ? art : left;
      if (pool.length > 0) {
        const pick = pool[hashSeed(e.eventId) % pool.length].id;
        owned.add(pick);
        picks[e.eventId] = pick;
        settle();
        break;
      }
    }
  }
  return { owned: catalog.filter((l) => owned.has(l.id)).map((l) => l.id), picks };
}

/** Ids of every look the player owns, given the catalog and what has happened, in order. */
export function ownedLookIds(catalog: Look[], events: LookEvent[]): string[] {
  return resolveLooks(catalog, events).owned;
}
