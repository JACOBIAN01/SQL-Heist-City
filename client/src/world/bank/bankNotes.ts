import { CanvasTexture, SRGBColorSpace } from 'three';
import { SeededRng } from '@heist/shared';

const [WIDE, HIGH] = [512, 512];
const INK = '#2f5b3f';

/**
 * Prints the money of the city, for `bundle()` in vaultFittings: the top half of the picture is a
 * note as it lies on a bundle, the bottom half the edges of the paper with the band round them.
 * It is no country's money: a bank with columns, and a key where a face would be.
 */
export function printNotes(): CanvasTexture | undefined {
  const canvas = typeof document === 'undefined' ? undefined : document.createElement('canvas');
  const g = canvas?.getContext('2d');
  if (!canvas || !g) return undefined; // no canvas (tests, headless): a plain colour
  canvas.width = WIDE;
  canvas.height = HIGH;
  const rng = new SeededRng('bank-notes');
  note(g, WIDE, HIGH / 2, rng);
  edges(g, HIGH / 2, rng);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function note(g: CanvasRenderingContext2D, w: number, h: number, rng: SeededRng): void {
  g.fillStyle = '#c9d2b4';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(47,91,63,0.28)';
  g.lineWidth = 1;
  // Fine waves all over, as on any note.
  for (let k = 0; k < 26; k++) {
    g.beginPath();
    for (let x = 0; x <= w; x += 8)
      g.lineTo(x, (k / 26) * h + Math.sin(x / 23 + k * 0.7) * 7 + Math.sin(x / 7) * 1.5);
    g.stroke();
  }
  g.strokeStyle = INK;
  g.lineWidth = 7;
  g.strokeRect(16, 16, w - 32, h - 32);
  g.lineWidth = 2;
  g.strokeRect(26, 26, w - 52, h - 52);
  g.fillStyle = INK;
  g.font = 'bold 42px Georgia, serif';
  g.textBaseline = 'middle';
  for (const [x, y] of [
    [66, 54],
    [w - 66, 54],
    [66, h - 54],
    [w - 66, h - 54],
  ] as const) {
    g.textAlign = 'center';
    g.fillText('100', x, y);
  }
  // The oval in the middle, with a key in it.
  g.beginPath();
  g.ellipse(w / 2, h / 2, 74, 88, 0, 0, Math.PI * 2);
  g.fillStyle = '#b4c2a0';
  g.fill();
  g.lineWidth = 5;
  g.stroke();
  g.fillStyle = INK;
  g.beginPath();
  g.arc(w / 2, h / 2 - 34, 24, 0, Math.PI * 2);
  g.arc(w / 2, h / 2 - 34, 11, 0, Math.PI * 2, true);
  g.fill();
  g.fillRect(w / 2 - 5, h / 2 - 12, 10, 74);
  g.fillRect(w / 2 + 5, h / 2 + 32, 18, 8);
  g.fillRect(w / 2 + 5, h / 2 + 50, 13, 8);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(60,70,50,${0.03 + rng.next() * 0.05})`;
    g.fillRect(rng.next() * w, rng.next() * h, 2 + rng.next() * 22, 1.5);
  }
  band(g, 0, h);
}

/** The paper band round a bundle: over the note, and round its long edges. */
function band(g: CanvasRenderingContext2D, y: number, h: number): void {
  const at = WIDE * 0.63;
  g.fillStyle = '#e9e0c4';
  g.fillRect(at, y, 62, h);
  g.fillStyle = '#b5822e';
  g.fillRect(at + 6, y, 7, h);
  g.fillRect(at + 49, y, 7, h);
}

function edges(g: CanvasRenderingContext2D, top: number, rng: SeededRng): void {
  g.fillStyle = '#b9c1a5';
  g.fillRect(0, top, WIDE, HIGH - top);
  for (let y = top; y < HIGH; y += 2) {
    g.fillStyle = `rgba(${rng.next() > 0.55 ? '58,78,54' : '226,232,206'},${0.12 + rng.next() * 0.3})`;
    g.fillRect(0, y, WIDE, 1 + rng.next());
  }
  // A bundle is made of straps of a hundred notes: a darker line between them.
  const strap = (HIGH - top) / 10;
  for (let y = top; y < HIGH; y += strap) {
    g.fillStyle = 'rgba(30,42,28,0.55)';
    g.fillRect(0, y, WIDE, 3);
  }
  band(g, top, HIGH - top);
}
