import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  LinearMipmapLinearFilter,
  Mesh,
  SRGBColorSpace,
} from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import {
  attribute,
  float,
  mix,
  positionWorld,
  smoothstep,
  texture,
  uniform,
  uv,
  varying,
  vec2,
  vec4,
} from 'three/tsl';
import { obeyBlackout } from '../../../render/blackout';
import { alongWall } from '../../../render/roomBehindGlass';
import { hollows, letItRain } from '../../../render/wetGround';
import { turnAlong, turnNormal } from '../plan';
import { sideOf } from './Face';
import { BOARD_FOOT, houseTop, type Advert, type HousePlan, type HouseSide } from './house';
import { POSTERS } from './planAdverts';
import { noMotion } from '../../../render/noMotion';

const COLUMNS = 2;
const ROWS = POSTERS.length / COLUMNS;
const CELL = { width: 1024, height: 512 } as const;
type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Ground, letters and one more colour of each poster. */
const COLOURS = [
  ['#b3161b', '#fff4e2', '#f2c14e'],
  ['#14233f', '#ffffff', '#ff7a2f'],
  ['#3a2217', '#f4e3c8', '#d98e4a'],
  ['#f3b61f', '#1d1a16', '#b5341f'],
  ['#1c6b4a', '#f3f7ec', '#f4c542'],
  ['#f4ead8', '#9c1f17', '#e0952b'],
  ['#0f1130', '#ffe9a8', '#8f7bff'],
  ['#5b1a6b', '#ffe45c', '#2fd3c5'],
] as const;

const disc = (g: Pen, x: number, y: number, r: number, fill: string) => {
  g.fillStyle = fill;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
};
const slab = (g: Pen, x: number, y: number, w: number, h: number, r: number, fill: string) => {
  g.fillStyle = fill;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
};

/** One simple drawing per poster, around (0, 0), about 300 dots high. */
const DRAWINGS: Readonly<
  Record<(typeof POSTERS)[number]['look'], (g: Pen, letters: string, more: string) => void>
> = {
  can(g, letters, more) {
    slab(g, -80, -150, 160, 300, 26, '#c9ced2');
    slab(g, -80, -110, 160, 220, 4, letters);
    slab(g, -80, -40, 160, 80, 0, more);
    disc(g, 0, 0, 52, '#b3161b');
    disc(g, 0, 0, 30, letters);
  },
  weight(g, letters, more) {
    slab(g, -190, -14, 380, 28, 10, '#aab4c0');
    for (const s of [-1, 1]) {
      slab(g, s * 118 - 22, -110, 44, 220, 12, more);
      slab(g, s * 164 - 16, -76, 32, 152, 10, letters);
    }
  },
  cup(g, letters, more) {
    g.lineWidth = 26;
    g.strokeStyle = letters;
    g.beginPath();
    g.arc(112, 20, 52, -1.4, 1.4);
    g.stroke();
    slab(g, -120, -50, 240, 180, 60, letters);
    slab(g, -104, -44, 208, 34, 17, more);
    g.lineWidth = 12;
    for (const x of [-50, 0, 50]) {
      g.beginPath();
      g.moveTo(x, -80);
      g.bezierCurveTo(x + 30, -110, x - 30, -130, x, -165);
      g.stroke();
    }
  },
  table(g, letters, more) {
    g.save();
    g.rotate(-0.22);
    slab(g, -180, -40, 360, 36, 8, more);
    for (const x of [-150, 124]) slab(g, x, -10, 26, 150, 6, letters);
    g.restore();
  },
  bus(g, letters, more) {
    slab(g, -200, -90, 400, 180, 28, letters);
    for (let i = 0; i < 4; i++) slab(g, -180 + i * 92, -66, 76, 66, 8, '#274d5c');
    slab(g, -200, 22, 400, 26, 0, more);
    for (const x of [-120, 120]) {
      disc(g, x, 92, 40, '#16181a');
      disc(g, x, 92, 16, '#9aa3a8');
    }
  },
  pizza(g, letters, more) {
    g.save();
    g.rotate(0.35);
    g.fillStyle = more;
    g.beginPath();
    g.moveTo(0, 170);
    g.lineTo(-150, -110);
    g.quadraticCurveTo(0, -180, 150, -110);
    g.fill();
    g.fillStyle = '#f7cf6b';
    g.beginPath();
    g.moveTo(0, 140);
    g.lineTo(-116, -84);
    g.quadraticCurveTo(0, -136, 116, -84);
    g.fill();
    for (const [x, y] of [
      [-46, -60],
      [44, -66],
      [2, 6],
      [-8, 74],
    ] as const)
      disc(g, x, y, 24, letters);
    g.restore();
  },
  moon(g, letters, more) {
    disc(g, 0, 0, 140, letters);
    disc(g, 62, -34, 122, '#0f1130');
    for (const [x, y, r] of [
      [70, -60, 9],
      [120, 30, 6],
      [40, 60, 7],
    ] as const)
      disc(g, x, y, r, more);
  },
  radio(g, letters, more) {
    slab(g, -170, -70, 340, 190, 24, letters);
    disc(g, -80, 26, 62, '#2b0f33');
    disc(g, -80, 26, 26, more);
    slab(g, 16, -36, 126, 46, 8, more);
    for (const x of [44, 114]) disc(g, x, 66, 20, '#2b0f33');
    g.lineWidth = 9;
    g.strokeStyle = letters;
    g.beginPath();
    g.moveTo(110, -70);
    g.lineTo(170, -170);
    g.stroke();
  },
};

function paintPosters(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = CELL.width * COLUMNS;
  canvas.height = CELL.height * ROWS;
  const g = canvas.getContext('2d');
  if (g)
    POSTERS.forEach(({ title, line, look }, i) => {
      const [ground, letters, more] = COLOURS[i] ?? COLOURS[0];
      g.save();
      g.translate((i % COLUMNS) * CELL.width, Math.floor(i / COLUMNS) * CELL.height);
      g.beginPath();
      g.rect(0, 0, CELL.width, CELL.height);
      g.clip();
      g.fillStyle = ground;
      g.fillRect(0, 0, CELL.width, CELL.height);
      // A broad stripe of light behind the drawing.
      g.globalAlpha = 0.16;
      g.fillStyle = more;
      g.beginPath();
      g.moveTo(560, 0);
      g.lineTo(CELL.width, 0);
      g.lineTo(CELL.width, CELL.height);
      g.lineTo(700, CELL.height);
      g.fill();
      g.globalAlpha = 1;
      g.textBaseline = 'middle';
      g.fillStyle = letters;
      const lines =
        title.length > 12
          ? [title.slice(0, title.lastIndexOf(' ')), title.slice(title.lastIndexOf(' ') + 1)]
          : [title];
      const size = lines.length > 1 ? 118 : 150;
      g.font = `700 ${size}px "Oswald", "Arial Narrow", sans-serif`;
      lines.forEach((t, k) =>
        g.fillText(t, 56, 210 + (k - (lines.length - 1) / 2) * size * 1.12, 600),
      );
      g.fillStyle = more;
      g.fillRect(58, 354, 120, 10);
      g.fillStyle = letters;
      g.font = '500 44px "Oswald", "Arial Narrow", sans-serif';
      g.fillText(line, 56, 420, 640);
      g.translate(812, 256);
      DRAWINGS[look](g, letters, more);
      g.restore();
    });
  const picture = new CanvasTexture(canvas);
  picture.colorSpace = SRGBColorSpace;
  picture.minFilter = LinearMipmapLinearFilter;
  picture.anisotropy = 8;
  return picture;
}

/** One flat piece per advert: its corners, its place in the picture, and whether it is paint. */
function flatPieces(houses: readonly HousePlan[]): BufferGeometry {
  const [position, normal, at, painted, index]: number[][] = [[], [], [], [], []];
  const add = (
    h: HousePlan,
    side: HouseSide,
    { middle, width, poster }: Advert,
    paint: boolean,
  ) => {
    const s = sideOf(h.rect, side.turn);
    const [a, n] = [turnAlong(side.turn), turnNormal(side.turn)];
    const out = paint ? 0.015 : -1.01;
    const high = width / 2;
    const top = houseTop(h);
    const foot = paint ? Math.max(3.4, top - high - 1) : top + BOARD_FOOT;
    const base = (position?.length ?? 0) / 3;
    const [column, row] = [poster % COLUMNS, ROWS - 1 - Math.floor(poster / COLUMNS)];
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ] as const) {
      const along = middle + (u - 0.5) * width;
      position?.push(s.x + a.x * along + n.x * out, foot + v * high, s.z + a.z * along + n.z * out);
      normal?.push(n.x, 0, n.z);
      at?.push((column + u) / COLUMNS, (row + v) / ROWS);
      painted?.push(paint ? 1 : 0);
    }
    index?.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (const h of houses)
    for (const side of h.sides) {
      if (side.board) add(h, side, side.board, false);
      if (side.mural) add(h, side, side.mural, true);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position ?? []), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normal ?? []), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(at ?? []), 2));
  g.setAttribute('aPainted', new BufferAttribute(new Float32Array(painted ?? []), 1));
  g.setIndex(index ?? []);
  g.computeBoundingSphere();
  return g;
}

/**
 * The adverts of the whole city: billboards on roofs, lit from below at night, and old paint on
 * brick that the weather has taken pieces of. One draw call.
 */
export class Adverts {
  readonly mesh: Mesh;
  private readonly night = uniform(0);

  constructor(houses: readonly HousePlan[]) {
    this.mesh = new Mesh(flatPieces(houses), this.material());
    this.mesh.name = 'adverts';
    this.mesh.receiveShadow = true;
  }

  private material(): MeshStandardNodeMaterial {
    const material = new MeshStandardNodeMaterial({
      name: 'advert',
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const old = varying(attribute<'float'>('aPainted', 'float'));
    const picture = texture(paintPosters(), uv()).rgb;
    const along = positionWorld.dot(alongWall());
    const spots = (metres: number): Node<'float'> =>
      texture(hollows(), vec2(along, positionWorld.y).div(metres)).r;
    // Paint comes off in flakes, in some places more than in others.
    const worn = smoothstep(0.33, 0.5, spots(9).mul(0.55).add(spots(1.7).mul(0.45)));
    material.colorNode = vec4(mix(picture, picture.mul(0.75).add(0.05), old), 1);
    material.opacityNode = mix(float(1), worn.mul(0.82), old);
    material.roughnessNode = mix(float(0.45), float(0.95), old);
    // The lamps stand below: the foot of a board is brightest.
    const lamps = uv().y.mul(ROWS).fract().oneMinus().mul(0.8).add(0.35);
    material.emissiveNode = picture.mul(lamps).mul(this.night).mul(old.oneMinus()).mul(2.4);
    material.mrtNode = noMotion();
    return letItRain(obeyBlackout(material));
  }

  setNight(night: number): void {
    this.night.value = night;
  }
}
