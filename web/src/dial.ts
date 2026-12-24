// The color dial: drawn on a canvas and moved directly, so turning it stays at 60 frames per second.
import { color, COLOR_NAMES, type Palette } from '../../shared/colors.ts';
import { closest, dialState, hop, mod, place, take } from '../../shared/dial.ts';
import { vibrate } from './feel.ts';

const RADIUS = 165, STEP = 62, HEIGHT = 104;

/** `tint` receives --c. Returns how to feed it and how to stop it. */
export function mountDial(dial: HTMLElement, tint: HTMLElement, label: HTMLElement, options: {
  palette: Palette; version?: number; start: number; name: (color: string) => string; lost: (by: string, color: string) => string;
}) {
  const cv = dial.querySelector('canvas')!, g = cv.getContext('2d')!, DPR = Math.min(2, devicePixelRatio || 1), d = dialState();
  d.sel = options.start;
  let hues: string[] = [], sprites: HTMLCanvasElement[] = [], version = options.version;
  let drag: { x: number; v: number; t: number; far: number; x0: number } | null = null;
  let frame = 0, shown = '', note = '', noteUntil = 0, width = 0, last = d.sel;

  // each light with its glow is drawn once, then only copied
  function skin() {
    hues = Array.from({ length: 16 }, (_, i) => color(i, options.palette, version));
    sprites = hues.map(hue => {
      const c = document.createElement('canvas'), x = c.getContext('2d')!;
      c.width = c.height = 120 * DPR; x.scale(DPR, DPR); x.fillStyle = x.shadowColor = hue;
      for (const blur of [26, 10]) { x.shadowBlur = blur * DPR; x.beginPath(); x.arc(60, 60, 20, 0, 7); x.fill(); }
      return c;
    });
  }
  const spot = (at: number, r: number) => [width / 2 + r * Math.sin(at * Math.PI / 8), r * (1 - Math.cos(at * Math.PI / 8))];
  function lamp(i: number, at: number) {
    const away = Math.abs(at), size = d.w[i];
    if (away > 3.4 || size < .02) return;
    const [x, y] = spot(at, RADIUS), s = 15 * size * Math.max(.5, 1.35 - .75 * Math.min(away, 1));
    g.drawImage(sprites[i], x - s * 3, 40 + y - s * 3, s * 6, s * 6);
  }
  function draw() {
    const [at, off] = closest(d, d.sel, d.off), [next, gap] = hop(d, at, off < 0 ? -1 : 1);
    const between = at + (off < 0 ? -(mod(at - next) || 16) : mod(next - at) || 16) * Math.abs(off) / gap;
    const several = d.free.filter(Boolean).length > 1, text = note || options.name(COLOR_NAMES[at]);
    tint.style.setProperty('--c', color(several ? between : at, options.palette, version));
    if (drag && at !== last) vibrate(6);
    last = at;
    if (text !== shown) { shown = text; label.textContent = text; dial.setAttribute('aria-valuenow', String(at + 1)); dial.setAttribute('aria-valuetext', text); }
    g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, width, HEIGHT);
    for (const dir of [1, -1]) {
      let far = -d.off, i = d.sel;
      if (dir > 0) lamp(i, far);
      while (far * dir < 3.6) {
        const j = mod(i + dir), space = (d.w[i] + d.w[j]) / 2 || .0625;
        g.globalAlpha = .6; g.fillStyle = hues[i];
        for (let k = 1, n = Math.round(space * 4); k <= n; k++) {
          const c = far + dir * space * k / n;
          if (Math.abs(c) > 3.4) continue;
          const [x, y] = spot(c, 137);
          g.beginPath(); g.arc(x, 68 + y, 2, 0, 7); g.fill();
        }
        g.globalAlpha = 1; far += dir * space; i = j; lamp(i, far);
      }
    }
  }
  function run() {
    frame = 0;
    let busy = false;
    d.w = d.w.map((w, i) => { const goal = +d.free[i]; if (Math.abs(w - goal) < .01) return goal; busy = true; return w + (goal - w) * .14; });
    if (!drag && d.off) { d.off = Math.abs(d.off) < .004 ? 0 : d.off * .85; busy = true; }
    if (note) { if (performance.now() > noteUntil) note = ''; busy = true; }
    draw();
    if (busy) wake();
  }
  const wake = () => { if (!frame) frame = requestAnimationFrame(run); };
  /** Stops on the free color nearest to where the dial would coast to. */
  function coast(move: number) {
    const from = d.off, [goal] = closest(d, d.sel, from + move), dir = move < 0 ? -1 : 1;
    let far = 0, j = d.sel;
    while (j !== goal) { const [k, step] = hop(d, j, dir); j = k; far += dir * step; }
    d.sel = goal; d.off = from - far; wake();
  }
  const down = (e: PointerEvent) => { dial.setPointerCapture(e.pointerId); place(d, d.off); drag = { x: e.clientX, v: 0, t: e.timeStamp, far: 0, x0: e.clientX }; };
  const move = (e: PointerEvent) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dt = Math.max(1, e.timeStamp - drag.t);
    drag.v = .6 * drag.v + .4 * dx / dt; drag.x = e.clientX; drag.t = e.timeStamp; drag.far = Math.max(drag.far, Math.abs(e.clientX - drag.x0));
    place(d, d.off - dx / STEP); wake();
  };
  const up = (e: PointerEvent) => {
    if (!drag) return;
    const was = drag; drag = null;
    if (was.far < 5 && e.type === 'pointerup') { const box = dial.getBoundingClientRect(); return coast((e.clientX - box.left - box.width / 2) / STEP); }
    coast(-(e.timeStamp - was.t > 80 ? 0 : was.v) * 150 / STEP);
  };
  const key = (e: KeyboardEvent) => {
    const dir = ({ ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 } as Record<string, number>)[e.key];
    if (!dir) return;
    e.preventDefault();
    const [j, far] = hop(d, d.sel, dir); d.sel = j; d.off -= dir * far; wake();
  };
  dial.addEventListener('pointerdown', down); dial.addEventListener('pointermove', move);
  dial.addEventListener('pointerup', up); dial.addEventListener('pointercancel', up); dial.addEventListener('keydown', key);
  skin();
  const size = new ResizeObserver(() => { width = dial.clientWidth; cv.width = width * DPR; cv.height = HEIGHT * DPR; draw(); });
  size.observe(dial);

  return {
    color: () => closest(d, d.sel, d.off)[0],
    /** Which colors others have now. If yours was just taken, the dial moves on by itself and says who got it. */
    taken(list: { color: number; name: string }[]) {
      if (list.length > 15) return;
      const gone = new Map(list.map(o => [o.color, o.name]));
      for (let i = 0; i < 16; i++) if (!gone.has(i)) d.free[i] = true;
      for (const [i, by] of gone) if (d.free[i] && take(d, i)) { note = options.lost(by, options.name(COLOR_NAMES[i])); noteUntil = performance.now() + 1800; }
      wake();
    },
    version(next?: number) { if (next !== version) { version = next; skin(); draw(); } },
    stop() { cancelAnimationFrame(frame); size.disconnect(); },
  };
}
