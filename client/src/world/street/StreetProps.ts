import { MeshBasicNodeMaterial } from 'three/webgpu';
import { materialOpacity, positionGeometry, uniform, varying } from 'three/tsl';
import {
  AdditiveBlending,
  CircleGeometry,
  Color,
  InstancedBufferAttribute,
  InstancedMesh,
  Object3D,
  type BufferGeometry,
  type Material,
  type OrthographicCamera,
  type Scene,
} from 'three';
import type { CityLayout } from '@heist/shared';
import { SOFT_ROUND, type LightGrid, type StreetLight } from '../../render/LightGrid';
import type { CrowdCar } from '../crowd/CrowdModel';
import {
  planStreet,
  PROP_KINDS,
  type PropKind,
  type Shopfront,
  isTree,
  type StreetProp,
} from './planStreet';
import { createTreeMaterial } from '../nature/treeMaterial';
import { createFurnitureMaterial } from './furniture/furnitureMaterial';
import { awningGeometry, LAMP, propGeometry, SHELTER, simplerShapes } from './furniture/propShapes';
import { planCountry } from '../outskirts/planCountry';
import { obeyBlackout } from '../../render/blackout';
import { ShopFronts } from './ShopFronts';
import { ShopSigns } from './ShopSigns';
import { CYCLE, lampAt } from './signs/signals';
import { createSignMaterial } from './signs/signMaterial';
import { ARM } from './signs/signShapes';

/** Top of the sidewalk (m). */
const KERB = 0.15;
/** Drawn this far (m); worked out again each time the viewer has gone this much further. */
const SEEN = 130;
/** Trees make the hills green from anywhere in the city (m). */
const TREES_SEEN = 700;
/** Lamps are seen from further: at night a street is a row of lights. */
const LAMPS_SEEN = 320;
const MOVED = 10;
/** Everything this near is there (m), as it may throw its shadow past you; farther off, what is ahead. */
const ALL_ROUND = 60;
/** Ahead is up to 80° to either side: the widest view and a turn of `TURNED` fit in. */
const AHEAD = Math.cos((80 * Math.PI) / 180);
const TURNED = Math.cos((15 * Math.PI) / 180);
/** Higher than all that stands in a street (m), for how far off its shadow can come from. */
const HIGH = 14;
/** A car this fast (m/s) knocks things over when it comes this close (m, beyond its own size). */
const KNOCK_SPEED = 3;
const KNOCK_REACH = 0.25;
const FALL_SECONDS = 0.45;
/** Put back after this long (s), once nobody is this close (m). */
const BACK_AFTER = 45;
const BACK_CLEAR = 45;

/** What a lamp gives: nearly white, a little warm, and down onto the street in a wide beam. */
const LAMP_LIGHT = {
  reach: 17,
  r: 275,
  g: 165,
  b: 74,
  dx: 0,
  dy: -1,
  dz: 0,
  edge: 0.2,
  core: 0.92,
  mains: true,
} as const;

const SIGNS: ReadonlySet<PropKind> = new Set(['signal', 'sign']);
/** Too small, or too flat on the ground, for a shadow anybody would miss. */
const CASTS_NONE: ReadonlySet<PropKind> = new Set(['bollard', 'meter', 'grate']);
/** The light in the roof of a bus shelter. */
const SHELTER_LIGHT = { reach: 7, r: 17, g: 15, b: 11 } as const;
/** Signals this near (m) colour the road under them, and how far each does. */
const SIGNALS_SHINE = 60;
const SIGNAL_REACH = 9;
const SIGNAL_COLOURS = { red: [26, 1.4, 0.8], amber: [24, 11, 0.8], green: [1.2, 22, 9] } as const;

interface Level {
  readonly from: number;
  readonly mesh: InstancedMesh;
}

/** A direction on the ground, one metre long. */
interface Heading {
  readonly x: number;
  readonly z: number;
}

interface Fallen {
  since: number;
  /** The way it was pushed (rad, 0 = toward +z). */
  readonly toward: number;
}

/**
 * The furniture of the street (43.4): one draw call per kind, only what is near. A car that hits
 * a lamp or a stall sends it over; it stands again later, when nobody is there to see.
 * Pattern: Flyweight — Why: a city has over a thousand of these; a kind is one shape, and each one
 * standing somewhere is a place and a turn.
 */
export class StreetProps {
  readonly nightGlow = uniform(0);
  /** Match seconds, kept small: signals repeat themselves. */
  private readonly clock = uniform(0);
  /** One for all, filled in anew for each: the grid copies it. */
  private readonly scratchLight: StreetLight = {
    ...SOFT_ROUND,
    x: 0,
    y: 0,
    z: 0,
    reach: SIGNAL_REACH,
    r: 0,
    g: 0,
    b: 0,
    mains: true,
  };
  /** Something was knocked over at (x, z). */
  onKnock: ((x: number, z: number, kind: PropKind) => void) | undefined;
  private readonly meshes = new Map<PropKind, InstancedMesh>();
  /** Its simpler shapes, for what is farther off; those throw no shadow past the first. */
  private readonly simpler = new Map<PropKind, readonly Level[]>();
  private readonly awnings: InstancedMesh;
  private readonly pools: InstancedMesh;
  private readonly signs: ShopSigns;
  /** The ground floors of the shops. */
  readonly fronts: ShopFronts;
  private readonly props: readonly StreetProp[];
  private readonly shops: readonly Shopfront[];
  private near: StreetProp[] = [];
  /** The light of every lamp in the city. */
  private readonly lampLights = new Map<StreetProp, StreetLight>();
  private readonly fallen = new Map<StreetProp, Fallen>();
  private readonly dummy = new Object3D();
  private readonly tilt = new Object3D();
  private readonly colour = new Color();
  private at: { x: number; z: number } | undefined;
  private ahead: Heading | undefined;
  /** How far off each one of a mesh stands (m), nearest first. */
  private readonly aways = new Map<InstancedMesh, number[]>();
  private time = 0;

  constructor(
    scene: Scene,
    city: CityLayout,
    /** Lamps really light the street (LightGrid), so their light need not be painted on it. */
    private readonly realLight = false,
  ) {
    const plan = planStreet(city);
    this.props = [...plan.props, ...planCountry(city)];
    this.shops = plan.shops;
    for (const p of this.props) {
      if (p.kind !== 'lamp') continue;
      this.lampLights.set(p, {
        ...LAMP_LIGHT,
        x: p.x + Math.sin(p.turn) * LAMP.reach,
        y: (p.y ?? KERB) + LAMP.height - 0.15,
        z: p.z + Math.cos(p.turn) * LAMP.reach,
      });
    }
    const material = createFurnitureMaterial(this.nightGlow);
    const make = (geometry: BufferGeometry, m: Material, capacity: number): InstancedMesh => {
      const mesh = new InstancedMesh(geometry, m, Math.max(1, capacity));
      mesh.frustumCulled = false;
      mesh.count = 0;
      scene.add(mesh);
      return mesh;
    };
    const trees = createTreeMaterial();
    const signs = createSignMaterial(this.clock, this.nightGlow);
    for (const kind of PROP_KINDS) {
      const count = this.props.filter((p) => p.kind === kind).length;
      const makeOne = (geometry: BufferGeometry): InstancedMesh => {
        if (!SIGNS.has(kind)) return make(geometry, isTree(kind) ? trees : material, count);
        const own = (size: number) =>
          new InstancedBufferAttribute(new Float32Array(count * size), size);
        geometry.setAttribute('aPhase', own(1));
        geometry.setAttribute('aCell', own(4));
        return make(geometry, signs, count);
      };
      const simpler = simplerShapes(kind);
      const [least, ...rest] = simpler;
      // Without a real graphics chip a tree is its middle shape even from close by.
      const plain = !realLight && isTree(kind) ? least : undefined;
      this.simpler.set(
        kind,
        (plain ? rest : simpler).map(({ from, geometry }, i) => {
          const mesh = makeOne(geometry);
          mesh.name = `street-${kind}-${i + 1}`;
          mesh.castShadow = isTree(kind) && i === 0;
          this.castNear(mesh);
          return { from, mesh };
        }),
      );
      const mesh = makeOne(plain?.geometry ?? propGeometry(kind));
      mesh.castShadow = !CASTS_NONE.has(kind);
      this.castNear(mesh);
      mesh.receiveShadow = true;
      mesh.name = `street-${kind}`;
      this.meshes.set(kind, mesh);
    }
    this.awnings = make(awningGeometry(), material, this.shops.length);
    this.awnings.castShadow = true;
    // The light a lamp throws on the ground: a soft disc, only there at night.
    this.pools = make(
      new CircleGeometry(4.2, 20).rotateX(-Math.PI / 2),
      lightPool(),
      this.meshes.get('lamp')?.instanceMatrix.count ?? 0,
    );
    this.pools.visible = false;
    this.pools.name = 'street-lamp-pools';
    this.signs = new ShopSigns(scene, Math.max(1, this.shops.length));
    this.fronts = new ShopFronts(scene, Math.max(1, this.shops.length));
  }

  setNight(night: number, hour: number): void {
    this.nightGlow.value = night;
    this.pools.visible = !this.realLight && night > 0.05;
    (this.pools.material as MeshBasicNodeMaterial).opacity = 0.34 * night;
    this.signs.setNight(night);
    this.fronts.set(night, hour);
  }

  /** Every lamp that stands and is near enough to matter, and the shops. */
  shine(into: LightGrid): void {
    if (this.nightGlow.value < 0.05) return;
    const { r, g, b } = LAMP_LIGHT;
    const on = this.nightGlow.value;
    for (const p of this.near) {
      if (p.kind !== 'lamp' || this.fallen.has(p)) continue;
      const light = this.lampLights.get(p);
      if (!light) continue;
      light.r = r * on;
      light.g = g * on;
      light.b = b * on;
      into.add(light);
    }
    this.fronts.shine(into);
    this.shineSignals(into);
    this.shineShelters(into);
  }

  private shineShelters(into: LightGrid): void {
    const { scratchLight: light } = this;
    const night = this.nightGlow.value;
    for (const p of this.near) {
      if (p.kind !== 'shelter' || this.fallen.has(p)) continue;
      light.x = p.x - Math.sin(p.turn) * 0.25;
      light.y = KERB + SHELTER.height - 0.2;
      light.z = p.z - Math.cos(p.turn) * 0.25;
      light.reach = SHELTER_LIGHT.reach;
      light.r = SHELTER_LIGHT.r * night;
      light.g = SHELTER_LIGHT.g * night;
      light.b = SHELTER_LIGHT.b * night;
      into.add(light);
    }
  }

  /** The colour that the signals around you throw on the road. */
  private shineSignals(into: LightGrid): void {
    const { at, scratchLight: light } = this;
    if (!at) return;
    for (const p of this.near) {
      if (p.kind !== 'signal' || !p.face || this.fallen.has(p)) continue;
      if (distance(p, at) > SIGNALS_SHINE) continue;
      const [r, g, b] = SIGNAL_COLOURS[lampAt(this.clock.value, p.face.phase)];
      const [ax, az] = [Math.cos(p.turn), -Math.sin(p.turn)];
      light.x = p.x - ax * ARM.head + Math.sin(p.turn) * 0.6;
      light.y = ARM.height - 0.2;
      light.reach = SIGNAL_REACH;
      light.z = p.z - az * ARM.head + Math.cos(p.turn) * 0.6;
      light.r = r * this.nightGlow.value;
      light.g = g * this.nightGlow.value;
      light.b = b * this.nightGlow.value;
      into.add(light);
    }
  }

  /** The clock the server's traffic goes by. */
  setClock(matchSeconds: number): void {
    this.clock.value = matchSeconds % CYCLE;
  }

  /**
   * Lets only those things into a shadow map that can throw a shadow into it. Why: they are one mesh,
   * so three.js would draw a whole district of them for the few metres around you.
   */
  private castNear(mesh: InstancedMesh): void {
    const aways: number[] = [];
    this.aways.set(mesh, aways);
    let all = 0;
    mesh.onBeforeShadow = (_renderer, _object, _camera, shadowCamera) => {
      const { right } = shadowCamera as OrthographicCamera;
      // How steeply the light falls: shadows are long, and come from far, when the sun is low.
      const steep = Math.max(0.2, shadowCamera.matrixWorld.elements[9] ?? 1);
      const reach = (right * Math.SQRT2 + HIGH) / steep + MOVED;
      const beyond = aways.findIndex((away) => away > reach);
      all = mesh.count;
      if (beyond >= 0) mesh.count = Math.min(all, beyond);
    };
    mesh.onAfterShadow = () => {
      mesh.count = all;
    };
  }

  /** Once a frame. `cars` are the moving ones; without `ahead` it is drawn all round. */
  update(
    viewer: { x: number; z: number; ahead?: Heading },
    dtSeconds: number,
    cars: Iterable<CrowdCar>,
  ): void {
    const { ahead } = viewer;
    this.time += dtSeconds;
    const changed = new Set<PropKind>();
    for (const car of cars) this.hit(car, changed);
    for (const [prop, f] of this.fallen) {
      const age = this.time - f.since;
      if (age < FALL_SECONDS + 0.1) changed.add(prop.kind);
      else if (age > BACK_AFTER && distance(prop, viewer) > BACK_CLEAR) {
        this.fallen.delete(prop);
        changed.add(prop.kind);
      }
    }
    if (!this.at || Math.hypot(viewer.x - this.at.x, viewer.z - this.at.z) > MOVED) {
      this.at = { x: viewer.x, z: viewer.z };
      this.near = this.props
        .map((p) => ({ p, away: distance(p, viewer) }))
        .filter(({ p, away }) => away < seenFrom(p.kind))
        .sort((a, b) => a.away - b.away)
        .map(({ p }) => p);
      this.ahead = ahead;
      for (const kind of PROP_KINDS) changed.add(kind);
      this.placeShops(this.shops.filter((s) => distance(s, viewer) < SEEN));
    } else if (ahead && this.ahead ? facing(ahead, this.ahead) < TURNED : ahead !== this.ahead) {
      this.ahead = ahead;
      for (const kind of PROP_KINDS) changed.add(kind);
    }
    for (const kind of changed) this.place(kind);
  }

  private hit(car: CrowdCar, changed: Set<PropKind>): void {
    if (Math.hypot(car.vx, car.vz) < KNOCK_SPEED) return;
    const fx = -Math.sin(car.yaw);
    const fz = -Math.cos(car.yaw);
    for (const p of this.near) {
      if (p.kind === 'grate') continue;
      const dx = p.x - car.x;
      const dz = p.z - car.z;
      if (Math.abs(dx) > car.length || Math.abs(dz) > car.length) continue;
      if (Math.abs(dx * fx + dz * fz) > car.length / 2 + KNOCK_REACH) continue;
      if (Math.abs(dx * -fz + dz * fx) > car.width / 2 + KNOCK_REACH) continue;
      if (this.fallen.has(p)) continue;
      this.fallen.set(p, { since: this.time, toward: Math.atan2(car.vx, car.vz) });
      changed.add(p.kind);
      this.onKnock?.(p.x, p.z, p.kind);
    }
  }

  private place(kind: PropKind): void {
    const fine = this.meshes.get(kind);
    if (!fine) return;
    const simpler = this.simpler.get(kind) ?? [];
    for (const mesh of [fine, ...simpler.map((s) => s.mesh)]) {
      mesh.count = 0;
      this.awaysOf(mesh).length = 0;
    }
    let n = 0;
    for (const p of this.near) {
      if (p.kind !== kind) continue;
      const away = this.at ? distance(p, this.at) : 0;
      if (away > ALL_ROUND && !this.isAhead(p, away)) continue;
      const f = this.fallen.get(p);
      this.dummy.position.set(p.x, p.y ?? KERB - 0.02, p.z);
      this.dummy.rotation.set(0, p.turn, 0);
      if (f) {
        // Tipped about the kerb, the way it was pushed: turn to face that way, tip, turn back.
        const t = Math.min(1, (this.time - f.since) / FALL_SECONDS);
        this.tilt.rotation.set(t * t * 1.5, f.toward, 0, 'YXZ');
        this.dummy.quaternion.premultiply(
          this.tilt.quaternion.multiply(this.undo(f.toward).quaternion),
        );
      }
      this.dummy.scale.setScalar(p.scale ?? 1);
      this.dummy.updateMatrix();
      this.dummy.scale.setScalar(1);
      const mesh = simpler.findLast((s) => away > s.from)?.mesh ?? fine;
      const i = mesh.count++;
      this.awaysOf(mesh).push(away);
      mesh.setMatrixAt(i, this.dummy.matrix);
      if (p.tint !== undefined) mesh.setColorAt(i, this.colour.setHex(p.tint));
      if (p.face) {
        mesh.geometry.getAttribute('aPhase').setX(i, p.face.phase);
        mesh.geometry.getAttribute('aCell').setXYZW(i, ...p.face.cell);
      }
      if (kind === 'lamp') {
        this.dummy.position.x += Math.sin(p.turn) * LAMP.reach;
        this.dummy.position.z += Math.cos(p.turn) * LAMP.reach;
        this.dummy.position.y = 0.04;
        this.dummy.scale.setScalar(f ? 0 : 1);
        this.dummy.updateMatrix();
        this.pools.setMatrixAt(n, this.dummy.matrix);
        this.dummy.scale.setScalar(1);
      }
      n++;
    }
    for (const mesh of [fine, ...simpler.map((s) => s.mesh)]) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      if (!SIGNS.has(kind)) continue;
      for (const name of ['aPhase', 'aCell'])
        (mesh.geometry.getAttribute(name) as InstancedBufferAttribute).needsUpdate = true;
    }
    if (kind !== 'lamp') return;
    this.pools.count = n;
    this.pools.instanceMatrix.needsUpdate = true;
  }

  private awaysOf(mesh: InstancedMesh): number[] {
    return this.aways.get(mesh) ?? [];
  }

  private isAhead(p: StreetProp, away: number): boolean {
    const { at, ahead } = this;
    if (!at || !ahead) return true;
    return facing({ x: (p.x - at.x) / away, z: (p.z - at.z) / away }, ahead) > AHEAD;
  }

  private readonly back = new Object3D();
  private undo(yaw: number): Object3D {
    this.back.rotation.set(0, -yaw, 0);
    return this.back;
  }

  private placeShops(shops: readonly Shopfront[]): void {
    shops.forEach((s, i) => {
      this.dummy.position.set(s.x, 0, s.z);
      this.dummy.rotation.set(0, s.turn, 0);
      this.dummy.scale.set(s.width, 1, 1);
      this.dummy.updateMatrix();
      this.awnings.setMatrixAt(i, this.dummy.matrix);
      this.awnings.setColorAt(i, this.colour.setHex(s.color));
    });
    this.dummy.scale.setScalar(1);
    this.awnings.count = shops.length;
    this.awnings.instanceMatrix.needsUpdate = true;
    if (this.awnings.instanceColor) this.awnings.instanceColor.needsUpdate = true;
    this.signs.place(shops);
    this.fronts.place(shops);
  }
}

const seenFrom = (kind: PropKind): number =>
  isTree(kind) ? TREES_SEEN : kind === 'lamp' || kind === 'signal' ? LAMPS_SEEN : SEEN;

const distance = (p: { x: number; z: number }, v: { x: number; z: number }): number =>
  Math.hypot(p.x - v.x, p.z - v.z);

/** 1 for the same direction, 0 for square to it, -1 for the opposite one. */
const facing = (a: Heading, b: Heading): number => a.x * b.x + a.z * b.z;

/** Warm, brightest in the middle, gone at the rim. */
function lightPool(): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({
    color: 0xffc27a,
    transparent: true,
    opacity: 0,
    blending: AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  const out = varying(positionGeometry.xz.length().div(4.2)).min(1);
  m.opacityNode = materialOpacity.mul(out.oneMinus().pow(1.6));
  return obeyBlackout(m);
}
