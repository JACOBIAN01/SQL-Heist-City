import {
  Color,
  DynamicDrawUsage,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  BufferAttribute,
  type Scene,
} from 'three';
import type { Node } from 'three/webgpu';
import { Fn, If, attribute, float, ivec2, max, mix, textureLoad, vec3, vec4 } from 'three/tsl';
import { ownPicture } from '../../render/ownPicture';
import { ShapedStandardMaterial } from '../../render/shapedMaterials';
import type { BakedPedestrian, PedestrianShape } from './bakePedestrian';
import { SEAT, type Move } from './moves';

/** A place, and which way somebody there faces: 0 is +z. */
export interface Stand {
  x: number;
  y: number;
  z: number;
  heading: number;
}

/** One figure to draw this frame. */
export interface Figure {
  readonly at: Readonly<Stand>;
  /** Where they were a frame ago. */
  readonly before: Readonly<Stand>;
  readonly move: Move;
  /** Seconds into the move. */
  readonly time: number;
  /** The same a frame ago. */
  readonly timeBefore: number;
  /** What they were doing until a moment ago, and how much of it is left (0–1). */
  readonly was: Move;
  readonly wasTime: number;
  readonly left: number;
  readonly shirt: number;
  /** Picks what is their own: skin, trousers and hair, or how their clothes are washed. */
  readonly seed: number;
}

/** Per person: here, a frame ago, the pose they are in (two rows, how far between, lowest point), and the one they leave (…, how much of it), and the pose of a frame ago. */
const OWN = { aPlace: 0, aBefore: 4, aPose: 8, aWas: 12, aThen: 16 } as const;
const COLOURS_AT = 20;

/** Between which two poses of a move somebody is, and how far. */
export function posesAt(
  { moves }: Pick<BakedPedestrian, 'moves'>,
  move: Move,
  time: number,
  out: { from: number; to: number; share: number },
): void {
  const { start, count, seconds, loop } = moves[move];
  const along = Math.max(0, time / seconds) * (loop ? count : count - 1);
  const from = loop ? Math.floor(along) % count : Math.min(count - 1, Math.floor(along));
  out.from = start + from;
  out.to = start + (loop ? (from + 1) % count : Math.min(count - 1, from + 1));
  out.share = along - Math.floor(along);
}

/**
 * Every passer-by of one build at one level of detail, animated, in one draw call (43.1, 61.1). The
 * bones are read from the texture {@link BakedPedestrian} has; a person only says which poses they are in.
 * Pattern: Flyweight — Why: a hundred people share one body and one set of moves; what is their
 * own is a place, a moment and a few colours (see PedestrianPaint).
 */
export class PedestrianMesh {
  readonly mesh: Mesh<InstancedBufferGeometry, ShapedStandardMaterial>;
  private readonly own: InstancedInterleavedBuffer;
  private readonly colour = new Color();
  private readonly between = { from: 0, to: 0, share: 0 };
  private count = 0;

  constructor(
    scene: Scene,
    private readonly baked: BakedPedestrian,
    shape: PedestrianShape,
    /** Close enough to see folds and features, and each finger's width of a bend. */
    sharp: boolean,
    private readonly capacity: number,
  ) {
    const stride = COLOURS_AT + baked.paint.attributes.length * 3;
    this.own = new InstancedInterleavedBuffer(new Float32Array(capacity * stride), stride);
    this.own.setUsage(DynamicDrawUsage);
    const geometry = new InstancedBufferGeometry();
    for (const [name, a] of Object.entries(shape.attributes)) geometry.setAttribute(name, a);
    geometry.setIndex(new BufferAttribute(shape.index, 1));
    for (const [name, offset] of Object.entries(OWN))
      geometry.setAttribute(name, new InterleavedBufferAttribute(this.own, 4, offset));
    baked.paint.attributes.forEach((name, i) =>
      geometry.setAttribute(name, new InterleavedBufferAttribute(this.own, 3, COLOURS_AT + i * 3)),
    );
    this.mesh = new Mesh(geometry, materialFor(baked, sharp));
    this.mesh.name = 'pedestrians';
    Object.assign(this.mesh.userData, baked.paint.pictures, { poses: baked.poses });
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
    geometry.instanceCount = 0;
    scene.add(this.mesh);
  }

  /** How many are drawn. */
  get drawn(): number {
    return this.mesh.visible ? this.mesh.geometry.instanceCount : 0;
  }

  begin(): void {
    this.count = 0;
  }

  add(f: Figure): void {
    if (this.count >= this.capacity) return;
    const { array, stride } = this.own;
    const { between } = this;
    let o = this.count++ * stride;
    const put = (a: number, b: number, c: number, d: number) => {
      array[o++] = a;
      array[o++] = b;
      array[o++] = c;
      array[o++] = d;
    };
    put(f.at.x, f.at.y, f.at.z, f.at.heading);
    put(f.before.x, f.before.y, f.before.z, f.before.heading);
    posesAt(this.baked, f.move, f.time, between);
    put(between.from, between.to, between.share, f.move === 'sit' ? SEAT.floor : -10);
    posesAt(this.baked, f.was, f.wasTime, between);
    put(between.from, between.to, between.share, f.left);
    posesAt(this.baked, f.move, f.timeBefore, between);
    put(between.from, between.to, between.share, 0);
    for (const hex of this.baked.paint.colours(f)) {
      this.colour.setHex(hex);
      array[o++] = this.colour.r;
      array[o++] = this.colour.g;
      array[o++] = this.colour.b;
    }
  }

  end(): void {
    this.mesh.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count === 0) return;
    this.own.clearUpdateRanges();
    this.own.addUpdateRange(0, this.count * this.own.stride);
    this.own.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
  }
}

type Vec4 = Node<'vec4'>;

const materials = new Map<string, ShapedStandardMaterial>();

/** One material for every body that is painted the same way: what is a body's own hangs on its mesh. */
function materialFor(baked: BakedPedestrian, sharp: boolean): ShapedStandardMaterial {
  const key = `${baked.paint.kind}, ${sharp ? 'near' : 'far'}`;
  let m = materials.get(key);
  if (!m) materials.set(key, (m = material(baked, sharp)));
  return m;
}

function material(baked: BakedPedestrian, sharp: boolean): ShapedStandardMaterial {
  const m = new ShapedStandardMaterial({ name: 'pedestrian', roughness: 0.85 });
  const own = (name: keyof typeof OWN) => attribute<'vec4'>(name, 'vec4');
  const joints = attribute<'vec4'>('joints', 'vec4');
  const weights = attribute<'vec4'>('weights', 'vec4');
  const [pose, was] = [own('aPose'), own('aWas')];

  const poses = ownPicture('poses', baked.poses);
  /** One row of the matrix that carries this vertex along, in one pose. */
  const rowIn = (at: Node<'float'>, row: number): Vec4 => {
    const y = at.add(0.5).toInt();
    const read = (joint: Node<'float'>, weight: Node<'float'>) =>
      textureLoad(poses, ivec2(joint.add(0.5).toInt().mul(3).add(row), y)).mul(weight);
    // From afar the two heaviest bones are enough: a hundred people are mostly far away.
    if (!sharp) {
      const both = weights.x.add(weights.y);
      return read(joints.x, weights.x.div(both)).add(read(joints.y, weights.y.div(both))) as Vec4;
    }
    return read(joints.x, weights.x)
      .add(read(joints.y, weights.y))
      .add(read(joints.z, weights.z))
      .add(read(joints.w, weights.w)) as Vec4;
  };
  /** The same between two poses, and between what they do and what they did a moment ago. */
  const row = (r: number): Vec4 => {
    const now = mix(rowIn(pose.x, r), rowIn(pose.y, r), pose.z);
    const left = () => mix(rowIn(was.x, r), rowIn(was.y, r), was.z);
    if (!sharp) return now as Vec4;
    // Most of the time nobody changes what they do: then the old move is not read at all.
    return Fn(() => {
      const at = vec4(now).toVar();
      If(was.w.greaterThan(0), () => {
        at.assign(mix(at, left(), was.w));
      });
      return at;
    })() as unknown as Vec4;
  };
  const rows = [row(0), row(1), row(2)] as const;
  type Rows = readonly [Vec4, Vec4, Vec4];
  const carry = (v: Vec4, by: Rows = rows) => vec3(by[0].dot(v), by[1].dot(v), by[2].dot(v));
  const turned = (v: Node<'vec3'>, heading: Node<'float'>) => {
    const [s, c] = [heading.sin(), heading.cos()];
    return vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
  };

  const rest = vec4(attribute<'vec3'>('position', 'vec3'), 1);
  const loose = carry(rest);
  const posed = vec3(loose.x, max(loose.y, pose.w), loose.z);
  const placed = (at: Vec4) => turned(posed, at.w).add(at.xyz);
  m.shapePositionNode = placed(own('aPlace'));
  // From afar it is enough for the upscaler that they walk past; close by it has to know that a head
  // turns, or the head leaves a ghost.
  if (sharp) {
    const then = own('aThen');
    const rowThen = (r: number) => mix(rowIn(then.x, r), rowIn(then.y, r), then.z) as Vec4;
    const start = carry(rest, [rowThen(0), rowThen(1), rowThen(2)]);
    // While one move melts into another, what is left of the old one is taken as standing still.
    const moved = turned(mix(start, loose, was.w), own('aBefore').w).add(own('aBefore').xyz);
    m.shapeBeforeNode = moved;
  } else m.shapeBeforeNode = placed(own('aBefore'));
  m.shapeNormalNode = turned(
    carry(vec4(attribute<'vec3'>('normal', 'vec3'), 0)),
    own('aPlace').w,
  ).normalize();
  // The shadow map draws with a material of its own, which knows nothing of shapes.
  m.castShadowPositionNode = placed(own('aPlace'));
  m.colorNode = baked.paint.colour();
  const relief = sharp ? baked.paint.relief?.() : undefined;
  if (relief) m.normalNode = relief;
  m.metalnessNode = float(0);
  return m;
}
