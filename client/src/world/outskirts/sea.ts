import { Mesh, PlaneGeometry } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  cameraPosition,
  cameraViewMatrix,
  color,
  mix,
  normalViewGeometry,
  positionWorld,
  smoothstep,
  uniform,
  vec3,
  vec4,
} from 'three/tsl';
import type { OutskirtsLayout } from '@heist/shared';
import { ACROSS } from './FarShore';

/** The water reaches the far shore, and far to both sides (m). */
const OUT = ACROSS + 10;
/** The surface lies this little below the beach. */
const LEVEL = -0.2;

/**
 * The sea: one plane whose light moves. The waves are in how it shines, not in its shape, so it
 * costs two triangles.
 */
export class Sea {
  readonly mesh: Mesh;
  private readonly time = uniform(0);

  constructor(o: OutskirtsLayout) {
    const wide = 2 * (o.halfSize + 900);
    const material = new MeshStandardNodeMaterial({
      roughness: 0.22,
      metalness: 0.15,
      transparent: true,
      opacity: 0.93,
    });
    material.name = 'sea';
    const { x, z } = positionWorld;
    const t = this.time;
    // Foam where it runs up the sand, in and out.
    const shore = z.sub(o.waterZ + 1.2).sub(t.mul(0.7).add(x.mul(0.06)).sin().mul(0.9));
    const foam = smoothstep(0, 1.6, shore.abs())
      .oneMinus()
      .mul(x.mul(1.7).add(t).sin().mul(0.4).add(0.6));
    material.colorNode = mix(color(0x1f5666), vec3(0.85, 0.9, 0.9), foam.clamp(0, 1).mul(0.7));
    const swell = vec3(
      x
        .mul(0.35)
        .add(z.mul(0.2))
        .add(t.mul(1.1))
        .sin()
        .add(x.mul(1.3).sub(t.mul(1.9)).sin().mul(0.6)),
      0,
      z
        .mul(0.5)
        .sub(t.mul(1.3))
        .sin()
        .add(z.mul(1.6).add(x.mul(0.7)).add(t.mul(2.3)).sin().mul(0.6)),
    )
      .mul(0.07)
      // Far off a wave is smaller than a dot: there it would only flicker.
      .mul(
        smoothstep(60, 420, positionWorld.distance(cameraPosition)).oneMinus().mul(0.85).add(0.15),
      );
    material.normalNode = normalViewGeometry
      .add(cameraViewMatrix.mul(vec4(swell, 0)).xyz)
      .normalize();
    this.mesh = new Mesh(new PlaneGeometry(wide, OUT).rotateX(-Math.PI / 2), material);
    this.mesh.position.set(0, LEVEL, o.waterZ + OUT / 2);
    this.mesh.receiveShadow = true;
    this.mesh.name = 'sea';
  }

  update(dtSeconds: number): void {
    this.time.value += dtSeconds;
  }
}
