import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

// usage: node build-real-cars.mjs <dir of the downloaded Mint .glb files> <out dir>
// Needs, in a folder of their own: npm i @gltf-transform/{core,extensions,functions} meshoptimizer sharp
//
// Turns single-piece CC0 cars (docs/credits.md) into cars the game can drive:
//  - scaled to the length of their kind, facing -z, standing on y = 0;
//  - (and one motorbike);
//  - wheels found by their round tread and cut out, so they roll and steer (their origin is the axle);
//  - dark linings behind them, where there was nothing;
//  - two simpler versions for further away;
//  - one sheet of textures: colour (1024) above, surface and normal (512 each) below it. Paint is
//    grey in the colour map, so a car can have any colour. surface = roughness (glass: under 0.09),
//    metal, paint; normal = x, y, lamp.
const [, , from, to] = process.argv;
if (!from || !to) throw new Error('usage: node build-real-cars.mjs <in dir> <out dir>');

/**
 * Car id → its file; its length (m; the kinds in shared/src/config/vehicles.ts); the height its
 * windows start at, and (`glassTo`) how far
 * back they go (z, m); whether orange mirrored in them has to be told from paint by how smooth it
 * is (`slippery`); whether it keeps its own colours; and one of each pair of lamps, as corners
 * (sideways,up) in metres seen from straight ahead or behind. The lamps are outlined by hand:
 * in the pictures the cars come with, many are missing or smeared.
 */
const CARS = {
  Sedan: {
    file: 'silver-sedan-car',
    length: 4.2,
    belt: 0.92,
    head: '0.42,0.6 0.74,0.61 0.77,0.7 0.6,0.705 0.45,0.66',
    tail: '0.53,0.77 0.73,0.76 0.72,0.88 0.58,0.87',
  },
  Hatchback: {
    file: 'blue-hatchback-car',
    length: 3.8,
    belt: 0.99,
    head: '0.45,0.64 0.72,0.69 0.75,0.78 0.62,0.8 0.5,0.73',
    tail: '0.6,0.73 0.71,0.74 0.75,0.9 0.72,1.02 0.57,1.0 0.53,0.9',
  },
  Taxi: {
    file: 'yellow-taxi-cab',
    length: 4.2,
    belt: 1.0,
    keeps: true,
    head: '0.43,0.67 0.72,0.65 0.73,0.77 0.43,0.76',
    tail: '0.47,0.78 0.71,0.77 0.7,0.93 0.62,0.97 0.43,0.92',
  },
  Cop: {
    file: 'black-and-white-police-car',
    length: 4.35,
    belt: 0.88,
    keeps: true,
    head: '0.37,0.57 0.74,0.55 0.73,0.69 0.37,0.67',
    tail: '0.61,0.6 0.73,0.6 0.74,0.84 0.61,0.84',
  },
  Saloon: {
    file: 'red-sedan-car',
    length: 4.25,
    belt: 0.99,
    head: '0.47,0.64 0.76,0.63 0.79,0.77 0.6,0.77',
    tail: '0.52,0.76 0.83,0.74 0.82,0.89 0.62,0.91 0.48,0.84',
  },
  Estate: {
    file: 'gray-station-wagon',
    length: 4.3,
    belt: 0.94,
    head: '0.42,0.62 0.76,0.63 0.79,0.73 0.5,0.71',
    tail: '0.45,0.8 0.55,0.74 0.75,0.76 0.75,0.89 0.46,0.89',
  },
  Family: {
    file: '1990s-family-sedan',
    length: 4.15,
    belt: 0.93,
    head: '0.25,0.55 0.7,0.55 0.71,0.66 0.38,0.66',
    tail: '0.53,0.69 0.69,0.69 0.7,0.84 0.58,0.86 0.52,0.8',
  },
  Limousine: {
    file: 'green-sedan-car',
    length: 4.35,
    belt: 0.95,
    head: '0.44,0.62 0.74,0.6 0.77,0.74 0.62,0.77 0.46,0.68',
    tail: '0.55,0.78 0.75,0.78 0.74,0.93 0.6,0.94 0.52,0.86',
  },
  Supercar: {
    file: 'red-sports-car',
    length: 4.1,
    belt: 0.81,
    head: '0.46,0.51 0.74,0.58 0.78,0.68 0.62,0.66',
    tail: '0.44,0.62 0.84,0.6 0.84,0.7 0.52,0.71',
  },
  Racer: {
    file: 'yellow-sports-car',
    length: 4.1,
    belt: 0.78,
    head: '0.43,0.53 0.7,0.53 0.77,0.6 0.5,0.575',
    tail: '0.38,0.69 0.8,0.68 0.85,0.74 0.7,0.78 0.4,0.78',
  },
  Hypercar: {
    file: 'green-sports-car',
    length: 4.1,
    belt: 0.8,
    head: '0.42,0.535 0.76,0.52 0.75,0.6 0.5,0.585',
    tail: '0.45,0.68 0.8,0.66 0.8,0.76 0.5,0.78',
  },
  Muscle: {
    file: '1960s-fastback-coupe',
    length: 4.35,
    belt: 0.88,
    head: '0.45,0.53 0.77,0.53 0.77,0.675 0.45,0.675',
    tail: '0.34,0.63 0.76,0.62 0.76,0.77 0.34,0.77',
  },
  Coupe: {
    file: 'orange-coupe-car',
    length: 4.15,
    belt: 0.84,
    head: '0.46,0.53 0.72,0.54 0.81,0.63 0.55,0.6',
    tail: '0.45,0.74 0.85,0.71 0.83,0.85 0.5,0.86',
  },
  SUV: {
    file: 'black-suv',
    length: 4.3,
    belt: 1.24,
    head: '0.5,1.03 0.75,1.01 0.82,1.1 0.81,1.16 0.5,1.15',
    tail: '0.66,1.08 0.82,1.08 0.82,1.36 0.66,1.36',
  },
  Offroader: {
    file: 'red-suv',
    length: 4.05,
    belt: 1.24,
    head: '0.53,0.93 0.77,0.93 0.77,1.13 0.53,1.12',
    tail: '0.74,0.86 0.86,0.86 0.86,1.18 0.74,1.18',
  },
  LuxurySUV: {
    file: 'white-luxury-suv',
    length: 4.4,
    belt: 1.16,
    head: '0.5,0.88 0.78,0.89 0.82,1.03 0.5,1.03',
    tail: '0.72,0.85 0.83,0.85 0.84,1.22 0.74,1.22',
  },
  Pickup: {
    file: 'blue-pickup-truck',
    length: 4.6,
    belt: 1.3,
    glassTo: 0.3,
    head: '0.52,0.93 0.77,0.93 0.77,1.17 0.52,1.17',
    tail: '0.69,0.92 0.8,0.92 0.8,1.2 0.69,1.2',
  },
  Van: {
    file: 'white-delivery-van',
    length: 4.7,
    belt: 1.16,
    glassTo: -0.72,
    head: '0.46,0.72 0.7,0.72 0.79,0.85 0.78,0.95 0.5,0.84',
    tail: '0.69,0.7 0.81,0.7 0.81,1.15 0.69,1.15',
  },
  Minivan: {
    file: 'orange-minivan',
    length: 4.4,
    belt: 1.09,
    slippery: true,
    head: '0.44,0.73 0.78,0.71 0.78,0.86 0.5,0.87',
    tail: '0.67,0.8 0.84,0.78 0.85,1.05 0.74,1.08',
  },
};
/** The motorbike: `tank` is the part that is painted (from-to: up, and along the bike). */
const BIKE = {
  file: 'naked-street-motorcycle',
  length: 1.95,
  belt: Infinity,
  tank: { y: [0.76, 1.12], z: [-0.39, 0.11] },
  head: '0,0.873 0.065,0.89 0.093,0.966 0.065,1.04 0,1.06',
  tail: '0,0.93 0.12,0.91 0.13,0.966 0,0.97',
};
const COLOUR = 1024;
const DETAIL = 512;

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder,
  'meshopt.encoder': MeshoptEncoder,
});

async function readCar(file, length) {
  const doc = await io.read(file);
  const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const at = prim.getAttribute('POSITION');
  const normals = prim.getAttribute('NORMAL');
  const uvs = prim.getAttribute('TEXCOORD_0');
  const min = at.getMin([]);
  const max = at.getMax([]);
  const s = length / (max[2] - min[2]);
  const middle = [(min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2];
  const pos = [];
  const nor = [];
  const uv = [];
  const e = [];
  for (let i = 0; i < at.getCount(); i++) {
    at.getElement(i, e);
    pos.push(-(e[0] - middle[0]) * s, (e[1] - middle[1]) * s, -(e[2] - middle[2]) * s);
    normals.getElement(i, e);
    nor.push(-e[0], e[1], -e[2]);
    uvs.getElement(i, e);
    uv.push(e[0], e[1]);
  }
  const maps = doc.getRoot().listTextures();
  const map = (name) => maps.find((t) => t.getName() === name).getImage();
  return {
    pos,
    nor,
    uv,
    index: Array.from(prim.getIndices().getArray()),
    size: [(max[0] - min[0]) * s, (max[1] - min[1]) * s, length],
    maps: { colour: map('diffuse'), orm: map('orm'), normal: map('normal') },
  };
}

/** Each wheel's axle, radius and outer side: the circle on the ground most of whose rim is there. */
function findWheels({ pos, nor, size: [W, , L] }, two) {
  const wheels = [];
  const four = [
    ['fl', -1, -1],
    ['fr', 1, -1],
    ['bl', -1, 1],
    ['br', 1, 1],
  ];
  for (const [name, side, end] of two ? [four[0], four[2]] : four) {
    const near = [];
    for (let i = 0; i < pos.length; i += 3)
      if (
        (two ? Math.abs(pos[i]) < 0.12 : pos[i] * side > W * 0.28) &&
        pos[i + 1] < L * (two ? 0.34 : 0.2) &&
        pos[i + 2] * end > L * 0.15
      )
        if (Math.abs(nor[i]) < 0.55) near.push([pos[i + 2], pos[i + 1], nor[i + 2], nor[i + 1]]);
    let best = { score: 0 };
    for (let r = L * (two ? 0.12 : 0.055); r < L * (two ? 0.19 : 0.11); r += L * 0.001)
      for (let out = L * 0.2; out < L * 0.42; out += L * 0.002) {
        const seen = new Set();
        let hits = 0;
        for (const [z, y, nz, ny] of near) {
          const dz = z - out * end;
          const dy = y - r;
          const d = Math.hypot(dz, dy);
          if (Math.abs(d - r) > r * 0.03 || (dz * nz + dy * ny) / d < 0.8) continue;
          seen.add(Math.floor((Math.atan2(dy, dz) / Math.PI + 1) * 24));
          hits++;
        }
        const score = seen.size * 10 + Math.min(200, hits) * 0.2;
        if (score > best.score) best = { score, r, z: out * end, arc: seen.size };
      }
    let outer = 0;
    for (let i = 0; i < pos.length; i += 3)
      if (Math.hypot(pos[i + 2] - best.z, pos[i + 1] - best.r) < best.r * 0.85)
        outer = Math.max(outer, pos[i] * side);
    wheels.push({ name, side, z: best.z, r: best.r, arc: best.arc, outer });
  }
  return wheels;
}

/** Which wheel each triangle belongs to, or -1. */
function cutWheels({ pos, index }, wheels, two) {
  const of = new Int8Array(index.length / 3).fill(-1);
  for (let t = 0; t < of.length; t++)
    wheels.forEach((w, k) => {
      const inside = [0, 1, 2].every((c) => {
        const i = index[t * 3 + c] * 3;
        const x = pos[i] * w.side;
        const d = Math.hypot(pos[i + 2] - w.z, pos[i + 1] - w.r);
        if (two) return d < w.r * 1.02 && Math.abs(x) < 0.1;
        return d < w.r * 1.04 && x > w.outer - w.r * 0.85 && x < w.outer + 0.03;
      });
      if (inside) of[t] = k;
    });
  return of;
}

const median = (list) => list.sort((a, b) => a - b)[list.length >> 1] ?? 0;
const light = (r, g, b) => (r * 0.3 + g * 0.59 + b * 0.11) / 255;
const hue = (r, g, b) => Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b);
const saturation = (r, g, b) => (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(1, r, g, b);
const mix = (a, b, k) => a + (b - a) * k;
/** 0 at `a`, 1 at `b`, smooth between; also for b < a. */
const step = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const outline = (text) => text.split(' ').map((corner) => corner.split(',').map(Number));

/** How far a place is inside an outline (m); negative outside. */
function inside(corners, x, y) {
  let within = false;
  let nearest = Infinity;
  corners.forEach(([x1, y1], i) => {
    const [x0, y0] = corners.at(i - 1);
    if (y1 > y !== y0 > y && x < ((x0 - x1) * (y - y1)) / (y0 - y1) + x1) within = !within;
    const t = ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / ((x1 - x0) ** 2 + (y1 - y0) ** 2);
    const k = Math.min(1, Math.max(0, t));
    nearest = Math.min(nearest, Math.hypot(x - x0 - k * (x1 - x0), y - y0 - k * (y1 - y0)));
  });
  return within ? nearest : -nearest;
}

/** Fills the holes in a mask up to 2·r dots wide: grown, then shrunk again. */
function close(mask, size, r) {
  const pass = (from, stride, grow) => {
    const to = new Uint8Array(from.length);
    for (let i = 0; i < from.length; i++) {
      let hit = !grow;
      for (let k = -r; k <= r; k++) {
        const v = from[Math.min(from.length - 1, Math.max(0, i + k * stride))];
        if (grow ? v : !v) hit = grow;
      }
      to[i] = hit ? 1 : 0;
    }
    return to;
  };
  mask.set(pass(pass(pass(pass(mask, 1, true), size, true), 1, false), size, false));
}

/** Turns patches of `value` smaller than `most` dots into their surroundings. */
function fillSmall(mask, size, value, most) {
  const seen = new Uint8Array(mask.length);
  for (let start = 0; start < mask.length; start++) {
    if (seen[start] || mask[start] !== value) continue;
    const patch = [start];
    seen[start] = 1;
    for (let k = 0; k < patch.length; k++)
      for (const next of [patch[k] - 1, patch[k] + 1, patch[k] - size, patch[k] + size])
        if (next >= 0 && next < mask.length && !seen[next] && mask[next] === value) {
          seen[next] = 1;
          patch.push(next);
        }
    if (patch.length < most) for (const i of patch) mask[i] = 1 - value;
  }
}

/** The size of a cell (m), and how many either side have a say. */
const CELL = 0.015;
const REACH = 3;

/**
 * Rounds off the ragged edge of a mask: every dot goes along with most of what is around it on the
 * car, on both sides of it, for a car is the same left and right.
 */
function smoothOut(mask, at, [W, H, L]) {
  const size = [W / 2, H, L].map((m) => Math.ceil(m / CELL) + 2 * REACH + 2);
  const strides = [1, size[0], size[0] * size[1]];
  let yes = new Float32Array(size[0] * size[1] * size[2]);
  let all = new Float32Array(yes.length);
  const cells = new Int32Array(mask.length).fill(-1);
  for (let i = 0; i < mask.length; i++) {
    const p = at(i);
    if (Number.isNaN(p.x) || p.wheel) continue;
    const cell = [Math.abs(p.x), p.y, p.z + L / 2].map((m) => Math.floor(m / CELL) + REACH);
    const c = cell[0] + cell[1] * strides[1] + cell[2] * strides[2];
    cells[i] = c;
    all[c]++;
    yes[c] += mask[i];
  }
  const blurred = (from, stride) => {
    const to = new Float32Array(from.length);
    for (let i = REACH * stride; i < from.length - REACH * stride; i++)
      for (let k = -REACH; k <= REACH; k++) to[i] += from[i + k * stride];
    return to;
  };
  for (const stride of strides) {
    yes = blurred(yes, stride);
    all = blurred(all, stride);
  }
  for (let i = 0; i < mask.length; i++)
    if (cells[i] >= 0) mask[i] = yes[cells[i]] > all[cells[i]] * 0.5 ? 1 : 0;
}

/** Goes over the texture triangle by triangle: where on the car each of its dots is. */
function placeOfTexels({ pos, nor, uv, index }, wheelOf, size) {
  const place = new Float32Array(size * size * 7).fill(NaN);
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
    const [ax, ay, bx, by, cx, cy] = [a, b, c].flatMap((i) => [
      uv[i * 2] * size,
      uv[i * 2 + 1] * size,
    ]);
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-6) continue;
    const y1 = Math.min(size - 1, Math.ceil(Math.max(ay, by, cy)) + 1);
    const x1 = Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx)) + 1);
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy)) - 1); y <= y1; y++)
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx)) - 1); x <= x1; x++) {
        const v = ((x + 0.5 - ax) * (cy - ay) - (cx - ax) * (y + 0.5 - ay)) / area;
        const w = ((bx - ax) * (y + 0.5 - ay) - (x + 0.5 - ax) * (by - ay)) / area;
        const slack = 1.2 / Math.sqrt(Math.abs(area));
        if (v < -slack || w < -slack || v + w > 1 + slack) continue;
        const u = 1 - v - w;
        const o = (y * size + x) * 7;
        for (let k = 0; k < 3; k++) {
          place[o + k] = pos[a * 3 + k] * u + pos[b * 3 + k] * v + pos[c * 3 + k] * w;
          place[o + 3 + k] = nor[a * 3 + k] * u + nor[b * 3 + k] * v + nor[c * 3 + k] * w;
        }
        place[o + 6] = wheelOf[t / 3];
      }
  }
  return place;
}

async function paintMaps(car, wheelOf) {
  const raw = (image, size) => sharp(image).resize(size, size).removeAlpha().raw().toBuffer();
  const [colour, orm, normal] = await Promise.all([
    raw(car.maps.colour, COLOUR),
    raw(car.maps.orm, COLOUR),
    raw(car.maps.normal, DETAIL),
  ]);
  const place = placeOfTexels(car, wheelOf, COLOUR);
  const [W, H, L] = car.size;
  const { tank } = car.about;
  const n = COLOUR * COLOUR;
  const at = (i) => {
    const o = i * 7;
    return {
      x: place[o],
      y: place[o + 1],
      z: place[o + 2],
      nx: place[o + 3],
      ny: place[o + 4],
      nz: place[o + 5],
      wheel: place[o + 6] >= 0,
    };
  };
  // The paint: what most of the doors are.
  const doors = [];
  for (let i = 0; i < n; i++) {
    const p = at(i);
    if (p.wheel || !(Math.abs(p.nx) > 0.75) || p.y < H * 0.32 || p.y > H * 0.52) continue;
    if (Math.abs(p.z) < L * 0.22) doors.push(i);
  }
  const of = (map, c) => median(doors.map((i) => map[i * 3 + c]));
  const paint = [of(colour, 0), of(colour, 1), of(colour, 2)];
  const paintRough = of(orm, 1);
  const paintLight = light(...paint);
  const paintHue = hue(...paint);
  const coloured = saturation(...paint) > 0.18;
  const { belt, glassTo = Infinity, slippery = false, keeps, head, tail } = car.about;
  // How smooth glass is differs per car: the smoothest there is above the belt.
  const upper = [];
  for (let i = 0; i < n; i++) {
    const p = at(i);
    if (!p.wheel && p.y > belt && Math.abs(p.nx) + Math.abs(p.ny) < 1.3) upper.push(orm[i * 3 + 1]);
  }
  upper.sort((a, b) => a - b);
  const smooth = upper[Math.floor(upper.length * 0.2)];
  const glassBelow = (smooth + Math.max(paintRough, smooth + 14)) / 2;

  /** 0 … 1: how much a dot looks like the car's paint, in any light. */
  const likePaint = (r, g, b) => {
    const bright = light(r, g, b);
    if (coloured) {
      const turned = hue(r, g, b) - paintHue;
      const off = Math.abs(Math.atan2(Math.sin(turned), Math.cos(turned)));
      return (
        step(0.75, 0.45, off) * step(0.07, 0.16, saturation(r, g, b)) * step(0.03, 0.07, bright)
      );
    }
    const share = bright / paintLight;
    // Pale paint and chrome are alike, dark paint and black plastic too: keep to what is near.
    const dark = paintLight < 0.5 ? step(0.35, 0.6, share) : step(0.55, 0.75, share);
    const pale = paintLight < 0.5 ? step(2.1, 1.7, share) : 1;
    return dark * pale * step(0.3, 0.2, saturation(r, g, b));
  };

  const glass = new Uint8Array(n);
  const paintOf = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = at(i);
    if (Number.isNaN(p.x) || p.wheel) continue;
    const c = [colour[i * 3], colour[i * 3 + 1], colour[i * 3 + 2]];
    paintOf[i] = p.y > H * 0.1 && p.ny > -0.7 ? likePaint(...c) : 0;
    if (p.y < belt || p.z > glassTo || Math.abs(p.x) > W * 0.42) continue;
    // Lying flat it is the roof or the bonnet, but behind the roof a sports car's rear window.
    const flat = p.ny > 0.93;
    if (p.y > H * (p.ny > 0.8 ? 0.93 : 0.955) || (flat && !(coloured && p.z > 0.2))) continue;
    const rough = orm[i * 3 + 1];
    const slick =
      rough < glassBelow && (!coloured || paintOf[i] < 0.5 || (slippery && rough < smooth + 6));
    if ((slick && !flat) || paintOf[i] < 0.35) glass[i] = 1;
  }
  close(glass, COLOUR, 5);
  // Reflections painted on a window leave holes, a mirror or an aerial leaves specks.
  fillSmall(glass, COLOUR, 0, 5000);
  fillSmall(glass, COLOUR, 1, 700);
  smoothOut(glass, at, car.size);
  fillSmall(glass, COLOUR, 0, 900);
  fillSmall(glass, COLOUR, 1, 700);

  const surface = Buffer.alloc(n * 3);
  const what = Buffer.alloc(n);
  const out = Buffer.from(colour);
  const lamps = { head: 0, tail: 0, glass: 0, paint: 0 };
  const panes = { y: [], z: [] };
  for (let i = 0; i < n; i++) {
    const o = i * 3;
    const p = at(i);
    surface[o] = Math.max(40, orm[o + 1]);
    surface[o + 1] = orm[o + 2];
    if (Number.isNaN(p.x) || p.wheel) continue;
    const front = p.z < 0;
    const facing = p.nz * (front ? -1 : 1) > 0.12 && Math.abs(p.z) > L * 0.26;
    const deep = facing ? inside(front ? head : tail, Math.abs(p.x), p.y) : -1;
    if (deep > 0) {
      lamps[front ? 'head' : 'tail']++;
      // A dark frame, then the lens; behind it bright ribs for the headlight, red ones for the back.
      const lens = step(0.006, 0.014, deep);
      const rib = 0.8 + 0.2 * Math.cos(p.x * 90);
      const [r, g, b] = front ? [205, 212, 220] : [150, 8, 10];
      out.set([r * lens * rib + 9, g * lens * rib + 9, b * lens * rib + 9], o);
      surface.set([42, front ? 130 : 0, 0], o);
      what[i] = 255 * lens;
      continue;
    }
    if (glass[i]) {
      lamps.glass++;
      panes.y.push(p.y);
      panes.z.push(p.z);
      out.set([12, 14, 16], o);
      surface.set([6, 0, 0], o);
      continue;
    }
    // Daylight painted on a roof or a bonnet: too pale to know the paint by.
    const washed = coloured && p.ny > 0.85 && light(colour[o], colour[o + 1], colour[o + 2]) > 0.2;
    let m = keeps ? 0 : washed ? 1 : paintOf[i];
    if (tank) {
      const on = p.y > tank.y[0] && p.y < tank.y[1] && p.z > tank.z[0] && p.z < tank.z[1];
      m = on && light(colour[o], colour[o + 1], colour[o + 2]) > 0.12 ? 1 : 0;
    }
    if (m <= 0) {
      // Under the car it is dark, whatever its colour.
      if (p.ny < -0.5)
        out.fill(Math.min(60, 200 * light(out[o], out[o + 1], out[o + 2])), o, o + 3);
      continue;
    }
    lamps.paint++;
    surface[o + 2] = 255 * m;
    surface[o] = mix(surface[o], Math.min(surface[o], 80), m);
    surface[o + 1] = mix(surface[o + 1], 0, m);
    // Grey, and most of the light that was painted into it taken out again.
    const bright = light(colour[o], colour[o + 1], colour[o + 2]);
    const shade = Math.min(
      200,
      128 * (1 + (bright / paintLight - 1) * (bright < paintLight ? 0.5 : 0.15)),
    );
    for (let c = 0; c < 3; c++) out[o + c] = mix(out[o + c], shade, m);
  }
  const half = (map, channels) =>
    sharp(map, { raw: { width: COLOUR, height: COLOUR, channels } })
      .resize(DETAIL, DETAIL, { kernel: channels === 1 ? 'nearest' : 'mitchell' })
      .toColourspace(channels === 1 ? 'b-w' : 'srgb')
      .raw()
      .toBuffer();
  const smallWhat = await half(what, 1);
  for (let i = 0; i < DETAIL * DETAIL; i++) normal[i * 3 + 2] = smallWhat[i];
  const piece = (input, size) => ({ input, raw: { width: size, height: size, channels: 3 } });
  const sheet = await sharp({
    create: { width: COLOUR, height: COLOUR + DETAIL, channels: 3, background: '#000' },
  })
    .composite([
      { ...piece(out, COLOUR), left: 0, top: 0 },
      { ...piece(await half(surface, 3), DETAIL), left: 0, top: COLOUR },
      { ...piece(normal, DETAIL), left: DETAIL, top: COLOUR },
    ])
    .webp({ quality: 84, effort: 6, smartSubsample: true })
    .toBuffer();
  // The room behind the glass: from its lowest to its highest edge, and from front to back.
  const edge = (list, share) => list.sort((a, b) => a - b)[Math.floor(list.length * share)] ?? 0;
  const cabin = [
    edge(panes.y, 0.02),
    edge(panes.y, 0.99),
    edge(panes.z, 0.01),
    edge(panes.z, 0.99),
  ];
  return { sheet, paint, lamps, cabin };
}

/** A dark lining round each wheel: the car was one closed skin, with nothing behind the wheels. */
function addLinings(car, wheels, faces) {
  const { pos, nor, uv } = car;
  // A dot of the texture that is dark: under the car.
  let under = 0;
  for (let i = 0; i < pos.length / 3; i++)
    if (nor[i * 3 + 1] < -0.95 && Math.hypot(pos[i * 3], pos[i * 3 + 2]) < 0.3) under = i;
  const add = (x, y, z, nx, ny, nz) => {
    pos.push(x, y, z);
    nor.push(nx, ny, nz);
    uv.push(uv[under * 2], uv[under * 2 + 1]);
    return pos.length / 3 - 1;
  };
  for (const w of wheels) {
    const R = w.r * 1.09;
    const outer = (w.outer - 0.035) * w.side;
    const inner = (w.outer - w.r * 0.95) * w.side;
    const ring = [];
    const N = 14;
    for (let k = 0; k <= N; k++) {
      const a = -0.35 + ((Math.PI + 0.7) * k) / N;
      const [dz, dy] = [Math.cos(a), Math.sin(a)];
      ring.push([
        add(outer, w.r + dy * R, w.z + dz * R, 0, -dy, -dz),
        add(inner, w.r + dy * R, w.z + dz * R, 0, -dy, -dz),
        add(inner, w.r + dy * R, w.z + dz * R, w.side, 0, 0),
      ]);
    }
    const hub = add(inner, w.r, w.z, w.side, 0, 0);
    const tri = (a, b, c) => faces.push(...(w.side > 0 ? [a, b, c] : [a, c, b]));
    for (let k = 0; k < N; k++) {
      const [a, b] = [ring[k], ring[k + 1]];
      tri(a[0], a[1], b[0]);
      tri(b[0], a[1], b[1]);
      tri(hub, b[2], a[2]);
    }
  }
}

function simpler(car, faces, share, error) {
  const n = car.pos.length / 3;
  const extra = new Float32Array(n * 5);
  for (let i = 0; i < n; i++)
    extra.set(
      [car.nor[i * 3], car.nor[i * 3 + 1], car.nor[i * 3 + 2], car.uv[i * 2], car.uv[i * 2 + 1]],
      i * 5,
    );
  const [index] = MeshoptSimplifier.simplifyWithAttributes(
    Uint32Array.from(faces),
    Float32Array.from(car.pos),
    3,
    extra,
    5,
    [0.4, 0.4, 0.4, 0.6, 0.6],
    null,
    Math.floor((faces.length * share) / 3) * 3,
    error,
    ['Permissive'],
  );
  return Array.from(index);
}

/** Only the corners these triangles use, moved so that `origin` is at 0. */
function part(car, faces, origin = [0, 0, 0]) {
  const map = new Map();
  const out = { pos: [], nor: [], uv: [], index: [] };
  for (const i of faces) {
    let j = map.get(i);
    if (j === undefined) {
      map.set(i, (j = map.size));
      for (let c = 0; c < 3; c++) out.pos.push(car.pos[i * 3 + c] - origin[c]);
      out.nor.push(...car.nor.slice(i * 3, i * 3 + 3));
      out.uv.push(car.uv[i * 2], car.uv[i * 2 + 1]);
    }
    out.index.push(j);
  }
  return out;
}

mkdirSync(to, { recursive: true });
const list = {};
const convert = async ([id, about]) => {
  const two = about === BIKE;
  const car = await readCar(join(from, `${about.file}.glb`), about.length);
  car.about = { ...about, head: outline(about.head), tail: outline(about.tail) };
  const wheels = findWheels(car, two);
  if (wheels.some((w) => w.arc < 25)) throw new Error(`${id}: a wheel was not found`);
  const wheelOf = cutWheels(car, wheels, two);
  const { sheet, paint, lamps, cabin } = await paintMaps(car, wheelOf);
  const faces = [[], [], [], []];
  const body = [];
  wheelOf.forEach((w, t) => (w < 0 ? body : faces[w]).push(...car.index.slice(t * 3, t * 3 + 3)));
  if (!two) addLinings(car, wheels, body);
  const all = [...body, ...faces.flat()];
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene();
  const add = (name, p, at = [0, 0, 0]) => {
    const acc = (type, array) =>
      doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    const prim = doc
      .createPrimitive()
      .setAttribute('POSITION', acc('VEC3', Float32Array.from(p.pos)))
      .setAttribute('NORMAL', acc('VEC3', Float32Array.from(p.nor)))
      .setAttribute('TEXCOORD_0', acc('VEC2', Float32Array.from(p.uv)))
      .setIndices(acc('SCALAR', Uint32Array.from(p.index)));
    const root = doc.createNode(name).setTranslation(at);
    // The compressor moves and scales a mesh's own node: keep that out of the axle's.
    root.addChild(doc.createNode(`${name}_mesh`).setMesh(doc.createMesh(name).addPrimitive(prim)));
    scene.addChild(root);
    return p.index.length / 3;
  };
  const back = two ? wheels[1].r : (wheels[2].r + wheels[3].r) / 2;
  const front = (w) => [two ? 0 : w.side * (w.outer - 0.1), w.r, w.z];
  const axles = two
    ? { wheel_fl: [front(wheels[0]), [0]], wheels_back: [[0, back, wheels[1].z], [1]] }
    : {
        wheel_fl: [front(wheels[0]), [0]],
        wheel_fr: [front(wheels[1]), [1]],
        wheels_back: [
          [0, back, (wheels[2].z + wheels[3].z) / 2],
          [2, 3],
        ],
      };
  const tris = [add('body', part(car, body))];
  for (const [name, [at, which]] of Object.entries(axles))
    tris[0] += add(
      name,
      part(
        car,
        which.flatMap((k) => faces[k]),
        at,
      ),
      at,
    );
  tris.push(add('middle', part(car, simpler(car, all, 0.3, 0.02))));
  tris.push(add('far', part(car, simpler(car, all, 0.07, 0.08))));
  await doc.transform(
    reorder({ encoder: MeshoptEncoder }),
    quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12 }),
  );
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({
    method: EXTMeshoptCompression.EncoderMethod.FILTER,
  });
  const glb = await io.writeBinary(doc);
  writeFileSync(join(to, `${id}.glb`), glb);
  writeFileSync(join(to, `${id}.webp`), sheet);
  const round = (x) => Math.round(x * 1000) / 1000;
  list[id] = {
    size: car.size.map(round),
    cabin: cabin.map(round),
    paint: `#${paint.map((c) => c.toString(16).padStart(2, '0')).join('')}`,
    radius: round((wheels[0].r + back) / 2),
    tris,
    hash: createHash('sha1').update(glb).update(sheet).digest('hex').slice(0, 8),
  };
  console.log(
    id.padEnd(11),
    tris.join('/'),
    `${Math.round(glb.length / 1024)}+${Math.round(sheet.length / 1024)} kB`,
    list[id].paint,
    JSON.stringify(lamps),
  );
};
await Promise.all(
  Object.entries({ ...CARS, Motorbike: BIKE })
    .filter(([id]) => !process.env.ONLY || process.env.ONLY.split(',').includes(id))
    .map(convert),
);
if (!process.env.ONLY)
  writeFileSync(
    join(to, 'cars.json'),
    `${JSON.stringify({ version: 1, cars: Object.fromEntries([...Object.keys(CARS), 'Motorbike'].map((id) => [id, list[id]])) }, null, 2)}\n`,
  );
