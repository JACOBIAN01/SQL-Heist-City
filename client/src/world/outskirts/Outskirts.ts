import { uniform } from 'three/tsl';
import {
  Color,
  Group,
  InstancedMesh,
  Mesh,
  Object3D,
  type BufferGeometry,
  type PerspectiveCamera,
} from 'three';
import { SeededRng, type CityLayout, type OutskirtsLayout } from '@heist/shared';
import { createBakedColourMaterial } from '../../render/bakedColourMaterial';
import type { Skins, SurfaceTextures } from '../city/building/surfaces';
import { Grass } from '../nature/Grass';
import { FarShore } from './FarShore';
import { createLandMaterial } from './landMaterial';
import { onTheWay } from './onTheWay';
import { Sea } from './sea';
import { fenceShape, markings, parasolShape, pierShape, rampShape } from './shapes';
import { landGeometry, landHeight, landMaterial, surfaceAt } from './terrain';

const FENCE_STEP = 5;
const PARASOLS = 26;
const BEACH = [0xd9553f, 0x2f7fb0, 0xe0b23a, 0x3f9a6b, 0xe8e2d2] as const;

/**
 * Everything round the city that the kit does not draw (Phase 47): the land with its roads, the
 * sea, the pier, the ramps, and the fence at the edge of the world. Built once from the same layout
 * the ground is computed from, in about a dozen draw calls.
 * Pattern: Facade — Why: the game asks for "the country round this city" and tells it the time of
 * day; how many meshes that is stays in here.
 */
export class Outskirts {
  readonly root = new Group();
  readonly nightGlow = uniform(0);
  private readonly sea: Sea;
  private readonly farShore: FarShore;
  private readonly grass: Grass | undefined;
  private readonly land: Mesh[] = [];
  private readonly material = createBakedColourMaterial({
    name: 'outskirts',
    nightGlow: this.nightGlow,
    roughness: 0.9,
    metalness: 0,
  });

  constructor(
    private readonly city: CityLayout,
    private readonly layout: OutskirtsLayout,
    /** With all that needs a real graphics chip: blades of grass. */
    rich = false,
  ) {
    const o = layout;
    this.root.name = 'outskirts';
    const land = landMaterial();
    for (const g of landGeometry(city, o)) {
      const mesh = new Mesh(g, land);
      mesh.receiveShadow = true;
      mesh.name = 'land';
      this.root.add(mesh);
      this.land.push(mesh);
    }
    this.grass = rich ? new Grass(city, o) : undefined;
    if (this.grass) this.root.add(this.grass.root);
    this.sea = new Sea(o);
    this.farShore = new FarShore(o);
    this.root.add(this.sea.mesh, this.farShore.mesh);
    this.add('road-lines', markings(city, o), false);
    this.add('pier', pierShape(o), true);
    this.ramps(o);
    this.fence(o);
    this.beach(city, o);
  }

  /** Grass or sand at (x, z): wheels throw it up, and leave no rubber on it. */
  loose(x: number, z: number): boolean {
    if (Math.max(Math.abs(x), Math.abs(z)) < this.city.halfSize) return false;
    const surface = surfaceAt(this.city, this.layout, x, z);
    return surface === 'land' || surface === 'sand';
  }

  setNight(night: number, hour: number): void {
    this.nightGlow.value = night;
    this.farShore.setNight(night, hour);
  }

  /** Call once the camera is where it stays for this frame. */
  update(dtSeconds: number, rain: number, camera: PerspectiveCamera): void {
    this.sea.update(dtSeconds, rain);
    this.grass?.update(camera);
  }

  /** Photographs of the ground have arrived: until then it is painted in plain colours. */
  dress(textures: SurfaceTextures, skins: Skins): void {
    const real = createLandMaterial(textures, skins, this.layout);
    for (const mesh of this.land) mesh.material = real;
  }

  private add(name: string, geometry: BufferGeometry, shadow: boolean): void {
    const mesh = new Mesh(geometry, this.material);
    mesh.name = name;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    this.root.add(mesh);
  }

  private place(name: string, geometry: BufferGeometry, at: readonly Object3D[]): InstancedMesh {
    const mesh = new InstancedMesh(geometry, this.material, Math.max(1, at.length));
    mesh.count = at.length;
    at.forEach((o, i) => {
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    this.root.add(mesh);
    return mesh;
  }

  private ramps(o: OutskirtsLayout): void {
    const [first] = o.ground.ramps;
    if (!first) return;
    const at = o.ground.ramps.map((r) => {
      const d = new Object3D();
      d.position.set((r.rect.minX + r.rect.maxX) / 2, 0, (r.rect.minZ + r.rect.maxZ) / 2);
      d.rotation.y = Math.atan2(r.dirX, r.dirZ);
      return d;
    });
    this.place('ramps', rampShape(first), at).castShadow = true;
  }

  /** Along the three sides that are land, following the hills. */
  private fence(o: OutskirtsLayout): void {
    const h = o.halfSize - 0.4;
    const at: Object3D[] = [];
    const run = (x0: number, z0: number, x1: number, z1: number) => {
      const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / FENCE_STEP);
      const dx = (x1 - x0) / n;
      const dz = (z1 - z0) / n;
      for (let i = 0; i < n; i++) {
        const x = x0 + dx * i;
        const z = z0 + dz * i;
        const y = landHeight(o, x, z);
        const d = new Object3D();
        d.position.set(x, y, z);
        d.rotation.set(
          0,
          Math.atan2(-dz, dx),
          Math.atan2(landHeight(o, x + dx, z + dz) - y, FENCE_STEP),
          'YZX',
        );
        at.push(d);
      }
    };
    run(-h, o.waterZ, -h, -h);
    run(-h, -h, h, -h);
    run(h, -h, h, o.waterZ);
    this.place('fence', fenceShape(FENCE_STEP), at);
  }

  private beach(city: CityLayout, o: OutskirtsLayout): void {
    const rng = new SeededRng(`beach:${city.settings.seed}`);
    const at: Object3D[] = [];
    const colours: number[] = [];
    for (let tries = 0; at.length < PARASOLS && tries < 400; tries++) {
      const x = (rng.next() * 2 - 1) * o.road;
      const z = o.sandZ + 3 + rng.next() * (o.waterZ - o.sandZ - 7);
      if (x > o.pier.minX - 4 && x < o.pier.maxX + 4) continue;
      // Not where the jumps off the beach's ramps go.
      if (o.ground.ramps.some((r) => onTheWay(r, x, z))) continue;
      const d = new Object3D();
      d.position.set(x, 0, z);
      d.rotation.y = rng.next() * 6;
      at.push(d);
      colours.push(rng.pick(BEACH));
    }
    const mesh = this.place('parasols', parasolShape(), at);
    const c = new Color();
    colours.forEach((hex, i) => mesh.setColorAt(i, c.setHex(hex)));
    mesh.castShadow = true;
  }
}
