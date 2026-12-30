import {
  Box3,
  BufferAttribute,
  DataTexture,
  DataUtils,
  DoubleSide,
  Frustum,
  Group,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Matrix4,
  Mesh,
  RGFormat,
  Vector3,
  type BufferGeometry,
  type PerspectiveCamera,
} from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  cameraViewMatrix,
  float,
  mix,
  positionGeometry,
  smoothstep,
  step,
  texture,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { CityLayout, OutskirtsLayout } from '@heist/shared';
import { hollows, letItRain } from '../../render/wetGround';
import { swayAt } from '../../render/wind';
import { BEYOND, landHeight, surfaceAt } from '../outskirts/terrain';

/** Tufts round you, and the side of the square they stand in (m). */
export const TUFTS = 52000;
const BOX = 50;
/** From here on (m) every blade has sunk into the ground. */
const GONE = BOX * 0.49;
/** The square is cut into this many patches a side, so that those behind you are left out. */
const PATCHES = 8;
const PATCH = BOX / PATCHES;
/** A box round a patch: it, blades that lean out, and up and down the slope of a hill under it. */
const AROUND = new Vector3(PATCH + 1, 6, PATCH + 1);
const BLADES = 5;
/** Dots a side of the map that says how high the land is and where grass grows. */
const MAP = 512;

/** One tuft: five bent blades, three triangles each. `y` is 0 at the root and 1 at the tip. */
function tuft(): { position: Float32Array; side: Float32Array; index: number[] } {
  const position: number[] = [];
  const side: number[] = [];
  const index: number[] = [];
  for (let b = 0; b < BLADES; b++) {
    const a = b * 2.4 + 0.4;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const root = 0.05 + b * 0.014;
    const tall = 0.75 + ((b * 7) % 5) * 0.09;
    const bend = 0.16 + ((b * 3) % 4) * 0.07;
    const first = position.length / 3;
    for (const [y, half] of [
      [0, 0.011],
      [0.5, 0.0085],
    ] as const)
      for (const k of [-1, 1]) {
        const out = root + bend * y * y;
        position.push(c * out - s * half * k, y * tall, s * out + c * half * k);
        side.push(c, y);
      }
    position.push(c * (root + bend), tall, s * (root + bend));
    side.push(c, 1);
    index.push(
      first,
      first + 1,
      first + 3,
      first,
      first + 3,
      first + 2,
      first + 2,
      first + 3,
      first + 4,
    );
  }
  return { position: new Float32Array(position), side: new Float32Array(side), index };
}

/** How high the land is (m) and whether grass grows there, for every place there is. */
export function growthMap(city: CityLayout, o: OutskirtsLayout, size = MAP): Uint16Array {
  const far = o.halfSize + BEYOND;
  const out = new Uint16Array(size * size * 2);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = ((i + 0.5) / size) * 2 * far - far;
      const z = ((j + 0.5) / size) * 2 * far - far;
      const inCity = Math.max(Math.abs(x), Math.abs(z)) < city.halfSize + 0.5;
      const grows = !inCity && z < o.sandZ && surfaceAt(city, o, x, z) === 'land';
      out[(j * size + i) * 2] = DataUtils.toHalfFloat(landHeight(o, x, z));
      out[(j * size + i) * 2 + 1] = DataUtils.toHalfFloat(grows ? 1 : 0);
    }
  return out;
}

/**
 * Blades of grass on the open land round you (60.3). They stand in a square that goes with the
 * camera: one that leaves it on one side comes in on the other, at a place of its own, so a tuft
 * never moves while you look at it. How high the ground is there is read from a small map.
 * It is drawn in patches. Why: two thirds of the square are behind you, beside you or too far off,
 * and the graphics chip works out every blade it is given, seen or not.
 */
export class Grass {
  readonly root = new Group();
  private readonly patches: Mesh[] = [];
  private readonly inCity: number;
  private readonly view = new Frustum();
  private readonly projected = new Matrix4();
  private readonly middle = new Vector3();
  private readonly box = new Box3();

  constructor(
    city: CityLayout,
    private readonly o: OutskirtsLayout,
  ) {
    this.inCity = city.halfSize - BOX / 2;
    const shape = tuft();
    const position = new BufferAttribute(shape.position, 3);
    const blade = new BufferAttribute(shape.side, 2);
    const index = new BufferAttribute(new Uint16Array(shape.index), 1);
    let seed = 4242;
    const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const seeds: number[][] = Array.from({ length: PATCHES * PATCHES }, () => []);
    for (let i = 0; i < TUFTS; i++) {
      const own = [rnd(), rnd(), rnd(), rnd()] as const;
      seeds[Math.floor(own[1] * PATCHES) * PATCHES + Math.floor(own[0] * PATCHES)]?.push(...own);
    }
    const map = new DataTexture(growthMap(city, o), MAP, MAP, RGFormat, HalfFloatType);
    map.minFilter = map.magFilter = LinearFilter;
    map.needsUpdate = true;
    const grass = material(map, o);
    this.root.name = 'grass';
    for (const own of seeds) {
      const geometry = new InstancedBufferGeometry();
      geometry.setAttribute('position', position);
      geometry.setAttribute('aBlade', blade);
      geometry.setIndex(index);
      geometry.setAttribute('aSeed', new InstancedBufferAttribute(new Float32Array(own), 4));
      geometry.instanceCount = own.length / 4;
      const mesh = new Mesh(geometry as BufferGeometry, grass);
      mesh.name = 'grass';
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      this.patches.push(mesh);
      this.root.add(mesh);
    }
  }

  /** Call once the camera is where it stays for this frame. */
  update(camera: PerspectiveCamera): void {
    const { x, z } = camera.position;
    // Not worth drawing where none of it can grow.
    this.root.visible = Math.max(Math.abs(x), Math.abs(z)) > this.inCity;
    if (!this.root.visible) return;
    camera.updateMatrixWorld();
    this.projected.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.view.setFromProjectionMatrix(
      this.projected,
      camera.coordinateSystem,
      camera.reversedDepth,
    );
    for (let i = 0; i < this.patches.length; i++) {
      const patch = this.patches[i];
      if (patch) patch.visible = this.inView(i % PATCHES, Math.floor(i / PATCHES), x, z);
    }
  }

  /**
   * Whether any of a patch may show. Its tufts stand every BOX metres (see `flat` in the shader);
   * at the edge of the square, part of it is on one side of you and part on the other.
   */
  private inView(i: number, j: number, eyeX: number, eyeZ: number): boolean {
    const x = nearest((i + 0.5) * PATCH - BOX / 2, eyeX);
    const z = nearest((j + 0.5) * PATCH - BOX / 2, eyeZ);
    const otherX = x - Math.sign(x - eyeX) * BOX;
    const otherZ = z - Math.sign(z - eyeZ) * BOX;
    return (
      this.shows(x, z, eyeX, eyeZ) ||
      this.shows(otherX, z, eyeX, eyeZ) ||
      this.shows(x, otherZ, eyeX, eyeZ) ||
      this.shows(otherX, otherZ, eyeX, eyeZ)
    );
  }

  private shows(x: number, z: number, eyeX: number, eyeZ: number): boolean {
    const dx = Math.max(0, Math.abs(x - eyeX) - PATCH / 2);
    const dz = Math.max(0, Math.abs(z - eyeZ) - PATCH / 2);
    if (dx * dx + dz * dz > GONE * GONE) return false;
    this.middle.set(x, landHeight(this.o, x, z), z);
    return this.view.intersectsBox(this.box.setFromCenterAndSize(this.middle, AROUND));
  }
}

/** The one of the places `BOX` metres apart that is nearest to `eye`. */
const nearest = (at: number, eye: number) => at + Math.round((eye - at) / BOX) * BOX;

function material(map: DataTexture, o: OutskirtsLayout): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ name: 'grass', side: DoubleSide, roughness: 0.8 });
  const own = attribute<'vec4'>('aSeed', 'vec4');
  const eye = vec2(cameraPosition.x, cameraPosition.z);
  const flat = own.xy.sub(eye.div(BOX)).fract().sub(0.5).mul(BOX).add(eye).toVar();
  const far = float(o.halfSize + BEYOND);
  const here = texture(map, flat.add(far).div(far.mul(2)))
    .level(float(0))
    .toVar();
  // Thick in some places and thin in others, as the picture of the ground below it.
  const thick = texture(hollows(), flat.div(6.3)).level(float(0)).r;
  const broad = texture(hollows(), flat.div(47)).level(float(0)).r;
  const bare = smoothstep(0.52, 0.66, broad.mul(0.55).add(thick.mul(0.45)));
  const away = flat.sub(eye).length();
  const tall = own.z
    .mul(own.z)
    .mul(0.26)
    .add(0.12)
    .mul(bare.mul(0.75).oneMinus())
    .mul(step(0.97, here.y))
    .mul(smoothstep(BOX * 0.3, GONE, away).oneMinus())
    .toVar();
  const a = own.w.mul(40);
  const [c, s] = [a.cos(), a.sin()];
  const p = positionGeometry;
  const wide = mix(float(1), float(2.4), smoothstep(3, 24, away));
  const turned = vec3(
    p.x.mul(c).add(p.z.mul(s)).mul(wide),
    p.y,
    p.z.mul(c).sub(p.x.mul(s)).mul(wide),
  );
  const root = vec3(flat.x, here.x, flat.y).toVar();
  const high = p.y.mul(tall);
  m.positionNode = root
    .add(turned.mul(vec3(tall.min(0.3).mul(1.6), tall, tall.min(0.3).mul(1.6))))
    .add(swayAt(root, high.mul(high).mul(2.4), high.mul(0.06)));
  // Lit as the ground is, a little to its own side.
  const lean = vec3(attribute<'vec2'>('aBlade', 'vec2').x.mul(0.35), 1, own.w.sub(0.5).mul(0.5));
  m.normalNode = varying(cameraViewMatrix.transformDirection(lean)).normalize();
  const up = varying(attribute<'vec2'>('aBlade', 'vec2').y);
  const luck = varying(own.w.mul(7.3).fract());
  const dry = varying(smoothstep(2, 19, here.x).mul(0.55).add(broad.mul(0.5)));
  const green = mix(
    vec3(0.07, 0.125, 0.028),
    vec3(0.2, 0.21, 0.075),
    dry.add(luck.sub(0.5).mul(0.5)).clamp(0, 1),
  );
  m.colorNode = vec4(green.mul(up.mul(up).mul(1.25).add(0.4)), 1);
  return letItRain(m, 0.1);
}
