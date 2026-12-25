import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import {
  attribute,
  cameraViewMatrix,
  float,
  int,
  mix,
  normalWorldGeometry,
  positionWorld,
  smoothstep,
  texture,
  varying,
  vec3,
  vec4,
} from 'three/tsl';
import type { OutskirtsLayout } from '@heist/shared';
import { hollows, letItRain } from '../../render/wetGround';
import type { Skins, SurfaceTextures } from '../city/building/surfaces';
import { washedSand } from './shore';

/** What a patch of ground is, as its corners carry it (`aGround`). */
export const GROUND = { asphalt: 0, paving: 1, sand: 2, land: 3 } as const;

/** Metres one picture of grass covers, and of the bare earth in it: photographed from high up. */
const TURF = 5;
const RELIEF = 1.3;

/**
 * The land from photographs (60.2): roads and promenade, sand that the sea washes, and hills of
 * grass with bare earth in patches and rock where it is steep.
 */
export function createLandMaterial(
  { colour, relief }: SurfaceTextures,
  skins: Skins,
  o: OutskirtsLayout,
): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ name: 'land', metalness: 0 });
  const [asphalt, paving, sand, turf, earth, rock] = (
    ['asphalt', 'paving', 'sand', 'turf', 'earth', 'rock'] as const
  ).map((s) => skins.skin(s)) as [Skin, Skin, Skin, Skin, Skin, Skin];
  const kind = varying(attribute<'float'>('aGround', 'float')).add(0.5).floor().toVar();
  const is = (k: number) => kind.equal(k).select(float(1), float(0)).toVar();
  const [isAsphalt, isPaving, isSand, isLand] = [is(0), is(1), is(2), is(3)];
  const at = positionWorld.xz;
  const spots = (metres: number): Node<'float'> => texture(hollows(), at.div(metres)).r;
  const broad = spots(47).toVar();
  const small = spots(6.3).toVar();

  const steep = normalWorldGeometry.y.oneMinus().toVar();
  const isRock = smoothstep(0.035, 0.085, steep.add(small.sub(0.5).mul(0.03)))
    .mul(isLand)
    .toVar();
  const isEarth = smoothstep(0.56, 0.72, broad.mul(0.55).add(small.mul(0.45)))
    .mul(isRock.oneMinus())
    .mul(isLand)
    .toVar();

  // Two pictures are read for each dot: the ground, and what lies through it.
  const pick = (a: number, p: number, s: number, l: Node<'float'> | number) =>
    isAsphalt.mul(a).add(isPaving.mul(p)).add(isSand.mul(s)).add(isLand.mul(l)).toVar();
  const under = isRock.greaterThan(0.001).select(float(rock.layer), float(earth.layer));
  const underTile = isRock.greaterThan(0.001).select(float(rock.tile * 2), float(earth.tile));
  const layerA = int(pick(asphalt.layer, paving.layer, sand.layer, turf.layer).add(0.5)).toVar();
  const layerB = int(pick(asphalt.layer, paving.layer, sand.layer, under).add(0.5)).toVar();
  const uvA = at.div(pick(asphalt.tile, paving.tile, sand.tile, TURF)).toVar();
  // The same picture again, larger and turned: that hides where it repeats.
  const turned = vec3(at.y, at.x.negate(), 0).xy;
  const uvB = turned.div(pick(asphalt.tile * 2.7, paving.tile, sand.tile * 2.3, underTile)).toVar();
  const share = isRock.max(isEarth.mul(0.85)).max(isAsphalt.mul(0.45)).max(isSand.mul(0.5)).toVar();
  const a = texture(colour, uvA).depth(layerA);
  const b = texture(colour, uvB).depth(layerB);
  const da = texture(relief, uvA).depth(layerA);
  const db = texture(relief, uvB).depth(layerB);

  // Grass: fresher in the dips, drier on the heights.
  const dry = smoothstep(2, 19, positionWorld.y).mul(0.55).add(broad.mul(0.5)).clamp(0, 1);
  const green = mix(vec3(0.5, 0.95, 0.7), vec3(0.92, 1.05, 0.8), dry);
  // Seen again much larger, so that a lawn does not show the edges of its pictures.
  const wide = texture(colour, turned.div(TURF * 4.3)).depth(int(turf.layer));
  const lawn = mix(a.rgb, wide.rgb, isLand.mul(0.55));
  const top = lawn.mul(mix(vec3(1), green, isLand));
  const dirt = b.rgb.mul(mix(vec3(1), vec3(1.02, 0.98, 0.86), isLand));
  const dirty = broad.sub(0.5).mul(0.5).add(small.sub(0.5).mul(0.22)).add(1);
  const dryGround = mix(top, dirt, share).mul(dirty);

  // Sand by the sea: dark and smooth where a wave has been, white where one is.
  const sea = washedSand(float(o.waterZ).sub(positionWorld.z));
  const wet = sea.wet.mul(isSand).toVar();
  const film = sea.under.mul(isSand).toVar();
  const foam = sea.foam.mul(isSand).toVar();
  const soaked = dryGround
    .mul(mix(float(1), float(0.42), wet))
    .mul(mix(float(1), float(0.8), film));
  m.colorNode = vec4(mix(soaked, vec3(0.86, 0.89, 0.9), foam), 1);
  const rough = mix(da.b, db.b, share).clamp(0.3, 1);
  m.roughnessNode = mix(mix(rough, float(0.34), wet), float(0.07), film).max(foam.mul(0.6));

  const tip = mix(da.xy, db.yx.mul(vec3(1, -1, 0).xy).add(vec3(0, 1, 0).xy), share)
    .mul(2)
    .sub(1)
    .mul(RELIEF)
    .mul(mix(float(1), float(0.25), wet))
    .mul(film.oneMinus());
  m.normalNode = cameraViewMatrix
    .transformDirection(vec3(tip.x, 0, tip.y.negate()).add(normalWorldGeometry))
    .normalize() as Node<'vec3'>;
  // Grass drinks: only its lowest places stand under water.
  return letItRain(m, 0.55);
}

type Skin = ReturnType<Skins['skin']>;
