import { describe, expect, it, vi } from 'vitest';
import { Scene } from 'three';
import { Flag, flagsWithWeapon, type EntityState } from '@heist/shared';
import { RemotePlayers } from './RemotePlayers';
import { CharacterModel, PALETTES } from './CharacterModel';
import { thresholdsFor } from './animation';

const entity = (id: number, x: number, over: Partial<EntityState> = {}): EntityState => ({
  id,
  x,
  y: 0,
  z: 0,
  yaw: 0,
  pitch: 0,
  flags: Flag.Alive | Flag.OnGround,
  hp: 100,
  ...over,
});

const make = () => {
  const scene = new Scene();
  return {
    scene,
    remotes: new RemotePlayers(
      scene,
      (seed) =>
        new CharacterModel(
          PALETTES[seed % PALETTES.length] ?? PALETTES[0] ?? { shirt: 0, trousers: 0, skin: 0 },
          thresholdsFor(4, 7),
        ),
    ),
  };
};

describe('RemotePlayers', () => {
  it('adds a model per player and places it by interpolation', () => {
    const { scene, remotes } = make();
    remotes.onSnapshot(0, [entity(2, 0)]);
    remotes.onSnapshot(50, [entity(2, 4)]);
    expect(remotes.count).toBe(1);
    expect(scene.children).toHaveLength(1);
    // 50 ms updates → drawn 75 ms behind; server time 100 renders t = 25, half-way.
    remotes.update(100, 0.016, 0);
    expect(scene.children[0]?.position.x).toBeCloseTo(2);
  });

  it('frees a body when its player leaves view, leaves the match or becomes somebody else', () => {
    const dispose = vi.fn();
    const remotes = new RemotePlayers(new Scene(), () =>
      Object.assign(
        new CharacterModel(PALETTES[0] ?? { shirt: 0, trousers: 0, skin: 0 }, thresholdsFor(4, 7)),
        { dispose },
      ),
    );
    remotes.onSnapshot(0, [entity(2, 0), entity(3, 0), entity(4, 0)]);
    remotes.onSnapshot(50, [], [2]);
    expect(dispose).toHaveBeenCalledTimes(1);
    remotes.onEvent({ e: 'left', id: 3 });
    expect(dispose).toHaveBeenCalledTimes(2);
    remotes.onEvent({ e: 'joined', id: 4, name: 'Cy', uniform: 'swat' });
    expect(dispose).toHaveBeenCalledTimes(3);
    expect(remotes.count).toBe(1);
  });

  it('removes a player on a left event and uses joined names', () => {
    const { scene, remotes } = make();
    remotes.onEvent({ e: 'joined', id: 2, name: 'Ben' });
    remotes.onSnapshot(0, [entity(2, 0)]);
    expect(remotes.nameOf(2)).toBe('Ben');
    remotes.onEvent({ e: 'left', id: 2 });
    expect(remotes.count).toBe(0);
    expect(scene.children).toHaveLength(0);
  });

  it('dresses guards and officers, also when their clothes or the news come late', () => {
    const scene = new Scene();
    const made: (string | undefined)[] = [];
    const remotes = new RemotePlayers(scene, (_seed, wish) => {
      made.push(wish?.uniform);
      return new CharacterModel({ shirt: 0, trousers: 0, skin: 0 }, thresholdsFor(4, 7));
    });
    remotes.onEvent({ e: 'joined', id: 2, name: 'Guard', uniform: 'guard' });
    remotes.onSnapshot(0, [entity(2, 3), entity(3, 5)]);
    remotes.update(0, 0.016, 0);
    expect(made).toEqual(['guard', undefined]);
    expect(remotes.uniformOf(2)).toBe('guard');
    const before = scene.children[0];
    remotes.redress(); // the download is in: only the guard changes, on the spot
    expect(made).toEqual(['guard', undefined, 'guard']);
    expect(scene.children).toHaveLength(2);
    expect(scene.children).not.toContain(before);
    expect(scene.children[1]?.position.x).toBeCloseTo(3);
    remotes.onEvent({ e: 'joined', id: 3, name: 'Police', uniform: 'swat' }); // after the snapshot
    expect(made.at(-1)).toBe('swat');
    remotes.onEvent({ e: 'left', id: 2 });
    expect(remotes.uniformOf(2)).toBeUndefined();
    remotes.onEvent({ e: 'joined', id: 2, name: 'Police' }); // a student who took the number, and that name
    expect(remotes.uniformOf(2)).toBeUndefined();
    expect(scene.children).toHaveLength(1);
  });

  it('makes somebody the person they choose to be, then and when they come back into view', () => {
    const scene = new Scene();
    const made: (string | undefined)[] = [];
    const remotes = new RemotePlayers(scene, (_seed, wish) => {
      made.push(wish?.person);
      return new CharacterModel({ shirt: 0, trousers: 0, skin: 0 }, thresholdsFor(4, 7));
    });
    remotes.onSnapshot(0, [entity(2, 3)]);
    remotes.update(0, 0.016, 0);
    remotes.setLooks({ 2: { person: 'denim' } });
    expect(made).toEqual([undefined, 'denim']);
    expect(scene.children).toHaveLength(1);
    expect(scene.children[0]?.position.x).toBeCloseTo(3);
    remotes.setLooks({ 2: { person: 'denim', outfit: 0xff0000 } }); // other clothes, same body
    expect(made).toHaveLength(2);
    remotes.onSnapshot(50, [], [2]);
    remotes.onSnapshot(100, [entity(2, 3)]);
    expect(made).toEqual([undefined, 'denim', 'denim']);
    remotes.setLooks({});
    expect(made.at(-1)).toBeUndefined();
  });

  it('removes players the server says left the area of interest', () => {
    const { scene, remotes } = make();
    remotes.onSnapshot(0, [entity(2, 0), entity(3, 5)]);
    remotes.onSnapshot(50, [], [2]);
    expect(remotes.count).toBe(1);
    expect(scene.children).toHaveLength(1);
  });

  it('keeps players the server has simply not mentioned (they have not changed)', () => {
    const { remotes } = make();
    remotes.onSnapshot(0, [entity(2, 0)]);
    for (let i = 1; i <= 100; i++) remotes.onSnapshot(i * 50, []);
    expect(remotes.count).toBe(1);
  });

  it('does not glide a long-stationary player across the silence when they start moving', () => {
    const { scene, remotes } = make();
    remotes.onSnapshot(0, [entity(2, 0)]);
    remotes.onSnapshot(10_000, [entity(2, 5)]); // stood still 10 s, then moved
    remotes.update(9_900, 0.016, 0); // 100 ms before the move: still at the old spot
    expect(scene.children[0]?.position.x).toBeCloseTo(0, 1);
    remotes.update(10_100, 0.016, 0);
    expect(scene.children[0]?.position.x).toBeGreaterThan(4);
  });

  it('hides players who are dead', () => {
    const { scene, remotes } = make();
    remotes.onSnapshot(0, [entity(2, 0, { flags: 0 })]);
    remotes.update(0, 0.016, 0);
    expect(scene.children[0]?.visible).toBe(false);
  });

  it('draws rarely-updated players further behind so they keep moving smoothly', () => {
    const { scene, remotes } = make();
    // A distant player: the server sends them only every 200 ms.
    remotes.onSnapshot(0, [entity(2, 0)]);
    remotes.onSnapshot(200, [entity(2, 8)]);
    remotes.onSnapshot(400, [entity(2, 16)]);
    // Server time 450, base delay 100: 1.5 × 200 = 300 ms behind → renders at t = 150.
    remotes.update(450, 0.016, 100);
    expect(scene.children[0]?.position.x).toBeCloseTo(6);
    // A nearby player (50 ms updates) uses just the base delay.
    const near = make();
    near.remotes.onSnapshot(0, [entity(3, 0)]);
    near.remotes.onSnapshot(50, [entity(3, 2)]);
    near.remotes.onSnapshot(100, [entity(3, 4)]);
    near.remotes.update(150, 0.016, 100); // renders at t = 50
    expect(near.scene.children[0]?.position.x).toBeCloseTo(2);
  });

  it('falls back to a generic name', () => {
    expect(make().remotes.nameOf(9)).toBe('Player 9');
  });

  it('shows the cash bag of a player who is carrying cash, and hides it again', () => {
    const { scene, remotes } = make();
    const carrying = Flag.Alive | Flag.OnGround | Flag.Carrying;
    remotes.onSnapshot(0, [entity(2, 0, { flags: carrying })]);
    remotes.onSnapshot(50, [entity(2, 0, { flags: carrying })]);
    remotes.update(200, 0.016, 0);
    const bag = () => scene.getObjectByName('cash-bag');
    expect(bag()?.visible).toBe(true);
    remotes.onSnapshot(100, [entity(2, 0)]);
    remotes.onSnapshot(150, [entity(2, 0)]);
    remotes.update(400, 0.016, 0);
    expect(bag()?.visible).toBe(false);
  });
});

describe('RemotePlayers guns', () => {
  it('puts the gun a player holds in their hands, from the snapshot flags', () => {
    const { scene, remotes } = make();
    const armed = flagsWithWeapon(Flag.Alive | Flag.OnGround, 4); // rifle
    remotes.onSnapshot(0, [entity(2, 0, { flags: armed })]);
    remotes.onSnapshot(50, [entity(2, 0, { flags: armed })]);
    remotes.update(200, 0.016, 0);
    expect(scene.getObjectByName('gun-rifle')).toBeDefined();
    const unarmed = Flag.Alive | Flag.OnGround;
    remotes.onSnapshot(100, [entity(2, 0, { flags: unarmed })]);
    remotes.onSnapshot(150, [entity(2, 0, { flags: unarmed })]);
    remotes.update(400, 0.016, 0);
    expect(scene.getObjectByName('gun-rifle')).toBeUndefined();
  });
});

describe('RemotePlayers character LOD', () => {
  it('switches a player to the light body beyond ~25 m from the camera, without flickering', () => {
    const calls: boolean[] = [];
    const scene = new Scene();
    const remotes = new RemotePlayers(scene, () => {
      const rig = new CharacterModel(
        PALETTES[0] ?? { shirt: 0, trousers: 0, skin: 0 },
        thresholdsFor(4, 7),
      );
      rig.setFar = (far) => void calls.push(far);
      return rig;
    });
    let t = 0;
    // A steady 20 Hz stream at x for a second, drawn as it arrives.
    const at = (x: number) => {
      for (let k = 0; k < 20; k++, t += 50) {
        remotes.onSnapshot(t, [entity(2, x)]);
        remotes.update(t, 0.016, 0, { x: 0, z: 0 });
      }
    };
    at(10);
    expect(calls).toEqual([]);
    at(30);
    expect(calls).toEqual([true]);
    at(25); // between the two thresholds: stays light
    expect(calls).toEqual([true]);
    at(20);
    expect(calls).toEqual([true, false]);
  });

  it('dresses players in the looks the server sent, including ones who appear later', () => {
    const { remotes } = make();
    remotes.onSnapshot(0, [entity(2, 0)]);
    remotes.setLooks({
      '2': { outfit: 0x16a085, mask: { shape: 'visor', color: 1 } },
      '3': { outfit: 0xd4a017 },
    });
    expect(remotes.lookOf(2)?.outfit).toBe(0x16a085);
    remotes.onSnapshot(50, [entity(3, 1)]); // drawn after the table arrived
    expect(remotes.lookOf(3)?.outfit).toBe(0xd4a017);
    remotes.setLooks({}); // everyone takes it off
    expect(remotes.lookOf(2)).toBeUndefined();
  });
});
