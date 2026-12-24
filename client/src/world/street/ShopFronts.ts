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
import { obeyBlackout } from '../../render/blackout';
import { lookIntoRoom } from '../../render/roomBehindGlass';
import type { LightGrid, StreetLight } from '../../render/LightGrid';
import type { Shopfront } from './planStreet';
import { chanceOf, neonOf, wordAt, wordCell } from './ShopSigns';

/** The front stands this far out of the wall, under the awning. */
const FRONT = { height: 2.68, thick: 0.16, narrower: 0.5 } as const;
const ROOM_DEPTH = 4.6;
/** Below this is a wall, and round the glass a frame (m). */
const RISER = 0.42;
const FRAME = 0.07;
const DOOR = 1.05;

/** What falls on the pavement from a lit window, and from the sign above it. */
const WINDOW_LIGHT = { reach: 9, r: 40, g: 31, b: 19 } as const;
const SIGN_LIGHT = { reach: 8, strength: 13 } as const;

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
export class ShopFronts {
  readonly mesh: InstancedMesh;
  private readonly night = uniform(0);
  /** Width (m), a number of its own, 1 when open, 1 when the door is on the right. */
  private readonly what: InstancedBufferAttribute;
  private readonly tint: InstancedBufferAttribute;
  private readonly paint: InstancedBufferAttribute;
  private readonly dummy = new Object3D();
  private readonly lights: StreetLight[] = [];
  private shops: readonly Shopfront[] = [];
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
    this.tint = own(3);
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
    const tint = varying(attribute<'vec3'>('aTint', 'vec3'));
    const paint = varying(attribute<'vec3'>('aPaint', 'vec3'));
    const width = shop.x;
    const x = positionGeometry.x.mul(width).toVar();
    const y = positionGeometry.y.toVar();

    // The parts of the front. `doorX` runs from the hinge side of the door.
    const side = shop.w.mul(2).sub(1);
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
      .min(near(y, FRONT.height - 0.55))
      .toVar();
    const wall = inDoor.select(y.lessThan(0.22), y.lessThan(RISER));
    const front = normalGeometry.z.greaterThan(0.5);
    const glass = front.and(fromEdge.greaterThan(FRAME)).and(wall.not());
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
        out.assign(shopRoom(vec2(x, y.sub(FRONT.height / 2)), width, shop.y, tint));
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
    material.roughnessNode = glass.select(float(0.05), handle.select(0.3, 0.55));
    const light = mix(0.05, 1, shop.z).mul(mix(0.3, 0.42, this.night));
    const open = tint
      .mul(sign.r.mul(1.8).add(sign.g.mul(0.15)))
      .mul(shop.z)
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
      this.what.setXYZW(i, width, chanceOf(s, 9), open ? 1 : 0, chanceOf(s, 10) > 0.5 ? 1 : 0);
      const tint = neonOf(s);
      tint.toArray(this.tint.array, i * 3);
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
        dx: 0,
        dy: -1,
        dz: 0,
        edge: -3,
        core: -2,
        mains: true,
      });
    });
    this.mesh.count = shops.length;
    for (const a of [this.mesh.instanceMatrix, this.what, this.tint, this.paint])
      a.needsUpdate = true;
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
  // Shelves: a board every 45 cm, on it things of their own height and colour.
  const row = up.div(0.45).floor();
  const inRow = up.div(0.45).fract();
  const thing = along.div(0.17).floor();
  const n = chance(thing, row).toVar();
  const inThing = along.div(0.17).fract().sub(0.5).abs();
  const stands = inRow
    .lessThan(n.mul(0.55).add(0.3))
    .and(inThing.lessThan(n.mul(3).fract().mul(0.16).add(0.32)))
    .and(n.greaterThan(0.12));
  const shelf = stands.select(goods(n), vec3(0.3, 0.24, 0.18).mul(inRow.mul(0.6).add(0.4)));
  const walls = inRow
    .greaterThan(0.93)
    .select(vec3(0.55, 0.43, 0.3), shelf)
    .mul(up.lessThan(2.25).select(1, 0.7));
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
  const table = high.lessThan(0.62);
  const shown = goods(m).mul(from.y.mul(1.3).add(0.55)).mul(1.15);
  return vec4(
    table.select(
      vec3(0.42, 0.33, 0.24).mul(high.add(0.35)),
      inside.and(m.greaterThan(0.2)).select(shown, room),
    ),
    1,
  );
}
