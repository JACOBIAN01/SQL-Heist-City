import { Vector4 } from 'three';
import type { MeshBasicNodeMaterial, Node, NodeMaterial } from 'three/webgpu';
import { materialEmissive, materialOpacity, positionWorld, smoothstep, uniform } from 'three/tsl';

/**
 * A power cut (45.3): every lamp, lit window and screen inside a circle goes dark for a while.
 * One uniform shared by every material that shines, so it costs nothing per lamp and no draw call.
 * x and y hold the middle (world x, z), z the radius (m), w how dark it is, 0 to 1.
 */
const area = uniform(new Vector4(0, 0, 1, 0));
/** How long the lamps flicker before they give up, and while they come back (s). */
const FLICKER = 0.5;
/** Not pitch black: there is a fight going on in there. */
const DARK = 0.92;

/** How much of the light is left here: 1 outside the circle. */
export const powerLeft = area.w
  .mul(smoothstep(area.z.mul(0.8), area.z, positionWorld.xz.distance(area.xy)).oneMinus())
  .oneMinus();

/** Makes what a material gives off obey the power cut. Call it after giving the material its own nodes. */
export function obeyBlackout<M extends NodeMaterial>(material: M): M {
  // An unlit material is all light: it fades instead.
  if ((material as unknown as MeshBasicNodeMaterial).isMeshBasicNodeMaterial)
    material.opacityNode = ((material.opacityNode as Node<'float'> | null) ?? materialOpacity).mul(
      powerLeft,
    );
  else {
    const lit = material as unknown as { emissiveNode: Node<'vec3'> | null };
    lit.emissiveNode = (lit.emissiveNode ?? (materialEmissive as unknown as Node<'vec3'>)).mul(
      powerLeft,
    );
  }
  return material;
}

/** The one power cut the city can have at a time; a new one replaces the old. */
export class Blackout {
  private left = 0;
  private lasts = 0;

  constructor(
    private readonly calm: () => boolean = () => false,
    private readonly at: Vector4 = area.value,
  ) {}

  cut(x: number, z: number, radius: number, seconds: number): void {
    this.at.set(x, z, radius, 0);
    this.left = this.lasts = seconds;
  }

  get dark(): number {
    return this.at.w;
  }

  update(dtSeconds: number): void {
    if (this.lasts === 0) return;
    this.left = Math.max(0, this.left - dtSeconds);
    const gone = this.lasts - this.left;
    const edge = Math.min(gone, this.left);
    if (this.left === 0) this.at.w = this.lasts = 0;
    else if (edge >= FLICKER) this.at.w = DARK;
    // With "less motion" on it fades instead of flickering.
    else if (this.calm()) this.at.w = (DARK * edge) / FLICKER;
    else this.at.w = Math.floor(edge / 0.17) % 2 === 0 ? 0.85 : 0.2;
  }
}
