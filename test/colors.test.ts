import test from 'node:test';
import assert from 'node:assert/strict';
import { color, PALETTES, COLOR_NAMES } from '../shared/colors.ts';
import { dialState, hop, place, take } from '../shared/dial.ts';

// distance between two colors as the eye sees it (OKLab x100)
const lab = (c: string) => {
  const [r, g, b] = c.match(/\d+/g)!.map(v => { const x = +v / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; });
  const l = Math.cbrt(.4122 * r + .5363 * g + .0515 * b), m = Math.cbrt(.2119 * r + .6807 * g + .1074 * b), s = Math.cbrt(.0883 * r + .2817 * g + .63 * b);
  return [.2105 * l + .7936 * m - .0041 * s, 1.978 * l - 2.4286 * m + .4506 * s, .0259 * l + .7828 * m - .8087 * s];
};
const distance = (a: string, b: string) => { const x = lab(a), y = lab(b); return Math.hypot(...x.map((v, i) => v - y[i])) * 100; };
const steps = Array.from({ length: 16 }, (_, i) => i);

for (const [name, palette] of Object.entries(PALETTES)) test(`${name}: 256 different colors, first four versions easy to tell apart`, () => {
  assert.equal(new Set(steps.flatMap(v => steps.map(q => color(q, palette, v)))).size, 256);
  assert.equal(new Set(steps.map(q => color(q, palette))).size, 16);
  for (const q of steps) for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++)
    assert.ok(distance(color(q, palette, a), color(q, palette, b)) >= 3);
});
test('16 color names', () => assert.equal(new Set(COLOR_NAMES).size, 16));

test('losing your color always moves you to a free one, down to the last', () => {
  const d = dialState();
  for (let n = 0; n < 15; n++) {
    const was = d.sel;
    assert.equal(take(d, was), true);
    assert.ok(d.free[d.sel] && d.sel !== was);
    d.w = d.free.map(Number); d.off = 0;
  }
  assert.equal(d.free.filter(Boolean).length, 1);
  assert.equal(hop(d, d.sel, 1)[0], d.sel);
});
test('losing a color you are not on leaves you still', () => {
  const d = dialState();
  assert.equal(take(d, 3), false);
  assert.deepEqual([d.sel, d.off], [10, 0]);
});
test('a full turn comes back to the start, also with colors missing', () => {
  for (const gone of [[], [3, 4, 5], [0, 1, 2, 3, 4, 5, 6, 7]]) {
    const d = dialState();
    gone.forEach(i => take(d, i));
    d.w = d.free.map(Number);
    for (let k = 0; k < (16 - gone.length) * 10; k++) { place(d, d.off + .1); assert.ok(d.free[d.sel]); }
    assert.equal(d.sel, 10);
  }
});
