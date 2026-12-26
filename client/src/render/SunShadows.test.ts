import { DirectionalLight, MeshStandardMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { SHADOW_ONLY_LAYER, SunShadows, keepVersion, type ShadowRange } from './SunShadows';

const RANGES: readonly ShadowRange[] = [
  { radius: 10, every: 1 },
  { radius: 100, every: 10, blocksOnly: true },
];
const down = new Vector3(0.3, 0.9, 0.2).normalize();

function made() {
  const shadows = new SunShadows(new DirectionalLight(), RANGES);
  /** Moves on a frame and says which ranges are drawn again. */
  const frame = (at: Vector3, direction = down) => {
    for (const r of shadows.ranges) r.shadow.needsUpdate = false;
    shadows.follow(at, direction);
    return shadows.ranges.map((r) => r.shadow.needsUpdate);
  };
  return { shadows, frame };
}

describe('SunShadows', () => {
  it('puts every range around you, looking the way the light falls', () => {
    const { shadows, frame } = made();
    const at = new Vector3(40, 0, -70);
    frame(at);
    for (const r of shadows.ranges) {
      const texel = (2 * r.range.radius) / r.shadow.mapSize.x;
      expect(r.target.position.distanceTo(at)).toBeLessThan(2 * texel);
      const along = r.position.clone().sub(r.target.position).normalize();
      expect(along.dot(down)).toBeCloseTo(1);
    }
  });

  it('draws one of the two near ranges a frame, in turns', () => {
    const shadows = new SunShadows(new DirectionalLight());
    const at = new Vector3(1, 0, 1);
    shadows.follow(at, down);
    const drawn = Array.from({ length: 10 }, () => {
      for (const r of shadows.ranges) r.shadow.needsUpdate = false;
      shadows.follow(at, down);
      return shadows.ranges.slice(0, 2).map((r) => r.shadow.needsUpdate);
    });
    for (const [i, [feet, street]] of drawn.entries()) {
      expect(feet).not.toBe(street);
      expect(feet).not.toBe(drawn[i + 1]?.[0]);
    }
  });

  it('draws the near range every frame and the far one now and then', () => {
    const { frame } = made();
    const at = new Vector3(1, 0, 1);
    frame(at);
    const later = Array.from({ length: 20 }, () => frame(at));
    expect(later.every(([near]) => near)).toBe(true);
    expect(later.filter(([, far]) => far)).toHaveLength(2);
  });

  it('draws the far range at once when you have moved far, or the sun has', () => {
    const { frame } = made();
    const at = new Vector3();
    frame(at);
    while (frame(at)[1] !== true); // just drawn
    expect(frame(new Vector3(1, 0, 0))[1]).toBe(false);
    expect(frame(new Vector3(30, 0, 0))[1]).toBe(true);
    expect(frame(new Vector3(30, 0, 0), new Vector3(0.6, 0.7, 0.1).normalize())[1]).toBe(true);
  });

  it('moves by whole texels, so that the edges of shadows do not crawl as you walk', () => {
    const { shadows, frame } = made();
    const near = shadows.ranges[0] as (typeof shadows.ranges)[number];
    frame(new Vector3(5, 0, 5));
    const before = near.target.position.clone();
    frame(new Vector3(5.0001, 0, 5));
    const moved = near.target.position.distanceTo(before);
    expect(moved).toBeLessThan(0.001);
  });

  it('shows the far range only the blocks that stand in for buildings', () => {
    const [near, far] = made().shadows.ranges;
    expect(near?.shadow.camera.layers.mask).toBe(1 | (1 << SHADOW_ONLY_LAYER));
    expect(far?.shadow.camera.layers.mask).toBe(1 << SHADOW_ONLY_LAYER);
  });
});

describe('keepVersion', () => {
  it('takes the cut-outs of one thing after another without counting as changed', () => {
    const [plain, kept] = [new MeshStandardMaterial(), new MeshStandardMaterial()];
    keepVersion(kept);
    for (const m of [plain, kept]) for (const cut of [0.5, 0, 0.5]) m.alphaTest = cut;
    expect(plain.version).toBe(3); // what three.js does by itself
    expect(kept.version).toBe(0);
    expect(kept.alphaTest).toBe(0.5);
  });

  it('is done for every range', () => {
    const { shadows } = made();
    const nodes = (shadows as unknown as { nodes: { getShadowMaterial(): MeshStandardMaterial }[] })
      .nodes;
    for (const n of nodes) {
      const m = n.getShadowMaterial();
      const { version } = m;
      m.alphaTest = 0.5;
      expect(m.version).toBe(version);
    }
  });
});
