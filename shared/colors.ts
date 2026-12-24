// lightness, how much lighter the yellows are, strength
export type Palette = readonly [number, number, number];
export const PALETTES = { Neon: [.76, .1, .19], Pastel: [.86, .03, .09], Laser: [.7, .1, .25] } as const satisfies Record<string, Palette>;
export type PaletteName = keyof typeof PALETTES;
// English keys: the screens translate them
export const COLOR_NAMES = ['Rose', 'Coral', 'Orange', 'Amber', 'Yellow', 'Lime', 'Green', 'Emerald', 'Turquoise', 'Cyan', 'Sky', 'Blue', 'Indigo', 'Violet', 'Orchid', 'Magenta'];

// 16 personal versions: 4 tones x 4 small hue shifts, ordered so the first players differ the most
const TONE = [[0, 1], [.12, .45], [-.12, 1], [-.01, .5]], SHIFT = [-2.8, 2.8, -8.4, 8.4];

/** q: place on the dial (0 to 16, fractions allowed). version: the player's own shades (0 to 15), none for shared colors. */
export function color(q: number, [light, yellowLift, strength]: Palette, version?: number): string {
  const [tone, k] = version == null ? [0, 1] : TONE[version % 4];
  const h = (q * 22.5 + 5 + (version == null ? 0 : SHIFT[version >> 2])) * Math.PI / 180;
  const L = light + yellowLift * Math.cos(h - 1.833) + tone * (light > .8 ? .6 : 1);
  const a = strength * k * Math.cos(h), b = strength * k * Math.sin(h);
  // OKLab to sRGB
  const l = (L + .3963 * a + .2158 * b) ** 3, m = (L - .1056 * a - .0639 * b) ** 3, s = (L - .0895 * a - 1.2915 * b) ** 3;
  const byte = (x: number) => Math.round(255 * Math.min(1, Math.max(0, x <= .0031 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055)));
  return `rgb(${byte(4.0767 * l - 3.3077 * m + .231 * s)},${byte(-1.2685 * l + 2.6098 * m - .3413 * s)},${byte(-.0042 * l - .7034 * m + 1.7076 * s)})`;
}
