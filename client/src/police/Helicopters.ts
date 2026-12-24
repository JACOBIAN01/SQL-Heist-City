import { ALL_ROUND, type LightGrid, type StreetLight } from '../render/LightGrid';
import { uniform } from 'three/tsl';
import {
  AdditiveBlending,
  BoxGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  Vector3,
  type Material,
  type Scene,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { HelicoptersMessage } from '@heist/shared';
import { createBakedColourMaterial } from '../render/bakedColourMaterial';
import { part } from '../render/bakedPart';
import type { SkyWay } from './SkyWay';

type Report = HelicoptersMessage['list'][number];

const BODY = 0x1d2a3a;
const TRIM = 0xd9dde2;
const ROTOR_SPEED = 26;
/** How quickly the drawn one catches up with the last report (1/s). */
const CATCH_UP = 3.5;
const BEAM_RADIUS = 5;

interface Flying {
  readonly root: Group;
  readonly rotor: Mesh;
  readonly beam: Mesh;
  readonly spot: Mesh;
  report: Report;
  readonly look: Vector3;
}

/** Police helicopters (44.5), from simple shapes in code, each with a light on the ground it searches. */
export class Helicopters {
  private readonly flying = new Map<number, Flying>();
  private readonly nightGlow = uniform(1);
  private readonly paint: Material;
  private readonly light: MeshBasicMaterial;
  private readonly shapes = {
    body: mergeGeometries([
      part(new IcosahedronGeometry(1.5, 1).scale(0.8, 0.8, 1.35), BODY, [0, 0, 0]),
      part(new BoxGeometry(1.3, 0.75, 1), 0x0d1218, [0, 0.1, -1.35]),
      part(new BoxGeometry(0.4, 0.4, 4.2), BODY, [0, 0.3, 3.2]),
      part(new BoxGeometry(0.12, 1.3, 0.7), TRIM, [0, 0.9, 5.1]),
      part(new BoxGeometry(0.1, 0.1, 3), TRIM, [-0.9, -1.45, 0]),
      part(new BoxGeometry(0.1, 0.1, 3), TRIM, [0.9, -1.45, 0]),
      part(new CylinderGeometry(0.1, 0.1, 0.7, 6), TRIM, [0, 1.35, 0]),
      part(new BoxGeometry(0.2, 0.15, 0.2), 0xff3030, [-0.5, -1.15, 0.4], 0, 1),
      part(new BoxGeometry(0.2, 0.15, 0.2), 0x3060ff, [0.5, -1.15, 0.4], 0, 1),
    ]),
    rotor: mergeGeometries([
      part(new BoxGeometry(9.5, 0.04, 0.28), 0x101214, [0, 1.7, 0]),
      part(new BoxGeometry(0.28, 0.04, 9.5), 0x101214, [0, 1.7, 0]),
    ]),
    beam: new ConeGeometry(1, 1, 20, 1, true).translate(0, -0.5, 0),
    spot: new CircleGeometry(BEAM_RADIUS, 24).rotateX(-Math.PI / 2),
  };
  private readonly down = new Vector3(0, -1, 0);
  private readonly ray = new Vector3();
  private readonly search: StreetLight = {
    ...ALL_ROUND,
    x: 0,
    y: 0,
    z: 0,
    reach: 1,
    r: 0,
    g: 0,
    b: 0,
    mains: false,
  };

  constructor(
    private readonly scene: Scene,
    /** Leads them round the towers, once those are known. */
    private readonly skyWay: () => SkyWay,
  ) {
    this.paint = createBakedColourMaterial({
      name: 'helicopter',
      nightGlow: this.nightGlow,
      roughness: 0.5,
      metalness: 0.2,
    });
    this.light = new MeshBasicMaterial({
      color: 0xdfe9ff,
      transparent: true,
      opacity: 0.09,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
  }

  /** The server's newest word on who is flying and where. */
  report(list: readonly Report[]): void {
    const here = new Set(list.map((r) => r.id));
    for (const [id, f] of this.flying)
      if (!here.has(id)) {
        f.root.removeFromParent();
        f.beam.removeFromParent();
        f.spot.removeFromParent();
        this.flying.delete(id);
      }
    for (const r of list) {
      const known = this.flying.get(r.id);
      if (known) known.report = r;
      else this.flying.set(r.id, this.build(r));
    }
  }

  private build(r: Report): Flying {
    const root = new Group();
    const rotor = new Mesh(this.shapes.rotor, this.paint);
    root.add(new Mesh(this.shapes.body, this.paint), rotor);
    root.position.set(r.x, r.y, r.z);
    const beam = new Mesh(this.shapes.beam, this.light);
    const spot = new Mesh(this.shapes.spot, this.light);
    this.scene.add(root, beam, spot);
    return { root, rotor, beam, spot, report: r, look: new Vector3(r.lookX, 0.2, r.lookZ) };
  }

  update(dtSeconds: number): void {
    const t = Math.min(1, CATCH_UP * dtSeconds);
    for (const f of this.flying.values()) {
      const { report: r, root, look } = f;
      const [x, z] = [root.position.x, root.position.z];
      this.skyWay().move(root.position, r.x, r.z, t);
      const ahead = Math.hypot(root.position.x - x, root.position.z - z) / (t || 1);
      look.x += (r.lookX - look.x) * t;
      look.z += (r.lookZ - look.z) * t;
      // Nose toward what it looks at, tipped forward while it flies.
      root.rotation.set(
        -Math.min(0.25, ahead * 0.04),
        Math.atan2(root.position.x - look.x, root.position.z - look.z),
        0,
        'YXZ',
      );
      f.rotor.rotation.y += ROTOR_SPEED * dtSeconds;
      f.beam.position.copy(root.position).y -= 1;
      this.ray.subVectors(look, f.beam.position);
      const length = this.ray.length() || 1;
      f.beam.quaternion.setFromUnitVectors(this.down, this.ray.divideScalar(length));
      f.beam.scale.set(BEAM_RADIUS, length, BEAM_RADIUS);
      f.spot.position.copy(look);
    }
  }

  /** The searchlight on what it falls on. */
  shine(into: LightGrid, dark: number): void {
    for (const f of this.flying.values()) {
      const { x, y, z } = f.beam.position;
      const length = f.beam.scale.y || 1;
      const { search } = this;
      this.ray.subVectors(f.look, f.beam.position).divideScalar(length);
      Object.assign(search, { x, y, z, dx: this.ray.x, dy: this.ray.y, dz: this.ray.z });
      search.reach = length * 1.6;
      // As wide at the ground as the beam that is drawn.
      search.edge = length / Math.hypot(length, BEAM_RADIUS * 1.15);
      search.core = length / Math.hypot(length, BEAM_RADIUS * 0.6);
      // It is meant to reach the ground as bright from any height.
      const strength = length * length * (0.6 + 5 * dark);
      search.r = strength * 0.88;
      search.g = strength * 0.94;
      search.b = strength;
      into.add(search);
    }
  }

  /** The nearest one to a point, for its sound. */
  nearest(at: { x: number; y: number; z: number }): Vector3 | undefined {
    let best: Vector3 | undefined;
    for (const { root } of this.flying.values())
      if (!best || root.position.distanceToSquared(at) < best.distanceToSquared(at))
        best = root.position;
    return best;
  }

  get count(): number {
    return this.flying.size;
  }
}
