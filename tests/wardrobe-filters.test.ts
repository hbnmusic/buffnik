import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GEAR_SLOTS, pieceId, STARTER_LOOKS, type Look } from '../src/engine';
import { collection, filterOf, FILTER_SLOTS, FILTERS, offerFor, wardrobe } from '../src/ui/wardrobeFilters';
import { ART_PROMPTS } from '../src/data/artPrompts';
import { outfitPieces } from '../src/engine/wardrobe';

const art = (id: string, rarity: Look['rarity'], slot?: Look['slot'], starter = false): Look => ({
  ...STARTER_LOOKS[0],
  id: `p:${id}`,
  name: id,
  rarity,
  slot,
  starter,
  pack: { packId: 'p', image: `${id}.png`, ...(slot ? {} : { figure: { shape: {} as never, head: 'h', top: 't' } }) },
});
const own = [art('base', 'common', undefined, true), art('coat', 'rare'), art('sword', 'epic', 'weapon'), art('mask', 'common', 'face')];
const catalog = [...STARTER_LOOKS, ...own, ...outfitPieces(own)];

test('wardrobe filters: every gear slot belongs to exactly one filter', () => {
  const listed = FILTERS.flatMap((f) => FILTER_SLOTS[f]);
  assert.deepEqual([...listed].sort(), [...GEAR_SLOTS].sort());
  assert.equal(filterOf(own[2]), 'weapon');
  assert.equal(filterOf(own[1]), 'sets');
  assert.equal(filterOf(catalog.find((l) => l.id === pieceId('p:coat', 'legs'))!), 'legs');
});

test('wardrobe filters: your art comes before drawn looks, and owned before not owned', () => {
  const owned = new Set(['p:base', pieceId('p:base', 'head'), 'gym-tee']);
  const sets = wardrobe(catalog, 'sets', owned).map((l) => l.id);
  assert.deepEqual(sets.slice(0, 3), ['p:base', 'p:coat', 'gym-tee']);
  const head = wardrobe(catalog, 'head', owned).map((l) => l.id);
  assert.deepEqual(head, [pieceId('p:base', 'head'), pieceId('p:coat', 'head'), 'p:mask']);
});

test('wardrobe filters: an outfit costs what its missing pieces cost', () => {
  const none = offerFor(own[1], catalog, new Set())!;
  assert.equal(none.ids.length, 3);
  assert.equal(none.price, 600);
  const one = offerFor(own[1], catalog, new Set([pieceId('p:coat', 'top')]))!;
  assert.deepEqual(one.missing, ['head', 'legs']);
  assert.equal(one.price, 400);
  assert.equal(offerFor(own[1], catalog, new Set(['p:coat'])), null);
  assert.deepEqual(offerFor(own[2], catalog, new Set()), { ids: ['p:sword'], price: 500, missing: [] });
  assert.deepEqual(collection(catalog, new Set(['p:base', 'p:sword'])).items, { owned: 1, total: 2 });
});

test('prompts: each asks for a flat magenta background, and the document in the repo carries the same text', async () => {
  const { readFileSync } = await import('node:fs');
  const doc = readFileSync(new URL('../docs/gemini-sheet-prompt.md', import.meta.url), 'utf8');
  for (const p of ART_PROMPTS) {
    if (p.id !== 'list') assert.match(p.text, /#FF00FF/);
    assert.ok(doc.includes(p.text), `${p.title} is out of date in docs/gemini-sheet-prompt.md`);
  }
});
