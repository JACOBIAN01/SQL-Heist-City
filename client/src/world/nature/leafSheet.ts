import { DataTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';

type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** The four pictures: a twig of round leaves, one of pointed lobed ones, a pine branch, a palm frond. */
export const LEAVES = { round: 0, lobed: 1, needles: 2, frond: 3 } as const;
export type LeafKind = (typeof LEAVES)[keyof typeof LEAVES];

const SIZE = 1024;
const HALF = SIZE / 2;

/** Corner of a picture in the sheet, 0 to 1; each is half as wide and high as the whole. */
export const leafCorner = (kind: LeafKind): readonly [u: number, v: number] => [
  (kind % 2) / 2,
  kind < 2 ? 0.5 : 0,
];

/** The same twig every time. */
function dice(seed: number): () => number {
  let s = seed;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}

const green = (hue: number, light: number) => `hsl(${hue} 46% ${light}%)`;

/** One leaf that grows from (0, 0) toward −y, `long` pixels. */
function leaf(
  g: Pen,
  long: number,
  wide: number,
  hue: number,
  light: number,
  lobed: boolean,
): void {
  const fill = g.createLinearGradient(-wide, 0, wide, 0);
  fill.addColorStop(0, green(hue, light * 0.82));
  fill.addColorStop(0.49, green(hue, light));
  fill.addColorStop(0.51, green(hue - 4, light * 1.12));
  fill.addColorStop(1, green(hue, light * 0.94));
  g.fillStyle = fill;
  g.beginPath();
  g.moveTo(0, 0);
  if (lobed) {
    // Five points, as a maple's.
    for (const [x, y] of [
      [-0.35, -0.12],
      [-0.95, -0.28],
      [-0.62, -0.46],
      [-0.85, -0.8],
      [-0.32, -0.66],
      [0, -1.08],
      [0.32, -0.66],
      [0.85, -0.8],
      [0.62, -0.46],
      [0.95, -0.28],
      [0.35, -0.12],
    ] as const)
      g.lineTo(x * wide, y * long);
  } else {
    g.bezierCurveTo(-wide, -long * 0.25, -wide * 0.8, -long * 0.8, 0, -long);
    g.bezierCurveTo(wide * 0.8, -long * 0.8, wide, -long * 0.25, 0, 0);
  }
  g.fill();
  g.strokeStyle = green(hue - 8, light * 1.35);
  g.lineWidth = Math.max(1, wide * 0.06);
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(0, -long * 0.92);
  g.stroke();
}

/** A twig that starts at the bottom, with leaves to all sides; those behind are darker. */
function twig(g: Pen, seed: number, lobed: boolean): void {
  const rnd = dice(seed);
  g.strokeStyle = '#4c3a26';
  g.lineCap = 'round';
  const ends: [number, number, number][] = [];
  const branch = (x: number, y: number, a: number, long: number, thick: number) => {
    const [ex, ey] = [x + Math.sin(a) * long, y - Math.cos(a) * long];
    g.lineWidth = thick;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(
      x + Math.sin(a - 0.2) * long * 0.5,
      y - Math.cos(a - 0.2) * long * 0.5,
      ex,
      ey,
    );
    g.stroke();
    for (let t = 0.25; t <= 1; t += 0.15)
      ends.push([x + (ex - x) * t, y + (ey - y) * t, a + (rnd() - 0.5) * 2.4]);
    return [ex, ey] as const;
  };
  const [mx, my] = branch(HALF / 2, HALF - 6, 0.08, 200, 7);
  branch(mx, my, -0.2, 190, 4);
  branch(HALF / 2, HALF - 90, -0.95, 190, 4);
  branch(HALF / 2 + 6, HALF - 130, 0.95, 190, 4);
  branch(mx, my, -1.0, 150, 3);
  branch(mx, my, 0.95, 150, 3);
  for (const layer of [0, 1, 2])
    for (const [x, y, a] of ends) {
      if (rnd() < 0.12) continue;
      g.save();
      g.translate(x + (rnd() - 0.5) * 26, y + (rnd() - 0.5) * 26);
      g.rotate(a + (rnd() - 0.5) * 1.5);
      const long = (lobed ? 58 : 62) * (0.75 + rnd() * 0.5);
      leaf(
        g,
        long,
        long * (lobed ? 0.52 : 0.34),
        88 + rnd() * 22,
        17 + layer * 5 + rnd() * 6,
        lobed,
      );
      g.restore();
    }
}

/** Needles along a branch that starts at the bottom. */
function needles(g: Pen): void {
  const rnd = dice(5);
  const spray = (x0: number, y0: number, a: number, long: number) => {
    g.strokeStyle = '#43331f';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x0 + Math.sin(a) * long, y0 - Math.cos(a) * long);
    g.stroke();
    for (let i = 0; i < long * 1.5; i++) {
      const t = i / (long * 1.5);
      const [x, y] = [x0 + Math.sin(a) * long * t, y0 - Math.cos(a) * long * t];
      const side = i % 2 ? 1 : -1;
      const b = a + side * (0.55 + rnd() * 0.75);
      const n = 34 * (1.1 - t * 0.6) * (0.7 + rnd() * 0.5);
      g.strokeStyle = green(104 + rnd() * 26, 13 + rnd() * 15);
      g.lineWidth = 2.6;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.sin(b) * n, y - Math.cos(b) * n);
      g.stroke();
    }
  };
  const m = HALF / 2;
  for (const [y, a, long] of [
    [HALF - 60, 0.8, 150],
    [HALF - 60, -0.8, 150],
    [HALF - 160, 0.75, 150],
    [HALF - 160, -0.75, 150],
    [HALF - 270, 0.65, 120],
    [HALF - 270, -0.65, 120],
    [HALF - 360, 0.55, 80],
    [HALF - 360, -0.55, 80],
  ] as const)
    spray(m, y, a, long);
  spray(m, HALF - 4, 0, HALF - 50);
}

/** One long frond, its foot at the bottom. */
function frond(g: Pen): void {
  const rnd = dice(9);
  const m = HALF / 2;
  for (const side of [-1, 1])
    for (let i = 0; i < 74; i++) {
      const t = i / 74;
      const y = HALF - 40 - t * (HALF - 70);
      const long = 225 * Math.sin(Math.PI * (0.12 + t * 0.86)) ** 0.6 * (0.9 + rnd() * 0.15);
      const a = side * (1.15 - t * 0.75 + (rnd() - 0.5) * 0.1);
      g.save();
      g.translate(m, y);
      g.rotate(a);
      leaf(g, long, 8.5, 82 + rnd() * 16, 20 + rnd() * 11, false);
      g.restore();
    }
  g.strokeStyle = '#7d7a3a';
  g.lineWidth = 8;
  g.beginPath();
  g.moveTo(m, HALF);
  g.lineTo(m, 24);
  g.stroke();
}

/**
 * Paints the leaves, once. Why not a plain canvas picture: where it is empty a canvas is black, and
 * that black creeps in round every leaf when the picture is drawn small.
 */
export function drawLeafSheet(): DataTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  let data = new Uint8Array(4);
  let size = 1;
  if (g) {
    [() => twig(g, 3, false), () => twig(g, 21, true), () => needles(g), () => frond(g)].forEach(
      (draw, i) => {
        g.save();
        g.translate((i % 2) * HALF, Math.floor(i / 2) * HALF);
        g.beginPath();
        g.rect(2, 2, HALF - 4, HALF - 4);
        g.clip();
        draw();
        g.restore();
      },
    );
    const from = g.getImageData(0, 0, SIZE, SIZE).data;
    data = new Uint8Array(SIZE * SIZE * 4);
    size = SIZE;
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const a = (x + (SIZE - 1 - y) * SIZE) * 4;
        const b = (x + y * SIZE) * 4;
        const alpha = from[a + 3] ?? 0;
        data[b + 3] = alpha;
        for (let k = 0; k < 3; k++)
          data[b + k] = alpha > 40 ? (from[a + k] ?? 0) : ([46, 66, 26][k] ?? 0);
      }
  }
  const sheet = new DataTexture(data, size, size);
  sheet.colorSpace = SRGBColorSpace;
  sheet.generateMipmaps = true;
  sheet.minFilter = LinearMipmapLinearFilter;
  sheet.magFilter = LinearFilter;
  sheet.anisotropy = 4;
  sheet.needsUpdate = true;
  return sheet;
}
