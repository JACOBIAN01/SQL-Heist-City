import { uniform } from 'three/tsl';
import { BoxGeometry, CylinderGeometry, Group, Mesh } from 'three';
import type { Scene } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createBakedColourMaterial } from '../render/bakedColourMaterial';
import { part } from '../render/bakedPart';
import type { StreetEffects } from '../render/StreetEffects';

/** Seconds: down to you, hovering while it lets go, away again. */
const DOWN = 1.1;
const HOVER = 0.5;
const AWAY = 1.2;
const DROP_HEIGHT = 2.6;
/** Where it comes from, as seen from the player (m). */
const FROM = { x: 9, y: 13, z: -7 };
const MOST = 6;

const BODY = mergeGeometries([
  part(new BoxGeometry(0.5, 0.12, 0.5), 0x2a2f38, [0, 0, 0]),
  part(new BoxGeometry(0.1, 0.06, 0.06), 0xff4a3a, [0, 0.02, 0.26], 0, 1),
  ...[-1, 1].flatMap((x) =>
    [-1, 1].map((z) =>
      part(new CylinderGeometry(0.26, 0.26, 0.015, 10), 0x8d949e, [x * 0.38, 0.08, z * 0.38]),
    ),
  ),
]);
const CASE = mergeGeometries([
  part(new BoxGeometry(0.46, 0.2, 0.3), 0x3d4a35, [0, 0, 0]),
  part(new BoxGeometry(0.48, 0.05, 0.32), 0xf2a33a, [0, 0.02, 0]),
]);
const MATERIAL = createBakedColourMaterial({
  name: 'drone',
  roughness: 0.6,
  metalness: 0.2,
  nightGlow: uniform(1),
  selfLight: 0.12,
});

type Place = { readonly x: number; readonly y: number; readonly z: number };

interface Drone {
  readonly root: Group;
  readonly box: Mesh;
  readonly to: () => Place | undefined;
  readonly last: { x: number; y: number; z: number };
  t: number;
  landed: boolean;
}

const ease = (t: number): number => t * t * (3 - 2 * t);

/**
 * A solved question for a gun or ammo is brought by a drone (45.3): everybody in the street sees
 * who just got something. Purely a show: the server gave the thing the moment the answer was right.
 */
export class DeliveryDrones {
  private readonly flying: Drone[] = [];

  constructor(
    private readonly scene: Scene,
    private readonly effects: Pick<StreetEffects, 'sparks' | 'dust'>,
  ) {}

  get count(): number {
    return this.flying.length;
  }

  /** `to` says where the receiver is now; undefined once they are gone. */
  send(to: () => Place | undefined): void {
    const at = to();
    if (!at) return;
    if (this.flying.length >= MOST) this.drop(0);
    const root = new Group();
    const box = new Mesh(CASE, MATERIAL);
    box.position.y = -0.22;
    root.add(new Mesh(BODY, MATERIAL), box);
    this.scene.add(root);
    this.flying.push({ root, box, to, last: { ...at }, t: 0, landed: false });
  }

  update(dtSeconds: number): void {
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const d = this.flying[i];
      if (!d) continue;
      d.t += dtSeconds;
      if (d.t >= DOWN + HOVER + AWAY) {
        this.drop(i);
        continue;
      }
      const at = d.t < DOWN + HOVER ? d.to() : undefined;
      if (at) Object.assign(d.last, { x: at.x, y: at.y, z: at.z });
      const out = d.t < DOWN ? 1 - ease(d.t / DOWN) : ease(Math.max(0, d.t - DOWN - HOVER) / AWAY);
      const side = d.t < DOWN ? 1 : -1;
      d.root.position.set(
        d.last.x + FROM.x * out * side,
        d.last.y + DROP_HEIGHT + FROM.y * out,
        d.last.z + FROM.z * out * side,
      );
      d.root.rotation.set(0.25 * out, d.t * 1.4, 0);
      const fallen = d.t - DOWN;
      if (fallen > 0 && !d.landed) {
        // The case falls into your hands.
        d.box.position.y = -0.22 - 4.9 * fallen * fallen;
        if (d.box.position.y < -1.5) {
          d.landed = true;
          d.box.visible = false;
          this.effects.sparks(d.last.x, d.last.y + 1.1, d.last.z, 10, 2.5);
          this.effects.dust(d.last.x, d.last.y + 0.1, d.last.z);
        }
      }
    }
  }

  private drop(index: number): void {
    const [d] = this.flying.splice(index, 1);
    d?.root.removeFromParent();
  }
}
