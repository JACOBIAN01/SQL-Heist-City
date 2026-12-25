import { Color, Vector4, type DataArrayTexture, type Object3D } from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import {
  Fn,
  If,
  Loop,
  cameraPosition,
  cross,
  dFdx,
  dFdy,
  float,
  hash,
  mix,
  modelWorldMatrixInverse,
  modelWorldMatrix,
  normalGeometry,
  normalMap,
  positionLocal,
  positionView,
  smoothstep,
  texture as sample,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { skyRadiance, SKY } from '../render/skyLight';

/** What differs from car to car. Every mesh of a car carries the same one (see {@link wear}). */
export interface CarLook {
  readonly paint: Color;
  /** The model's layer, headlights (0 … 1), brake lights (0 … 1), damage (0 … 1). */
  readonly state: Vector4;
  /** Its own number; the light on its roof (see CarState.roof); who sits in it; burnt. */
  readonly more: Vector4;
  /** The room behind the glass (m): from height to height, and from front to back. */
  readonly cabin: Vector4;
  /** Its glass: windscreen, rear window, left and right side; see {@link GLASS_STATE}. */
  readonly glass: Vector4;
}

/** One window of a car. A side holds two: the front one, and three times the back one. */
export const GLASS_STATE = { whole: 0, cracked: 1, gone: 2 } as const;
/** The windows of a side part this far (m) behind the foot of the windscreen. */
export const PILLAR = 1.35;
/** A window that faces forward or back more than this is not one of a side. */
export const FACES_ENDS = 0.35;

export const newLook = (layer: number, id: number, cabin: readonly number[]): CarLook => ({
  paint: new Color(0xffffff),
  state: new Vector4(layer, 0, 0, 0),
  more: new Vector4(id % 997, 0, 0, 0),
  cabin: new Vector4(...cabin),
  glass: new Vector4(0, 0, 0, 0),
});

const WORN = 'car';
/** Makes a mesh wear a car's look. */
export function wear(object: Object3D, look: CarLook): void {
  object.userData[WORN] = look;
}

const EMPTY = newLook(0, 0, [1, 1.4, -1, 1]);
const lookOf = (object: Object3D | null) =>
  (object?.userData[WORN] as CarLook | undefined) ?? EMPTY;

/** Paint is stored as this grey (128 of 255, as light). */
const PAINT_GREY = 0.2159;
/** Glass is stored smoother than anything else. */
const GLASS_BELOW = 0.09;
/** Dents a badly damaged car has. */
const DENTS = 6;
/** Half the room inside, as a share of half the car's width; the windows lean in. */
const INNER = 0.68;

/**
 * One material for every car on the street (Phase 57): its textures hold all the models, one layer
 * each, and what differs per car is read from the thing being drawn.
 * Pattern: Flyweight — Why: hundreds of cars in any colour and state need one compiled shader.
 */
export function createCarMaterial(
  /** The colours, a layer per model. */
  colours: DataArrayTexture,
  /** Two layers per model: roughness, metal and paint; then the normal (x, y) and the lamps. */
  details: DataArrayTexture,
): MeshStandardNodeMaterial {
  const paint = uniform(new Color()).onObjectUpdate(({ object }) => lookOf(object).paint);
  const vector = (key: 'state' | 'more' | 'cabin' | 'glass') =>
    uniform(new Vector4()).onObjectUpdate(({ object }) => lookOf(object)[key]);
  const state = vector('state');
  const more = vector('more');
  const cabin = vector('cabin');
  const windows = vector('glass');
  const layer = state.x.toInt();
  const damage = state.w;
  const burnt = more.w;

  const colour = sample(colours, uv()).depth(layer).toVar();
  const surface = sample(details, uv()).depth(layer.mul(2)).toVar();
  const shape = sample(details, uv()).depth(layer.mul(2).add(1)).toVar();
  const painted = smoothstep(0.25, 0.75, surface.b).toVar();
  const glass = surface.r.lessThan(GLASS_BELOW).toVar();
  const pane = windowState(
    varying(positionLocal.toVec3()),
    varying(normalGeometry),
    cabin,
    windows,
  );
  const cracked = glass.select(pane.x, 0).toVar();
  /** 1 where there is no glass any more. */
  const gone = glass.select(pane.y, 0).toVar();
  // The picture's compression smears the edges; without this seams glow.
  const lamp = smoothstep(0.45, 0.75, shape.b).toVar();

  const material = new MeshStandardNodeMaterial({ name: 'car' });

  // Where on the car a dot is, before any dent (m).
  const place = varying(positionLocal.toVec3());
  const pushed = dent(positionLocal, damage, more.x, cabin);
  const bent = varying(pushed.w);
  material.positionNode = positionLocal.add(pushed.xyz);

  // Scratches down to the metal, dust along the sills, soot after a fire.
  const grain = (scale: number) => fbm(place.mul(scale).add(more.x));
  const scratched = smoothstep(0.62, 0.66, grain(9).add(bent.mul(0.35)))
    .mul(damage.mul(1.4).min(1))
    .mul(painted)
    .toVar();
  const dust = smoothstep(0.75, 0.15, place.y)
    .mul(grain(3).mul(0.5).add(0.1))
    .mul(glass.select(0, 1))
    .toVar();
  const coat = mix(colour.rgb, paint.mul(colour.r.div(PAINT_GREY)), painted);
  const worn = mix(mix(coat, vec3(0.32, 0.31, 0.3), scratched), vec3(0.16, 0.14, 0.11), dust);
  const soot = vec3(0.012, 0.011, 0.01).mul(grain(6).add(0.6));
  material.colorNode = mix(glass.select(vec3(0.004), worn), soot, burnt);
  const varnish = mix(surface.r, float(0.14), painted);
  material.roughnessNode = glass
    .select(
      mix(float(0.04), float(1), gone),
      mix(varnish, float(0.62), dust.max(scratched.mul(0.7))),
    )
    .max(burnt.mul(0.9));
  material.metalnessNode = glass
    .select(float(0), mix(surface.g, float(0.7), scratched))
    .mul(burnt.oneMinus());

  // Fine shapes from the picture; where the metal is crumpled, its real facets.
  const xy = shape.rg.mul(2).sub(1).toVar();
  const fine = vec3(xy, xy.dot(xy).oneMinus().max(0).sqrt()).mul(0.5).add(0.5);
  const smooth = normalMap(fine) as unknown as Node<'vec3'>;
  const facet = cross(dFdx(positionView), dFdy(positionView)).normalize();
  material.normalNode = mix(smooth, facet, bent.mul(0.85).clamp(0, 0.85)).normalize();

  const front = place.z.lessThan(0);
  const broken = hash(more.x.add(place.x.greaterThan(0).select(3, 7)).add(front.select(0, 11)))
    .add(0.35)
    .greaterThan(damage);
  const headlight = vec3(1, 0.96, 0.88).mul(state.y.mul(9).add(0.02));
  const taillight = vec3(1, 0.02, 0.015).mul(state.y.mul(0.9).add(state.z.mul(4)).add(0.03));
  const shining = front.select(headlight, taillight).mul(lamp).mul(broken.select(1, 0));
  // On the roof: a taxi's sign, or red and blue lights taking turns.
  const roof = smoothstep(cabin.y.add(0.06), cabin.y.add(0.09), place.y);
  const flashing = more.y.lessThan(-2).select(1, -1);
  const turn = place.x.sign().equal(flashing).select(14, 0);
  const beacon = more.y.lessThan(0).select(turn, more.y.mul(1.6));
  material.emissiveNode = shining
    .add(colour.rgb.mul(roof).mul(beacon))
    .add(insideOf(place, glass, cabin, more, damage, cracked, gone))
    .mul(burnt.oneMinus());
  return material;
}

/**
 * What is wrong with the window a dot is on: 1 when it is cracked, and 1 where it is gone. Some of a
 * broken one stays along its foot and its top.
 */
const windowState = (
  place: Node<'vec3'>,
  facing: Node<'vec3'>,
  cabin: Node<'vec4'>,
  windows: Node<'vec4'>,
): Node<'vec2'> => {
  const side = place.x.lessThan(0).select(windows.z, windows.w);
  const back = place.z.greaterThan(cabin.z.add(PILLAR));
  const ofSide = back.select(side.div(3).add(0.01).floor(), side.add(0.01).mod(3).floor());
  const state = facing.z
    .lessThan(-FACES_ENDS)
    .select(windows.x, facing.z.greaterThan(FACES_ENDS).select(windows.y, ofSide));
  const lane = place.x.add(place.z).mul(11);
  const tooth = lane.fract().sub(0.5).abs().mul(2);
  const long = lane.floor().mul(12.9898).sin().mul(43758.5453).fract().mul(0.1);
  const stays = place.y
    .sub(cabin.x)
    .min(cabin.y.sub(place.y).sub(0.05))
    .lessThan(tooth.mul(long).add(0.02));
  const isGone = state.greaterThan(1.5);
  return vec2(state.greaterThan(0.5).select(1, 0), isGone.and(stays.not()).select(1, 0));
};

/** Cheap soft noise, 0 … 1. */
const fbm = Fn(([p]: [Node<'vec3'>]) => {
  const a = p.x.sin().add(p.y.mul(1.7).sin()).add(p.z.mul(1.3).sin());
  const q = p.mul(2.3).add(a);
  const b = q.x.sin().mul(q.z.cos()).add(q.y.mul(1.9).add(q.z).sin());
  const r = p.mul(6.1).add(b);
  const c = r.x.sin().mul(r.y.sin()).add(r.z.sin());
  return a.mul(0.09).add(b.mul(0.12)).add(c.mul(0.08)).add(0.5).clamp(0, 1);
});

/**
 * How far a corner of the body is pushed in (xyz, m), and how crumpled it is there (w).
 * Why in the shader: no car needs a body of its own, however it was driven.
 */
const dent = (
  at: Node<'vec3'>,
  damage: Node<'float'>,
  seed: Node<'float'>,
  cabin: Node<'vec4'>,
): Node<'vec4'> =>
  Fn(() => {
    const out = vec4(0).toVar();
    If(damage.greaterThan(0.08).and(at.y.greaterThan(0.2)), () => {
      const p = at.toVar();
      Loop(DENTS, ({ i }) => {
        const k = float(i).add(seed.mul(13)).toVar();
        const side = hash(k).greaterThan(0.5).select(1, -1);
        // Most knocks are taken at the ends, the nose first.
        const along = float(i)
          .lessThan(4)
          .select(hash(k.add(31)).mul(0.5).sub(2.15), 1.9);
        const where = vec3(
          hash(k.add(57)).mul(0.9).mul(side),
          hash(k.add(83)).mul(0.5).add(cabin.x.mul(0.45)),
          float(i)
            .equal(2)
            .select(hash(k.add(5)).sub(0.5).mul(2), along),
        );
        const reach = hash(k.add(101)).mul(0.35).add(0.45);
        const near = smoothstep(reach, 0, p.distance(where));
        // It takes damage before the next one shows.
        const deep = damage.mul(DENTS).sub(float(i)).clamp(0, 1).mul(near).toVar();
        const inward = vec3(0, 0.35, 0).sub(where).normalize();
        const crumple = p.mul(23).add(seed).sin().mul(0.05).mul(deep);
        out.addAssign(vec4(inward.mul(deep.mul(0.26)).add(crumple), deep));
      });
    });
    return out;
  })();

/**
 * What you see through the glass: seats, whoever sits in them, and the street through the windows
 * on the other side.
 * Why worked out per dot: the car files are closed skins, and a real interior for each of them
 * would cost more triangles than the car.
 */
function insideOf(
  place: Node<'vec3'>,
  glass: Node<'bool'>,
  cabin: Node<'vec4'>,
  more: Node<'vec4'>,
  damage: Node<'float'>,
  crackedPane: Node<'float'>,
  gone: Node<'float'>,
): Node<'vec3'> {
  return Fn(() => {
    const seen = vec3(0).toVar();
    If(glass, () => {
      const eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz;
      const look = place.sub(eye).normalize().toVar();
      const belt = cabin.x;
      const roof = cabin.y;
      const width = float(INNER);
      const lowest = vec3(width.negate(), belt.sub(0.55), cabin.z.sub(0.1));
      const highest = vec3(width, roof, cabin.w);
      const from = place.toVar();
      const way = look.abs().max(0.0005).mul(look.sign().add(0.001).sign()).toVar();
      /** Where the look enters and leaves a box. */
      const through = (low: Node<'vec3'>, high: Node<'vec3'>) => {
        const a = low.sub(from).div(way);
        const b = high.sub(from).div(way);
        const near = a.min(b);
        const far = a.max(b);
        return vec2(near.x.max(near.y).max(near.z), far.x.min(far.y).min(far.z));
      };
      const leaves = through(lowest, highest).y.max(0).toVar();
      const end = from.add(way.mul(leaves)).toVar();
      // The light that comes in from the sky and off the street.
      const day = skyRadiance(vec3(0, 0.5, 0), float(1))
        .mul(SKY.strength)
        .toVar();
      // Out through the far windows, or on to the trim, darker the lower.
      const out = end.y.greaterThan(belt.add(0.02)).and(end.y.lessThan(roof.sub(0.03)));
      const outside = skyRadiance(
        modelWorldMatrix.mul(vec4(look, 0)).xyz.normalize(),
        float(0.5),
      ).mul(SKY.strength);
      const trim = day.mul(smoothstep(belt.sub(0.6), belt, end.y).mul(0.07).add(0.02));
      seen.assign(out.select(outside.mul(0.5), trim));
      const nearest = leaves.toVar();
      const stop = (hit: Node<'vec2'>, lit: Node<'float'>) => {
        const first = hit.x.max(0);
        If(hit.y.greaterThan(first).and(first.lessThan(nearest)), () => {
          nearest.assign(first);
          const y = from.y.add(way.y.mul(first));
          seen.assign(day.mul(lit).mul(smoothstep(belt.sub(0.5), roof, y).mul(0.8).add(0.35)));
        });
      };
      /** A round thing: a head, a pair of shoulders. */
      const ball = (middle: Node<'vec3'>, size: Node<'vec3'>, lit: Node<'float'>) => {
        const o = from.sub(middle).div(size);
        const d = way.div(size);
        const a = d.dot(d);
        const b = o.dot(d);
        const c = o.dot(o).sub(1);
        const under = b.mul(b).sub(a.mul(c)).toVar();
        const t = b.negate().sub(under.max(0).sqrt()).div(a);
        // Lit from above, darker towards the edge.
        const up = o.add(d.mul(t)).div(size).normalize().y;
        const round = up
          .mul(0.45)
          .add(0.6)
          .mul(under.max(0).sqrt().div(a.sqrt()).mul(0.5).add(0.5));
        If(under.greaterThan(0), () => stop(vec2(t, t.add(0.1)), lit.mul(round)));
      };
      // The front seats stand behind the middle of the windscreen, the bench near the back.
      const seat = cabin.z.add(1.05).min(cabin.w.sub(0.12)).toVar();
      const leather = float(0.09);
      for (const side of [-1, 1]) {
        const x = side * 0.37;
        stop(
          through(
            vec3(x - 0.23, belt.sub(0.6), seat),
            vec3(x + 0.23, belt.add(0.07), seat.add(0.13)),
          ),
          leather,
        );
        stop(
          through(
            vec3(x - 0.12, belt.add(0.05), seat.add(0.02)),
            vec3(x + 0.12, belt.add(0.24), seat.add(0.11)),
          ),
          leather,
        );
        // Somebody in it: 1 the driver, 2 also next to them.
        If(more.z.greaterThan(side < 0 ? 0.5 : 1.5), () => {
          ball(vec3(x, belt.add(0.2), seat.sub(0.14)), vec3(0.085, 0.12, 0.1), float(0.3));
          ball(vec3(x, belt.sub(0.14), seat.sub(0.1)), vec3(0.24, 0.27, 0.14), float(0.16));
        });
      }
      stop(
        through(
          vec3(-0.6, belt.sub(0.6), cabin.w.sub(0.75)),
          vec3(0.6, belt.add(0.04), cabin.w.sub(0.6)),
        ),
        leather,
      );
      // The dashboard, and the wheel before the driver.
      stop(
        through(
          vec3(-0.66, belt.sub(0.5), cabin.z.sub(0.1)),
          vec3(0.66, belt.sub(0.02), cabin.z.add(0.3)),
        ),
        float(0.05),
      );
      // Tinted; and cracked white once the car has taken enough.
      seen.mulAssign(mix(vec3(0.72, 0.8, 0.78), vec3(1), gone));
      const crack = place.mul(31);
      const web = crack.x
        .add(crack.y.mul(1.7).sin())
        .sin()
        .abs()
        .min(crack.y.add(crack.z.mul(1.3).sin().mul(2)).sin().abs());
      const cracked = smoothstep(0.06, 0.01, web)
        .mul(smoothstep(0.45, 0.8, damage).max(crackedPane))
        .mul(gone.oneMinus());
      seen.assign(mix(seen, day.mul(0.6), cracked));
    });
    return seen;
  })();
}
