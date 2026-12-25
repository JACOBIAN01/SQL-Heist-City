import { MeshStandardNodeMaterial, type UniformNode } from 'three/webgpu';
import { attribute, screenCoordinate, vertexColor } from 'three/tsl';
import { obeyBlackout } from './blackout';

/** How far into the night it is, as the materials read it: 0 by day … 1 at night. */
export type NightGlow = UniformNode<'float', number>;

export interface BakedColourOptions {
  readonly name: string;
  /** 0 by day … 1 at night: lamp vertices (`_glow`) light up with it. */
  readonly nightGlow: NightGlow;
  readonly roughness: number;
  readonly metalness: number;
  /** Lights the colours a little by themselves (indoor pieces the sun never reaches). */
  readonly selfLight?: number;
  /** Vertices of exactly this grey are glass: half of their pixels are left out, so you see in (43.3). */
  readonly glass?: number;
}

/** Glass mirrors the street. */
const GLASS_ROUGHNESS = 0.05;

/**
 * The material for models whose colours are baked into their vertices (cars,
 * furniture): faces are flat (the files store no normals) and lamp vertices,
 * flagged `_glow`, shine a little by day and properly at night.
 * Pattern: Flyweight — Why: a street of cars or a bank full of furniture is
 * one compiled program and one material; only transforms differ.
 */
export function createBakedColourMaterial(o: BakedColourOptions): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({
    name: o.name,
    vertexColors: true,
    flatShading: true,
    roughness: o.roughness,
    metalness: o.metalness,
  });
  const colour = vertexColor().rgb;
  if (o.glass !== undefined) {
    // Every other pixel: see-through without sorting, a second material or another draw call.
    const pane = colour.r.sub(o.glass).abs().add(colour.b.sub(o.glass).abs()).lessThan(0.004);
    const at = screenCoordinate.floor();
    material.roughnessNode = pane.select(GLASS_ROUGHNESS, o.roughness);
    material.maskNode = pane.and(at.x.add(at.y).mod(2).lessThan(0.5)).not();
  }
  // Bloom catches the lamps at night.
  const lamp = attribute<'float'>('_glow', 'float').mul(o.nightGlow.mul(2.5).add(0.2));
  material.emissiveNode = colour.mul(lamp.add(o.selfLight ?? 0));
  return obeyBlackout(material);
}
