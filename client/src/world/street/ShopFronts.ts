import { BoxGeometry, InstancedBufferAttribute, InstancedMesh, Object3D, type Scene } from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import {
  Fn,
  If,
  attribute,
  float,
  mix,
  normalGeometry,
  positionGeometry,
  smoothstep,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { Vec3 } from '@heist/shared';
import type { Pane, Struck, Target } from '../../render/action/targets';
import { obeyBlackout } from '../../render/blackout';
import { lookIntoRoom } from '../../render/roomBehindGlass';
import { SOFT_ROUND, type LightGrid, type StreetLight } from '../../render/LightGrid';
import { SHOP_NAMES, type Shopfront } from './planStreet';
import { goodsOf, shopWalls } from './shopGoods';
import { chanceOf, neonOf, wordAt, wordCell } from './ShopSigns';

/** The front stands this far out of the wall, under the awning. */
const FRONT = { height: 2.68, thick: 0.16, narrower: 0.5 } as const;
const ROOM_DEPTH = 4.6;
/** Below this is a wall, and round the glass a frame (m). */
const RISER = 0.42;
const FRAME = 0.07;
const DOOR = 1.05;
/** The lights over door and windows are this high (m). */
const TOP_LIGHT = 0.55;
/** Panes of a front: the door and two windows, and the lights over each of them. */
const PANES = 6;

/** What falls on the pavement from a lit window, and from the sign above it. */
const WINDOW_LIGHT = { reach: 9, r: 40, g: 31, b: 19 } as const;
const doorRight = (s: Shopfront): boolean => chanceOf(s, 10) > 0.5;

const SIGN_LIGHT = { reach: 8, strength: 13 } as const;

/** Whereabouts on a front something is. */
export interface FrontPart {
  readonly is: 'frame' | 'glass';
  /** Which pane, and where its edges are: along the front from its middle, and up (m). */
  readonly pane: number;
  readonly left: number;
  readonly right: number;
  readonly foot: number;
  readonly top: number;
}

/** What is at `x` (m from the middle, to the right) and `y` of a front: the shader's sums again. */
export function frontPart(width: number, doorRight: boolean, x: number, y: number): FrontPart {
  const side = doorRight ? 1 : -1;
  const doorX = width / 2 - x * side;
  const wide = (width - DOOR) / 2;
  const window = Math.max(0, Math.min(1, Math.floor((doorX - DOOR) / wide)));
  const [from, to] = doorX < DOOR ? [0, DOOR] : [DOOR + window * wide, DOOR + (window + 1) * wide];
  const over = y > FRONT.height - TOP_LIGHT;
  const foot = over ? FRONT.height - TOP_LIGHT : doorX < DOOR ? 0.22 : RISER;
  const top = over ? FRONT.height : FRONT.height - TOP_LIGHT;
  const edge = Math.min(doorX - from, to - doorX, top - y);
  const inFrame = edge < FRAME || y < foot || (over && y - foot < FRAME);
  const [a, b] = [(width / 2 - from - FRAME) * side, (width / 2 - to + FRAME) * side];
  return {
    is: inFrame ? 'frame' : 'glass',
    pane: (doorX < DOOR ? 0 : window + 1) + (over ? 3 : 0),
    left: Math.min(a, b),
    right: Math.max(a, b),
    foot: over ? foot + FRAME : foot,
    top: top - FRAME,
  };
}

/** Share of the shops that are open, by the hour. */
export function shopsOpen(hour: number): number {
  if (hour >= 8 && hour < 20) return 1;
  if (hour >= 20) return 1 - (hour - 20) * 0.17;
  return hour < 2 ? 0.32 - hour * 0.06 : 0.2 + Math.max(0, hour - 6) * 0.4;
}

/**
 * The ground floor of a shop: a painted frame with a door and glass, and behind it a room with
 * shelves full of things, worked out in the shader. One draw call for all shops.
 */
export class ShopFronts implements Target {
  readonly mesh: InstancedMesh;
  private readonly night = uniform(0);
  /**
   * Width (m), a number of its own, 1 when open, and 1 when the door is on the right plus two for
   * the first broken pane, four for the second and so on.
   */
  private readonly what: InstancedBufferAttribute;
  private readonly tint: InstancedBufferAttribute;
  private readonly paint: InstancedBufferAttribute;
  private readonly dummy = new Object3D();
  private readonly lights: StreetLight[] = [];
  private shops: readonly Shopfront[] = [];
  /** By shop: the sum the shader reads its broken panes from. */
  private readonly smashed = new Map<Shopfront, number>();
  private open = 1;

  constructor(scene: Scene, capacity: number) {
    const geometry = new BoxGeometry(1, FRONT.height, FRONT.thick).translate(
      0,
      FRONT.height / 2,
      FRONT.thick / 2,
    );
    const own = (size: number) =>
      new InstancedBufferAttribute(new Float32Array(capacity * size), size);
    this.what = own(4);
    this.tint = own(4);
    this.paint = own(3);
    geometry.setAttribute('aShop', this.what);
    geometry.setAttribute('aTint', this.tint);
    geometry.setAttribute('aPaint', this.paint);
    this.mesh = new InstancedMesh(geometry, this.material(), capacity);
    this.mesh.name = 'shop-fronts';
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  private material(): MeshStandardNodeMaterial {
    const material = new MeshStandardNodeMaterial({ name: 'shop', metalness: 0 });
    const shop = varying(attribute<'vec4'>('aShop', 'vec4'));
    const look = varying(attribute<'vec4'>('aTint', 'vec4'));
    const tint = look.xyz;
    const paint = varying(attribute<'vec3'>('aPaint', 'vec3'));
    const width = shop.x;
    const x = positionGeometry.x.mul(width).toVar();
    const y = positionGeometry.y.toVar();

    // The parts of the front. `doorX` runs from the hinge side of the door.
    const side = shop.w.add(0.01).mod(2).floor().mul(2).sub(1);
    const doorX = width.div(2).sub(x.mul(side)).toVar();
    const inDoor = doorX.lessThan(DOOR);
    const pane = width.sub(DOOR).div(2);
    const paneX = doorX.sub(DOOR).mod(pane).toVar();
    const near = (a: Node<'float'>, b: Node<'float'> | number) => a.sub(b).abs();
    const frameX = inDoor.select(
      near(doorX, 0).min(near(doorX, DOOR)),
      paneX.min(near(paneX, pane)),
    );
    const fromEdge = frameX
      .min(near(y, FRONT.height))
      .min(near(y, FRONT.height - TOP_LIGHT))
      .toVar();
    const wall = inDoor.select(y.lessThan(0.22), y.lessThan(RISER));
    const front = normalGeometry.z.greaterThan(0.5);
    const glass = front.and(fromEdge.greaterThan(FRAME)).and(wall.not());
    const which = inDoor
      .select(float(0), doorX.sub(DOOR).div(pane).floor().clamp(0, 1).add(1))
      .add(y.greaterThan(FRONT.height - TOP_LIGHT).select(3, 0));
    const broken = shop.w
      .add(0.01)
      .div(which.add(1).exp2())
      .floor()
      .mod(2)
      .greaterThan(0.5)
      .toVar();
    const handle = doorX
      .greaterThan(DOOR - 0.2)
      .and(doorX.lessThan(DOOR - 0.15))
      .and(near(y, 1.1).lessThan(0.22))
      .and(front);

    const sign = wordAt(
      vec2(...wordCell('OPEN')),
      vec2(doorX.sub(DOOR + 0.28).div(0.95), y.sub(1.72).div(0.24)).clamp(0, 1),
    ).toVar();
    const seen = Fn(() => {
      const out = vec4(0).toVar();
      If(glass, () => {
        out.assign(shopRoom(vec2(x, y.sub(FRONT.height / 2)), width, shop.y, tint, look.w));
      });
      return out;
    })().toVar();

    const wood = paint.mul(0.7).add(0.02);
    // Panels under the glass, so that the wall is not one flat colour.
    const groove = smoothstep(0, 0.02, near(y, RISER - 0.09).min(near(y, 0.08)))
      .mul(0.4)
      .add(0.6);
    material.colorNode = handle.select(
      vec3(0.75, 0.68, 0.5),
      glass.select(seen.rgb.mul(0.22), wood.mul(groove)),
    );
    material.roughnessNode = glass.select(
      broken.select(float(1), float(0.05)),
      handle.select(0.3, 0.55),
    );
    const light = mix(0.05, 1, shop.z).mul(mix(0.3, 0.36, this.night));
    const open = tint
      .mul(sign.r.mul(1.8).add(sign.g.mul(0.15)))
      .mul(shop.z)
      .mul(broken.select(float(0), float(1)))
      .mul(this.night.mul(0.7).add(0.3));
    (material as unknown as { emissiveNode: Node }).emissiveNode = glass.select(
      seen.rgb.mul(light).add(open),
      vec3(0),
    );
    return obeyBlackout(material);
  }

  set(night: number, hour: number): void {
    this.night.value = night;
    const open = shopsOpen(hour);
    if (Math.abs(open - this.open) < 0.02) return;
    this.open = open;
    this.place(this.shops);
  }

  place(shops: readonly Shopfront[]): void {
    this.shops = shops;
    this.lights.length = 0;
    shops.forEach((s, i) => {
      const width = s.width - FRONT.narrower;
      this.dummy.position.set(s.x, 0, s.z);
      this.dummy.rotation.set(0, s.turn, 0);
      this.dummy.scale.set(width, 1, 1);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      const open = chanceOf(s, 8) < this.open;
      this.what.setXYZW(i, width, chanceOf(s, 9), open ? 1 : 0, this.doorAndPanes(s));
      const tint = neonOf(s);
      this.tint.setXYZW(i, tint.r, tint.g, tint.b, goodsOf(SHOP_NAMES[s.name] ?? ''));
      this.paint.setXYZ(
        i,
        ((s.color >> 16) & 255) / 255,
        ((s.color >> 8) & 255) / 255,
        (s.color & 255) / 255,
      );
      const nx = Math.sin(s.turn);
      const nz = Math.cos(s.turn);
      if (open)
        this.lights.push({
          ...WINDOW_LIGHT,
          x: s.x + nx * 0.3,
          y: 1.9,
          z: s.z + nz * 0.3,
          dx: nx * 0.86,
          dy: -0.5,
          dz: nz * 0.86,
          edge: 0.05,
          core: 0.8,
          mains: true,
        });
      this.lights.push({
        x: s.x + nx * 0.9,
        y: 3.5,
        z: s.z + nz * 0.9,
        reach: SIGN_LIGHT.reach,
        r: tint.r * SIGN_LIGHT.strength,
        g: tint.g * SIGN_LIGHT.strength,
        b: tint.b * SIGN_LIGHT.strength,
        ...SOFT_ROUND,
        mains: true,
      });
    });
    this.mesh.count = shops.length;
    for (const a of [this.mesh.instanceMatrix, this.what, this.tint, this.paint])
      a.needsUpdate = true;
  }

  private doorAndPanes(s: Shopfront): number {
    return (doorRight(s) ? 1 : 0) + (this.smashed.get(s) ?? 0) * 2;
  }

  strike(from: Vec3, way: Vec3, reach: number): Struck | undefined {
    let best: Struck | undefined;
    this.shops.forEach((s) => {
      if (Math.abs(s.x - from.x) + Math.abs(s.z - from.z) > reach + s.width) return;
      const [nx, nz] = [Math.sin(s.turn), Math.cos(s.turn)];
      const against = -(way.x * nx + way.z * nz);
      if (against < 0.01) return;
      const [rx, rz] = [from.x - s.x, from.z - s.z];
      const far = (rx * nx + rz * nz - FRONT.thick) / against;
      if (far < 0 || far > (best?.far ?? reach)) return;
      const y = from.y + way.y * far;
      const x = (rx + way.x * far) * nz - (rz + way.z * far) * nx;
      const width = s.width - FRONT.narrower;
      if (y < 0 || y > FRONT.height || Math.abs(x) > width / 2) return;
      const part = frontPart(width, doorRight(s), x, y);
      best = {
        far,
        x: from.x + way.x * far,
        y,
        z: from.z + way.z * far,
        nx,
        ny: 0,
        nz,
        stuff: part.is === 'glass' ? 'glass' : 'wood',
        ...(part.is === 'glass' ? { pane: this.pane(s, part) } : {}),
      };
    });
    return best;
  }

  panesNear(at: Vec3, radius: number): Pane[] {
    const out = new Map<string, Pane>();
    this.shops.forEach((s) => {
      if (Math.hypot(s.x - at.x, s.z - at.z) > radius) return;
      const width = s.width - FRONT.narrower;
      const wide = (width - DOOR) / 2;
      for (const from of [DOOR / 2, DOOR + wide / 2, DOOR + wide * 1.5])
        for (const y of [1.2, FRONT.height - TOP_LIGHT / 2]) {
          const x = (width / 2 - from) * (doorRight(s) ? 1 : -1);
          const pane = this.pane(s, frontPart(width, doorRight(s), x, y));
          if (!pane.broken) out.set(pane.key, pane);
        }
    });
    return [...out.values()];
  }

  private pane(s: Shopfront, part: FrontPart): Pane {
    const [nx, nz] = [Math.sin(s.turn), Math.cos(s.turn)];
    const middle = (part.left + part.right) / 2;
    const bit = 2 ** (part.pane % PANES);
    const isBroken = () => Math.floor((this.smashed.get(s) ?? 0) / bit) % 2 === 1;
    return {
      key: `shop:${s.x}:${s.z}:${part.pane}`,
      x: s.x + nx * FRONT.thick + nz * middle,
      y: (part.foot + part.top) / 2,
      z: s.z + nz * FRONT.thick - nx * middle,
      ax: nz,
      az: -nx,
      nx,
      nz,
      wide: part.right - part.left,
      tall: part.top - part.foot,
      colour: 0xcfe2dc,
      holds: 3,
      flat: true,
      get broken() {
        return isBroken();
      },
      setBroken: (broken) => {
        if (broken === isBroken()) return;
        this.smashed.set(s, (this.smashed.get(s) ?? 0) + (broken ? bit : -bit));
        // Only the shops near you are drawn; the others are set when they are placed.
        const i = this.shops.indexOf(s);
        if (i < 0) return;
        this.what.setW(i, this.doorAndPanes(s));
        this.what.needsUpdate = true;
      },
    };
  }

  shine(into: LightGrid): void {
    if (this.night.value < 0.3) return;
    for (const light of this.lights) into.add(light);
  }
}

/** The room behind the glass: shelves of goods round the walls, tiles, a lit ceiling, a display. */
function shopRoom(
  pane: Node<'vec2'>,
  width: Node<'float'>,
  own: Node<'float'>,
  tint: Node<'vec3'>,
  sells: Node<'float'>,
): Node<'vec4'> {
  const { at, look } = lookIntoRoom(pane, { width, height: FRONT.height, depth: ROOM_DEPTH });
  const up = at.y.add(FRONT.height / 2).toVar();
  const chance = (a: Node<'float'>, b: Node<'float'>) =>
    a.mul(127.1).add(b.mul(311.7)).add(own.mul(74.7)).sin().mul(43758.5453).fract();
  /** Things in their own colours, some of them the shop's. */
  const goods = (n: Node<'float'>) =>
    mix(
      vec3(n.mul(9.7).fract(), n.mul(23.3).fract(), n.mul(41.9).fract()).mul(0.7).add(0.15),
      tint,
      n.mul(5.3).fract().mul(0.3),
    );
  const back = at.z.greaterThan(ROOM_DEPTH - 0.01);
  const along = back.select(at.x, at.z.add(at.x.sign().mul(9))).toVar();
  const walls = shopWalls({ along, up, back, sells, own, tint });
  const tiles = at.x.div(0.4).floor().add(at.z.div(0.4).floor()).mod(2);
  const floor = mix(vec3(0.34, 0.31, 0.28), vec3(0.62, 0.58, 0.52), tiles);
  const tube = at.x.div(1.3).fract().sub(0.5).abs().lessThan(0.07).and(at.z.mod(1.6).lessThan(1.2));
  const ceiling = tube.select(vec3(2.6, 2.4, 2.1), vec3(0.55, 0.52, 0.47));
  const room = up
    .lessThan(0.01)
    .select(floor, up.greaterThan(FRONT.height - 0.01).select(ceiling, walls))
    .mul(at.z.div(ROOM_DEPTH).mul(0.35).oneMinus())
    .mul(vec3(1.08, 0.97, 0.82));

  // In the window: a low table with bigger things on it.
  const step = pane.add(look.xy.div(look.z).mul(0.45)).toVar();
  const high = step.y.add(FRONT.height / 2);
  const spot = step.x.div(0.52).floor();
  const m = chance(spot, float(77)).toVar();
  const from = vec2(step.x.div(0.52).fract().sub(0.5).mul(0.52), high.sub(0.62)).toVar();
  const tall = m.mul(0.34).add(0.16);
  const round = m.mul(11).fract().greaterThan(0.5);
  const inside = round.select(
    vec2(from.x, from.y.sub(tall.mul(0.6)))
      .length()
      .lessThan(tall.mul(0.6)),
    from.x.abs().lessThan(0.17).and(from.y.lessThan(tall)).and(from.y.greaterThan(0)),
  );
  /** Who cooks, washes or cuts hair puts nothing in the window. */
  const displays = sells.lessThan(2.5).or(sells.sub(5.5).abs().lessThan(1));
  const table = high.lessThan(0.62).and(displays);
  const shown = goods(m).mul(from.y.mul(1.3).add(0.55)).mul(1.15);
  return vec4(
    table.select(
      vec3(0.42, 0.33, 0.24).mul(high.add(0.35)),
      inside.and(m.greaterThan(0.2)).and(displays).select(shown, room),
    ),
    1,
  );
}
