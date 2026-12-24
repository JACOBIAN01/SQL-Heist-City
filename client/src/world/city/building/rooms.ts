import type { Node, UniformNode } from 'three/webgpu';
import { Fn, If, float, mix, smoothstep, time, vec2, vec3, vec4 } from 'three/tsl';
import { lookIntoRoom } from '../../../render/roomBehindGlass';

/** Floor to ceiling, and from the window to the far wall (m). */
const HEIGHT = 2.75;
const DEPTH = 4.6;
/** Furniture stands this far inside (m). */
const FURNITURE = 1.9;

/** What a window knows about the room behind it. */
export interface RoomSeen {
  /** Where on the glass: metres from the middle of the room, and above its floor. */
  readonly spot: Node<'vec2'>;
  readonly width: Node<'float'>;
  readonly own: Node<'float'>;
  readonly taste: Node<'float'>;
  /** Above 0.5 an office, else a home. */
  readonly office: Node<'float'>;
}

const part = (n: Node<'float'>, k: number) => n.mul(k).fract();
const near = (a: Node<'float'>, b: Node<'float'> | number, within: Node<'float'> | number) =>
  a.sub(b).abs().lessThan(within);

/**
 * What you see through a window (58.1): a room with depth, somebody's furniture, a lamp whose light
 * falls off over its walls, blinds or curtains, and now and then a person. Nothing of it is a
 * picture, so no two are alike. Returns its colour, and in `w` how much of it shines by itself.
 */
export function roomSeen(
  { spot, width, own, taste, office }: RoomSeen,
  /** Share of the rooms with a light on. */
  awake: UniformNode<'float', number>,
): Node<'vec4'> {
  return Fn(() => {
    const pane = vec2(spot.x, spot.y.sub(HEIGHT / 2)).toVar();
    const { at, look } = lookIntoRoom(pane, { width, height: HEIGHT, depth: DEPTH });
    const isOffice = office.greaterThan(0.5).toVar();
    // People leave their offices, and the cleaners leave the light on.
    const on = part(own, 13.7)
      .lessThan(isOffice.select(awake.mul(0.8), awake))
      .toVar();
    const up = at.y.add(HEIGHT / 2).toVar();
    const inside = at.z.toVar();
    const back = inside.greaterThan(DEPTH - 0.01).toVar();
    const floor = up.lessThan(0.01).toVar();
    const ceiling = up.greaterThan(HEIGHT - 0.01).toVar();
    const along = back.select(at.x, inside.sub(DEPTH / 2)).toVar();

    // A home: painted walls, a door, pictures, shelves and a wooden floor.
    const paint = mix(
      vec3(0.62, 0.58, 0.5),
      vec3(part(own, 3.1), part(own, 5.3), part(own, 8.9)).mul(0.5).add(0.25),
      part(taste, 4.7).mul(0.7),
    );
    const shift = part(own, 17.3).sub(0.5).mul(width.sub(1.6)).toVar();
    const door = back.and(near(at.x, shift, 0.42)).and(up.lessThan(2.05));
    const hang = part(own, 23.9).sub(0.5).mul(1.6).toVar();
    const frame = near(along, hang, 0.42)
      .and(near(up, 1.62, 0.3))
      .and(door.not());
    const canvas = near(along, hang, 0.37).and(near(up, 1.62, 0.25));
    const art = vec3(
      along.mul(5).add(up.mul(4)).add(own.mul(40)).sin(),
      along.mul(5).add(up.mul(6)).add(own.mul(43)).sin(),
      up.mul(6).add(own.mul(47)).sin(),
    )
      .mul(0.14)
      .add(0.34);
    const wall = door.select(
      vec3(0.24, 0.16, 0.1),
      frame.select(canvas.select(art, vec3(0.07, 0.05, 0.04)), paint),
    );
    const boards = inside.mul(7).fract().lessThan(0.06).select(0.6, 1);
    const rug = near(at.x, 0, width.mul(0.3)).and(near(inside, DEPTH * 0.55, 1));
    const home = floor.select(
      rug.select(
        vec3(part(taste, 7.1), part(taste, 11.7), part(taste, 3.9)).mul(0.4).add(0.12),
        vec3(0.33, 0.21, 0.12).mul(boards),
      ),
      ceiling.select(vec3(0.72, 0.7, 0.66), wall),
    );

    // An office: a carpet, a ceiling of tiles with light panels in it, glass partitions.
    const panel = near(part(at.x.add(20), 1 / 2.4), 0.5, 0.13).and(
      near(part(inside, 1 / 1.6), 0.5, 0.38),
    );
    const partition = back.and(up.lessThan(2.3)).and(part(at.x.add(20), 1 / 1.2).greaterThan(0.05));
    const work = floor.select(
      vec3(0.13, 0.15, 0.18),
      ceiling.select(
        panel.select(vec3(3), vec3(0.6)),
        partition.select(vec3(0.22, 0.27, 0.29), vec3(0.58, 0.57, 0.54)),
      ),
    );
    const colour = isOffice.select(work, home).toVar();

    // The lamp hangs in the middle: what is near it is brighter.
    const to = vec3(at.x, up.sub(HEIGHT - 0.45), inside.sub(DEPTH * 0.45)).toVar();
    const reach = float(2.1).div(to.dot(to).add(1.0));
    const lit = isOffice.select(float(0.4), reach.add(0.16)).toVar();
    const bulb = isOffice.not().and(
      vec2(at.x, inside.sub(DEPTH * 0.45))
        .length()
        .lessThan(0.22),
    );
    lit.assign(bulb.and(ceiling).select(4, lit));

    // Furniture, as cards in the middle of the room.
    const step = spot.add(look.xy.div(look.z).mul(FURNITURE)).toVar();
    If(inside.greaterThan(FURNITURE), () => {
      const x = step.x.toVar();
      const y = step.y.toVar();
      const seat = part(taste, 29).sub(0.5).mul(width.sub(2)).toVar();
      const sofa = near(x, seat, 0.95)
        .and(y.lessThan(near(x, seat, 0.72).select(0.74, 0.55)))
        .and(taste.lessThan(0.7));
      const stand = seat.add(part(own, 31).greaterThan(0.5).select(1.25, -1.25)).toVar();
      const pole = near(x, stand, 0.016).and(y.lessThan(1.4));
      const shade = near(x, stand, y.sub(1.4).mul(-0.3).add(0.2)).and(near(y, 1.52, 0.14));
      const plant = vec2(x.add(seat), y.sub(0.95))
        .length()
        .lessThan(x.mul(38).sin().mul(y.mul(31).sin()).mul(0.1).add(0.32))
        .and(taste.greaterThan(0.45));
      const desk = part(x.add(20), 1 / 1.7).toVar();
      const desks = y
        .lessThan(0.74)
        .and(y.greaterThan(0.68))
        .or(
          y
            .lessThan(0.7)
            .and(near(desk, 0.5, 0.46))
            .and(near(desk, 0.5, 0.43).not()),
        );
      const screen = near(y, 0.98, 0.17).and(near(desk, 0.5, 0.17));
      const chair = near(desk, 0.5, 0.13).and(y.greaterThan(0.4)).and(y.lessThan(0.86));
      If(isOffice, () => {
        colour.assign(
          screen.select(
            vec3(0.45, 0.7, 1).mul(part(taste, 9).add(0.6)),
            desks.select(vec3(0.42, 0.34, 0.25), chair.select(vec3(0.05), colour)),
          ),
        );
      }).Else(() => {
        const cloth = vec3(part(own, 41), part(own, 43), part(own, 47)).mul(0.45).add(0.08);
        colour.assign(
          shade.select(
            vec3(0.95, 0.8, 0.55),
            sofa.select(
              cloth.mul(y.mul(0.6).add(0.55)),
              plant.select(vec3(0.06, 0.16, 0.05), pole.select(vec3(0.04), colour)),
            ),
          ),
        );
        lit.assign(shade.select(2.4, sofa.or(plant).select(0.55, lit)));
      });
    });

    const warm = vec3(1.3, 0.9, 0.52);
    const cool = vec3(0.86, 0.98, 1.1);
    const lamp = isOffice
      .select(
        // Tubes of every age: from blue white to a tired yellow.
        mix(vec3(1.2, 0.98, 0.66), cool, smoothstep(0.2, 0.7, part(taste, 9.7))),
        taste.lessThan(0.74).select(warm, cool),
      )
      .mul(part(taste, 5).mul(0.9).add(0.35))
      .toVar();
    // A television in the dark: blue, and never still.
    const film = time.mul(2.3).add(own.mul(90)).floor();
    const flicker = film.mul(12.9898).sin().mul(43758.5453).fract().mul(0.5).add(0.35);
    const telly = taste.greaterThan(0.93).and(isOffice.not());
    const light = telly.select(vec3(0.25, 0.42, 0.9).mul(flicker), lamp).toVar();
    const shown = colour.mul(on.select(light.mul(lit), vec3(0.34))).toVar();

    // Somebody near the window.
    const by = spot.add(look.xy.div(look.z).mul(0.8)).toVar();
    const who = part(own, 53).toVar();
    If(on.and(who.lessThan(0.07)), () => {
      const sway = time.mul(0.5).add(own.mul(40)).sin().mul(0.05);
      const x = by.x.sub(part(own, 59).sub(0.5).mul(width.mul(0.5))).sub(sway);
      const head = vec2(x, by.y.sub(1.62)).length().sub(0.11);
      const body = vec2(x.abs().sub(0.11).max(0), by.y.sub(0.85).abs().sub(0.52).max(0))
        .length()
        .sub(0.12);
      shown.mulAssign(smoothstep(0, 0.02, head.min(body)).mul(0.92).add(0.08));
    });

    // Blinds pulled some way down, or curtains drawn from the sides: the lamp shines through.
    const cover = part(taste, 61).toVar();
    const down = float(2.5).sub(spot.y).toVar();
    const blind = cover.lessThan(0.36).and(down.lessThan(cover.mul(6)));
    const open = width.div(2).mul(cover.sub(0.55).mul(1.9));
    const drawn = cover.greaterThan(0.66).and(isOffice.not()).and(spot.x.abs().greaterThan(open));
    If(blind.or(drawn), () => {
      const slats = part(down, 18).sub(0.5).abs().mul(0.7).add(0.55);
      const folds = spot.x.mul(38).sin().mul(0.2).add(0.8);
      const cloth = mix(
        vec3(0.66, 0.6, 0.5),
        vec3(part(own, 67), part(own, 71), part(own, 73)).mul(0.6).add(0.2),
        drawn.select(0.6, 0.1),
      );
      shown.assign(
        cloth.mul(blind.select(slats, folds)).mul(on.select(light.mul(0.42), vec3(0.4))),
      );
    });
    return vec4(shown, on.select(1, 0.05));
  })();
}
