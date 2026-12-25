import {
  AdditiveBlending,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  Sprite,
  Vector3,
} from 'three';
import { SpriteNodeMaterial } from 'three/webgpu';
import { float, instancedDynamicBufferAttribute } from 'three/tsl';
import {
  BANK_LAYOUTS,
  findAnchor,
  type BankLayout,
  type GameMap,
  type VaultView,
} from '@heist/shared';
import { noMotion } from '../../render/noMotion';
import type { BankMaterials } from './bankMaterials';
import { BOLTS, buildVaultDoor, poseVaultDoor, type VaultDoorRig } from './VaultDoor';
import { CRACKING, LOCKED, OPEN, buildKeypad, type Keypad } from './VaultKeypad';
import { VaultDoorAnimation, type VaultEffect } from './vaultAnimation';
import { cashShelves, depositWalls } from './vaultFittings';

/** Sparks and dust: a small pool of glowing points that fly and fall. */
class Particles {
  readonly points: Sprite;
  private readonly attributes: readonly [InstancedBufferAttribute, InstancedBufferAttribute];
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly vel: Float32Array;
  private readonly life: Float32Array;
  private readonly tint: Float32Array;
  private next = 0;

  constructor(private readonly count = 160) {
    this.pos = new Float32Array(count * 3);
    this.col = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.tint = new Float32Array(count * 3);
    const attribute = (array: Float32Array) =>
      new InstancedBufferAttribute(array, 3).setUsage(DynamicDrawUsage);
    this.attributes = [attribute(this.pos), attribute(this.col)];
    const [at, colour] = this.attributes;
    const material = new SpriteNodeMaterial({
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    material.positionNode = instancedDynamicBufferAttribute<'vec3'>(at, 'vec3');
    material.scaleNode = float(0.07);
    material.colorNode = instancedDynamicBufferAttribute<'vec3'>(colour, 'vec3').toVarying();
    material.mrtNode = noMotion();
    this.points = new Sprite(material);
    this.points.count = count;
    this.points.frustumCulled = false;
  }

  burst(kind: VaultEffect['kind'], from: readonly Vector3[], n: number): void {
    for (let i = 0; i < n; i++) {
      const p = from[Math.floor(Math.random() * from.length)];
      if (!p) return;
      const k = this.next;
      this.next = (this.next + 1) % this.count;
      this.pos.set([p.x, p.y, p.z], k * 3);
      const spark = kind === 'sparks';
      const speed = spark ? 2 + Math.random() * 3 : 0.4 + Math.random() * 0.6;
      this.vel.set(
        [
          (Math.random() - 0.5) * speed,
          (spark ? 1 : 0.3) * Math.random() * speed,
          (Math.random() - 0.5) * speed,
        ],
        k * 3,
      );
      this.life[k] = spark ? 0.5 + Math.random() * 0.4 : 1 + Math.random() * 0.6;
      this.tint.set(spark ? [1, 0.6 + Math.random() * 0.3, 0.2] : [0.35, 0.33, 0.3], k * 3);
    }
  }

  update(dt: number): void {
    let any = false;
    for (let k = 0; k < this.count; k++) {
      const life = this.life[k] ?? 0;
      if (life <= 0) {
        this.col.set([0, 0, 0], k * 3);
        continue;
      }
      any = true;
      this.life[k] = life - dt;
      const i = k * 3;
      this.vel[i + 1] = (this.vel[i + 1] ?? 0) - 9.8 * dt * (this.tint[i] === 1 ? 1 : 0.1);
      for (let a = 0; a < 3; a++)
        this.pos[i + a] = (this.pos[i + a] ?? 0) + (this.vel[i + a] ?? 0) * dt;
      const fade = Math.min(1, life * 2);
      for (let a = 0; a < 3; a++) this.col[i + a] = (this.tint[i + a] ?? 0) * fade;
    }
    this.points.visible = any;
    for (const a of this.attributes) a.needsUpdate = true;
  }
}

interface VaultPieces {
  readonly id: string;
  /** Holds all of this vault's art. */
  readonly holder: Group;
  readonly rig: VaultDoorRig;
  /** Made when the server first says how many locks the vault has. */
  animation: VaultDoorAnimation | undefined;
  keypad: Keypad | undefined;
  /** Where the keypad hangs and which way it faces. */
  readonly keypadAt: { x: number; y: number; z: number };
  readonly facing: Vector3;
  readonly particles: Particles;
  pending: VaultEffect[];
  crackFlashUntil: number;
  open: boolean;
}

/**
 * Every vault on the map as it looks and moves: the round door, the keypad,
 * deposit boxes and cash shelves inside.
 * Cracking a lock turns the wheel, draws that lock's bolts and throws sparks;
 * the last lock spins the wheel, draws every bolt and swings the door open in
 * a puff of dust. Art only: the server has opened the door the moment the
 * lock fell.
 */
export class VaultArt {
  readonly root = new Group();
  private readonly vaults: VaultPieces[] = [];

  constructor(
    map: GameMap,
    private readonly materials: BankMaterials,
    layouts: ReadonlyMap<number, BankLayout> = BANK_LAYOUTS,
  ) {
    this.root.name = 'vaults';
    for (const v of map.vaults ?? []) {
      const door = map.doors?.find((d) => d.id === v.doorId)?.box;
      const console_ = findAnchor(map, v.consoleId);
      if (!door || !console_) continue;
      const rig = buildVaultDoor(door, console_, materials);
      const layout = layouts.get(v.tier);
      // Everything of one vault in one group, tagged with its bank and storey so BankLod can
      // leave it out while nobody is near enough to see it.
      const holder = new Group();
      holder.name = `vault-art-${v.id}`;
      holder.userData = {
        bankTier: v.tier,
        fine: true,
        storey: Math.round(door.minY / (layout?.storeyHeight ?? 3)),
      };
      this.root.add(holder);
      holder.add(rig.root);
      const spec = layout?.vaults?.find((s) => v.id.endsWith(`:${s.id}`));
      const site = map.banks?.find((b) => b.tier === v.tier);
      if (spec && site) {
        const floorY = spec.storey * (layout?.storeyHeight ?? 3);
        holder.add(
          depositWalls(spec.fittings?.depositBoxes ?? [], site, floorY, materials),
          cashShelves(spec.fittings?.cashShelves ?? [], site, floorY, materials),
        );
      }
      // The keypad hangs on the wall beside the door, on the console side, clear of its frame.
      const doorX = (door.minX + door.maxX) / 2;
      const doorZ = (door.minZ + door.maxZ) / 2;
      const normalAlongX = door.maxX - door.minX < door.maxZ - door.minZ;
      const facing = normalAlongX
        ? new Vector3(Math.sign(console_.x - doorX) || 1, 0, 0)
        : new Vector3(0, 0, Math.sign(console_.z - doorZ) || 1);
      const along = normalAlongX ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0);
      const halfSpan = Math.max(door.maxX - door.minX, door.maxZ - door.minZ) / 2;
      const keypadAt = {
        x: doorX + along.x * (halfSpan + 0.52) + facing.x * 0.1,
        y: door.minY + 1.3,
        z: doorZ + along.z * (halfSpan + 0.52) + facing.z * 0.1,
      };
      const particles = new Particles();
      holder.add(particles.points);
      this.vaults.push({
        id: v.id,
        holder,
        rig,
        animation: undefined,
        keypad: undefined,
        keypadAt,
        facing,
        particles,
        pending: [],
        crackFlashUntil: -Infinity,
        open: false,
      });
    }
  }

  /** The server's vault progress (on join and every time a lock opens). */
  onVaults(views: readonly VaultView[], now: number): void {
    for (const view of views) {
      const v = this.find(view.id);
      if (!v) continue;
      if (!v.animation || v.animation.locks !== view.locks) {
        // The lock count is a setting: the door's story and the keypad's lights follow it.
        v.animation = new VaultDoorAnimation(view.locks, BOLTS);
        if (v.keypad) v.holder.remove(v.keypad.group);
        v.keypad = buildKeypad(v.keypadAt, v.facing, view.locks, this.materials);
        v.holder.add(v.keypad.group);
      }
      const effects = v.animation.observe(view.opened, now);
      if (effects.length > 0) v.crackFlashUntil = now + 0.6;
      v.pending.push(...effects);
      this.paintKeypad(v, view.opened, view.locks);
    }
  }

  /** Every frame: move the doors and run the particles. */
  update(now: number, dt: number): void {
    for (const v of this.vaults) {
      if (v.animation) poseVaultDoor(v.rig, v.animation.pose(now));
      for (const e of v.pending.filter((p) => p.at <= now))
        v.particles.burst(e.kind, v.rig.rim, e.kind === 'sparks' ? 50 : 70);
      v.pending = v.pending.filter((p) => p.at > now);
      v.particles.update(dt);
      if (v.keypad && now < v.crackFlashUntil) v.keypad.screen.emissive.setHex(CRACKING);
      else if (v.keypad && v.animation) v.keypad.screen.emissive.setHex(v.open ? OPEN : LOCKED);
    }
  }

  private paintKeypad(v: VaultPieces, opened: number, locks: number): void {
    v.open = opened >= locks;
    v.keypad?.leds.forEach((led, i) => led.emissive.setHex(i < opened ? OPEN : 0x000000));
  }

  private find(id: string): VaultPieces | undefined {
    return this.vaults.find((v) => v.id === id);
  }
}
