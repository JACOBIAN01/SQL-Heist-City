import type { Node } from 'three/webgpu';
import { float, mix, smoothstep, step, vec2, vec3 } from 'three/tsl';

/** What hangs, stands or turns along the walls of a shop. */
export const GOODS = {
  packets: 0,
  books: 1,
  clothes: 2,
  counter: 3,
  machines: 4,
  tools: 5,
  heaps: 6,
  posters: 7,
} as const;

const SELLS: Readonly<Record<string, number>> = {
  BOOKS: GOODS.books,
  STATIONERY: GOODS.books,
  RECORDS: GOODS.books,
  TAILOR: GOODS.clothes,
  SHOES: GOODS.clothes,
  BAKERY: GOODS.counter,
  PIZZA: GOODS.counter,
  NOODLES: GOODS.counter,
  COFFEE: GOODS.counter,
  SANDWICHES: GOODS.counter,
  LAUNDRY: GOODS.machines,
  ARCADE: GOODS.machines,
  TOOLS: GOODS.tools,
  REPAIRS: GOODS.tools,
  BICYCLES: GOODS.tools,
  CLOCKS: GOODS.tools,
  FLOWERS: GOODS.heaps,
  GROCER: GOODS.heaps,
  'FISH MARKET': GOODS.heaps,
  INSURANCE: GOODS.posters,
  BARBER: GOODS.posters,
  'MAPS & MAIL': GOODS.posters,
};

/** What a shop of this name sells; packets on shelves when nothing else fits. */
export const goodsOf = (name: string): number => SELLS[name] ?? GOODS.packets;

type F = Node<'float'>;

interface Wall {
  /** Along the wall and up it (m). */
  readonly along: F;
  readonly up: F;
  /** Whether this is the wall opposite the window. */
  readonly back: Node<'bool'>;
  readonly sells: F;
  readonly own: F;
  readonly tint: Node<'vec3'>;
}

/**
 * The walls of a shop with its goods. Every kind is worked out and the right one weighed in: a
 * value first used inside one branch of a choice would be empty in the others.
 */
export function shopWalls({ along, up, back, sells, own, tint }: Wall): Node<'vec3'> {
  const chance = (a: F, b: F): F =>
    a.mul(127.1).add(b.mul(311.7)).add(own.mul(74.7)).sin().mul(43758.5453).fract();
  const own3 = (n: F) => vec3(n.mul(9.7).fract(), n.mul(23.3).fract(), n.mul(41.9).fract());
  /** Things in their own colours, some of them the shop's. */
  const goods = (n: F) => mix(own3(n).mul(0.7).add(0.15), tint, n.mul(5.3).fract().mul(0.3));
  const is = (kind: number): F => step(sells.sub(kind).abs(), float(0.4));
  const wood = vec3(0.3, 0.24, 0.18);
  const plaster = vec3(0.42, 0.38, 0.32).toVar();

  /** Shelves `high` apart, with things `wide`: how full, how tall and in what colours. */
  const shelves = (wide: number, high: number, least: number, gap: number, dull: number) => {
    const row = up.div(high).floor();
    const inRow = up.div(high).fract();
    const n = chance(along.div(wide).floor(), row).toVar();
    const middle = along.div(wide).fract().sub(0.5).abs();
    const stands = step(inRow, n.mul(0.88 - least).add(least))
      .mul(step(middle, float(0.5 - gap)))
      .mul(step(float(0.06), n));
    const thing = mix(goods(n), vec3(goods(n).dot(vec3(0.33))), dull).mul(
      middle.mul(-0.7).add(1.1),
    );
    const shelf = mix(wood.mul(inRow.mul(0.6).add(0.35)), thing, stands);
    return mix(shelf, vec3(0.55, 0.43, 0.3), step(float(0.93), inRow));
  };
  const packets = shelves(0.17, 0.45, 0.35, 0.06, 0);
  const books = shelves(0.05, 0.34, 0.6, 0.03, 0.3);

  // Two rails with garments, darker in their folds.
  const rail = up.div(1.12).fract().toVar();
  const cloth = chance(along.div(0.13).floor(), up.div(1.12).floor()).toVar();
  const fold = along.div(0.13).fract().sub(0.5).abs();
  const hangs = step(cloth.mul(0.25).add(0.12), rail).mul(step(rail, float(0.86)));
  const clothes = mix(
    plaster.mul(0.75),
    mix(goods(cloth), vec3(0.12, 0.13, 0.17), step(cloth.mul(7).fract(), float(0.45))).mul(
      fold.mul(-1.3).add(1.05),
    ),
    hangs,
  );

  // White tiles; over the counter on the far wall lit boards with the menu.
  const joint = step(float(0.94), along.div(0.15).fract().max(up.div(0.15).fract()));
  const tiles = mix(vec3(0.4, 0.36, 0.29), vec3(0.24, 0.21, 0.17), joint).add(tint.mul(0.04));
  const boardX = along.add(20).div(1.05).fract();
  const inBoard = step(float(0.05), boardX)
    .mul(step(boardX, float(0.95)))
    .mul(step(float(1.62), up))
    .mul(step(up, float(2.22)));
  const lines = step(up.mul(13).fract(), float(0.42)).mul(
    step(chance(along.mul(22).floor(), up.mul(13).floor()), float(0.6)),
  );
  const menu = mix(vec3(0.05, 0.06, 0.06), vec3(1.5, 1.35, 1.05), lines).add(tint.mul(0.12));
  const counterFront = mix(tint.mul(0.35).add(0.12), vec3(0.8, 0.76, 0.68), step(float(0.98), up));
  const counter = mix(mix(tiles, menu, inBoard), counterFront, step(up, float(1.06)));

  // Machines side by side, each with a round window that somebody's washing or game lights up.
  const cell = along.div(0.72);
  const m = chance(cell.floor(), float(3)).toVar();
  const from = vec2(cell.fract().sub(0.5).mul(0.72), up.sub(0.72)).toVar();
  const hole = from.length();
  const body = step(up, float(1.28)).mul(step(from.x.abs(), float(0.335)));
  const drum = mix(goods(m), tint.mul(1.5), 0.4).mul(
    chance(from.x.mul(18).floor(), from.y.mul(18).floor()).mul(0.6).add(0.4),
  );
  const machine = mix(
    mix(vec3(0.78, 0.8, 0.8), vec3(0.22, 0.24, 0.26), smoothstep(0.25, 0.24, hole)),
    drum,
    smoothstep(0.2, 0.19, hole),
  );
  const panel = step(float(1.08), up).mul(step(up, float(1.22)));
  const machines = mix(plaster, mix(machine, vec3(0.16, 0.19, 0.24), panel), body);

  // A board full of things on hooks, round ones and long ones.
  const spot = vec2(along.div(0.42), up.div(0.42));
  const h = chance(spot.x.floor(), spot.y.floor()).toVar();
  const at = spot.fract().sub(0.5).toVar();
  const wheel = smoothstep(0.05, 0.03, at.length().sub(h.mul(0.16).add(0.2)).abs());
  const long = step(at.x.abs(), float(0.05)).mul(step(at.y.abs(), float(0.36)));
  const headOf = step(at.x.abs(), float(0.17)).mul(step(at.y.sub(0.26).abs(), float(0.08)));
  const hung = mix(wheel, long.max(headOf), step(h, float(0.62))).mul(step(float(0.12), h));
  const holes = step(
    up.mul(20).fract().sub(0.5).length().max(along.mul(20).fract().sub(0.5).length()),
    float(0.12),
  );
  const tools = mix(
    vec3(0.52, 0.4, 0.26).mul(holes.mul(-0.5).add(1)),
    mix(vec3(0.32, 0.34, 0.37), goods(h), step(h.mul(3).fract(), float(0.5))),
    hung,
  );

  // Heaps in boxes, row above row: round things of one colour a box.
  const boxOf = vec2(along.div(0.62), up.div(0.55)).toVar();
  const k = chance(boxOf.x.floor(), boxOf.y.floor()).toVar();
  const bead = vec2(along.div(0.085), up.div(0.075)).toVar();
  const roundness = vec2(
    bead.x.add(bead.y.floor().mul(0.5)).fract().sub(0.5),
    bead.y.fract().sub(0.5),
  );
  const ripe = mix(vec3(0.75, 0.2, 0.06), vec3(0.2, 0.5, 0.1), step(k.mul(5).fract(), float(0.4)));
  const heapColour = mix(ripe, vec3(0.85, 0.6, 0.1), step(k.mul(11).fract(), float(0.3))).toVar();
  const inBox = step(float(0.24), boxOf.y.fract()).mul(step(boxOf.x.fract(), float(0.93)));
  const heap = heapColour.mul(roundness.length().mul(-1.1).add(1.15));
  const heaps = mix(vec3(0.42, 0.29, 0.16), heap, inBox);

  // Plain walls with a dado and framed pictures.
  const frame = vec2(along.add(20).div(1.2).fract().sub(0.5).mul(1.2).abs(), up.sub(1.55).abs());
  const inFrame = step(frame.x, float(0.36)).mul(step(frame.y, float(0.44)));
  const inPicture = step(frame.x, float(0.31)).mul(step(frame.y, float(0.39)));
  const f = chance(along.add(20).div(1.2).floor(), float(9)).toVar();
  const sheet = mix(
    goods(f),
    vec3(0.85, 0.83, 0.76),
    step(frame.y.add(frame.x).sin().abs(), float(0.35)),
  );
  const painted = mix(plaster, tint.mul(0.25).add(0.12), step(up, float(0.95)));
  const posters = mix(mix(painted, vec3(0.1, 0.09, 0.08), inFrame), sheet, inPicture);

  const all = packets
    .mul(is(GOODS.packets))
    .add(books.mul(is(GOODS.books)))
    .add(clothes.mul(is(GOODS.clothes)))
    .add(mix(tiles, counter, back.select(float(1), float(0))).mul(is(GOODS.counter)))
    .add(machines.mul(is(GOODS.machines)))
    .add(tools.mul(is(GOODS.tools)))
    .add(heaps.mul(is(GOODS.heaps)))
    .add(posters.mul(is(GOODS.posters)));
  return vec3(all).mul(mix(float(1), float(0.7), step(float(2.25), up)));
}
