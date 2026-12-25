import { BoxGeometry, PlaneGeometry, type BufferGeometry, type Group } from 'three';
import { SeededRng } from '@heist/shared';
import type { BankMaterials } from '../bankMaterials';
import { PAPERS, type Paper } from './bankPrints';
import { Workshop } from './workshop';

/** A flat box with a printed top: a sheet, a pile of them, a keyboard. */
function sheet(w: number, h: number, d: number, print: Paper): BufferGeometry {
  const g = new BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    const top = i >= 8 && i < 12; // the third side of a box is its top
    const [x, y, wide, high] = PAPERS[top || print === 'keyboard' ? print : 'blank'];
    // The edges of a keyboard take a corner of it, which is black.
    const [u, v] = top || print !== 'keyboard' ? [uv.getX(i), uv.getY(i)] : [0.004, 0.02];
    uv.setXY(i, x + u * wide, y + v * high);
  }
  return g;
}

/**
 * What lies on a desk, for whoever sits at its back (−z): a screen with the day's accounts, a
 * keyboard, papers in piles and loose, a mug, a name in brass. The origin is the middle of the desk
 * top.
 */
export function deskThings(m: BankMaterials, w: number, d: number, seed: string): Group {
  const s = new Workshop();
  const rng = new SeededRng(`desk:${seed}`);
  const sx = -w * 0.2;
  // The screen: a thin slab on a steel foot, turned a little toward the chair.
  const turn = (rng.next() - 0.5) * 0.3;
  const screen = new Workshop();
  screen.box(m.steelPlain, 0.22, 0.008, 0.16);
  screen.box(m.steelPlain, 0.035, 0.24, 0.012, 0, 0.008, 0.03);
  screen.box(m.plastic, 0.56, 0.335, 0.018, 0, 0.12, 0.01);
  screen.box(m.plastic, 0.3, 0.2, 0.02, 0, 0.18, 0.025);
  screen.put(new PlaneGeometry(0.545, 0.318), m.screen, 0, 0.29, -0.0005).rotation.y = Math.PI;
  s.add(screen.group, sx, 0, 0.12);
  screen.group.rotation.y = turn;
  const keys = s.put(sheet(0.42, 0.014, 0.14, 'keyboard'), m.papers, sx, 0.007, -0.16);
  keys.rotation.y = Math.PI + turn * 0.5;
  s.ball(m.plastic, 0.03, sx - 0.3, 0.004, -0.16).scale.set(1, 0.6, 1.6);

  // Papers: one or two piles, and a few sheets that nobody put away.
  const PRINTS: readonly Paper[] = ['letter', 'form', 'chart', 'folder'];
  const any = () => PRINTS[Math.floor(rng.next() * PRINTS.length)] as Paper;
  const pile = (x: number, z: number, sheets: number) => {
    let y = 0;
    for (let i = 0; i < sheets; i++) {
      const thick = 0.004 + rng.next() * 0.016;
      const page = s.put(sheet(0.21, thick, 0.297, any()), m.papers, x, y + thick / 2, z);
      page.rotation.y = Math.PI + (rng.next() - 0.5) * 0.22;
      y += thick;
    }
  };
  pile(-w / 2 + 0.16, d / 2 - 0.2, 2 + Math.floor(rng.next() * 5));
  if (rng.next() < 0.6) pile(w * 0.06, 0.1, 1 + Math.floor(rng.next() * 3));
  for (let i = 0, n = 1 + Math.floor(rng.next() * 3); i < n; i++) {
    const x = w * 0.1 + (rng.next() - 0.5) * 0.4;
    const page = s.put(sheet(0.21, 0.0012, 0.297, any()), m.papers, x, 0.001 + i * 0.0014, -0.13);
    page.rotation.y = Math.PI + (rng.next() - 0.5) * 0.7;
  }

  // A mug, on most desks.
  if (rng.next() < 0.75) {
    const x = sx + 0.36;
    const z = -0.05 - rng.next() * 0.12;
    s.turned(
      m.moulding,
      [
        [0.03, 0],
        [0.036, 0.006],
        [0.039, 0.09],
        [0.0345, 0.09],
        [0.0335, 0.07],
      ],
      x,
      0,
      z,
      20,
    );
    s.turned(
      m.walnut,
      [
        [0.034, 0.07],
        [0.001, 0.07],
      ],
      x,
      0,
      z,
      20,
    );
    s.box(m.moulding, 0.008, 0.05, 0.008, x + 0.056, 0.02, z);
    for (const y of [0.018, 0.064]) s.box(m.moulding, 0.024, 0.008, 0.008, x + 0.047, y, z);
  }
  // A cup of pens.
  if (rng.next() < 0.7) {
    const [x, z] = [w / 2 - 0.12, d / 2 - 0.12];
    s.turned(
      m.plastic,
      [
        [0.036, 0],
        [0.04, 0.1],
        [0.037, 0.1],
        [0.034, 0.02],
      ],
      x,
      0,
      z,
      18,
    );
    for (const [i, ink] of [m.plastic, m.brass, m.moulding, m.plastic].entries()) {
      const a = i * 1.7 + rng.next();
      const pen = s.rod(
        ink,
        0.0035,
        0.15,
        x + Math.cos(a) * 0.02,
        0.085,
        z + Math.sin(a) * 0.02,
        6,
      );
      pen.rotation.set(Math.sin(a) * 0.2, 0, -Math.cos(a) * 0.2);
    }
  }
  // Whose desk it is, for visitors.
  s.box(m.walnut, 0.24, 0.012, 0.05, w * 0.18, 0, d / 2 - 0.06);
  s.box(m.brass, 0.22, 0.04, 0.006, w * 0.18, 0.012, d / 2 - 0.05).rotation.x = -0.25;
  return s.group;
}
