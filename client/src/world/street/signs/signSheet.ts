import { CanvasTexture, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';

type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** What the streets are called: north–south ones, then east–west ones, in the order they lie. */
export const AVENUES = ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'COMMIT', 'ROLLBACK'] as const;
export const STREETS = ['FROM', 'WHERE', 'JOIN', 'HAVING', 'ORDER', 'UNION'] as const;

export const PLATES = [
  'parking',
  'noParking',
  'limit',
  'school',
  'busStop',
  'hospital',
  'walk',
  'hand',
] as const;
export type Plate = (typeof PLATES)[number];

const SIZE = 1024;
const NAME = { wide: 512, high: 84 } as const;
const PLATE = 256;
const PLATES_FROM = 512;

/** Corner and size of a cell in the picture, 0 to 1, rows counted from the bottom. */
export type SignCell = readonly [u: number, v: number, w: number, h: number];

const cell = (x: number, y: number, w: number, h: number): SignCell => [
  x / SIZE,
  1 - (y + h) / SIZE,
  w / SIZE,
  h / SIZE,
];

/** The name plate of a street, by whether it runs north–south and which one it is. */
export function nameCell(vertical: boolean, line: number): SignCell {
  const list = vertical ? AVENUES : STREETS;
  const row = ((line % list.length) + list.length) % list.length;
  return cell(vertical ? 0 : NAME.wide, row * NAME.high, NAME.wide, NAME.high);
}

export function plateCell(plate: Plate): SignCell {
  const i = PLATES.indexOf(plate);
  return cell((i % 4) * PLATE, PLATES_FROM + Math.floor(i / 4) * PLATE, PLATE, PLATE);
}

const FONT = '"Oswald", "Arial Narrow", sans-serif';

function write(g: Pen, text: string, y: number, size: number, colour: string, weight = 700): void {
  g.fillStyle = colour;
  g.font = `${weight} ${size}px ${FONT}`;
  g.fillText(text, PLATE / 2, y, PLATE - 44);
}

/** A board with a border inside its edge. */
function board(g: Pen, fill: string, line: string): void {
  g.fillStyle = fill;
  g.fillRect(0, 0, PLATE, PLATE);
  g.strokeStyle = line;
  g.lineWidth = 8;
  g.beginPath();
  g.roundRect(12, 12, PLATE - 24, PLATE - 24, 18);
  g.stroke();
}

const DRAWINGS: Readonly<Record<Plate, (g: Pen) => void>> = {
  parking(g) {
    board(g, '#f2f2ee', '#1c7a45');
    write(g, '2 HOUR', 62, 54, '#1c7a45');
    write(g, 'PARKING', 122, 54, '#1c7a45');
    write(g, '8AM – 6PM', 186, 40, '#1c7a45', 500);
  },
  noParking(g) {
    board(g, '#f2f2ee', '#b3201e');
    write(g, 'P', 118, 150, '#1b1b1b');
    g.strokeStyle = '#c3231f';
    g.lineWidth = 18;
    g.beginPath();
    g.arc(128, 112, 82, 0, 7);
    g.moveTo(70, 54);
    g.lineTo(186, 170);
    g.stroke();
    write(g, 'ANY TIME', 222, 32, '#b3201e');
  },
  limit(g) {
    board(g, '#f2f2ee', '#1b1b1b');
    write(g, 'SPEED', 48, 42, '#1b1b1b');
    write(g, 'LIMIT', 92, 42, '#1b1b1b');
    write(g, '30', 178, 128, '#1b1b1b');
  },
  school(g) {
    board(g, '#e6c619', '#1b1b1b');
    write(g, 'SQL', 74, 76, '#1b1b1b');
    write(g, 'SCHOOL', 146, 58, '#1b1b1b');
    write(g, 'QUERY SLOWLY', 210, 34, '#1b1b1b', 500);
  },
  busStop(g) {
    board(g, '#1f4f8f', '#f2f2ee');
    g.fillStyle = '#f2f2ee';
    g.beginPath();
    g.roundRect(66, 44, 124, 118, 16);
    g.fill();
    g.fillStyle = '#1f4f8f';
    g.fillRect(80, 62, 96, 44);
    for (const x of [88, 168]) {
      g.beginPath();
      g.arc(x, 138, 11, 0, 7);
      g.fill();
    }
    write(g, 'GROUP BY BUS', 210, 36, '#f2f2ee');
  },
  hospital(g) {
    board(g, '#1f4f8f', '#f2f2ee');
    write(g, 'H', 136, 190, '#f2f2ee');
  },
  // White on black: the lamp behind it gives it its colour.
  walk(g) {
    g.fillStyle = '#000';
    g.fillRect(0, 0, PLATE, PLATE);
    g.strokeStyle = g.fillStyle = '#fff';
    g.lineCap = 'round';
    g.lineWidth = 24;
    g.beginPath();
    g.arc(140, 46, 24, 0, 7);
    g.fill();
    for (const line of [
      [136, 84, 124, 150],
      [124, 150, 164, 226],
      [124, 150, 86, 226],
      [134, 92, 182, 132],
      [134, 92, 88, 130],
    ] as const) {
      g.beginPath();
      g.moveTo(line[0], line[1]);
      g.lineTo(line[2], line[3]);
      g.stroke();
    }
  },
  hand(g) {
    g.fillStyle = '#000';
    g.fillRect(0, 0, PLATE, PLATE);
    g.fillStyle = '#fff';
    g.beginPath();
    g.roundRect(76, 112, 108, 108, 36);
    g.fill();
    for (const [x, y] of [
      [78, 54],
      [106, 34],
      [134, 38],
      [162, 58],
    ] as const) {
      g.beginPath();
      g.roundRect(x, y, 23, 110, 11);
      g.fill();
    }
    g.save();
    g.translate(66, 150);
    g.rotate(-0.7);
    g.beginPath();
    g.roundRect(-14, -44, 26, 84, 12);
    g.fill();
    g.restore();
  },
};

/** Paints all signs of the city, once. */
export function drawSignSheet(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d');
  if (g) {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    [AVENUES, STREETS].forEach((names, side) =>
      names.forEach((name, row) => {
        const [x, y] = [side * NAME.wide, row * NAME.high];
        g.fillStyle = '#17603a';
        g.fillRect(x, y, NAME.wide, NAME.high);
        g.strokeStyle = '#eef2ec';
        g.lineWidth = 4;
        g.beginPath();
        g.roundRect(x + 7, y + 7, NAME.wide - 14, NAME.high - 14, 10);
        g.stroke();
        g.fillStyle = '#eef2ec';
        g.font = `600 56px ${FONT}`;
        g.fillText(`${name} ${side ? 'ST' : 'AVE'}`, x + NAME.wide / 2, y + NAME.high / 2 + 3, 460);
      }),
    );
    PLATES.forEach((plate, i) => {
      g.save();
      g.translate((i % 4) * PLATE, PLATES_FROM + Math.floor(i / 4) * PLATE);
      g.beginPath();
      g.rect(0, 0, PLATE, PLATE);
      g.clip();
      DRAWINGS[plate](g);
      g.restore();
    });
  }
  const picture = new CanvasTexture(canvas);
  picture.colorSpace = SRGBColorSpace;
  picture.minFilter = LinearMipmapLinearFilter;
  picture.anisotropy = 8;
  return picture;
}
