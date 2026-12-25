import {
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FITTING_HEIGHT, SeededRng, wallRunRect, type Point2, type WallRun } from '@heist/shared';
import type { BankMaterials } from './bankMaterials';
import { block, inMetres } from './metalwork';

const UP = new Vector3(0, 1, 0);
const LYING = { x: 0, z: 0 };

/** A wall run as somebody before it sees it: x along it from its left end, y up, z out of the wall. */
interface Stand {
  readonly matrix: Matrix4;
  readonly length: number;
  readonly depth: number;
}

function standOf(run: WallRun, at: Point2, floorY: number): Stand {
  const r = wallRunRect(run, at);
  const own = wallRunRect(run, LYING);
  const n = { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] }[run.facing] as [
    number,
    number,
  ];
  const yaw = Math.atan2(n[0], n[1]);
  const alongX = n[0] === 0;
  const length = alongX ? r.maxX - r.minX : r.maxZ - r.minZ;
  const depth = alongX ? own.maxZ - own.minZ : own.maxX - own.minX;
  // The corner at the back, on the left of whoever looks at it.
  const left = new Vector3(-length / 2, 0, 0).applyAxisAngle(UP, yaw);
  const matrix = new Matrix4()
    .makeRotationY(yaw)
    .setPosition(at.x + run.x + left.x, floorY, at.z + run.z + left.z);
  return { matrix, length, depth };
}

/** One kind of thing that stands about many times: where each is, and what shade it has. */
class Many {
  private readonly at: Matrix4[] = [];
  private readonly shade: number[] = [];

  constructor(
    private readonly name: string,
    private readonly geometry: BufferGeometry,
    private readonly material: Material,
  ) {}

  add(m: Matrix4, shade = 1): void {
    this.at.push(m);
    this.shade.push(shade);
  }

  mesh(): InstancedMesh | undefined {
    if (!this.at.length) return undefined;
    const mesh = new InstancedMesh(this.geometry, this.material, this.at.length);
    mesh.name = this.name;
    const colour = new Color();
    this.at.forEach((m, i) => {
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, colour.setScalar(this.shade[i] ?? 1));
    });
    return mesh;
  }
}

/** Rows of little doors from the floor up (m): the big boxes stand below. */
const ROWS = [0.36, 0.36, 0.24, 0.24, 0.12, 0.12, 0.12, 0.12, 0.12, 0.12, 0.12] as const;
/** Widths go by the height of the row. */
const widthOf = (row: number) => (row > 0.3 ? 0.4 : 0.25);
const GAP = 0.008;

/** A door of a deposit box: a plate with a sloped edge. Its lower left corner is the origin. */
function boxDoor(w: number, h: number): BufferGeometry {
  const [thick, slope] = [0.014, 0.008];
  const outer = [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ] as const;
  const inner = outer.map(
    ([x, y]) => [x ? w - slope : slope, y ? h - slope : slope, thick] as const,
  );
  const position: number[] = [];
  const quad = (...corners: (readonly number[])[]) => {
    for (const k of [0, 1, 2, 0, 2, 3]) position.push(...(corners[k] as number[]));
  };
  quad(...inner);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    quad(
      [...(outer[i] as readonly number[]), 0.004],
      [...(outer[j] as readonly number[]), 0.004],
      inner[j] as readonly number[],
      inner[i] as readonly number[],
    );
  }
  return withNormals(position);
}

function withNormals(position: number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new Float32BufferAttribute(new Float32Array((position.length / 3) * 2), 2));
  g.setIndex(Array.from({ length: position.length / 3 }, (_, i) => i));
  g.computeVertexNormals();
  return inMetres(g);
}

/** Two keyholes and a number plate, round the origin. */
function boxLocks(): BufferGeometry {
  const lock = (x: number) =>
    inMetres(
      new CylinderGeometry(0.011, 0.013, 0.01, 14).rotateX(Math.PI / 2).translate(x, 0, 0.018),
    );
  const plate = block(0.05, 0.018, 0.004).translate(0, 0.028, 0.016);
  return mergeGeometries([lock(-0.022), lock(0.022), plate]) as BufferGeometry;
}

/** Walls of safe-deposit boxes: every door with its two locks. A few were never shut again. */
export function depositWalls(
  runs: readonly WallRun[],
  at: Point2,
  floorY: number,
  materials: BankMaterials,
): Group {
  const group = new Group();
  const cabinets = new Many('cabinets', block(1, FITTING_HEIGHT, 1), materials.darkSteel);
  const locks = new Many('box-locks', boxLocks(), materials.brass);
  const doors = new Map(
    [...new Set(ROWS)].map((h) => [
      h,
      new Many(`box-doors-${h}`, boxDoor(widthOf(h) - GAP, h - GAP), materials.doorSteel),
    ]),
  );
  runs.forEach((run, r) => {
    const { matrix, length, depth } = standOf(run, at, floorY);
    const rng = new SeededRng(`deposit:${run.x}:${run.z}:${r}`);
    const face = depth - 0.015;
    cabinets.add(
      matrix
        .clone()
        .multiply(new Matrix4().makeScale(length, 1, face))
        .multiply(new Matrix4().makeTranslation(0.5, FITTING_HEIGHT / 2, 0.5)),
      0.6,
    );
    let y = 0.09;
    for (const h of ROWS) {
      const own = widthOf(h);
      const count = Math.floor((length - 0.04) / own);
      const start = (length - count * own) / 2;
      for (let i = 0; i < count; i++) {
        const open = rng.next() < 0.015;
        const m = matrix
          .clone()
          .multiply(
            new Matrix4()
              .makeRotationY(open ? -1.1 - rng.next() * 0.9 : 0)
              .setPosition(start + i * own + GAP / 2, y + GAP / 2, face),
          );
        doors.get(h)?.add(m, 0.86 + rng.next() * 0.22);
        const middle = new Matrix4().makeTranslation(own * 0.72, (h - GAP) / 2 - 0.008, 0);
        locks.add(m.clone().multiply(middle), 0.85 + rng.next() * 0.2);
      }
      y += h;
    }
  });
  for (const m of [cabinets, locks, ...doors.values()]) {
    const mesh = m.mesh();
    if (mesh) group.add(mesh);
  }
  return group;
}

/** A strap of a hundred notes, and ten of them wrapped into a brick (m). */
const NOTE = { long: 0.156, wide: 0.066 } as const;
const STRAP = 0.012;

/**
 * A bundle of notes: the note on top and below, the edges of the paper round it, all from one
 * picture (`cash`): the note in its upper half, the edges in its lower half.
 */
function bundle(high: number): BufferGeometry {
  const g = block(NOTE.long, high, NOTE.wide).translate(0, high / 2, 0);
  const n = g.getAttribute('normal');
  const p = g.getAttribute('position');
  const uv = g.getAttribute('uv');
  for (let i = 0; i < p.count; i++) {
    const across = p.getX(i) / NOTE.long + 0.5;
    if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, across, 0.5 + (p.getZ(i) / NOTE.wide + 0.5) / 2);
    else {
      const u = Math.abs(n.getX(i)) > 0.5 ? (p.getZ(i) / NOTE.wide + 0.5) * 0.3 : across;
      uv.setXY(i, u, (p.getY(i) / 0.12) * 0.5);
    }
  }
  return g;
}

/** A bar of gold, narrower at the top. */
function goldBar(): BufferGeometry {
  const g = block(0.2, 0.045, 0.075).translate(0, 0.0225, 0);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++)
    if (p.getY(i) > 0.03) p.setXYZ(i, p.getX(i) * 0.9, p.getY(i), p.getZ(i) * 0.74);
  g.computeVertexNormals();
  return g;
}

const SHELVES = [0.12, 0.56, 1.06, 1.56] as const;
const BOARD = 0.03;

/** Shelves stacked with bundled notes, and gold on the lowest. */
export function cashShelves(
  runs: readonly WallRun[],
  at: Point2,
  floorY: number,
  materials: BankMaterials,
): Group {
  const group = new Group();
  const boards = new Many('shelf-boards', block(1, BOARD, 1), materials.darkSteel);
  const posts = new Many('shelf-posts', block(0.035, FITTING_HEIGHT, 0.035), materials.doorSteel);
  const bricks = new Many('cash-bricks', bundle(0.1), materials.cash);
  const straps = new Many('cash-straps', bundle(STRAP), materials.cash);
  const gold = new Many('gold', goldBar(), materials.gold);
  runs.forEach((run, r) => {
    const { matrix, length, depth } = standOf(run, at, floorY);
    const rng = new SeededRng(`cash:${run.x}:${run.z}:${r}`);
    const put = (into: Many, x: number, y: number, z: number, yaw: number, shade: number) =>
      into.add(
        matrix.clone().multiply(new Matrix4().makeRotationY(yaw).setPosition(x, y, z)),
        shade,
      );
    for (const x of [0.02, length - 0.02])
      for (const z of [0.02, depth - 0.02]) put(posts, x, FITTING_HEIGHT / 2, z, 0, 1);
    const board = new Vector3(length, 1, depth);
    for (const y of [...SHELVES, FITTING_HEIGHT - BOARD])
      boards.add(
        matrix
          .clone()
          .multiply(
            new Matrix4().compose(
              new Vector3(length / 2, y - BOARD / 2, depth / 2),
              new Quaternion(),
              board,
            ),
          ),
      );
    const [first, ...others] = SHELVES;
    for (let x = 0.15; x < length - 0.13; x += 0.215)
      for (let z = 0.07; z < depth - 0.03; z += 0.09) {
        const high = 2 + Math.floor(rng.next() * 3);
        for (let k = 0; k < high; k++)
          put(gold, x, first + k * 0.046, z, (rng.next() - 0.5) * 0.05, 0.92 + rng.next() * 0.16);
      }
    for (const y of others)
      for (let x = 0.12; x < length - 0.1; x += NOTE.long + 0.012)
        for (let z = 0.05; z < depth - 0.03; z += NOTE.wide + 0.008) {
          const high = Math.floor(rng.next() * 4.4);
          const [ox, oz] = [(rng.next() - 0.5) * 0.008, (rng.next() - 0.5) * 0.006];
          for (let k = 0; k < high; k++)
            put(bricks, x + ox, y + k * 0.1, z + oz, (rng.next() - 0.5) * 0.06, tone(rng));
          // Single straps lie on top, less tidy.
          const loose = Math.floor(rng.next() * 4);
          for (let k = 0; k < loose; k++)
            put(straps, x + ox, y + high * 0.1 + k * STRAP, z, (rng.next() - 0.5) * 0.3, tone(rng));
        }
  });
  for (const m of [boards, posts, bricks, straps, gold]) {
    const mesh = m.mesh();
    if (mesh) group.add(mesh);
  }
  return group;
}

const tone = (rng: SeededRng) => 0.82 + rng.next() * 0.26;
