import { WEAPON_IDS, type WeaponId } from '@heist/shared';

export interface WeaponHandDeps {
  /** Wire number of the gun in hand, as the server last said (0 = fists). */
  readonly held: () => number;
  /** Asks the server to hold a gun; an empty string puts it away. */
  readonly equip: (weapon: string) => void;
}

/** The guns you own and how you change between them: number keys, next and previous, the wheel. */
export class WeaponHand {
  owned: readonly string[] = [];

  constructor(private readonly deps: WeaponHandDeps) {}

  owns(weapon: string): boolean {
    return this.owned.includes(weapon);
  }

  /** The gun in hand; empty for fists. */
  get current(): WeaponId | '' {
    return WEAPON_IDS[this.deps.held() - 1] ?? '';
  }

  hold(weapon: string): void {
    if (weapon === this.current || (weapon !== '' && !this.owns(weapon))) return;
    this.deps.equip(weapon);
  }

  /** A number key: holds that gun, or puts it away when it is already in hand. */
  toggle(weapon: string): void {
    if (this.owns(weapon)) this.deps.equip(weapon === this.current ? '' : weapon);
  }

  /** The next (or previous) gun you own, wrapping round. */
  cycle(step: 1 | -1): void {
    const n = WEAPON_IDS.length;
    for (let i = 1; i <= n; i++) {
      const weapon = WEAPON_IDS[(((this.deps.held() - 1 + step * i) % n) + n) % n];
      if (weapon && this.owns(weapon)) return this.hold(weapon);
    }
  }
}
