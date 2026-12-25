import { CanvasTexture, LinearMipmapLinearFilter, NoColorSpace, SRGBColorSpace } from 'three';
import { SeededRng, type Rng } from '@heist/shared';

type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Pixels of one step of the sheet, which is 8 by 8 steps. */
const STEP = 256;
const STEPS = 8;

/** Where each drawing is on the sheet: column, row, width, height, in steps. */
export const CELLS = {
  solid: [0, 0, 1, 1],
  track: [0, 1, 1, 1],
  straight: [1, 0, 1, 2],
  right: [2, 0, 1, 2],
  left: [3, 0, 1, 2],
  manhole: [4, 0, 1, 1],
  sewer: [5, 0, 1, 1],
  cover: [6, 0, 1, 1],
  drain: [7, 0, 1, 1],
  studs: [4, 1, 1, 1],
  gum: [5, 1, 1, 1],
  paper: [6, 1, 1, 1],
  leaves: [7, 1, 1, 1],
  crack: [0, 2, 2, 2],
  crazed: [2, 2, 2, 2],
  patch: [4, 2, 2, 2],
  seal: [6, 2, 2, 2],
  oil: [0, 4, 2, 2],
  spill: [2, 4, 2, 2],
  skid: [4, 4, 4, 1],
  slow: [4, 5, 2, 1],
  school: [6, 5, 2, 1],
  tag0: [0, 6, 2, 1],
  tag1: [2, 6, 2, 1],
  tag2: [4, 6, 2, 1],
  tag3: [6, 6, 2, 1],
  tag4: [0, 7, 2, 1],
  tag5: [2, 7, 2, 1],
  tag6: [4, 7, 2, 1],
  tag7: [6, 7, 2, 1],
} as const satisfies Record<string, readonly [number, number, number, number]>;
export type CellName = keyof typeof CELLS;

/** A drawing's corner and size in the picture, 0 to 1, a little inside its edge. */
export function cellOnSheet(name: CellName): readonly [u: number, v: number, w: number, h: number] {
  const [x, y, w, h] = CELLS[name];
  const rim = 3 / STEP;
  return [
    (x + rim) / STEPS,
    1 - (y + h - rim) / STEPS,
    (w - 2 * rim) / STEPS,
    (h - 2 * rim) / STEPS,
  ];
}

/** Draws in dots of its own cell, (0, 0) at the top left. `high` is the height map. */
type Draw = (g: Pen, high: Pen, w: number, h: number, rng: Rng) => void;

const grey = (v: number, a = 1) => `rgba(${v},${v},${v},${a})`;
const FLAT = 128;

function arrow(g: Pen, w: number, h: number, bend: -1 | 0 | 1): void {
  g.fillStyle = '#fff';
  const mid = w / 2;
  const head = (x: number, y: number, turn: number) => {
    g.save();
    g.translate(x, y);
    g.rotate(turn);
    g.beginPath();
    g.moveTo(0, -96);
    g.lineTo(-54, 34);
    g.lineTo(54, 34);
    g.fill();
    g.restore();
  };
  g.fillRect(mid - 15, 130, 30, h - 160);
  head(mid, 110, 0);
  if (!bend) return;
  g.lineWidth = 30;
  g.strokeStyle = '#fff';
  g.beginPath();
  g.moveTo(mid, h * 0.72);
  g.quadraticCurveTo(mid, h * 0.55, mid + bend * 40, h * 0.55);
  g.stroke();
  g.save();
  g.translate(mid + bend * 30, h * 0.55);
  g.scale(0.72, 0.9);
  g.rotate((bend * Math.PI) / 2);
  g.beginPath();
  g.moveTo(0, -118);
  g.lineTo(-62, 4);
  g.lineTo(62, 4);
  g.fill();
  g.restore();
}

/** An iron lid in its frame, with a raised pattern. */
function lid(g: Pen, high: Pen, w: number, pattern: (p: Pen, r: number) => void, rim = 20): void {
  const r = w / 2 - 8;
  for (const [pen, frame, gap, plate] of [
    [g, '#4a4743', '#0d0c0b', '#5b5650'],
    [high, grey(150), grey(20), grey(120)],
  ] as const) {
    pen.save();
    pen.translate(w / 2, w / 2);
    for (const [size, fill] of [
      [r, frame],
      [r - rim, gap],
      [r - rim - 5, plate],
    ] as const) {
      pen.fillStyle = fill;
      pen.beginPath();
      pen.arc(0, 0, size, 0, Math.PI * 2);
      pen.fill();
    }
    pen.beginPath();
    pen.arc(0, 0, r - rim - 9, 0, Math.PI * 2);
    pen.clip();
    pen.fillStyle = pen.strokeStyle = pen === g ? '#7c756c' : grey(205);
    pattern(pen, r - rim - 9);
    pen.restore();
  }
}

/** A line that wanders, thick in places: a crack. */
function wander(rng: Rng, from: number[], to: number[], sway: number, parts = 26): number[][] {
  const [x0 = 0, y0 = 0] = from;
  const [x1 = 0, y1 = 0] = to;
  let off = 0;
  return Array.from({ length: parts + 1 }, (_, i) => {
    const t = i / parts;
    off = off * 0.82 + (rng.next() - 0.5) * sway;
    const [nx, ny] = [-(y1 - y0), x1 - x0];
    const long = Math.hypot(nx, ny) || 1;
    return [x0 + (x1 - x0) * t + (nx / long) * off, y0 + (y1 - y0) * t + (ny / long) * off];
  });
}

function trace(pen: Pen, points: number[][], width: (t: number) => number): void {
  points.forEach(([x = 0, y = 0], i) => {
    const next = points[i + 1];
    if (!next) return;
    pen.lineWidth = width(i / points.length);
    pen.beginPath();
    pen.moveTo(x, y);
    pen.lineTo(next[0] ?? 0, next[1] ?? 0);
    pen.stroke();
  });
}

const crack = (g: Pen, high: Pen, points: number[][], wide: number, rng: Rng) => {
  const phase = rng.next() * 9;
  const width = (t: number) => wide * (0.45 + 0.55 * Math.abs(Math.sin(t * 11 + phase)));
  g.lineCap = high.lineCap = 'round';
  g.strokeStyle = 'rgba(12,11,10,0.86)';
  trace(g, points, width);
  high.strokeStyle = grey(40);
  trace(high, points, width);
};

/** Soft round blots, for oil and dirt. */
function blot(g: Pen, x: number, y: number, r: number, colour: string, alpha: number): void {
  const fade = g.createRadialGradient(x, y, 0, x, y, r);
  fade.addColorStop(0, `rgba(${colour},${alpha})`);
  fade.addColorStop(0.55, `rgba(${colour},${alpha * 0.75})`);
  fade.addColorStop(1, `rgba(${colour},0)`);
  g.fillStyle = fade;
  g.fillRect(x - r, y - r, 2 * r, 2 * r);
}

/** What somebody sprayed on a wall: letters with an outline and a shine, slanting upwards. */
function tag(word: string, fill: string, line: string, font: string): Draw {
  return (g, _high, w, h, rng) => {
    g.save();
    g.translate(w / 2, h / 2 + 8);
    g.rotate(-0.05 - rng.next() * 0.06);
    g.font = `${font} 132px "Marker Felt", "Comic Sans MS", "Oswald", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    const widest = w - 70;
    g.globalAlpha = 0.35;
    g.shadowColor = g.strokeStyle = line;
    g.shadowBlur = 26;
    g.lineWidth = 30;
    g.strokeText(word, 0, 0, widest);
    g.globalAlpha = 1;
    g.shadowBlur = 0;
    g.lineWidth = 20;
    g.strokeText(word, 0, 0, widest);
    g.fillStyle = fill;
    g.fillText(word, 0, 0, widest);
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.fillText(word, -4, -5, widest);
    g.fillStyle = fill;
    g.fillText(word, 0, 2, widest);
    // Where the can was held too long, the paint runs.
    g.fillStyle = line;
    for (let i = 0; i < 5; i++) {
      const x = (rng.next() - 0.5) * widest * 0.8;
      g.fillRect(x, 34, 4, 26 + rng.next() * 46);
    }
    g.restore();
  };
}

const word =
  (text: string): Draw =>
  (g, _high, w, h) => {
    g.fillStyle = '#fff';
    g.font = '700 210px "Oswald", "Arial Narrow", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 12, w - 24);
  };

const DRAWINGS: Readonly<Record<CellName, Draw>> = {
  solid(g, _high, w, h) {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
  },
  // Where tyres go the road is dark and smooth: soft across, the same all along.
  track(g, _high, w, h) {
    const fade = g.createLinearGradient(0, 0, w, 0);
    for (let i = 0; i <= 10; i++)
      fade.addColorStop(i / 10, `rgba(16,15,14,${0.5 * Math.sin((i / 10) * Math.PI) ** 1.6})`);
    g.fillStyle = fade;
    g.fillRect(0, 0, w, h);
  },
  straight: (g, _high, w, h) => arrow(g, w, h, 0),
  right: (g, _high, w, h) => arrow(g, w, h, 1),
  left: (g, _high, w, h) => arrow(g, w, h, -1),
  manhole: (g, high, w) =>
    lid(g, high, w, (p, r) => {
      for (let x = -r; x < r; x += 17) for (let y = -r; y < r; y += 17) p.fillRect(x, y, 9, 9);
      p.fillStyle = p === g ? '#1a1816' : grey(30);
      for (const x of [-r * 0.62, r * 0.62]) p.fillRect(x - 7, -4, 14, 8);
    }),
  sewer: (g, high, w) =>
    lid(g, high, w, (p, r) => {
      p.lineWidth = 6;
      for (const at of [0.32, 0.6, 0.86]) {
        p.beginPath();
        p.arc(0, 0, r * at, 0, Math.PI * 2);
        p.stroke();
      }
      for (let i = 0; i < 16; i++) {
        p.save();
        p.rotate((i / 16) * Math.PI * 2);
        p.fillRect(r * 0.36, -3, r * 0.5, 6);
        p.restore();
      }
      p.font = '700 30px "Oswald", sans-serif';
      p.textAlign = 'center';
      p.textBaseline = 'middle';
      p.fillText('CITY', 0, 0);
    }),
  cover(g, high, w) {
    for (const [pen, a, b, c] of [
      [g, '#57534d', '#111', '#77716a'],
      [high, grey(150), grey(20), grey(190)],
    ] as const) {
      pen.fillStyle = a;
      pen.fillRect(20, 40, w - 40, w - 80);
      pen.strokeStyle = b;
      pen.lineWidth = 5;
      pen.strokeRect(34, 54, w - 68, w - 108);
      pen.fillStyle = c;
      for (let x = 46; x < w - 54; x += 16)
        for (let y = 66; y < w - 74; y += 16) pen.fillRect(x + ((y / 16) % 2 < 1 ? 0 : 6), y, 8, 3);
    }
  },
  drain(g, high, w) {
    for (const [pen, frame, hole] of [
      [g, '#4d4944', '#050505'],
      [high, grey(150), grey(0)],
    ] as const) {
      pen.fillStyle = frame;
      pen.fillRect(8, 34, w - 16, w - 68);
      pen.fillStyle = hole;
      for (let i = 0; i < 9; i++) pen.fillRect(22 + i * 24.5, 50, 14, w - 100);
      pen.fillStyle = frame;
      pen.fillRect(8, w / 2 - 6, w - 16, 12);
    }
  },
  // The yellow slab with knobs that a blind walker feels before the road.
  studs(g, high, w) {
    g.fillStyle = '#c9a227';
    g.fillRect(0, 0, w, w);
    g.strokeStyle = 'rgba(60,45,10,0.6)';
    g.lineWidth = 5;
    g.strokeRect(2, 2, w - 4, w - 4);
    for (let x = 22; x < w; x += 42)
      for (let y = 22; y < w; y += 42)
        for (const [pen, fill] of [
          [g, '#e0ba3c'],
          [high, grey(230)],
        ] as const) {
          pen.fillStyle = fill;
          pen.beginPath();
          pen.arc(x, y, 13, 0, Math.PI * 2);
          pen.fill();
        }
  },
  gum(g, _high, w, h, rng) {
    for (let i = 0; i < 26; i++) {
      g.fillStyle = `rgba(${rng.pick(['24,23,22', '46,44,42', '120,116,110'])},0.6)`;
      g.beginPath();
      const r = 2 + rng.next() * 4;
      g.ellipse(12 + rng.next() * (w - 24), 12 + rng.next() * (h - 24), r, r * 0.8, 0, 0, 7);
      g.fill();
    }
  },
  paper(g, high, w, h, rng) {
    for (let i = 0; i < 5; i++) {
      const [x, y] = [40 + rng.next() * (w - 80), 40 + rng.next() * (h - 80)];
      const [pw, ph] = [16 + rng.next() * 30, 12 + rng.next() * 24];
      for (const pen of [g, high]) {
        pen.save();
        pen.translate(x, y);
        pen.rotate(i * 1.3);
        pen.fillStyle =
          pen === g
            ? (['#d9d4c6', '#b9c4cc', '#c9a98a', '#d2d2cc', '#b8523f'][i] ?? '#ddd')
            : grey(175);
        pen.fillRect(-pw / 2, -ph / 2, pw, ph);
        if (pen === g) {
          pen.fillStyle = 'rgba(40,40,45,0.35)';
          for (let k = 0; k < 4; k++) pen.fillRect(-pw / 2 + 3, -ph / 2 + 3 + k * 5, pw - 8, 1.5);
        }
        pen.restore();
      }
    }
  },
  leaves(g, high, w, h, rng) {
    for (let i = 0; i < 46; i++) {
      const [x, y] = [14 + rng.next() * (w - 28), 14 + rng.next() * (h - 28)];
      const turn = rng.next() * 7;
      const long = 6 + rng.next() * 8;
      for (const pen of [g, high]) {
        pen.fillStyle =
          pen === g ? rng.pick(['#7a5a24', '#8e6b2c', '#5c4a20', '#9a4f22', '#6c6a2e']) : grey(180);
        pen.beginPath();
        pen.ellipse(x, y, long, long * 0.42, turn, 0, Math.PI * 2);
        pen.fill();
      }
    }
  },
  crack(g, high, w, h, rng) {
    const main = wander(rng, [w * 0.45, 8], [w * 0.55, h - 8], 46, 40);
    crack(g, high, main, 6, rng);
    for (let i = 0; i < 6; i++) {
      const [x = 0, y = 0] = main[4 + i * 6] ?? [];
      const out = (i % 2 ? 1 : -1) * (60 + rng.next() * 130);
      crack(g, high, wander(rng, [x, y], [x + out, y + 40 + rng.next() * 60], 22, 14), 3.4, rng);
    }
  },
  // Like the skin of a crocodile: a road that has carried too much.
  crazed(g, high, w, h, rng) {
    const n = 7;
    const at = Array.from({ length: (n + 1) ** 2 }, (_, k) => [
      ((k % (n + 1)) / n) * (w - 120) + 60 + (rng.next() - 0.5) * 46,
      (Math.floor(k / (n + 1)) / n) * (h - 120) + 60 + (rng.next() - 0.5) * 46,
    ]);
    const joins = (a: number, b: number) => {
      const [p, q] = [at[a], at[b]];
      if (p && q && rng.bool(0.82)) crack(g, high, wander(rng, p, q, 12, 7), 3.6, rng);
    };
    for (let j = 0; j <= n; j++)
      for (let i = 0; i <= n; i++) {
        if (i < n) joins(j * (n + 1) + i, j * (n + 1) + i + 1);
        if (j < n) joins(j * (n + 1) + i, (j + 1) * (n + 1) + i);
      }
  },
  // Where the road was opened and closed again: newer, darker, with a tarred seam.
  patch(g, high, w, h, rng) {
    g.fillStyle = 'rgba(28,28,30,0.72)';
    g.fillRect(26, 26, w - 52, h - 52);
    for (let i = 0; i < 1500; i++) {
      g.fillStyle = rng.bool(0.5) ? 'rgba(80,80,82,0.35)' : 'rgba(8,8,8,0.35)';
      g.fillRect(30 + rng.next() * (w - 62), 30 + rng.next() * (h - 62), 3, 3);
    }
    g.strokeStyle = 'rgba(8,8,9,0.95)';
    high.strokeStyle = grey(165);
    const corners = [
      [26, 26],
      [w - 26, 26],
      [w - 26, h - 26],
      [26, h - 26],
    ];
    corners.forEach((from, i) => {
      const edge = wander(rng, from, corners[(i + 1) % 4] ?? from, 5, 20);
      for (const pen of [g, high]) trace(pen, edge, () => 13);
    });
  },
  // Tar poured into cracks: shiny black ribbons.
  seal(g, high, w, h, rng) {
    for (let i = 0; i < 3; i++) {
      const line = wander(
        rng,
        [w * (0.15 + i * 0.32), 6],
        [w * (0.2 + rng.next() * 0.6), h - 6],
        58,
        30,
      );
      g.lineCap = high.lineCap = 'round';
      g.strokeStyle = 'rgba(9,9,10,0.93)';
      high.strokeStyle = grey(170);
      for (const pen of [g, high]) trace(pen, line, (t) => 11 + 5 * Math.sin(t * 17 + i));
    }
  },
  oil(g, _high, w, h, rng) {
    blot(g, w / 2, h / 2, w * 0.4, '12,11,10', 0.62);
    for (let i = 0; i < 30; i++) {
      const [turn, far] = [rng.next() * 7, w * (0.1 + 0.34 * rng.next())];
      blot(
        g,
        w / 2 + Math.cos(turn) * far,
        h / 2 + Math.sin(turn) * far,
        8 + rng.next() * 34,
        '10,9,8',
        0.55,
      );
    }
  },
  spill(g, _high, w, h, rng) {
    // Drops from cars that wait: a row of them along the lane.
    for (let i = 0; i < 60; i++)
      blot(
        g,
        w / 2 + (rng.next() + rng.next() - 1) * w * 0.3,
        20 + rng.next() * (h - 40),
        5 + rng.next() ** 3 * 46,
        '14,12,11',
        0.6,
      );
  },
  skid(g, _high, w, h, rng) {
    for (const y of [h * 0.25, h * 0.75])
      for (let k = 0; k < 6; k++) {
        const fade = g.createLinearGradient(0, 0, w, 0);
        const from = rng.next() * 0.25;
        fade.addColorStop(from, 'rgba(10,10,10,0)');
        fade.addColorStop(from + 0.3, `rgba(10,10,10,${0.35 + rng.next() * 0.3})`);
        fade.addColorStop(0.97, 'rgba(10,10,10,0.6)');
        fade.addColorStop(1, 'rgba(10,10,10,0)');
        g.fillStyle = fade;
        g.fillRect(0, y - 26 + k * 9, w, 5);
      }
  },
  slow: word('SLOW'),
  school: word('SCHOOL'),
  tag0: tag('NULL', '#e8443a', '#1c1420', '700'),
  tag1: tag('JOIN US', '#44c7f0', '#14233c', '700'),
  tag2: tag('*', '#f2d13a', '#3a1c4c', '700'),
  tag3: tag('WHERE?', '#8fd14f', '#17301c', '700'),
  tag4: tag('DROP', '#f29a2e', '#3c1a10', '700'),
  tag5: tag('1=1', '#f2f2ee', '#22262c', '700'),
  tag6: tag('kilroy was SELECTed', '#d86bd0', '#2a1236', '700'),
  tag7: tag('TOP 10', '#5fe0b8', '#0f2c2a', '700'),
};

export interface PaintSheet {
  readonly colour: CanvasTexture;
  /** How high each dot stands: 0.5 is level with the road. */
  readonly height: CanvasTexture;
}

/** Draws everything that lies on roads or is sprayed on walls, once. */
export function drawPaintSheet(): PaintSheet {
  const canvases = [0, 1].map(() => {
    const c = document.createElement('canvas');
    c.width = c.height = STEP * STEPS;
    return c;
  }) as [HTMLCanvasElement, HTMLCanvasElement];
  const [g, high] = canvases.map((c) => c.getContext('2d'));
  if (g && high) {
    high.fillStyle = grey(FLAT);
    high.fillRect(0, 0, STEP * STEPS, STEP * STEPS);
    for (const [name, [x, y, w, h]] of Object.entries(CELLS)) {
      for (const pen of [g, high]) {
        pen.save();
        pen.translate(x * STEP, y * STEP);
        pen.beginPath();
        pen.rect(0, 0, w * STEP, h * STEP);
        pen.clip();
      }
      DRAWINGS[name as CellName](g, high, w * STEP, h * STEP, new SeededRng(`paint-${name}`));
      for (const pen of [g, high]) pen.restore();
    }
  }
  const [colour, height] = canvases.map((c) => {
    const t = new CanvasTexture(c);
    t.minFilter = LinearMipmapLinearFilter;
    t.anisotropy = 8;
    return t;
  }) as [CanvasTexture, CanvasTexture];
  colour.colorSpace = SRGBColorSpace;
  height.colorSpace = NoColorSpace;
  return { colour, height };
}
