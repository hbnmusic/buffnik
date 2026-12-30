import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adjustFit, DEFAULT_PLACEMENT, gestureFit, isShown, NO_FIT, placeGear, wornGear } from '../src/ui/gearPlacement';
import type { Look } from '../src/engine';

const H = 400;

test('gear placement: each slot lands in a sensible part of the figure', () => {
  const at = (slot: Parameters<typeof placeGear>[0]) => placeGear(slot, undefined, H);
  assert.ok(at('head').cy < at('face').cy && at('face').cy < at('body').cy && at('body').cy < at('hands').cy && at('hands').cy < at('feet').cy);
  assert.equal(at('back').behind, true);
  assert.equal(at('weapon').behind, false);
  assert.equal(at('head').cx, 0, 'head gear is centred on the standing line');
});

test('gear placement: fits move and resize an item, within limits', () => {
  const base = placeGear('feet', undefined, H);
  const moved = placeGear('feet', adjustFit(undefined, { dx: 0.1, dy: -0.05, scaleBy: 2 }), H);
  assert.ok(moved.size > base.size * 1.99);
  assert.ok(moved.cx > base.cx);
  assert.ok(moved.cy < base.cy);
  let f = NO_FIT;
  for (let i = 0; i < 100; i++) f = adjustFit(f, { dx: 0.1, scaleBy: 2 });
  assert.equal(f.dx, 1.2);
  assert.equal(f.scale, 3.5);
  assert.equal(adjustFit(NO_FIT, { scaleBy: 0.001 }).scale, 0.25);
  assert.ok(DEFAULT_PLACEMENT.head.size > 0);
});

test('gear placement: turning wraps around and leaves other settings alone', () => {
  let f = adjustFit({ ...NO_FIT, flip: true }, { rotBy: 170 });
  f = adjustFit(f, { rotBy: 20 });
  assert.equal(f.rot, -170);
  assert.equal(f.flip, true);
  assert.equal(adjustFit(NO_FIT, { dx: 0.1 }).rot, undefined);
});

test('gear placement: one finger drags an item exactly as far as the finger went', () => {
  const before = placeGear('weapon', undefined, H);
  const after = placeGear('weapon', gestureFit(undefined, [{ x: 100, y: 100 }], [{ x: 130, y: 80 }], H), H);
  assert.ok(Math.abs(after.cx - before.cx - 30) < 0.3);
  assert.ok(Math.abs(after.cy - before.cy + 20) < 0.3);
  assert.equal(after.size, before.size);
});

test('gear placement: two fingers resize and turn an item', () => {
  // Fingers 100 apart, level, end up 200 apart and upright around the same middle.
  const fit = gestureFit(undefined, [{ x: 50, y: 100 }, { x: 150, y: 100 }], [{ x: 100, y: 0 }, { x: 100, y: 200 }], H);
  assert.equal(fit.scale, 2);
  assert.equal(fit.rot, 90);
  assert.equal(fit.dx, 0);
  assert.equal(fit.dy, 0);
  assert.deepEqual(gestureFit(fit, [], [], H), fit);
});

test('gear placement: weapons show on the character, clothing icons only when placed or asked for', () => {
  assert.equal(isShown('weapon'), true);
  assert.equal(isShown('hands'), false);
  assert.equal(isShown('hands', { dx: 0.1, dy: 0, scale: 1 }), true, 'an item placed by hand stays visible');
  assert.equal(isShown('weapon', { ...NO_FIT, show: false }), false);
});

test('gear placement: worn gear lists items in slot order and skips missing ones', () => {
  const look = (id: string, slot: Look['slot']): Look => ({ id, name: id, rarity: 'common', slot, pack: { packId: 'p', image: `${id}.png` } }) as Look;
  const catalog = [look('boots', 'feet'), look('band', 'head'), look('sword', 'weapon')];
  const worn = wornGear({ feet: 'boots', head: 'band', weapon: 'gone' }, { band: { dx: 0.1, dy: 0, scale: 1 } }, catalog);
  assert.deepEqual(worn.map((w) => w.slot), ['head', 'feet']);
  assert.equal(worn[0].fit?.dx, 0.1);
  assert.equal(worn[1].fit, undefined);
});
