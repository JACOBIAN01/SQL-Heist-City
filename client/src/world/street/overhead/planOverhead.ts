import { SeededRng, type CityLayout } from '@heist/shared';

export interface Point {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** A line that hangs between two points. */
export interface Cable {
  readonly from: Point;
  readonly to: Point;
  /** How far its middle hangs below the straight line (m). */
  readonly sag: number;
  /** Half its thickness (m). */
  readonly thick: number;
}

export interface Post {
  readonly x: number;
  readonly z: number;
  readonly kind: 'wood' | 'slim';
  /** Carries the grey drum that turns the current down. */
  readonly drum: boolean;
}

/** A string of lamps over the street: where each hangs, and where its light is taken to be. */
export interface LampString {
  readonly bulbs: readonly Point[];
  readonly middle: Point;
}

export interface OverheadPlan {
  readonly posts: readonly Post[];
  readonly cables: readonly Cable[];
  readonly strings: readonly LampString[];
}

/** Districts whose current still comes over wooden poles, and the one that hangs out lamps. */
const WIRED: ReadonlySet<string> = new Set(['old-town', 'docks', 'heights']);
const FESTIVE = 'market';

export const WOOD_POST = { height: 9.2, arm: 8.6, reach: 1.05 } as const;
export const SLIM_POST = { height: 6.4 } as const;
/** Along the side of a block (m): between lamps and trees, which stand 6.5 m apart. */
const POSTS_AT = [9.4, 28.9, 42.0] as const;
const STRINGS_AT = [11.5, 20.5, 31.5, 40.5] as const;
/** From the kerb onto the pavement (m). */
const FROM_KERB = 0.4;
const BULB_EVERY = 0.85;

/** Where a cable is, `t` of the way along: near enough to the curve a chain hangs in. */
export function pointOnCable({ from, to, sag }: Cable, t: number): Point {
  return {
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t - sag * 4 * t * (1 - t),
    z: from.z + (to.z - from.z) * t,
  };
}

/**
 * What hangs over the streets (59.3), from the city's seed: power lines down one side of the
 * north–south streets in the older districts, and strings of lamps across the market's.
 */
export function planOverhead(city: CityLayout): OverheadPlan {
  const rng = new SeededRng(`city-overhead:${city.settings.seed}`);
  const posts: Post[] = [];
  const cables: Cable[] = [];
  const strings: LampString[] = [];
  const at = (ix: number, iz: number) => city.blocks.find((b) => b.ix === ix && b.iz === iz);
  const n = city.settings.blocks;
  for (let ix = 0; ix < n; ix++) {
    /** The last pole of the block before, when the line goes on over the crossing. */
    let last: Post | undefined;
    for (let iz = 0; iz < n; iz++) {
      const block = at(ix, iz);
      if (!block) continue;
      const own = rng.fork(`${ix},${iz}`);
      const { outer } = block;
      if (WIRED.has(block.district)) {
        for (const along of POSTS_AT) {
          const post: Post = {
            x: outer.minX + FROM_KERB,
            z: outer.minZ + along,
            kind: 'wood',
            drum: own.bool(0.3),
          };
          if (last) cables.push(...powerLines(last, post));
          posts.push(post);
          last = post;
        }
      } else last = undefined;
      if (block.district === FESTIVE)
        for (const along of STRINGS_AT) {
          const z = outer.minZ + along;
          const west = outer.minX - city.settings.streetWidth - FROM_KERB;
          // From one pavement to the other, slightly askew.
          const [a, b] = [z + own.next() * 1.6 - 0.8, z + own.next() * 1.6 - 0.8];
          const ends = [
            { x: west, z: a },
            { x: outer.minX + FROM_KERB, z: b },
          ];
          posts.push(...ends.map((e): Post => ({ ...e, kind: 'slim', drum: false })));
          const cable: Cable = {
            from: { ...(ends[0] as { x: number; z: number }), y: SLIM_POST.height - 0.1 },
            to: { ...(ends[1] as { x: number; z: number }), y: SLIM_POST.height - 0.1 },
            sag: 0.9,
            thick: 0.012,
          };
          cables.push(cable);
          strings.push(hangLamps(cable));
        }
    }
  }
  return { posts, cables, strings };
}

/** Three wires on the arm and a thicker one below it, from pole to pole. */
function powerLines(a: Post, b: Post): Cable[] {
  const long = Math.hypot(b.x - a.x, b.z - a.z);
  const { arm, reach } = WOOD_POST;
  const line = (side: number, y: number, thick: number, sag: number): Cable => ({
    from: { x: a.x + side, y, z: a.z },
    to: { x: b.x + side, y, z: b.z },
    sag,
    thick,
  });
  return [
    ...[-reach, 0.35, reach].map((side) => line(side, arm + 0.22, 0.011, long * 0.022)),
    line(0.16, arm - 1.5, 0.026, long * 0.03),
  ];
}

function hangLamps(cable: Cable): LampString {
  const long = Math.hypot(cable.to.x - cable.from.x, cable.to.z - cable.from.z);
  const count = Math.floor(long / BULB_EVERY) - 1;
  const bulbs = Array.from({ length: count }, (_, i) => {
    const p = pointOnCable(cable, (i + 1) / (count + 1));
    return { ...p, y: p.y - 0.11 };
  });
  const middle = pointOnCable(cable, 0.5);
  return { bulbs, middle: { ...middle, y: middle.y - 0.2 } };
}
