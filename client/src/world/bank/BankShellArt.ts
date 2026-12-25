import { Group, Mesh } from 'three';
import {
  BANK_LAYOUTS,
  ceilingHeight,
  compileBankParts,
  type Aabb,
  type BankLayout,
  type FloorFinish,
  type GameMap,
  type MapBox,
  type PlacedBank,
  type WallFinish,
} from '@heist/shared';
import { CEILING_LAMPS } from '../../render/rooms';
import type { BankMaterials, BankSurface } from './bankMaterials';
import {
  before,
  fitWall,
  frame,
  layWall,
  strip,
  type Profile,
  type WallFace,
  type WallPiece,
} from './joinery';
import {
  SurfaceBatch,
  facesOf,
  intersectRect,
  subtractRect,
  type Face,
  type Rect,
  type Vec3,
} from './SurfaceBatch';
import { beaconSpots, ceilingLightSpots } from './ceilingLamps';
import { WINDOW, wallSpots, type WallSpot } from './wallOpenings';

const FLOOR_SURFACE: Readonly<Record<FloorFinish, BankSurface>> = {
  marble: 'marble',
  wood: 'wood',
  carpet: 'carpet',
  tile: 'tile',
  steel: 'steel',
};
/** The surfaces that meet the sun: the cladding and the roof. */
const OUTDOOR: ReadonlySet<BankSurface> = new Set([
  'stone',
  'sandstone',
  'granite',
  'limestone',
  'whitestone',
  'roof',
]);
/** Ground-floor finish lifted off the street plane, so the two never fight. */
const GROUND_LIFT = 0.01;
/** Door surrounds: how far they reach past the opening, and how far they stand off the wall. */
const ARCHITRAVE = 0.11;
/** The band of dark stone round a marble floor: how far from the wall, and how wide (m). */
const BAND = { from: 0.18, wide: 0.24, brass: 0.02 };
/** Coffers: beams every so many metres, this wide and this deep, with a step beside them. */
const COFFER = { pitch: 4, wide: 0.36, deep: 0.13, step: 0.12, half: 0.05 };
/** From a bank's outer edge to the inner face of its walls, and the thickest a wall is (m). */
const WALL_IN = 0.2;
const THICKEST = 0.4;
/** Marble floors by tier: from terrazzo in the smallest bank up to white marble. */
const STONE_FLOORS: readonly BankSurface[] = [
  'terrazzo',
  'travertineFloor',
  'creamFloor',
  'marble',
  'marble',
];
/** The moulding round a door, from its outer edge inwards. */
const DOOR_MOULDING: Profile = [
  [0, 0],
  [0.03, 0],
  [0.034, 0.02],
  [0.022, 0.035],
  [0.022, 0.09],
  [0.012, ARCHITRAVE],
];
const SILL: Profile = [
  [0, 0],
  [0.05, 0.004],
  [0.085, 0.012],
  [0.085, 0.034],
  [0, 0.036],
];
const COUNTER_PANEL: Profile = [
  [0, 0],
  [0.012, 0.005],
  [0.016, 0.02],
  [0.006, 0.034],
  [0, 0.04],
];
const COUNTER_FOOT: Profile = [
  [0.02, 0],
  [0.02, 0.12],
  [0, 0.12],
];
const COUNTER_LINE: Profile = [
  [0.024, 0],
  [0.024, 0.012],
  [0, 0.012],
];

/** What a room is finished with; whatever no room covers has the finishes of its storey. */
interface Finished {
  readonly rect: Rect;
  readonly floor: FloorFinish;
  readonly walls: WallFinish;
}

const shrink = (r: Rect, by: number): Rect => ({
  minX: r.minX + by,
  maxX: r.maxX - by,
  minZ: r.minZ + by,
  maxZ: r.maxZ - by,
});
const cutOut = (pieces: readonly Rect[], by: Rect): Rect[] =>
  pieces.flatMap((p) => subtractRect(p, by));
const inside = (pieces: readonly Rect[], r: Rect): Rect[] =>
  pieces.flatMap((p) => intersectRect(p, r) ?? []);

/** A box that stands `from` … `to` m out from a wall. */
function boxOn(w: WallFace, p: WallPiece, from: number, to: number): Aabb {
  const [a, b] = [before(w, p.u0, p.y0, from), before(w, p.u1, p.y1, to)];
  return {
    minX: Math.min(a[0], b[0]),
    maxX: Math.max(a[0], b[0]),
    minY: p.y0,
    maxY: p.y1,
    minZ: Math.min(a[2], b[2]),
    maxZ: Math.max(a[2], b[2]),
  };
}

/**
 * Dresses one bank's shell and rooms: stone, wood and carpet on the floors, walls with their
 * skirting, panels and cornices, coffered ceilings, windows onto the street, stone outside and a
 * roof. Built from the same compiled boxes the simulation collides with, so every surface sits on a
 * collider; nothing here changes play.
 */
export class BankShellBuilder {
  /** One batch per surface and storey; the outdoor surfaces (cladding, roof) have no storey. */
  private readonly batches = new Map<
    string,
    { surface: BankSurface; storey: number | undefined; batch: SurfaceBatch }
  >();
  private readonly glass = new Map<number, SurfaceBatch>();
  private readonly h: number;
  private readonly hw: number;
  private readonly hd: number;
  private readonly spots: readonly WallSpot[];

  constructor(
    private readonly layout: BankLayout,
    private readonly site: PlacedBank,
  ) {
    this.h = layout.storeyHeight;
    this.hw = layout.width / 2;
    this.hd = layout.depth / 2;
    this.spots = wallSpots(layout, site);
  }

  build(materials: BankMaterials): Group {
    const parts = compileBankParts(this.layout, this.site);
    for (const b of parts.shell) this.wall(b, true);
    for (const b of parts.walls) this.wall(b, false);
    for (const b of parts.roof) this.roof(b);
    for (const b of parts.slabs) this.slabEdges(b);
    for (const b of parts.steps) this.box(b, (f) => (f.n[1] < 0 ? undefined : 'stairs'));
    for (const b of parts.blocks) this.block(b);
    this.floors(parts.slabs);
    this.ceilings(parts.slabs);
    this.doorSurrounds();
    for (const at of ceilingLightSpots(this.layout, this.site)) this.lamp(at);
    for (const at of beaconSpots(this.layout, this.site)) this.beacon(at);
    for (const spot of this.spots) {
      if (spot.kind === 'window') this.window(spot);
      if (spot.kind === 'pilaster') this.pilaster(spot);
    }

    const group = new Group();
    group.name = `bank-shell-${this.layout.id}`;
    // The outside is always drawn; each storey's inside is its own group, tagged for BankLod.
    const storeys = new Map<number, Group>();
    const groupOf = (storey: number): Group => {
      let own = storeys.get(storey);
      if (!own) {
        own = new Group();
        own.name = `storey-${storey}`;
        own.userData = { bankTier: this.site.tier, storey, shell: true };
        storeys.set(storey, own);
        group.add(own);
      }
      return own;
    };
    for (const { surface, storey, batch } of this.batches.values()) {
      if (batch.position.length === 0) continue;
      const mesh = new Mesh(batch.geometry(), materials[surface]);
      mesh.name = `bank-${surface}`;
      // The outside alone casts a shadow. All of it takes them: that is what keeps the sun out of
      // the rooms (see SunShadows).
      mesh.castShadow = OUTDOOR.has(surface);
      mesh.receiveShadow = true;
      (storey === undefined ? group : groupOf(storey)).add(mesh);
    }
    for (const [storey, batch] of this.glass) {
      const panes = new Mesh(batch.geometry(), materials.glass);
      panes.name = 'bank-window-panes';
      panes.renderOrder = 4;
      groupOf(storey).add(panes);
    }
    return group;
  }

  /** Triangles per surface, for tests and the perf overlay. */
  surfaces(): ReadonlyMap<BankSurface, number> {
    const out = new Map<BankSurface, number>();
    for (const { surface, batch } of this.batches.values())
      out.set(surface, (out.get(surface) ?? 0) + batch.position.length / 9);
    return out;
  }

  /** The batch for a surface at a height: indoor surfaces are kept apart by storey. */
  private batch(surface: BankSurface, y: number): SurfaceBatch {
    const storey = OUTDOOR.has(surface) ? undefined : this.storeyAt(y);
    const key = `${surface}|${storey ?? 'out'}`;
    let entry = this.batches.get(key);
    if (!entry) this.batches.set(key, (entry = { surface, storey, batch: new SurfaceBatch() }));
    return entry.batch;
  }

  private add(surface: BankSurface, f: Face): void {
    this.batch(surface, f.centre[1]).quad(f.corners, f.n);
  }

  private storeyAt(y: number): number {
    return Math.max(0, Math.min(this.layout.storeys - 1, Math.floor((y + 1e-3) / this.h)));
  }

  /** The rooms of a storey, the storey itself first. Later ones win: a small room in a big one. */
  private rooms(storey: number): Finished[] {
    const [w, d] = [this.hw - WALL_IN, this.hd - WALL_IN];
    const whole: Rect = { minX: -w, maxX: w, minZ: -d, maxZ: d };
    const own = (this.layout.rooms ?? []).filter((r) => r.storey === storey);
    const plain = { floor: storey === 0 ? ('marble' as const) : ('carpet' as const) };
    return [
      { rect: whole, walls: 'plaster', ...plain },
      ...own.flatMap((r) => {
        const rect = intersectRect(whole, {
          minX: r.x - r.width / 2,
          maxX: r.x + r.width / 2,
          minZ: r.z - r.depth / 2,
          maxZ: r.z + r.depth / 2,
        });
        return rect
          ? [{ rect, floor: r.floor ?? plain.floor, walls: r.walls ?? ('plaster' as const) }]
          : [];
      }),
    ];
  }

  /** How the walls are finished round a place on a storey (world coordinates). */
  private finishAt(storey: number, x: number, z: number): WallFinish {
    const [lx, lz] = [x - this.site.x, z - this.site.z];
    return (
      this.rooms(storey).findLast(
        ({ rect: r }) => lx >= r.minX && lx <= r.maxX && lz >= r.minZ && lz <= r.maxZ,
      )?.walls ?? 'plaster'
    );
  }

  private outside(x: number, z: number): boolean {
    return Math.abs(x - this.site.x) > this.hw || Math.abs(z - this.site.z) > this.hd;
  }

  /** A wall: each side takes the finish of the room it faces; the outside is stone. */
  private wall(b: Aabb, exterior: boolean): void {
    const storey = this.storeyAt(b.minY);
    const floor = storey * this.h;
    const ceiling = floor + ceilingHeight(this.layout, storey);
    for (const f of facesOf(b)) {
      if (f.n[1] !== 0) {
        // Only the undersides of lintels and tops of sills show.
        const lintel = f.n[1] < 0 && b.minY > floor + 0.01;
        const sill = f.n[1] > 0 && b.maxY < floor + this.h - 0.01;
        if (lintel || sill) this.add('trim', f);
        continue;
      }
      // A long wall can face several rooms: cut it where rooms begin and end.
      for (const piece of this.splitByRooms(f, storey)) {
        const x = piece.centre[0] + piece.n[0] * 0.3;
        const z = piece.centre[2] + piece.n[2] * 0.3;
        if (exterior && this.outside(x, z)) {
          this.add(this.layout.cladding ?? 'stone', piece);
          continue;
        }
        const { face, p } = this.onWall(piece);
        // The thickness of a wall, seen in a doorway, is lined with wood.
        if (p.u1 - p.u0 <= THICKEST) {
          this.add('trim', piece);
          continue;
        }
        const finish = this.finishAt(storey, x, z);
        const batch = (s: BankSurface) => this.batch(s, floor);
        const whole = { minX: p.u0, maxX: p.u1, minZ: p.y0, maxZ: p.y1 };
        const holes = exterior ? this.windowsIn(face, storey) : [];
        for (const r of holes.reduce<Rect[]>((left, hole) => cutOut(left, hole), [whole]))
          layWall(batch, face, { u0: r.minX, u1: r.maxX, y0: r.minZ, y1: r.maxZ }, finish, floor);
        fitWall(batch, face, p, finish, floor, ceiling);
      }
    }
  }

  private onWall(f: Face): { face: WallFace; p: WallPiece } {
    const alongX = f.n[0] === 0;
    const us = f.corners.map((c) => (alongX ? c[0] : c[2]));
    const ys = f.corners.map((c) => c[1]);
    return {
      face: { alongX, fixed: alongX ? f.centre[2] : f.centre[0], side: f.n[0] + f.n[2] },
      p: { u0: Math.min(...us), u1: Math.max(...us), y0: Math.min(...ys), y1: Math.max(...ys) },
    };
  }

  /** The holes of the windows in a wall, as rectangles along (x) and up (z) it. */
  private windowsIn(w: WallFace, storey: number): Rect[] {
    return this.spots
      .filter(
        (s) =>
          s.kind === 'window' &&
          s.storey === storey &&
          s.wall.alongX === w.alongX &&
          Math.abs(s.wall.fixed - w.fixed) < 0.01,
      )
      .map((s) => {
        const { u0, u1, y0, y1 } = this.opening(s);
        return { minX: u0, maxX: u1, minZ: y0, maxZ: y1 };
      });
  }

  private opening({ along, storey }: WallSpot): WallPiece {
    const y0 = storey * this.h + WINDOW.sill;
    return {
      u0: along - WINDOW.width / 2,
      u1: along + WINDOW.width / 2,
      y0,
      y1: y0 + WINDOW.height,
    };
  }

  /** A window you look out of: its lining, moulding, sill, bars and glass. */
  private window(spot: WallSpot): void {
    const { wall } = spot;
    const w: WallFace = { alongX: wall.alongX, fixed: wall.fixed, side: wall.n[0] + wall.n[1] };
    const o = this.opening(spot);
    const floor = spot.storey * this.h;
    const frames = this.batch('moulding', floor);
    const through = -(THICKEST - 0.02);
    const lining: [WallPiece, Vec3][] = [
      [{ ...o, u1: o.u0 }, w.alongX ? [1, 0, 0] : [0, 0, 1]],
      [{ ...o, u0: o.u1 }, w.alongX ? [-1, 0, 0] : [0, 0, -1]],
    ];
    for (const [{ u0: u, y0, y1 }, n] of lining)
      frames.quad(
        [
          before(w, u, y0, 0),
          before(w, u, y1, 0),
          before(w, u, y1, through),
          before(w, u, y0, through),
        ],
        n,
      );
    for (const [y, up] of [
      [o.y0, 1],
      [o.y1, -1],
    ] as const)
      frames.quad(
        [
          before(w, o.u0, y, 0),
          before(w, o.u1, y, 0),
          before(w, o.u1, y, through),
          before(w, o.u0, y, through),
        ],
        [0, up, 0],
      );
    const round = { u0: o.u0 - 0.1, u1: o.u1 + 0.1, y0: o.y0 - 0.1, y1: o.y1 + 0.1 };
    frame(frames, w, round, DOOR_MOULDING);
    strip(frames, w, { u0: o.u0 - 0.14, u1: o.u1 + 0.14 }, o.y0 - 0.035, SILL);
    // The sash: a rim, one bar up and one across, and the glass behind them.
    const bar = (p: WallPiece, thick: number) => {
      for (const f of facesOf(boxOn(w, p, -WINDOW.deep - thick / 2, -WINDOW.deep + thick / 2)))
        frames.quad(f.corners, f.n);
    };
    const [middle, height] = [(o.u0 + o.u1) / 2, o.y1 - o.y0];
    bar({ ...o, u1: o.u0 + 0.05 }, 0.05);
    bar({ ...o, u0: o.u1 - 0.05 }, 0.05);
    bar({ ...o, y1: o.y0 + 0.06 }, 0.05);
    bar({ ...o, y0: o.y1 - 0.05 }, 0.05);
    bar({ ...o, u0: middle - 0.016, u1: middle + 0.016 }, 0.03);
    bar({ ...o, y0: o.y0 + height * 0.55 - 0.02, y1: o.y0 + height * 0.55 + 0.02 }, 0.04);
    let panes = this.glass.get(spot.storey);
    if (!panes) this.glass.set(spot.storey, (panes = new SurfaceBatch()));
    const at = (u: number, y: number) => before(w, u, y, -WINDOW.deep);
    panes.quad(
      [at(o.u0, o.y0), at(o.u1, o.y0), at(o.u1, o.y1), at(o.u0, o.y1)],
      w.alongX ? [0, 0, w.side] : [w.side, 0, 0],
    );
  }

  /** A flat pillar on a marble wall, with a foot and a head. */
  private pilaster({ wall, along, storey }: WallSpot): void {
    const w: WallFace = { alongX: wall.alongX, fixed: wall.fixed, side: wall.n[0] + wall.n[1] };
    const floor = storey * this.h;
    const top = floor + ceilingHeight(this.layout, storey) - 0.18;
    for (const [surface, half, y0, y1, out] of [
      ['darkMarble', 0.27, floor, floor + 0.34, 0.085],
      ['marbleWall', 0.21, floor + 0.34, top - 0.14, 0.055],
      ['brass', 0.23, top - 0.16, top - 0.13, 0.07],
      ['moulding', 0.26, top - 0.13, top, 0.09],
    ] as const)
      this.box(boxOn(w, { u0: along - half, u1: along + half, y0, y1 }, 0, out), () => surface);
  }

  /** A vertical face cut at every room edge that crosses it, so each piece faces one room. */
  private splitByRooms(f: Face, storey: number): Face[] {
    const { face, p } = this.onWall(f);
    const offset = face.alongX ? this.site.x : this.site.z;
    const cuts = this.rooms(storey)
      .flatMap(({ rect: r }) => (face.alongX ? [r.minX, r.maxX] : [r.minZ, r.maxZ]))
      .map((c) => c + offset)
      .filter((c) => c > p.u0 + 1e-6 && c < p.u1 - 1e-6)
      .sort((a, b) => a - b);
    const edges = [p.u0, ...new Set(cuts), p.u1];
    return edges.slice(1).map((u1, i) => {
      const u0 = edges[i] as number;
      return {
        n: f.n,
        corners: [
          before(face, u0, p.y0, 0),
          before(face, u1, p.y0, 0),
          before(face, u1, p.y1, 0),
          before(face, u0, p.y1, 0),
        ],
        centre: before(face, (u0 + u1) / 2, (p.y0 + p.y1) / 2, 0),
      };
    });
  }

  private roof(b: Aabb): void {
    for (const f of facesOf(b))
      if (f.n[1] >= 0) this.add(f.n[1] > 0 ? 'roof' : (this.layout.cladding ?? 'stone'), f);
  }

  /** The edges of a floor show only round the stair holes. */
  private slabEdges(b: Aabb): void {
    for (const f of facesOf(b)) {
      if (f.n[1] !== 0) continue;
      const x = f.centre[0] + f.n[0] * 0.3;
      const z = f.centre[2] + f.n[2] * 0.3;
      if (!this.outside(x, z) && !this.nearShell(x, z)) this.add('moulding', f);
    }
  }

  private nearShell(x: number, z: number): boolean {
    return Math.abs(x - this.site.x) > this.hw - 0.5 || Math.abs(z - this.site.z) > this.hd - 0.5;
  }

  /** A counter: panelled wood on a dark foot under a slab of stone. What is tall is clad in marble. */
  private block(b: Aabb): void {
    if (b.maxY - b.minY >= 2) {
      this.box(b, (f) => (f.n[1] < 0 ? undefined : 'marbleWall'));
      return;
    }
    const over = 0.035;
    this.box(
      {
        minX: b.minX - over,
        maxX: b.maxX + over,
        minZ: b.minZ - over,
        maxZ: b.maxZ + over,
        minY: b.maxY - 0.05,
        maxY: b.maxY,
      },
      () => 'darkMarble',
    );
    const wood = this.batch('counter', b.minY);
    for (const f of facesOf(b)) {
      if (f.n[1] !== 0) continue;
      const { face, p } = this.onWall(f);
      wood.quad(f.corners, f.n);
      const fields = Math.max(1, Math.round((p.u1 - p.u0) / 0.75));
      const pitch = (p.u1 - p.u0) / fields;
      for (let i = 0; i < fields; i++)
        frame(
          wood,
          face,
          {
            u0: p.u0 + i * pitch + 0.05,
            u1: p.u0 + (i + 1) * pitch - 0.05,
            y0: p.y0 + 0.2,
            y1: p.y1 - 0.13,
          },
          COUNTER_PANEL,
        );
      strip(this.batch('darkMarble', b.minY), face, p, p.y0, COUNTER_FOOT);
      strip(this.batch('brass', b.minY), face, p, p.y0 + 0.12, COUNTER_LINE);
    }
  }

  private box(b: Aabb, pick: (f: Face) => BankSurface | undefined): void {
    for (const f of facesOf(b)) {
      const s = pick(f);
      if (s) this.add(s, f);
    }
  }

  private local(r: Rect): Rect {
    const { x, z } = this.site;
    return { minX: r.minX - x, maxX: r.maxX - x, minZ: r.minZ - z, maxZ: r.maxZ - z };
  }

  /** The slabs that carry a storey's floor, or the whole ground. */
  private ground(storey: number, slabs: readonly Aabb[]): Rect[] {
    if (storey === 0) return [{ minX: -this.hw, maxX: this.hw, minZ: -this.hd, maxZ: this.hd }];
    return slabs.filter((b) => Math.abs(b.maxY - storey * this.h) < 1e-6).map((b) => this.local(b));
  }

  /** Every storey's floor, split by room so each room gets its finish and nothing overlaps. */
  private floors(slabs: readonly Aabb[]): void {
    for (let s = 0; s < this.layout.storeys; s++) {
      const y = s === 0 ? GROUND_LIFT : s * this.h;
      let rest = this.ground(s, slabs);
      for (const [i, room] of [...this.rooms(s).entries()].reverse()) {
        // The storey itself goes on under the walls, the rooms in it stop at them.
        const own = i === 0 ? rest : inside(rest, room.rect);
        rest = i === 0 ? [] : cutOut(rest, room.rect);
        this.floor(own, room, y);
      }
    }
  }

  private floor(pieces: readonly Rect[], room: Finished, y: number): void {
    const lay = (list: readonly Rect[], surface: BankSurface) => {
      for (const r of list) this.level(r, y, 1, surface);
    };
    if (room.floor !== 'marble') {
      lay(pieces, FLOOR_SURFACE[room.floor]);
      return;
    }
    const from = shrink(room.rect, BAND.from);
    const to = shrink(from, BAND.wide);
    const field = shrink(to, BAND.brass);
    const stone = STONE_FLOORS[this.site.tier - 1] ?? 'marble';
    lay(cutOut(pieces, from), stone);
    lay(cutOut(inside(pieces, from), to), 'darkMarble');
    lay(cutOut(inside(pieces, to), field), 'brass');
    lay(inside(pieces, field), stone);
  }

  /** Ceilings: plaster with coffers over stone and wood, tiles over carpet, plates over the vault. */
  private ceilings(slabs: readonly Aabb[]): void {
    for (let s = 0; s < this.layout.storeys; s++) {
      const y = s * this.h + ceilingHeight(this.layout, s);
      let rest = this.ground(s + 1 === this.layout.storeys ? 0 : s + 1, slabs);
      for (const [i, room] of [...this.rooms(s).entries()].reverse()) {
        const own = i === 0 ? rest : inside(rest, room.rect);
        rest = i === 0 ? [] : cutOut(rest, room.rect);
        const plain = room.floor === 'marble' || room.floor === 'wood';
        const surface = room.walls === 'steel' ? 'steelWall' : plain ? 'ceiling' : 'acoustic';
        for (const r of own) this.level(r, y, -1, surface);
        if (plain && room.walls !== 'steel') this.coffers(own, y);
      }
    }
  }

  /** A flat square lamp on the ceiling, in a frame. */
  private lamp({ x, y, z }: { x: number; y: number; z: number }): void {
    const { half } = CEILING_LAMPS;
    const slab = (out: number, minY: number): Aabb => ({
      minX: x - out,
      maxX: x + out,
      minZ: z - out,
      maxZ: z + out,
      minY,
      maxY: y,
    });
    this.box(slab(half + 0.04, y - 0.035), (f) => (f.n[1] > 0 ? undefined : 'moulding'));
    for (const f of facesOf(slab(half, y - 0.037))) if (f.n[1] < 0) this.add('lamp', f);
  }

  /** A warning light under a beam: a plate, a dome of red glass and a cage of two hoops. */
  private beacon({ x, y, z }: { x: number; y: number; z: number }): void {
    const top = y - COFFER.deep;
    const ring = (r: number, h: number, i: number): Vec3 => {
      const a = (i / 16) * Math.PI * 2;
      return [x + Math.cos(a) * r, h, z + Math.sin(a) * r];
    };
    const round = (into: SurfaceBatch, outline: readonly (readonly [number, number])[]) => {
      for (let k = 0; k + 1 < outline.length; k++) {
        const [[r0, h0], [r1, h1]] = [outline[k], outline[k + 1]] as [
          [number, number],
          [number, number],
        ];
        for (let i = 0; i < 16; i++) {
          const a = ((i + 0.5) / 16) * Math.PI * 2;
          const [out, up] = [h0 - h1, r1 - r0];
          const size = Math.hypot(out, up);
          into.quad(
            [ring(r0, h0, i), ring(r0, h0, i + 1), ring(r1, h1, i + 1), ring(r1, h1, i)],
            [(Math.cos(a) * out) / size, up / size, (Math.sin(a) * out) / size],
          );
        }
      }
    };
    round(this.batch('darkSteel', y - 0.1), [
      [0.03, y],
      [0.03, top],
      [0.1, top],
      [0.1, top - 0.03],
      [0.075, top - 0.035],
    ]);
    round(this.batch('beacon', y - 0.1), [
      [0.072, top - 0.03],
      [0.07, top - 0.1],
      [0.05, top - 0.135],
      [0.001, top - 0.148],
    ]);
  }

  /** Beams across a ceiling, halfway between the lamps, with a step on either side. */
  private coffers(pieces: readonly Rect[], y: number): void {
    const { pitch, wide, deep, step, half } = COFFER;
    const [w, d] = [this.hw - WALL_IN, this.hd - WALL_IN];
    const indoors: Rect = { minX: -w, maxX: w, minZ: -d, maxZ: d };
    for (const [out, down] of [
      [wide / 2 + step, half],
      [wide / 2, deep],
    ] as const) {
      const beams: Rect[] = [];
      for (let x = -this.hw + pitch; x < this.hw - 1; x += pitch)
        beams.push({ minX: x - out, maxX: x + out, minZ: -this.hd, maxZ: this.hd });
      for (let z = -this.hd + pitch; z < this.hd - 1; z += pitch)
        beams.push({ minX: -this.hw, maxX: this.hw, minZ: z - out, maxZ: z + out });
      for (const r of beams.flatMap((b) => inside(inside(pieces, indoors), b)))
        this.box(
          {
            minX: r.minX + this.site.x,
            maxX: r.maxX + this.site.x,
            minZ: r.minZ + this.site.z,
            maxZ: r.maxZ + this.site.z,
            minY: y - down,
            maxY: y,
          },
          (f) => (f.n[1] > 0 ? undefined : 'moulding'),
        );
    }
  }

  private level(r: Rect, y: number, up: 1 | -1, surface: BankSurface): void {
    const [x0, x1] = [r.minX + this.site.x, r.maxX + this.site.x];
    const [z0, z1] = [r.minZ + this.site.z, r.maxZ + this.site.z];
    if (x1 - x0 < 1e-4 || z1 - z0 < 1e-4) return;
    this.batch(surface, y).quad(
      [
        [x0, y, z0],
        [x1, y, z0],
        [x1, y, z1],
        [x0, y, z1],
      ],
      [0, up, 0],
    );
  }

  /** A moulding round every interior door and the street door, on both faces of the wall. */
  private doorSurrounds(): void {
    this.layout.floors.forEach((plan, storey) => {
      for (const w of plan.walls)
        for (const o of w.openings ?? []) {
          if ((o.sill ?? 0) > 0) continue; // a window or pass-through, not a door
          if (this.isVaultDoorway(w, o, storey)) continue; // the vault door has its own frame
          this.surround(w.from, w.to, w.thickness ?? 0.2, o.at, o.width, o.height, storey);
        }
    });
    const e = this.layout.entrance;
    this.surround(
      { x: -this.hw, z: this.hd },
      { x: this.hw, z: this.hd },
      0.4,
      this.hw + e.x - e.width / 2,
      e.width,
      e.height,
      0,
    );
  }

  /** Whether a wall opening is where a vault door stands. */
  private isVaultDoorway(
    w: { from: { x: number; z: number }; to: { x: number; z: number } },
    o: { at: number; width: number },
    storey: number,
  ): boolean {
    const alongX = w.from.z === w.to.z;
    const dir = (alongX ? Math.sign(w.to.x - w.from.x) : Math.sign(w.to.z - w.from.z)) || 1;
    const mid = (alongX ? w.from.x : w.from.z) + dir * (o.at + o.width / 2);
    return (this.layout.vaults ?? []).some(
      (v) =>
        v.storey === storey &&
        Math.abs((alongX ? v.door.x : v.door.z) - mid) < 0.5 &&
        Math.abs((alongX ? v.door.z : v.door.x) - (alongX ? w.from.z : w.from.x)) < 0.5,
    );
  }

  private surround(
    from: { x: number; z: number },
    to: { x: number; z: number },
    thickness: number,
    at: number,
    width: number,
    height: number,
    storey: number,
  ): void {
    const alongX = from.z === to.z;
    const dir = (alongX ? Math.sign(to.x - from.x) : Math.sign(to.z - from.z)) || 1;
    const start = (alongX ? from.x + this.site.x : from.z + this.site.z) + dir * at;
    const middle = alongX ? from.z + this.site.z : from.x + this.site.x;
    const floor = storey * this.h;
    // Its foot is under the floor: a door has a moulding on three sides.
    const round: WallPiece = {
      u0: Math.min(start, start + dir * width) - ARCHITRAVE,
      u1: Math.max(start, start + dir * width) + ARCHITRAVE,
      y0: floor - ARCHITRAVE - 0.02,
      y1: Math.min(floor + height + ARCHITRAVE, floor + ceilingHeight(this.layout, storey) - 0.01),
    };
    for (const side of [-1, 1]) {
      const face: WallFace = { alongX, fixed: middle + side * (thickness / 2), side };
      const [x, , z] = before(face, start + (dir * width) / 2, 0, 0.3);
      if (this.outside(x, z)) continue; // the front has a frame of stone
      const walls = this.finishAt(storey, x, z);
      const surface = walls === 'marble' ? 'darkMarble' : walls === 'panel' ? 'trim' : 'moulding';
      frame(this.batch(surface, floor), face, round, DOOR_MOULDING);
    }
  }
}

/** Dresses every bank on the map (those with a layout). */
export function buildBankShells(
  map: GameMap,
  materials: BankMaterials,
  layouts: ReadonlyMap<number, BankLayout> = BANK_LAYOUTS,
): Group {
  const root = new Group();
  root.name = 'bank-shells';
  for (const site of map.banks ?? []) {
    const layout = layouts.get(site.tier);
    if (layout) root.add(new BankShellBuilder(layout, site).build(materials));
  }
  return root;
}

export { subtractRect };

/** Whether a map box belongs to a dressed bank (the plain map renderer leaves those out). */
export function insideDressedBank(
  map: GameMap,
  layouts: ReadonlyMap<number, BankLayout> = BANK_LAYOUTS,
): (b: MapBox) => boolean {
  const rects = (map.banks ?? []).flatMap((s) => {
    const l = layouts.get(s.tier);
    // Exterior walls and the roof overhang the footprint by half their thickness.
    const m = 0.25;
    return l
      ? [
          {
            minX: s.x - l.width / 2 - m,
            maxX: s.x + l.width / 2 + m,
            minZ: s.z - l.depth / 2 - m,
            maxZ: s.z + l.depth / 2 + m,
          },
        ]
      : [];
  });
  return (b) =>
    b.kind !== 'furniture' &&
    rects.some((r) => b.minX >= r.minX && b.maxX <= r.maxX && b.minZ >= r.minZ && b.maxZ <= r.maxZ);
}
