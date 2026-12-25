import { describe, expect, it, vi } from 'vitest';
import { Scene } from 'three';
import { VehicleFlag, type VehicleWire } from '@heist/shared';
import { I18n } from '../i18n/I18n';
import { PoliceScene } from './PoliceScene';
import { SkyWay } from './SkyWay';

const car = (id: number, flags: number): VehicleWire =>
  ({ id, x: id * 5, z: 0, yaw: 0, flags }) as VehicleWire;

describe('PoliceScene', () => {
  const setup = (skyWay = new SkyWay()) => {
    const toast = vi.fn();
    const rotor = vi.fn();
    return {
      police: new PoliceScene(new Scene(), new I18n('en'), { toast, rotor, skyWay: () => skyWay }),
      toast,
      rotor,
    };
  };

  it('marks the area being searched, and only then', () => {
    const { police } = setup();
    police.handle({ t: 'police', stars: 2, max: 5, seen: true });
    expect(police.markers()).toEqual([]);
    const area = { x: 10, z: 20, radius: 49 };
    police.handle({ t: 'police', stars: 2, max: 5, seen: false, area });
    expect(police.markers()).toMatchObject([{ kind: 'search', ...area }]);
    expect(police.stars.root.classList.contains('searching')).toBe(true);
    police.handle({ t: 'police', stars: 0, max: 5 });
    expect(police.markers()).toEqual([]);
  });

  it('flashes lights only on cars with the siren on', () => {
    const { police } = setup();
    const cars = [car(1, VehicleFlag.Siren), car(2, 0), car(3, VehicleFlag.Siren)];
    police.update(cars, { x: 0, y: 0, z: 0 }, 0.016);
    expect(police.lights.count).toBe(2);
    police.update([], { x: 0, y: 0, z: 0 }, 0.016);
    expect(police.lights.count).toBe(0);
  });

  it('flies helicopters where the server says, and lets them go', () => {
    const { police, rotor } = setup();
    const at = { id: 1, x: 0, y: 38, z: 0, lookX: 5, lookZ: 5 };
    police.handle({ t: 'helicopters', list: [at] });
    police.handle({ t: 'helicopters', list: [{ ...at, x: 10 }] });
    for (let i = 0; i < 120; i++) police.update([], { x: 0, y: 0, z: 0 }, 1 / 60);
    expect(police.helicopters.nearest({ x: 0, y: 0, z: 0 })?.x).toBeCloseTo(10, 0);
    police.handle({ t: 'helicopters', list: [] });
    police.update([], { x: 0, y: 0, z: 0 }, 1 / 60);
    expect(rotor).toHaveBeenLastCalledWith(undefined);
  });

  it('leads them round a tower the server knows nothing of', () => {
    const { police } = setup(new SkyWay([{ minX: -10, maxX: 10, minZ: -10, maxZ: 10 }]));
    const at = { id: 1, x: 60, y: 38, z: 0, lookX: 0, lookZ: 0 };
    police.handle({ t: 'helicopters', list: [at] });
    police.handle({ t: 'helicopters', list: [{ ...at, x: 0 }] });
    for (let i = 0; i < 300; i++) police.update([], { x: 0, y: 0, z: 0 }, 1 / 60);
    const drawn = police.helicopters.nearest({ x: 0, y: 0, z: 0 });
    expect(Math.hypot(drawn?.x ?? 0, drawn?.z ?? 0)).toBeGreaterThan(15);
  });

  it('shows an arrest until it is broken or done', () => {
    const { police } = setup();
    police.handle({ t: 'arrest', state: 'holding', seconds: 2.5 });
    expect(police.arrest.root.hidden).toBe(false);
    police.handle({ t: 'arrest', state: 'broken' });
    expect(police.arrest.root.hidden).toBe(true);
    police.handle({ t: 'arrest', state: 'arrested', lost: 1500 });
    expect(police.arrest.root.hidden).toBe(true); // what it cost is on the big card (46.2)
  });
});
