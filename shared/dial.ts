// The dial is a loop of 16 colors with a width each. Taken colors shrink to 0 and the gap closes.
export type Dial = { free: boolean[]; w: number[]; sel: number; off: number }; // off: how far the center is past sel
export const mod = (n: number) => (n % 16 + 16) % 16;
export const dialState = (): Dial => ({ free: Array(16).fill(true), w: Array(16).fill(1), sel: 10, off: 0 });

/** The next free color from i in a direction, and how far away it is. Needs at least one free color. */
export function hop(d: Dial, i: number, dir: number): [number, number] {
  let far = 0, j = i;
  do { const k = mod(j + dir); far += (d.w[j] + d.w[k]) / 2; j = k; } while (!d.free[j]);
  return [j, Math.max(far, .001)];
}
/** The free color closest to the center, and how far off it is. */
export function closest(d: Dial, i: number, off: number): [number, number] {
  for (let n = 0; n < 400; n++) {
    const dir = off > 0 ? 1 : -1, [j, far] = hop(d, i, dir);
    if (Math.abs(off) <= far / 2) break;
    i = j; off -= dir * far;
  }
  return [i, off];
}
export function place(d: Dial, off: number) { [d.sel, d.off] = closest(d, d.sel, off); }
/** Someone else took color i. True when it was the one you were on, and you moved to the next. */
export function take(d: Dial, i: number): boolean {
  const mine = d.sel === i;
  d.free[i] = false;
  if (mine) { const [j, far] = hop(d, i, 1); d.sel = j; d.off -= far; }
  return mine;
}
