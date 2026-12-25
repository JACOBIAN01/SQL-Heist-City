import type { Scene } from 'three';
import type { Vec3 } from '@heist/shared';
import type { GunPlace } from '../entities/CharacterRig';
import { Casings } from './Casings';
import type { StreetEffects } from './StreetEffects';

/** Further from the camera than this (m) nobody sees a gun's brass. */
const SEEN = 90;

/** What is behind a bullet, against a pistol's: how soon glass gives way, and how large the hole is. */
const FORCE: Readonly<Record<string, number>> = { rifle: 1.4, sniper: 3 };
export const forceOf = (weapon: string | undefined): number => FORCE[weapon ?? ''] ?? 1;

/** How hard each gun blows, against a pistol, and the size of its cases against a rifle's. */
const GUNS = {
  pistol: { blast: 1, brass: { thick: 0.85, long: 0.45 } },
  smg: { blast: 1, brass: { thick: 0.85, long: 0.45 } },
  shotgun: { blast: 2.4, brass: { thick: 1.6, long: 1.3 } },
  rifle: { blast: 1.6, brass: { thick: 1, long: 1 } },
  // The bolt is worked by hand, later.
  sniper: { blast: 2.6, brass: undefined },
} as { readonly pistol: GunFire } & Readonly<Record<string, GunFire>>;
interface GunFire {
  readonly blast: number;
  readonly brass: { readonly thick: number; readonly long: number } | undefined;
}

/**
 * What a gun does where it is fired (42.1, 62.2): its flash, its smoke, and the brass it throws.
 * What its bullets do is Impacts' business.
 */
export class Gunfire {
  readonly casings: Casings;

  constructor(
    scene: Scene,
    private readonly street: Pick<StreetEffects, 'muzzle' | 'floor'>,
    private readonly viewer: () => Vec3,
  ) {
    this.casings = new Casings(scene);
  }

  /** A gun went off: the light of it, the blast and the smoke at the muzzle, and its brass. */
  shot(weapon: string | undefined, { muzzle, breech, way }: GunPlace): void {
    const eye = this.viewer();
    if (Math.hypot(muzzle.x - eye.x, muzzle.z - eye.z) > SEEN) return;
    const gun = GUNS[weapon ?? ''] ?? GUNS.pistol;
    this.street.muzzle(muzzle, way, gun.blast);
    if (!gun.brass) return;
    const floor = this.street.floor(breech.x, breech.y, breech.z);
    this.casings.eject(breech.x, breech.y, breech.z, Math.atan2(-way.x, -way.z), floor, gun.brass);
  }

  update(dtSeconds: number): void {
    this.casings.update(dtSeconds);
  }
}
