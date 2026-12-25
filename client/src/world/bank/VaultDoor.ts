import {
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import type { MapBox } from '@heist/shared';
import { mergeByMaterial } from '../../render/mergeByMaterial';
import type { BankMaterials } from './bankMaterials';
import { block, inMetres, plateWithHole, turned } from './metalwork';
import { VAULT_TIMING } from './vaultAnimation';

export const BOLTS = 12;
/** Bolts reach this far into the frame when shut, and draw back this far when withdrawn. */
const BOLT_REACH = 0.1;
const BOLT_TRAVEL = 0.26;
const BOLT_LENGTH = 0.32;
/** The door is this thick, and its middle hangs this far in front of its hinge (m). */
const THICK = 0.4;
const HINGE = { out: 0.12, back: 0.3 } as const;
/** The hole in the wall goes from here to here along the way in (m; the console is at +z). */
const FRAME = { front: 0.27, back: -0.27 } as const;
/** The window onto the works, between the middle of the door and its rim (shares of its radius). */
const WORKS = { from: 0.44, to: 0.84, deep: 0.07 } as const;

/** One bolt: which way it points, and where it is now (in the leaf's frame). */
export interface VaultBolt {
  readonly dir: Vector3;
  readonly angle: number;
  readonly at: Vector3;
}

/** The round door's moving parts, in a frame where the door faces +z (toward the console). */
export interface VaultDoorRig {
  readonly root: Group;
  /** Turns about y at the hinge to swing the door (positive: into the vault). */
  readonly pivot: Group;
  /** Turns with the locks: the wheel in front, and the gear it drives at the back. */
  readonly wheel: Group;
  readonly bolts: readonly VaultBolt[];
  /** All the bolts, drawn as one instanced mesh, and the bars that carry them. */
  readonly boltMesh: InstancedMesh;
  readonly barMesh: InstancedMesh;
  readonly radius: number;
  /** Where sparks fly from: points round the rim, world coordinates. */
  readonly rim: readonly Vector3[];
}

const matrix = new Matrix4();
const half = new Matrix4();

function part(
  into: Group,
  geometry: BufferGeometry,
  material: Material,
  x = 0,
  y = 0,
  z = 0,
): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  into.add(mesh);
  return mesh;
}

/** A rod along z. */
const rod = (radius: number, length: number, sides = 24, foot = radius): BufferGeometry =>
  inMetres(new CylinderGeometry(radius, foot, length, sides).rotateX(Math.PI / 2));

/** The frame: a plate over the hole in the wall, a stepped ring bolted onto it, and the sleeve. */
function buildFrame(span: number, height: number, radius: number, materials: BankMaterials): Group {
  const { doorSteel, darkSteel, brass, steel } = materials;
  const group = new Group();
  const cy = height / 2;
  const border = 0.22;
  const [w, h] = [span + 2 * border, height + border];
  const hole = radius + 0.015;
  for (const [z, turn] of [
    [FRAME.front, 0],
    [FRAME.back, Math.PI],
  ] as const)
    part(group, plateWithHole(w, h, hole, cy - h / 2), steel, 0, h / 2, z).rotation.y = turn;
  // Its edges, where it stands off the wall.
  const deep = FRAME.front - FRAME.back;
  for (const x of [-w / 2, w / 2]) part(group, block(0.012, h, deep), steel, x, h / 2, 0);
  part(group, block(w, 0.012, deep), steel, 0, h, 0);
  // The sleeve is stepped, as the door is: each step stops a drill.
  part(
    group,
    turned([
      [hole + 0.05, FRAME.front],
      [hole + 0.05, 0.12],
      [hole + 0.025, 0.12],
      [hole + 0.025, 0],
      [hole, 0],
      [hole, FRAME.back],
    ]),
    doorSteel,
    0,
    cy,
  );
  // The ring on its face, from the hole outwards.
  const f = FRAME.front;
  part(
    group,
    turned([
      [hole + 0.23, f],
      [hole + 0.23, f + 0.03],
      [hole + 0.215, f + 0.045],
      [hole + 0.1, f + 0.045],
      [hole + 0.09, f + 0.06],
      [hole + 0.06, f + 0.06],
      [hole + 0.05, f + 0.05],
      [hole + 0.05, f],
    ]),
    darkSteel,
    0,
    cy,
  );
  part(
    group,
    turned([
      [hole + 0.1, f + 0.045],
      [hole + 0.1, f + 0.052],
      [hole + 0.09, f + 0.066],
      [hole + 0.07, f + 0.066],
    ]),
    brass,
    0,
    cy,
  );
  // Hexagonal heads round the ring, rivets round the plate.
  const heads: Matrix4[] = [];
  for (let i = 0; i < 24; i++) {
    const a = ((i + 0.5) / 24) * Math.PI * 2;
    const [x, y] = [Math.cos(a) * (hole + 0.165), cy + Math.sin(a) * (hole + 0.165)];
    heads.push(new Matrix4().makeRotationZ(a).setPosition(x, y, f + 0.058));
  }
  group.add(instanced(rod(0.026, 0.03, 6), doorSteel, heads));
  const rivets: Matrix4[] = [];
  const edge = 0.06;
  for (let x = -w / 2 + edge; x <= w / 2; x += (w - 2 * edge) / 12)
    rivets.push(new Matrix4().makeTranslation(x, h - edge, f));
  for (const side of [-1, 1])
    for (let y = 0.1; y < h - 0.12; y += 0.2)
      rivets.push(new Matrix4().makeTranslation(side * (w / 2 - edge), y, f));
  group.add(instanced(new SphereGeometry(0.016, 10, 6), doorSteel, rivets));
  // A plate to walk over, so that nobody trips on the ring.
  part(group, block(1.3, 0.02, deep + 0.24), darkSteel, 0, 0.055, 0);
  for (const s of [-1, 1]) {
    const ramp = part(group, block(1.3, 0.02, 0.2), darkSteel, 0, 0.03, s * (deep / 2 + 0.2));
    ramp.rotation.x = s * 0.27;
  }
  // The post the door hangs from.
  const post = inMetres(new CylinderGeometry(0.075, 0.075, 1.5, 24));
  part(group, post, darkSteel, -radius - HINGE.out, cy, -HINGE.back);
  return group;
}

function instanced(g: BufferGeometry, material: Material, at: readonly Matrix4[]): InstancedMesh {
  const mesh = new InstancedMesh(g, material, at.length);
  at.forEach((m, i) => mesh.setMatrixAt(i, m));
  return mesh;
}

/** What turns with the door but not on it: the plug, its rim, the glass over the works, two dials. */
function buildLeaf(radius: number, materials: BankMaterials): Group {
  const { doorSteel, darkSteel, brass, glass } = materials;
  const group = new Group();
  const [front, back] = [THICK / 2, -THICK / 2];
  const [inner, outer] = [radius * WORKS.from, radius * WORKS.to];
  // The plug, from the edge of the works in front, round the stepped rim, to the works behind.
  part(
    group,
    turned([
      [outer, back + WORKS.deep],
      [outer, back + 0.01],
      [outer + 0.01, back],
      [radius - 0.025, back],
      [radius, back + 0.025],
      [radius, -0.01],
      [radius + 0.018, 0.005],
      [radius + 0.018, 0.115],
      [radius + 0.045, 0.13],
      [radius + 0.045, front - 0.015],
      [radius + 0.03, front],
      [radius - 0.05, front],
      [radius - 0.06, front - 0.008],
      [radius - 0.068, front],
      [outer + 0.05, front],
      [outer + 0.04, front - 0.01],
      [outer, front - 0.01],
      [outer, front - WORKS.deep],
    ]),
    doorSteel,
  );
  for (const [z, way] of [
    [front - WORKS.deep, 1],
    [back + WORKS.deep, -1],
  ] as const) {
    // The floor of the works, dark, with a rail the bars run through.
    const ends = [
      [outer, z],
      [inner, z],
    ] as const;
    part(group, turned(way > 0 ? ends : [ends[1], ends[0]]), darkSteel);
    const rail = [
      [outer - 0.05, z],
      [outer - 0.05, z + way * 0.055],
      [outer - 0.08, z + way * 0.055],
      [outer - 0.08, z],
    ] as const;
    part(group, turned(way > 0 ? rail : [...rail].reverse()), brass);
    const face = way > 0 ? front : back;
    const pane = [
      [outer + 0.01, face - way * 0.008],
      [inner - 0.01, face - way * 0.008],
    ] as const;
    part(group, turned(way > 0 ? pane : [pane[1], pane[0]]), glass);
    // The middle: a boss in steps, with a line of brass.
    const boss = [
      [inner, z],
      [inner, face + way * 0.012],
      [inner - 0.015, face + way * 0.027],
      [inner * 0.72, face + way * 0.027],
      [inner * 0.7, face + way * 0.05],
      [inner * 0.3, face + way * 0.05],
      [inner * 0.28, face + way * 0.07],
      [0.0001, face + way * 0.07],
    ] as const;
    part(group, turned(way > 0 ? boss : [...boss].reverse()), doorSteel);
    const line = [
      [inner * 0.86, face + way * 0.026],
      [inner * 0.86, face + way * 0.034],
      [inner * 0.81, face + way * 0.034],
      [inner * 0.81, face + way * 0.026],
    ] as const;
    part(group, turned(way > 0 ? line : [...line].reverse()), brass);
  }
  // Two combination dials on the glass, between the upper bars.
  const dial = new Group();
  part(dial, rod(0.082, 0.02, 40), brass, 0, 0, 0);
  part(dial, rod(0.07, 0.03, 40), darkSteel, 0, 0, 0.01);
  part(dial, rod(0.026, 0.05, 24, 0.034), doorSteel, 0, 0, 0.04);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const long = i % 5 ? 0.009 : 0.018;
    const tick = part(dial, block(long, 0.0025, 0.002), brass);
    tick.position.set(Math.cos(a) * (0.066 - long / 2), Math.sin(a) * (0.066 - long / 2), 0.025);
    tick.rotation.z = a;
  }
  const middle = (inner + outer) / 2 - 0.02;
  for (const a of [Math.PI * (5 / 12), Math.PI * (7 / 12)]) {
    const copy = dial.clone();
    copy.position.set(Math.cos(a) * middle, Math.sin(a) * middle, front + 0.002);
    group.add(copy);
  }
  return group;
}

/** The arms that carry the door, from its back to the post. */
function buildArms(radius: number, materials: BankMaterials): Group {
  const { darkSteel, doorSteel } = materials;
  const group = new Group();
  for (const y of [-radius * 0.5, radius * 0.5]) {
    const reach = HINGE.out + radius * (1 - Math.sqrt(1 - 0.25)) + 0.16;
    part(group, block(reach, 0.2, 0.1), darkSteel, reach / 2, y, 0.06);
    part(group, inMetres(new CylinderGeometry(0.11, 0.11, 0.24, 28)), darkSteel, 0, y, 0);
    part(group, inMetres(new CylinderGeometry(0.085, 0.085, 0.29, 28)), doorSteel, 0, y, 0);
  }
  return group;
}

/** The wheel of a ship: a rim, five spokes and five grips. The same shaft turns a gear behind. */
function buildWheel(materials: BankMaterials): Group {
  const { brass, doorSteel, darkSteel } = materials;
  const group = new Group();
  const z = 0.16;
  const rim: [number, number][] = Array.from({ length: 13 }, (_, i) => {
    const a = (-i / 12) * Math.PI * 2;
    return [0.27 + Math.cos(a) * 0.022, z - Math.sin(a) * 0.022];
  });
  part(group, turned(rim, 64), doorSteel);
  part(group, rod(0.05, 0.16, 32, 0.07), doorSteel, 0, 0, 0.1);
  part(group, rod(0.062, 0.03, 32), brass, 0, 0, z + 0.03);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + Math.PI / 2;
    const arm = new Group();
    arm.rotation.z = a - Math.PI / 2;
    const spoke = inMetres(new CylinderGeometry(0.014, 0.02, 0.36, 14));
    part(arm, spoke, doorSteel, 0, 0.2, z);
    const grip = inMetres(new CylinderGeometry(0.024, 0.017, 0.12, 16));
    part(arm, grip, brass, 0, 0.4, z);
    part(arm, new SphereGeometry(0.025, 16, 10), brass, 0, 0.462, z);
    group.add(arm);
  }
  // Behind: the gear, on the other end of the shaft.
  const g = -THICK - 0.105;
  part(group, rod(0.2, 0.035, 48), brass, 0, 0, g);
  part(group, rod(0.07, 0.07, 24), darkSteel, 0, 0, g);
  for (let i = 0; i < 24; i++) {
    const tooth = part(group, block(0.03, 0.03, 0.035), brass);
    const a = (i / 24) * Math.PI * 2;
    tooth.position.set(Math.cos(a) * 0.21, Math.sin(a) * 0.21, g);
    tooth.rotation.z = a;
  }
  return group;
}

/**
 * Builds the round vault door for a door collider (63.3): a stepped plug of steel in a bolted ring,
 * hung on a post inside the vault. Behind glass on both sides twelve bars draw its bolts, driven by
 * the wheel in front and the gear behind.
 */
export function buildVaultDoor(
  door: MapBox,
  consoleAt: { readonly x: number; readonly z: number },
  materials: BankMaterials,
): VaultDoorRig {
  const cx = (door.minX + door.maxX) / 2;
  const cz = (door.minZ + door.maxZ) / 2;
  const sx = door.maxX - door.minX;
  const sz = door.maxZ - door.minZ;
  const height = door.maxY - door.minY;
  // The door is thin along its normal; the normal points to the console's side.
  const normalAlongX = sx < sz;
  const toward = normalAlongX ? Math.sign(consoleAt.x - cx) || 1 : Math.sign(consoleAt.z - cz) || 1;
  const nx = normalAlongX ? toward : 0;
  const nz = normalAlongX ? 0 : toward;
  const span = Math.max(sx, sz);
  const radius = Math.min(span, height) / 2 - 0.04;
  const cy = height / 2;

  const root = new Group();
  root.name = 'vault-door';
  root.position.set(cx, door.minY, cz);
  root.rotation.y = Math.atan2(nx, nz);
  root.add(...mergeByMaterial(buildFrame(span, height, radius, materials), 'frame').children);

  const pivot = new Group();
  pivot.name = 'vault-leaf';
  pivot.position.set(-radius - HINGE.out, cy, -HINGE.back);
  root.add(pivot);
  // The middle of the door, seen from its hinge.
  const middle = new Vector3(radius + HINGE.out, 0, HINGE.back + 0.06);
  const leaf = new Group();
  const plug = buildLeaf(radius, materials);
  plug.position.copy(middle);
  leaf.add(plug, buildArms(radius, materials));
  pivot.add(...mergeByMaterial(leaf, 'leaf').children);

  const wheel = new Group();
  wheel.name = 'vault-wheel';
  wheel.position.copy(middle).setZ(middle.z + THICK / 2 + 0.06);
  wheel.add(...mergeByMaterial(buildWheel(materials), 'wheel').children);
  pivot.add(wheel);

  // Bolts and bars move with every lock: one instanced mesh each, posed by poseVaultDoor.
  const bolts: VaultBolt[] = Array.from({ length: BOLTS }, (_, i) => {
    const a = (i / BOLTS) * Math.PI * 2;
    return {
      dir: new Vector3(Math.cos(a), Math.sin(a), 0),
      angle: a - Math.PI / 2,
      at: new Vector3(),
    };
  });
  const pin = inMetres(new CylinderGeometry(0.044, 0.05, BOLT_LENGTH, 24));
  const boltMesh = new InstancedMesh(pin, materials.doorSteel, BOLTS);
  const barMesh = new InstancedMesh(block(0.05, 0.42, 0.03), materials.brass, BOLTS * 2);
  for (const m of [boltMesh, barMesh]) {
    m.frustumCulled = false; // the instances move; the base sphere would not follow
    m.position.copy(middle);
    pivot.add(m);
  }

  root.updateMatrixWorld(true);
  const rim = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    return new Vector3(Math.cos(a) * radius, cy + Math.sin(a) * radius, 0.3).applyMatrix4(
      root.matrixWorld,
    );
  });
  const rig: VaultDoorRig = { root, pivot, wheel, bolts, boltMesh, barMesh, radius, rim };
  poseVaultDoor(rig, { wheel: 0, bolts: Array<number>(BOLTS).fill(0), swing: 0 });
  return rig;
}

/** Puts the door's parts where a pose says. */
export function poseVaultDoor(
  rig: VaultDoorRig,
  pose: { wheel: number; bolts: readonly number[]; swing: number },
): void {
  rig.wheel.rotation.z = pose.wheel;
  rig.bolts.forEach((b, i) => {
    const back = BOLT_TRAVEL * (pose.bolts[i] ?? 0);
    const d = rig.radius + BOLT_REACH - BOLT_LENGTH / 2 - back;
    b.at.set(b.dir.x * d, b.dir.y * d, 0);
    matrix.makeRotationZ(b.angle).setPosition(b.at);
    rig.boltMesh.setMatrixAt(i, matrix);
    const bar = rig.radius * WORKS.to - 0.17 - back;
    for (const side of [0, 1]) {
      const z = (THICK / 2 - WORKS.deep + 0.025) * (side ? -1 : 1);
      half.makeRotationZ(b.angle).setPosition(b.dir.x * bar, b.dir.y * bar, z);
      rig.barMesh.setMatrixAt(i * 2 + side, half);
    }
  });
  rig.boltMesh.instanceMatrix.needsUpdate = true;
  rig.barMesh.instanceMatrix.needsUpdate = true;
  rig.pivot.rotation.y = pose.swing * VAULT_TIMING.swingAngle;
}
