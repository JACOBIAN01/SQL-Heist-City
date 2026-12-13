import { Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';
import type { OutskirtsLayout } from '@heist/shared';

/** How far out the water goes (m): well past the haze. */
const OUT = 260;
/** The surface lies this little below the beach. */
const LEVEL = -0.2;

/**
 * The sea: one plane whose light moves. The waves are in how it shines, not in its shape, so it
 * costs two triangles.
 */
export class Sea {
  readonly mesh: Mesh;
  private readonly time = { value: 0 };

  constructor(o: OutskirtsLayout) {
    const wide = 2 * (o.halfSize + OUT);
    const material = new MeshStandardMaterial({
      color: 0x1f5666,
      roughness: 0.22,
      metalness: 0.15,
      transparent: true,
      opacity: 0.93,
    });
    material.name = 'sea';
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uSea = this.time;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSea;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvSea = (modelMatrix * vec4(position, 1.0)).xyz;',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSea;\nuniform float uSea;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
// Foam where it runs up the sand, in and out.
float shore = vSea.z - ${(o.waterZ + 1.2).toFixed(1)} - 0.9 * sin(uSea * 0.7 + vSea.x * 0.06);
float foam = smoothstep(1.6, 0.0, abs(shore)) * (0.6 + 0.4 * sin(vSea.x * 1.7 + uSea));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.9, 0.9), clamp(foam, 0.0, 1.0) * 0.7);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
vec2 swell = vec2(
  sin(vSea.x * 0.35 + vSea.z * 0.2 + uSea * 1.1) + 0.6 * sin(vSea.x * 1.3 - uSea * 1.9),
  sin(vSea.z * 0.5 - uSea * 1.3) + 0.6 * sin(vSea.z * 1.6 + vSea.x * 0.7 + uSea * 2.3));
normal = normalize(normal + (viewMatrix * vec4(swell.x * 0.07, 0.0, swell.y * 0.07, 0.0)).xyz);`,
        );
    };
    this.mesh = new Mesh(new PlaneGeometry(wide, OUT).rotateX(-Math.PI / 2), material);
    this.mesh.position.set(0, LEVEL, o.waterZ + OUT / 2);
    this.mesh.receiveShadow = true;
    this.mesh.name = 'sea';
  }

  update(dtSeconds: number): void {
    this.time.value += dtSeconds;
  }
}
