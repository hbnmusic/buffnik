/**
 * Brings packs imported by an older version up to the current cut-out: leftover background is taken out of every
 * picture, and outfits are measured so their pieces can be mixed. Runs once per pack, a piece at a time.
 */
import { ART_VERSION, type PackFile, type PackLook, type PackManifest } from '../data/packs';
import { parseSheetPath, polishPiece, sheetPath, type PieceFiles } from '../data/sheet/polish';
import type { PackFigure } from '../engine/wardrobe';
import { loadPacks, savePacks } from './looks';
import type { Store } from './store';

export interface PolishProgress {
  done: number;
  total: number;
}

export interface PackIo {
  read: (packId: string, path: string) => Promise<Uint8Array>;
  write: (packId: string, files: PackFile[]) => void;
  remove: (packId: string, paths: string[]) => void;
  /** Lets the screen draw between pieces. */
  pause: () => Promise<void>;
}

export const needsPolish = (pack: PackManifest): boolean => pack.art !== ART_VERSION;

const newPath = (l: PackLook): string => {
  const at = parseSheetPath(l.image);
  return at ? sheetPath({ ...at, round: at.round + 1 }) : `polished/${l.id}.png`;
};

/** Returns the number of packs brought up to date. */
export async function polishPacks(store: Store, io: PackIo, onProgress: (p: PolishProgress) => void): Promise<number> {
  const packs = (await loadPacks(store)).filter(needsPolish);
  const total = packs.reduce((n, p) => n + p.looks.length, 0);
  let done = 0;
  for (const pack of packs) {
    const changed = new Map<string, { from: string; image: string; figure?: PackFigure }>();
    const obsolete: string[] = [];
    for (const l of pack.looks) {
      onProgress({ done, total });
      await io.pause();
      let f: PieceFiles | null = null;
      try {
        f = polishPiece(await io.read(pack.id, l.image), l.image, newPath(l), !l.slot && !l.tiers);
      } catch {
        // Not a PNG, or unreadable: the look keeps the picture it has.
      }
      if (f) {
        // If this fails (a full disk), the pack is not marked as done and is tried again the next time the app opens.
        io.write(pack.id, f.files);
        changed.set(l.id, { from: l.image, image: f.image, figure: f.figure });
        if (f.image !== l.image) obsolete.push(l.image);
      }
      done++;
    }
    // The pack may have changed meanwhile, so only looks that still use the picture read above are updated.
    const now = await loadPacks(store);
    const current = now.find((p) => p.id === pack.id);
    if (!current) continue;
    const looks = current.looks.map((l) => {
      const c = changed.get(l.id);
      return c && c.from === l.image ? { ...l, image: c.image, ...(c.figure ? { figure: c.figure } : {}) } : l;
    });
    const same = current.looks.every((l) => pack.looks.some((o) => o.id === l.id && o.image === l.image));
    await savePacks(store, now.map((p) => (p === current ? { ...current, looks, ...(same ? { art: ART_VERSION } : {}) } : p)));
    const used = new Set(looks.flatMap((l) => [l.image, ...Object.values(l.tiers ?? {})]));
    io.remove(pack.id, obsolete.filter((p) => !used.has(p)));
  }
  return packs.length;
}
