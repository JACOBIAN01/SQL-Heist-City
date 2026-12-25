import { CanvasTexture, SRGBColorSpace } from 'three';
import { SeededRng } from '@heist/shared';

/** How many different books there are, side by side in their picture. */
export const BOOKS = 24;
/** The lowest part of the picture is the paper seen from above. */
export const PAPER = 0.06;

type Pen = CanvasRenderingContext2D;

function print(w: number, h: number, draw: (g: Pen) => void): CanvasTexture | undefined {
  const canvas = typeof document === 'undefined' ? undefined : document.createElement('canvas');
  const g = canvas?.getContext('2d');
  if (!canvas || !g) return undefined; // no canvas (tests, headless): a plain colour
  canvas.width = w;
  canvas.height = h;
  draw(g);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const LEATHER = ['#4a1f1c', '#23372b', '#1f2a44', '#3a2a1c', '#5a4a2a', '#2b2b2e'];
const FILES = ['#3d4b57', '#7a7f80', '#2d3e5e', '#8a8370'];

/** The backs of books and files, as they stand in a shelf. */
export const printBooks = () =>
  print(1024, 512, (g) => {
    const rng = new SeededRng('bank-books');
    const w = 1024 / BOOKS;
    const h = 512 * (1 - PAPER);
    for (let i = 0; i < BOOKS; i++) {
      const x = i * w;
      const file = i % 3 === 2;
      const from = file ? FILES : LEATHER;
      g.fillStyle = from[Math.floor(rng.next() * from.length)] as string;
      g.fillRect(x, 0, w, h);
      if (file) {
        // A file: a white label, a hole to pull it out by.
        g.fillStyle = '#e8e6de';
        g.fillRect(x + w * 0.16, h * 0.12, w * 0.68, h * 0.34);
        g.fillStyle = '#4a4d52';
        for (let k = 0; k < 4; k++)
          g.fillRect(
            x + w * 0.24,
            h * (0.17 + k * 0.065),
            w * (0.25 + rng.next() * 0.27),
            h * 0.016,
          );
        g.fillStyle = '#101113';
        g.beginPath();
        g.arc(x + w / 2, h * 0.76, w * 0.2, 0, Math.PI * 2);
        g.fill();
      } else {
        g.fillStyle = '#c69a45';
        for (const y of [0.06, 0.08, 0.3, 0.32, 0.72, 0.9, 0.92])
          g.fillRect(x, h * y, w, h * 0.008);
        g.fillStyle = i % 2 ? '#a52c22' : '#17181a';
        g.fillRect(x, h * 0.34, w, h * 0.13);
        g.fillStyle = '#d8b35e';
        for (let k = 0; k < 3; k++)
          g.fillRect(x + w * 0.2, h * (0.365 + k * 0.032), w * (0.3 + rng.next() * 0.3), h * 0.014);
      }
      // Rounded backs: darker towards both edges.
      const shade = g.createLinearGradient(x, 0, x + w, 0);
      shade.addColorStop(0, 'rgba(0,0,0,0.6)');
      shade.addColorStop(0.3, 'rgba(255,255,255,0.08)');
      shade.addColorStop(0.7, 'rgba(0,0,0,0.05)');
      shade.addColorStop(1, 'rgba(0,0,0,0.6)');
      g.fillStyle = shade;
      g.fillRect(x, 0, w, h);
      g.fillStyle = '#d9d2bd';
      g.fillRect(x, h, w, 512 - h);
      g.fillStyle = 'rgba(80,70,50,0.35)';
      for (let k = 0; k < 8; k++) g.fillRect(x + rng.next() * w, h, 1, 512 - h);
    }
  });

/** What a clerk's screen shows: accounts in rows, and the day's money as a line. */
export const printScreen = () =>
  print(512, 320, (g) => {
    const rng = new SeededRng('bank-screen');
    g.fillStyle = '#0d1b2e';
    g.fillRect(0, 0, 512, 320);
    g.fillStyle = '#183255';
    g.fillRect(0, 0, 512, 30);
    g.fillRect(0, 30, 92, 290);
    g.fillStyle = '#d9e6f7';
    g.font = 'bold 15px sans-serif';
    g.fillText('ACCOUNTS', 12, 21);
    g.fillStyle = '#7fa3cf';
    for (let i = 0; i < 9; i++) g.fillRect(14, 48 + i * 26, 40 + rng.next() * 30, 7);
    for (let row = 0; row < 9; row++) {
      const y = 46 + row * 17;
      g.fillStyle = row % 2 ? '#122540' : '#0f2038';
      g.fillRect(102, y - 4, 398, 17);
      g.fillStyle = row === 3 ? '#ffd27a' : '#a9c4e6';
      for (const [x, most] of [
        [110, 70],
        [200, 96],
        [320, 60],
        [420, 64],
      ] as const)
        g.fillRect(x, y + 2, most * (0.5 + rng.next() * 0.5), 6);
    }
    g.fillStyle = '#122540';
    g.fillRect(102, 210, 398, 98);
    g.strokeStyle = '#63d69b';
    g.lineWidth = 3;
    g.beginPath();
    let y = 285;
    for (let x = 110; x <= 492; x += 16) {
      y += (rng.next() - 0.58) * 18;
      g.lineTo(x, Math.max(222, Math.min(300, y)));
    }
    g.stroke();
  });

/** Where each thing printed on paper is in its picture: left, bottom, width, height (0 … 1). */
export const PAPERS = {
  letter: [0, 0.5, 0.25, 0.5],
  form: [0.25, 0.5, 0.25, 0.5],
  chart: [0.5, 0.5, 0.25, 0.5],
  folder: [0.75, 0.5, 0.25, 0.5],
  keyboard: [0, 0.25, 0.75, 0.25],
  /** Bare paper, for the edges of a pile. */
  blank: [0.8, 0.05, 0.1, 0.1],
} as const;
export type Paper = keyof typeof PAPERS;

export const printPapers = () =>
  print(1024, 1024, (g) => {
    const rng = new SeededRng('bank-papers');
    g.fillStyle = '#efece4';
    g.fillRect(0, 0, 1024, 1024);
    const lines = (x: number, y: number, w: number, n: number, step: number) => {
      g.fillStyle = '#5b5d63';
      for (let i = 0; i < n; i++)
        g.fillRect(x, y + i * step, i % 6 === 5 ? w * 0.5 : w * (0.86 + rng.next() * 0.14), 4);
    };
    // A letter from the bank.
    g.fillStyle = '#1f3d66';
    g.fillRect(30, 30, 34, 34);
    g.fillRect(74, 38, 90, 8);
    g.fillRect(74, 54, 60, 5);
    lines(30, 110, 196, 24, 13);
    g.strokeStyle = '#22356e';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(34, 460);
    g.bezierCurveTo(60, 420, 70, 490, 96, 448);
    g.bezierCurveTo(110, 430, 120, 476, 150, 452);
    g.stroke();
    // An account sheet.
    lines(286, 34, 120, 3, 14);
    g.strokeStyle = '#8f9299';
    g.lineWidth = 2;
    for (let i = 0; i <= 18; i++) {
      g.beginPath();
      g.moveTo(280, 100 + i * 21);
      g.lineTo(490, 100 + i * 21);
      g.stroke();
      if (i === 18) continue;
      g.fillStyle = i % 5 === 4 ? '#b1382e' : '#4c4e54';
      for (const x of [288, 366, 436]) g.fillRect(x, 107 + i * 21, 24 + rng.next() * 22, 6);
    }
    for (const x of [280, 358, 428, 490]) {
      g.beginPath();
      g.moveTo(x, 100);
      g.lineTo(x, 478);
      g.stroke();
    }
    // A report with a drawing of the year.
    lines(542, 34, 150, 2, 16);
    for (let i = 0; i < 9; i++) {
      const high = 40 + rng.next() * 130;
      g.fillStyle = i % 2 ? '#3f7fb5' : '#e0a33d';
      g.fillRect(546 + i * 22, 270 - high, 16, high);
    }
    g.fillStyle = '#5b5d63';
    g.fillRect(540, 270, 208, 3);
    lines(542, 300, 196, 14, 13);
    // A folder.
    g.fillStyle = '#c9a567';
    g.fillRect(768, 0, 256, 512);
    g.fillStyle = '#b58f52';
    g.fillRect(768, 0, 256, 10);
    g.fillStyle = '#f2efe6';
    g.fillRect(800, 60, 120, 44);
    g.fillStyle = '#5b5d63';
    g.fillRect(810, 72, 80, 5);
    g.fillRect(810, 86, 56, 5);
    // The keys of a keyboard.
    g.fillStyle = '#17181b';
    g.fillRect(0, 512, 768, 256);
    g.font = 'bold 15px sans-serif';
    const rows = ['1234567890-=', 'QWERTYUIOP[]', "ASDFGHJKL;'", 'ZXCVBNM,./'];
    rows.forEach((row, j) => {
      for (let i = 0; i < 14; i++) {
        const x = 12 + i * 53.4 + (j % 2) * 6;
        if (x + 46 > 762) continue;
        g.fillStyle = '#33363c';
        g.fillRect(x, 522 + j * 48, 47, 42);
        g.fillStyle = '#c9ccd2';
        g.fillText(row[i - 1] ?? '', x + 10, 546 + j * 48);
      }
    });
    g.fillStyle = '#33363c';
    for (const [x, w] of [
      [12, 60],
      [80, 60],
      [148, 60],
      [216, 300],
      [524, 60],
      [592, 60],
      [660, 96],
    ] as const)
      g.fillRect(x, 716, w, 42);
  });
