import { AdditiveBlending, InstancedBufferGeometry, Mesh, PlaneGeometry } from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import {
  Fn,
  If,
  Loop,
  atan,
  cameraPosition,
  cameraProjectionMatrix,
  cameraViewMatrix,
  float,
  instanceIndex,
  int,
  ivec2,
  mix,
  positionGeometry,
  positionWorld,
  textureLoad,
  uniform,
  varying,
  vec3,
  vec4,
} from 'three/tsl';
import { powerLeft } from './blackout';
import { visibility } from './haze';
import { NO_GLOW, type LightGrid } from './LightGrid';
import { noMotion } from './noMotion';

/** The air shines this far around a light, as a share of the light's own reach. */
const SHARE = 0.36;
/** Looks taken along the line of sight through that ball of air. */
const LOOKS = 3;
/** Balls further away than this (m) are too small to see. */
const SEEN = 170;
/** How much light clean air throws back, and air you can see one metre into. */
const CLEAN = 0.00012;
const THICK = 0.14;
/** No brighter than at this distance from the lamp (m): the bulb itself is drawn anyway. */
const NEAREST = 0.45;

/**
 * The glow of street lamps, headlights and signs in the air: faint on a clear night, cones and
 * balls of light in rain and fog. Each light of the grid gets one square facing you, on which the
 * light is added up along your line of sight.
 * Why: marching every pixel through fog lit by hundreds of lights costs far more than looking
 * only where a light is.
 */
export class AirGlow {
  readonly mesh: Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial>;
  private readonly amount = uniform(CLEAN);

  constructor(private readonly grid: LightGrid) {
    const square = new PlaneGeometry(2, 2);
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(square.index);
    geometry.setAttribute('position', square.getAttribute('position'));
    geometry.instanceCount = 0;
    this.mesh = new Mesh(geometry, this.material());
    this.mesh.name = 'air-glow';
    this.mesh.frustumCulled = false;
    // After the glass and the smoke: it lies in front of both.
    this.mesh.renderOrder = 8;
    this.mesh.visible = false;
  }

  private material(): MeshBasicNodeMaterial {
    const material = new MeshBasicNodeMaterial({
      name: 'air-glow',
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    // Air has no motion of its own: leave that of what is behind it (see noMotion).
    material.mrtNode = noMotion();
    const row = int(instanceIndex);
    const load = (column: number): Node<'vec4'> =>
      varying(textureLoad(this.grid.lights, ivec2(column, row)));
    const place = load(0);
    const colour = load(1);
    const beam = load(2);
    const radius = varying(
      float(1)
        .div(textureLoad(this.grid.lights, ivec2(0, row)).w.abs().sqrt())
        .mul(SHARE),
    );

    // A square that faces you, wide enough to hold the ball also when you are close.
    const centre = textureLoad(this.grid.lights, ivec2(0, row));
    const shown = centre.xyz
      .distance(cameraPosition)
      .lessThan(SEEN)
      .and(textureLoad(this.grid.lights, ivec2(1, row)).w.greaterThan(NO_GLOW));
    const size = shown.select(float(1).div(centre.w.abs().sqrt()).mul(SHARE), 0);
    const view = cameraViewMatrix.mul(vec4(centre.xyz, 1));
    material.vertexNode = cameraProjectionMatrix.mul(
      vec4(view.xyz.add(vec3(positionGeometry.xy.mul(size).mul(1.12), 0)), 1),
    );
    material.positionNode = vec3(
      centre.xyz.add(
        cameraViewMatrix.transpose().mul(vec4(positionGeometry.xy.mul(size).mul(1.12), 0, 0)).xyz,
      ),
    );

    material.colorNode = Fn(() => {
      const sum = float(0).toVar();
      const look = positionWorld.sub(cameraPosition).normalize().toVar();
      const to = place.xyz.sub(cameraPosition).toVar();
      const along = to.dot(look).toVar();
      const miss2 = to.dot(to).sub(along.mul(along)).max(0).toVar();
      const half2 = radius.mul(radius).sub(miss2).toVar();
      If(half2.greaterThan(0).and(along.add(half2.max(0).sqrt()).greaterThan(0)), () => {
        const half = half2.sqrt().toVar();
        const near = miss2
          .add(NEAREST * NEAREST)
          .sqrt()
          .toVar();
        const from = atan(along.sub(half).max(0).sub(along).div(near)).toVar();
        const until = atan(half.div(near)).toVar();
        // Looks are taken where the light is strong: near the lamp, more of them.
        Loop(LOOKS, ({ i }) => {
          const angle = mix(from, until, float(i).add(0.5).div(LOOKS));
          const s = along.add(near.mul(angle.tan()));
          const away = look.mul(s).sub(to).toVar();
          const far2 = away.dot(away).toVar();
          const cone = away
            .div(far2.sqrt().max(0.01))
            .dot(beam.xyz)
            .sub(colour.w)
            .mul(beam.w)
            .clamp(0, 1);
          const fade = far2.div(radius.mul(radius)).oneMinus().max(0);
          sum.addAssign(cone.mul(cone).mul(fade.mul(fade)));
        });
        sum.mulAssign(until.sub(from).div(near).div(LOOKS));
      });
      const power = place.w.greaterThan(0).select(powerLeft, float(1));
      return vec4(colour.rgb.mul(sum).mul(this.amount).mul(power), 1);
    })();
    return material;
  }

  /** After the grid has its lights for this frame. */
  update(): void {
    this.mesh.geometry.instanceCount = this.grid.size;
    this.mesh.visible = this.grid.size > 0;
    this.amount.value = airLight(visibility.value);
  }
}

/** How much light the air throws back when you can see this far (m). */
export const airLight = (seen: number): number => CLEAN + THICK / Math.max(20, seen);
