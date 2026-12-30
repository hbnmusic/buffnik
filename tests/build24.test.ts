import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STARTER_LOOKS, ZONE_LABEL, itemCoinPrice, pieceId, resolveLooks, type Look, type LookEvent } from '../src/engine';
import { ART_VERSION, packPaths, validateManifest, type PackManifest } from '../src/data/packs';
import { measureFigure, mixLayers, zonePictures, ZONES } from '../src/data/sheet/figure';
import { keyFor, leftoverKey, matte } from '../src/data/sheet/matte';
import { parseSheetList, planFigure, planSheetPack, sameSheet, sheetsInPack } from '../src/data/sheet/plan';
import { decodePng, encodePng, type Rgba } from '../src/data/sheet/png';
import { parseSheetPath, polishPiece, sheetPath } from '../src/data/sheet/polish';
import { sliceSheet, type Piece } from '../src/data/sheet/slicer';
import { defaultBook, isWearing, repairLooks, wearLook, wearOutfit, wearPiece, wornZones } from '../src/state/characters';
import { addPack, buildCatalog, loadPacks } from '../src/state/looks';
import { needsPolish, polishPacks } from '../src/state/polishPacks';
import { createMemoryStore } from '../src/state/store';

const MAGENTA: [number, number, number] = [255, 0, 255];

/** Paints rectangles and discs, with soft edges like a real drawing, on a flat colour. */
function paint(w: number, h: number, bg: [number, number, number], at: (x: number, y: number) => { c: [number, number, number]; a: number } | null): Rgba {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = at(x, y);
      const i = (y * w + x) * 4;
      for (let k = 0; k < 3; k++) data[i + k] = Math.round(p ? p.c[k] * p.a + bg[k] * (1 - p.a) : bg[k]);
      data[i + 3] = 255;
    }
  }
  return { width: w, height: h, data };
}

/** A paper doll: head, narrow neck, a top with a flared skirt ending at `hem`, two legs. `lean` moves the whole figure. */
function doll(hem: number, lean = 0): Rgba {
  const w = 200;
  const h = 400;
  const data = new Uint8Array(w * h * 4);
  const span = (y: number, a: number, b: number, c: number[]) => {
    for (let x = Math.round(a + lean); x < Math.round(b + lean); x++) data.set([...c, 255], (y * w + x) * 4);
  };
  for (let y = 0; y < h; y++) {
    const f = y / h;
    if (f < 0.15) span(y, 100 - 30, 100 + 30, [240, 210, 190]);
    else if (f < 0.18) span(y, 100 - 9, 100 + 9, [240, 210, 190]);
    else if (f < hem) span(y, 100 - 40 - 20 * f, 100 + 40 + 20 * f, [40, 60, 120]);
    else {
      span(y, 100 - 26, 100 - 6, [60, 40, 30]);
      span(y, 100 + 6, 100 + 26, [60, 40, 30]);
    }
  }
  return { width: w, height: h, data };
}

const asPiece = (image: Rgba, kind: Piece['kind'], n = 0): Piece => ({ kind, number: kind === 'item' ? n : 0, outfit: kind === 'outfit' ? n : 0, image }) as Piece;

/** An item picture: a plain disc. */
const disc = (c: [number, number, number] = [200, 60, 40]): Rgba => {
  const img = paint(60, 60, c, () => null);
  for (let y = 0; y < 60; y++) for (let x = 0; x < 60; x++) if (Math.hypot(x - 30, y - 30) > 28) img.data.set([0, 0, 0, 0], (y * 60 + x) * 4);
  return img;
};

function testPack(): PackManifest {
  const pieces = [asPiece(doll(0.6), 'character'), asPiece(doll(0.7, 4), 'outfit', 1), asPiece(doll(0.65, -6), 'outfit', 2), asPiece(disc(), 'item', 1), asPiece(disc(), 'item', 2)];
  const list = parseSheetList('CHARACTER | Doll\nOUTFIT | Coat | rare\nOUTFIT | Suit | epic\n1 | Sword | weapon | rare\n2 | Gloves | hands | common');
  const r = planSheetPack(pieces, { packId: 'doll', packName: 'Doll', list });
  assert.ok(r.ok);
  return r.ok ? r.plan.manifest : (null as never);
}

const ids = (pack: PackManifest) => ({
  base: `doll:${pack.looks.find((l) => l.starter)!.id}`,
  coat: `doll:${pack.looks.find((l) => l.name === 'Coat')!.id}`,
  suit: `doll:${pack.looks.find((l) => l.name === 'Suit')!.id}`,
  sword: `doll:${pack.looks.find((l) => l.name === 'Sword')!.id}`,
});

test('matte: a soft edge comes back in the art’s own colour, with no background in it', () => {
  // A dark disc with a two-pixel soft edge on magenta.
  const img = paint(80, 80, MAGENTA, (x, y) => {
    const d = Math.hypot(x - 40, y - 40);
    return d < 26 ? { c: [30, 30, 40], a: 1 } : d < 29 ? { c: [30, 30, 40], a: (29 - d) / 3 } : null;
  });
  const key = keyFor(MAGENTA);
  assert.ok(key);
  const out = matte(img, key!);
  assert.equal(out.data[3], 0, 'the corner is see-through');
  for (let i = 0; i < out.data.length; i += 4) {
    if (out.data[i + 3] < 30) continue;
    assert.ok(out.data[i] - out.data[i + 1] < 40, `no magenta left (${out.data.slice(i, i + 4)})`);
  }
  assert.equal(leftoverKey(out), null);
  assert.equal(keyFor([128, 130, 127]), null, 'a grey background has no colour to take out');
});

test('matte: a purple garment keeps its colour', () => {
  const img = paint(80, 80, MAGENTA, (x, y) => (Math.hypot(x - 40, y - 40) < 28 ? { c: [120, 60, 180], a: 1 } : null));
  const out = matte(img, keyFor(MAGENTA)!);
  const i = (40 * 80 + 40) * 4;
  assert.deepEqual([...out.data.slice(i, i + 4)], [120, 60, 180, 255]);
});

test('polish: a picture cut by the old version loses its magenta rim', () => {
  // The old cut kept rim pixels solid with background mixed into them.
  const img = paint(100, 100, MAGENTA, (x, y) => {
    const d = Math.hypot(x - 50, y - 50);
    return d < 40 ? { c: [30, 30, 40], a: 1 } : d < 43 ? { c: [30, 30, 40], a: (43 - d) / 3 } : null;
  });
  for (let y = 0; y < 100; y++) for (let x = 0; x < 100; x++) if (Math.hypot(x - 50, y - 50) >= 42) img.data[(y * 100 + x) * 4 + 3] = 0;
  assert.ok(leftoverKey(img), 'the rim is recognised');
  const f = polishPiece(encodePng(img), 's1/item-01.png', 's1/r1-item-01.png', false);
  assert.ok(f);
  assert.equal(f!.image, 's1/r1-item-01.png');
  assert.equal(leftoverKey(decodePng(f!.files[0].bytes)), null);
  assert.equal(polishPiece(encodePng(disc()), 's1/item-01.png', 's1/r1-item-01.png', false), null, 'a clean item is left alone');
});

test('sheet paths: read and written the same way, with a round for replaced pictures', () => {
  for (const p of ['s1/base.png', 's2/outfit-3.png', 's1/item-07.png', 's1/r2-item-24.png', 's3/r1-base.png']) assert.equal(sheetPath(parseSheetPath(p)!), p);
  assert.equal(parseSheetPath('art/ember.png'), null);
});

test('figure: neck and hem are found, and moving the figure sideways moves only the x values', () => {
  const a = measureFigure(doll(0.65));
  assert.ok(a.neckY > 0.145 && a.neckY < 0.185, `neck at ${a.neckY}`);
  assert.ok(a.hemY >= 0.65 && a.hemY < 0.69, `hem at ${a.hemY}`);
  assert.ok(Math.abs(a.neckX - 0.25) < 0.01);
  const b = measureFigure(doll(0.65, 10));
  assert.equal(b.hemY, a.hemY);
  assert.ok(Math.abs(b.neckX - a.neckX - 0.025) < 0.002);
});

test('figure: mixed layers meet at the lower hem and line up neck to neck and leg to leg', () => {
  const [a, b, c] = [measureFigure(doll(0.6)), measureFigure(doll(0.7, 8)), measureFigure(doll(0.65, -8))];
  const layers = mixLayers(a, b, c);
  const legs = layers.find((l) => l.zone === 'legs' && !l.cuff)!;
  const top = layers.find((l) => l.zone === 'top')!;
  const head = layers.find((l) => l.zone === 'head')!;
  assert.equal(legs.from, Math.max(b.hemY, c.hemY));
  assert.equal(top.to, legs.from);
  assert.ok(Math.abs(head.x + a.neckX - (top.x + b.neckX)) < 0.001, 'necks meet');
  assert.ok(Math.abs(legs.x + c.legX[6] * (legs.w / c.w) - (top.x + b.legX[6])) < 0.02, 'legs meet');
  assert.equal(mixLayers(a, a, a).length, 1, 'a full set is the untouched picture');
  const z = zonePictures(doll(0.6), a);
  assert.ok(z.head.height < z.top.height && z.head.width === 200);
});

test('pieces: an outfit is collected in three pieces, and the last one completes it', () => {
  const pack = testPack();
  const { base, coat, suit } = ids(pack);
  const catalog = buildCatalog([pack]);
  assert.equal(catalog.filter((l) => l.piece).length, 9);
  const buy = (lookId: string, n: number): LookEvent => ({ date: `2026-12-0${n}`, kind: 'purchase', eventId: `p${n}`, lookId });
  const start = resolveLooks(catalog, []).owned;
  for (const z of ZONES) assert.ok(start.includes(pieceId(base, z)), 'the base character’s own clothes are yours');
  assert.ok(!start.includes(coat));
  const two = resolveLooks(catalog, [buy(pieceId(coat, 'top'), 1), buy(pieceId(coat, 'legs'), 2)]).owned;
  assert.ok(!two.includes(coat));
  const three = resolveLooks(catalog, [buy(pieceId(coat, 'top'), 1), buy(pieceId(coat, 'legs'), 2), buy(pieceId(coat, 'head'), 3)]).owned;
  assert.ok(three.includes(coat), 'set complete');
  // An outfit bought whole before this version still counts, with all its pieces.
  const old = resolveLooks(catalog, [buy(suit, 1)]).owned;
  assert.ok(old.includes(suit) && ZONES.every((z) => old.includes(pieceId(suit, z))));
  const price = (id: string) => itemCoinPrice(catalog.find((l) => l.id === id)!);
  assert.ok(Math.abs(price(pieceId(coat, 'top')) * 3 - price(coat)) <= price(coat) * 0.05, 'three pieces cost what the outfit did');
  assert.equal(catalog.find((l) => l.id === pieceId(coat, 'top'))!.name, `Coat · ${ZONE_LABEL.top}`);
});

test('pieces: loot gives your own art first, never a whole splittable outfit, then falls back to drawn looks', () => {
  const catalog = buildCatalog([testPack()]);
  const events = Array.from({ length: 5 }, (_, i): LookEvent => ({ date: `2026-12-0${i + 1}`, kind: 'drop', eventId: `d${i}`, rarity: 'rare' }));
  const { picks } = resolveLooks(catalog, events);
  const got = events.map((e) => catalog.find((l) => l.id === picks[e.eventId])!);
  assert.ok(got.slice(0, 4).every((l) => l.pack && (l.piece || l.slot)), 'three coat pieces and the sword');
  assert.ok(!got[4].pack, 'then a drawn look');
  assert.ok(STARTER_LOOKS.includes(got[4]));
});

test('wearing: pieces mix, a full match becomes the outfit, and unowned pieces are taken off', () => {
  const pack = testPack();
  const { base, coat, suit, sword } = ids(pack);
  const catalog = buildCatalog([pack]);
  const look = (id: string): Look => catalog.find((l) => l.id === id)!;
  let book = defaultBook();
  const id = book.activeId;
  const zones = () => {
    const z = wornZones(book.slots[0], catalog);
    return z && [z.head.id, z.top.id, z.legs.id];
  };
  assert.equal(zones(), null, 'a drawn look has no zones');
  // From a drawn look, the first piece brings the pack’s base character with it.
  book = wearPiece(book, id, 'top', coat, catalog);
  assert.deepEqual(zones(), [base, coat, base]);
  book = wearLook(book, id, look(pieceId(suit, 'legs')), catalog);
  assert.deepEqual(zones(), [base, coat, suit]);
  assert.ok(isWearing(book.slots[0], look(pieceId(coat, 'top')), catalog));
  assert.ok(!isWearing(book.slots[0], look(coat), catalog));
  book = wearPiece(wearPiece(book, id, 'head', coat, catalog), id, 'legs', coat, catalog);
  assert.deepEqual(zones(), [coat, coat, coat]);
  assert.equal(book.slots[0].lookId, coat);
  assert.deepEqual(book.slots[0].mix, {});
  assert.ok(isWearing(book.slots[0], look(coat), catalog));
  book = wearLook(book, id, look(sword), catalog);
  assert.ok(isWearing(book.slots[0], look(sword), catalog));

  book = wearPiece(wearOutfit(book, id, base), id, 'legs', suit, catalog);
  const owned = resolveLooks(catalog, []).owned;
  book = repairLooks(book, owned);
  assert.deepEqual(zones(), [base, base, base]);
  assert.deepEqual(book.slots[0].gear, {});
});

test('replace: a new cut of the same sheet keeps every look’s id and rarity and only swaps pictures', () => {
  const pack = testPack();
  const pieces = [asPiece(doll(0.61), 'character'), asPiece(doll(0.71), 'outfit', 1), asPiece(doll(0.66), 'outfit', 2), asPiece(disc(), 'item', 1), asPiece(disc(), 'item', 2)];
  assert.deepEqual(sheetsInPack(pack), [{ sheet: 1, figures: 3, items: 2, last: 2 }]);
  assert.equal(sameSheet(pack, pieces), 1);
  assert.equal(sameSheet(pack, pieces.slice(1)), null);
  const r = planSheetPack(pieces, { packId: pack.id, packName: pack.name, list: parseSheetList(''), existing: pack, replaceSheet: 1 });
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.plan.replaced, 5);
  assert.deepEqual(r.plan.manifest.looks.map((l) => [l.id, l.name, l.rarity]), pack.looks.map((l) => [l.id, l.name, l.rarity]));
  assert.ok(r.plan.manifest.looks.every((l, i) => l.image !== pack.looks[i].image && r.plan.files.some((f) => f.path === l.image)));
  assert.deepEqual(r.plan.obsolete.sort(), pack.looks.flatMap((l) => [l.image, ...(l.figure ? [l.figure.head, l.figure.top] : [])]).sort());
  assert.equal(r.plan.baseLookId, undefined, 'no second character is made');
});

test('one big figure: a sharper picture, a new outfit, or a new character', () => {
  const pack = testPack();
  const coat = pack.looks.find((l) => l.name === 'Coat')!;
  const big = asPiece(doll(0.7), 'character');
  const sharper = planFigure(big, { kind: 'sharper', pack, lookId: coat.id });
  assert.ok(sharper.ok);
  if (sharper.ok) {
    const now = sharper.plan.manifest.looks.find((l) => l.id === coat.id)!;
    assert.equal(now.image, 's1/r1-outfit-1.png');
    assert.equal(now.rarity, 'rare');
    assert.equal(sharper.plan.manifest.looks.length, pack.looks.length);
    assert.ok(sharper.plan.obsolete.includes(coat.image));
  }
  const outfit = planFigure(big, { kind: 'outfit', pack, name: 'Winter Gown', rarity: 'legendary' });
  assert.ok(outfit.ok);
  if (outfit.ok) {
    const added = outfit.plan.manifest.looks.find((l) => l.name === 'Winter Gown')!;
    assert.equal(added.rarity, 'legendary');
    assert.ok(added.figure);
    assert.equal(outfit.plan.manifest.looks.length, pack.looks.length + 1);
  }
  const hero = planFigure(big, { kind: 'character', packId: 'knight', packName: 'Knight' });
  assert.ok(hero.ok && hero.plan.manifest.looks[0].starter && hero.plan.baseLookName === 'Knight');
});

test('polish: an old pack is measured and cleaned once, and ids stay the same', async () => {
  const fixture = decodePng(new Uint8Array(readFileSync(new URL('./fixtures/sheet-aa.png', import.meta.url))));
  const cut = sliceSheet(fixture).pieces;
  const plan = planSheetPack(cut, { packId: 'old', packName: 'Old', list: parseSheetList('') });
  assert.ok(plan.ok);
  if (!plan.ok) return;
  // What an older version stored: no measurements, no version.
  const old: PackManifest = { format: 1, id: 'old', name: 'Old', looks: plan.plan.manifest.looks.map(({ figure: _f, ...l }) => l) };
  const files = new Map(plan.plan.files.map((f) => [f.path, f.bytes]));
  files.set(old.looks[6].image, new Uint8Array([1, 2, 3])); // one unreadable file must not stop the rest
  const store = createMemoryStore();
  await addPack(store, old);
  assert.ok(needsPolish(old));
  const steps: number[] = [];
  const io = {
    read: async (_: string, path: string) => files.get(path)!,
    write: (_: string, list: { path: string; bytes: Uint8Array }[]) => list.forEach((f) => files.set(f.path, f.bytes)),
    remove: (_: string, paths: string[]) => paths.forEach((p) => files.delete(p)),
    pause: async () => undefined,
  };
  await assert.rejects(polishPacks(store, { ...io, write: () => { throw new Error('disk full'); } }, () => undefined));
  assert.ok(needsPolish((await loadPacks(store))[0]), 'a failed write is tried again next time');
  assert.equal(await polishPacks(store, io, (p) => steps.push(p.done)), 1);
  const [now] = await loadPacks(store);
  assert.equal(now.art, ART_VERSION);
  assert.deepEqual(now.looks.map((l) => l.id), old.looks.map((l) => l.id));
  assert.ok(now.looks.filter((l) => !l.slot).every((l) => l.figure && files.has(l.figure.head) && files.has(l.image)));
  assert.ok(validateManifest(now).ok);
  assert.equal(steps.length, old.looks.length);
  assert.equal(await polishPacks(store, io, () => assert.fail('nothing left to do')), 0);

  // Then the same sheet is imported again over it. Every picture the pack uses must still be there afterwards.
  let pack = now;
  for (let round = 0; round < 2; round++) {
    const again = planSheetPack(cut, { packId: 'old', packName: 'Old', list: parseSheetList(''), existing: pack, replaceSheet: 1 });
    assert.ok(again.ok);
    if (!again.ok) return;
    again.plan.files.forEach((f) => files.set(f.path, f.bytes));
    again.plan.obsolete.forEach((p) => files.delete(p));
    pack = again.plan.manifest;
    assert.deepEqual([...packPaths(pack)].filter((p) => !files.has(p)), []);
    assert.equal(files.size, packPaths(pack).size, 'and nothing is left over');
  }
});
