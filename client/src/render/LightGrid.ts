import { DataTexture, DataUtils, FloatType, HalfFloatType, NearestFilter, Vector2 } from 'three';
import {
  Lighting,
  LightsNode,
  PhysicalLightingModel,
  type Node,
  type NodeBuilder,
} from 'three/webgpu';
import {
  Break,
  Fn,
  If,
  Loop,
  cameraPosition,
  diffuseContribution,
  float,
  int,
  ivec2,
  normalWorld,
  positionWorld,
  roughness,
  specularColorBlended,
  textureLoad,
  uniform,
  vec3,
} from 'three/tsl';
import { powerLeft } from './blackout';
import { indoors } from './rooms';

/** One light in the street: a lamp, a headlight, a sign. */
export interface StreetLight {
  x: number;
  y: number;
  z: number;
  /** Where it ends (m). */
  reach: number;
  /** Its colour times its strength. */
  r: number;
  g: number;
  b: number;
  /** The way it shines (of length 1). */
  dx: number;
  dy: number;
  dz: number;
  /** Cosine of the angle where its beam ends, and where it is full. {@link ALL_ROUND} has no beam. */
  edge: number;
  core: number;
  /** City power: goes out in a power cut. A car's does not. */
  mains: boolean;
}

/** For `edge` and `core` of a light that shines every way. */
export const ALL_ROUND = { dx: 0, dy: -1, dz: 0, edge: -3, core: -2 } as const;

/** The same, for a wide soft light with no lamp to see: the air around it does not glow (AirGlow). */
export const SOFT_ROUND = { ...ALL_ROUND, edge: -5, core: -4 } as const;
/** An `edge` below this has no glow. */
export const NO_GLOW = -4;

/** The street around you is divided into squares of this size (m), this many a side. */
const CELL = 8;
const SIDE = 56;
/** Lights that count in one square: the strongest there. */
const PER_CELL = 12;
const MOST = 768;
/** Numbers kept per light: three times four. */
const TEXELS = 3;
/** A lamp is no point: right beside it, light grows no further than this (m², added to the distance). */
const SOFT = 6;

const HALF = Uint16Array.from({ length: MOST + 1 }, (_, i) => DataUtils.toHalfFloat(i));

/**
 * Hundreds of lights that all really shine (Phase 55). Every frame each light is written into the
 * squares of street it reaches, and a pixel looks only at the few in its own square, so a city full
 * of lamps costs no more than the ones you stand under.
 * Pattern: Spatial grid — Why: the engine's own lights are each worked out for every pixel on the
 * screen, which allows perhaps ten.
 */
export class LightGrid {
  private readonly lightData = new Float32Array(MOST * TEXELS * 4);
  private readonly cellData = new Uint16Array(SIDE * SIDE * PER_CELL);
  /** How much each entry gives its square, to know which one to drop. */
  private readonly worth = new Float32Array(SIDE * SIDE * PER_CELL);
  readonly lights = new DataTexture(this.lightData, TEXELS, MOST, undefined, FloatType);
  readonly cells = new DataTexture(
    this.cellData,
    (SIDE * PER_CELL) / 4,
    SIDE,
    undefined,
    HalfFloatType,
  );
  /** The corner of the first square (world x, z). */
  readonly corner = uniform(new Vector2());
  /** Lights written: by day there are none, and nothing below is worked out. */
  readonly lit = uniform(0);
  private count = 0;

  constructor() {
    for (const t of [this.lights, this.cells]) {
      t.minFilter = t.magFilter = NearestFilter;
      t.needsUpdate = true;
    }
  }

  /** Lights written this frame. */
  get size(): number {
    return this.count;
  }

  /** Starts a frame with the squares around this place. */
  begin(x: number, z: number): void {
    this.corner.value.set(
      (Math.floor(x / CELL) - SIDE / 2) * CELL,
      (Math.floor(z / CELL) - SIDE / 2) * CELL,
    );
    this.count = 0;
    this.cellData.fill(0);
    this.worth.fill(0);
  }

  add(l: StreetLight): void {
    if (this.count >= MOST) return;
    const { x: cx, y: cz } = this.corner.value;
    const x0 = Math.max(0, Math.floor((l.x - l.reach - cx) / CELL));
    const x1 = Math.min(SIDE - 1, Math.floor((l.x + l.reach - cx) / CELL));
    const z0 = Math.max(0, Math.floor((l.z - l.reach - cz) / CELL));
    const z1 = Math.min(SIDE - 1, Math.floor((l.z + l.reach - cz) / CELL));
    if (x0 > x1 || z0 > z1) return;
    const d = this.lightData;
    const o = this.count * TEXELS * 4;
    d[o] = l.x;
    d[o + 1] = l.y;
    d[o + 2] = l.z;
    // The sign says whether it hangs on the city's power.
    d[o + 3] = (l.mains ? 1 : -1) / (l.reach * l.reach);
    d[o + 4] = l.r;
    d[o + 5] = l.g;
    d[o + 6] = l.b;
    d[o + 7] = l.edge;
    d[o + 8] = l.dx;
    d[o + 9] = l.dy;
    d[o + 10] = l.dz;
    d[o + 11] = 1 / (l.core - l.edge);
    this.count++;
    const strength = l.r + l.g + l.b;
    for (let j = z0; j <= z1; j++)
      for (let i = x0; i <= x1; i++) {
        // The nearest place in the square to the light.
        const left = cx + i * CELL;
        const top = cz + j * CELL;
        const nx = Math.max(left - l.x, 0, l.x - left - CELL);
        const nz = Math.max(top - l.z, 0, l.z - top - CELL);
        const away = nx * nx + nz * nz;
        if (away >= l.reach * l.reach) continue;
        if (l.edge > 0 && behind(l, left, top)) continue;
        const fades = 1 - (away * away) / l.reach ** 4;
        // What it gives there at most, faded as the shader fades it: what is dropped is hardly seen.
        const worth = (strength * fades * fades) / (away + SOFT);
        this.put((j * SIDE + i) * PER_CELL, worth, this.count);
      }
  }

  /** Hands the frame's lights to the graphics chip. */
  end(): void {
    const none = this.count === 0 && this.lit.value === 0;
    this.lit.value = this.count;
    if (none) return;
    this.lights.needsUpdate = true;
    this.cells.needsUpdate = true;
  }

  private put(at: number, worth: number, light: number): void {
    let slot = at;
    for (let i = at; i < at + PER_CELL; i++) {
      if ((this.worth[i] ?? 0) < (this.worth[slot] ?? 0)) slot = i;
      if (this.cellData[i] === 0) {
        slot = i;
        break;
      }
    }
    if (worth <= (this.worth[slot] ?? 0)) return;
    this.cellData[slot] = HALF[light] ?? 0;
    this.worth[slot] = worth;
  }

  /**
   * The light that falls on something small in the air at `at`, from every side: rain, smoke, dust.
   * Cheap enough for each corner of thousands of them, not for each dot.
   */
  lightAt(at: Node<'vec3'>): Node<'vec3'> {
    return Fn(([p]: [Node<'vec3'>]) => {
      const sum = vec3(0).toVar();
      const cell = p.xz.sub(this.corner).div(CELL).floor().toVar();
      const inside = cell.x.min(cell.y).greaterThanEqual(0).and(cell.x.max(cell.y).lessThan(SIDE));
      If(this.lit.greaterThan(0).and(inside), () => {
        Loop(PER_CELL, ({ i }) => {
          const column = int(cell.x)
            .mul(PER_CELL / 4)
            .add(i.div(4));
          const four = textureLoad(this.cells, ivec2(column, int(cell.y))).toVar();
          const which = int(
            (four as unknown as { element(i: Node): Node<'float'> }).element(i.mod(4)),
          ).toVar();
          If(which.equal(0), () => {
            Break();
          });
          const row = which.sub(1);
          const place = textureLoad(this.lights, ivec2(0, row)).toVar();
          const to = place.xyz.sub(p).toVar();
          const far = to.dot(to).toVar();
          const share = far.mul(place.w.abs()).toVar();
          If(share.lessThan(1), () => {
            const colour = textureLoad(this.lights, ivec2(1, row)).toVar();
            const beam = textureLoad(this.lights, ivec2(2, row)).toVar();
            const cone = to
              .div(far.sqrt().max(0.01))
              .dot(beam.xyz)
              .negate()
              .sub(colour.w)
              .mul(beam.w)
              .clamp(0, 1);
            const fade = share.mul(share).oneMinus();
            const power = place.w.greaterThan(0).select(powerLeft, float(1));
            sum.addAssign(
              colour.rgb.mul(cone.mul(cone).mul(fade.mul(fade)).mul(power).div(far.add(SOFT))),
            );
          });
        });
      });
      return sum;
    })(at) as unknown as Node<'vec3'>;
  }

  /** The lights that reach a square of the grid, by the order they were added (for tests). */
  at(x: number, z: number): number[] {
    const i = Math.floor((x - this.corner.value.x) / CELL);
    const j = Math.floor((z - this.corner.value.y) / CELL);
    const o = (j * SIDE + i) * PER_CELL;
    return [...this.cellData.subarray(o, o + PER_CELL)]
      .filter((v) => v > 0)
      .map((v) => DataUtils.fromHalfFloat(v) - 1);
  }
}

/** Whether a square lies wholly behind a beam. */
function behind(l: StreetLight, left: number, top: number): boolean {
  const fx = (l.dx > 0 ? left + CELL : left) - l.x;
  const fz = (l.dz > 0 ? top + CELL : top) - l.z;
  return fx * l.dx + fz * l.dz < 0 && Math.abs(l.dy) < 0.5;
}

/** The engine's lights of a scene, and after them those of the grid. */
class GridLightsNode extends LightsNode {
  static get type(): string {
    return 'GridLightsNode';
  }

  constructor(private readonly grid: LightGrid) {
    super();
  }

  override setupLights(builder: NodeBuilder, lightNodes: never): void {
    const { lightingModel, reflectedLight } = builder.context as {
      lightingModel: unknown;
      reflectedLight: Record<
        'directDiffuse' | 'directSpecular',
        { toStack(): void; addAssign(more: Node): void }
      >;
    };
    // The sky, sparks and other things that only shine themselves are not lit by anything.
    if (!(lightingModel instanceof PhysicalLightingModel)) {
      super.setupLights(builder, lightNodes);
      return;
    }
    reflectedLight.directDiffuse.toStack();
    reflectedLight.directSpecular.toStack();
    super.setupLights(builder, lightNodes);
    const { grid } = this;
    Fn(() => {
      const cell = positionWorld.xz.sub(grid.corner).div(CELL).floor().toVar();
      const inside = cell.x.min(cell.y).greaterThanEqual(0).and(cell.x.max(cell.y).lessThan(SIDE));
      If(grid.lit.greaterThan(0).and(inside), () => {
        const outdoors = indoors().oneMinus().toVar();
        const diffuse = vec3(0).toVar();
        const shine = vec3(0).toVar();
        const view = cameraPosition.sub(positionWorld).normalize().toVar();
        // Nothing here is as smooth as a point of light is small: keep the shine from sparkling.
        const rough = roughness.max(0.12).toVar();
        const alpha = rough.mul(rough).toVar();
        const alpha2 = alpha.mul(alpha).toVar();
        Loop(PER_CELL, ({ i }) => {
          const four = textureLoad(
            grid.cells,
            ivec2(
              int(cell.x)
                .mul(PER_CELL / 4)
                .add(i.div(4)),
              int(cell.y),
            ),
          ).toVar();
          const which = int(
            (four as unknown as { element(i: Node): Node<'float'> }).element(i.mod(4)),
          ).toVar();
          If(which.equal(0), () => {
            Break();
          });
          const row = which.sub(1);
          const place = textureLoad(grid.lights, ivec2(0, row)).toVar();
          const to = place.xyz.sub(positionWorld).toVar();
          const far = to.dot(to).toVar();
          const share = far.mul(place.w.abs()).toVar();
          If(share.lessThan(1), () => {
            const colour = textureLoad(grid.lights, ivec2(1, row)).toVar();
            const beam = textureLoad(grid.lights, ivec2(2, row)).toVar();
            const way = to.div(far.sqrt()).toVar();
            const cone = way.dot(beam.xyz).negate().sub(colour.w).mul(beam.w).clamp(0, 1);
            const fade = share.mul(share).oneMinus();
            const power = place.w.greaterThan(0).select(powerLeft, float(1));
            const facing = way.dot(normalWorld).max(0);
            const light = colour.rgb
              .mul(cone.mul(cone).mul(fade.mul(fade)).mul(power).div(far.add(SOFT)))
              .toVar();
            const falls = light.mul(facing).toVar();
            diffuse.addAssign(falls);
            // A short form of the engine's own shine (GGX), cheap enough for every light: with it
            // for the strongest alone, you see an edge wherever another one takes over.
            const half = way.add(view).normalize().toVar();
            const nh = normalWorld.dot(half).max(0).toVar();
            const lh = way.dot(half).max(0).toVar();
            const d = nh.mul(nh).mul(alpha2.sub(1)).add(1).toVar();
            shine.addAssign(
              falls.mul(alpha2.div(d.mul(d).mul(lh.mul(lh).max(0.1)).mul(rough.mul(4).add(2)))),
            );
          });
        });
        reflectedLight.directDiffuse.addAssign(
          diffuse.mul(outdoors).mul(diffuseContribution).div(Math.PI),
        );
        reflectedLight.directSpecular.addAssign(
          shine.mul(outdoors).mul(specularColorBlended).div(Math.PI),
        );
      });
    }, 'void')();
  }
}

/** Makes everything a renderer draws from now on lit by the grid too. */
export class GridLighting extends Lighting {
  constructor(private readonly grid: LightGrid) {
    super();
  }

  override createNode(lights: Parameters<Lighting['createNode']>[0] = []): LightsNode {
    return new GridLightsNode(this.grid).setLights(lights);
  }
}
