/** Turn one cut piece into the files a pack stores: the picture, and for figures the parts needed for mixing. */
import type { PackFigure } from '../../engine/wardrobe';
import type { PackFile } from '../packs';
import { measureFigure, zonePictures } from './figure';
import { leftoverKey, matte } from './matte';
import { decodePng, encodePng, type Rgba } from './png';
import { trim } from './slicer';

export interface PieceFiles {
  image: string;
  figure?: PackFigure;
  files: PackFile[];
}

/** `path` ends in .png; a figure's extra pictures go beside it. */
export function pieceFiles(img: Rgba, path: string, isFigure: boolean): PieceFiles {
  const files: PackFile[] = [{ path, bytes: encodePng(img) }];
  if (!isFigure || img.height < 60 || img.height < img.width) return { image: path, files };
  const shape = measureFigure(img);
  const zones = zonePictures(img, shape);
  const head = path.replace(/\.png$/, '-head.png');
  const top = path.replace(/\.png$/, '-top.png');
  files.push({ path: head, bytes: encodePng(zones.head) }, { path: top, bytes: encodePng(zones.top) });
  return { image: path, figure: { shape, head, top }, files };
}

/**
 * Re-do a piece cut by an older version: take out leftover background, and measure figures. The result goes to
 * `path`, a new file name, so no image cache shows the old picture. Null when there is nothing to do.
 */
export function polishPiece(bytes: Uint8Array, current: string, path: string, isFigure: boolean): PieceFiles | null {
  const img = decodePng(bytes);
  const key = leftoverKey(img);
  if (key) return pieceFiles(trim(matte(img, key, true)), path, isFigure);
  // The picture stays, so its extra pictures are named after it.
  const f = pieceFiles(img, current.replace(/\.[a-z]+$/i, '.png'), isFigure);
  return f.figure ? { ...f, image: current, files: f.files.slice(1) } : null;
}

export interface SheetPath {
  sheet: number;
  kind: 'base' | 'outfit' | 'item';
  number: number;
  /** How many times the picture was replaced. */
  round: number;
}

/** Sheet pictures are named s<sheet>/[r<round>-]base.png, outfit-<n>.png or item-<n>.png. */
export function parseSheetPath(path: string): SheetPath | null {
  const m = path.match(/^s(\d+)\/(?:r(\d+)-)?(?:(base)|(outfit|item)-(\d+))\.png$/);
  return m ? { sheet: Number(m[1]), round: Number(m[2] ?? 0), kind: (m[3] ?? m[4]) as SheetPath['kind'], number: Number(m[5] ?? 0) } : null;
}

export function sheetPath(p: SheetPath): string {
  const name = p.kind === 'base' ? 'base' : `${p.kind}-${p.kind === 'item' ? String(p.number).padStart(2, '0') : p.number}`;
  return `s${p.sheet}/${p.round > 0 ? `r${p.round}-` : ''}${name}.png`;
}
