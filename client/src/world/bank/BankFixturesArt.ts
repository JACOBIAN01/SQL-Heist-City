import {
  CatmullRomCurve3,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import {
  BANK_LAYOUTS,
  type BankLayout,
  type FixtureSpec,
  type GameMap,
  type PlacedBank,
} from '@heist/shared';
import { mergeByMaterial } from '../../render/mergeByMaterial';
import type { BankMaterials } from './bankMaterials';
import { block, inMetres, turned, type Outline } from './metalwork';

/** Velvet rope: the one fixture material that is not part of the surface set. */
export interface FixtureMaterials {
  readonly rope: MeshStandardMaterial;
}

export function createFixtureMaterials(): FixtureMaterials {
  return {
    rope: new MeshStandardMaterial({ name: 'bank-rope', color: 0x7a0f1b, roughness: 0.95 }),
  };
}

/** Counter-top screens: posts every 1.5 m, glass from 0.35 m above the counter up to 2 m, a brass rail. */
const SCREEN_TOP = 2.0;
const SCREEN_GAP = 0.35;
const POST_EVERY = 1.5;
/** Queue posts: every 1.2 m, a metre tall. */
const QUEUE_EVERY = 1.2;
const QUEUE_HEIGHT = 1.0;

/**
 * A run of fixtures laid out in its own frame: along x, `width` long, centred
 * on the origin, front toward +z. The caller turns it into place.
 */
function tellerScreen(spec: FixtureSpec, m: BankMaterials & FixtureMaterials): Group {
  const base = spec.base ?? 1.1;
  const g = new Group();
  const put = (geometry: BufferGeometry, material: Material, x: number, y: number, z = 0) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    g.add(mesh);
  };
  const posts = Math.max(2, Math.round(spec.width / POST_EVERY) + 1);
  const pitch = spec.width / (posts - 1);
  const high = SCREEN_TOP - base;
  for (let i = 0; i < posts; i++) {
    const x = -spec.width / 2 + i * pitch;
    put(block(0.045, high, 0.045), m.brass, x, base + high / 2);
    put(upright(POST_FOOT, 20), m.brass, x, base);
    put(upright(FINIAL, 20), m.brass, x, SCREEN_TOP + 0.02);
  }
  for (const [y, thick] of [
    [SCREEN_TOP, 0.045],
    [base + SCREEN_GAP, 0.03],
  ] as const)
    put(block(spec.width, thick, 0.05), m.brass, 0, y);
  for (let i = 0; i + 1 < posts; i++) {
    const x = -spec.width / 2 + (i + 0.5) * pitch;
    const pane = high - SCREEN_GAP;
    put(block(pitch - 0.045, pane, 0.012), m.glass, x, base + SCREEN_GAP + pane / 2);
    // A row of thin bars over the gap, a plate with the number of the window, a tray for notes.
    put(block(0.2, 0.09, 0.008), m.brass, x, SCREEN_TOP - 0.1, 0.012);
    for (const side of [-1, 1])
      for (let k = 0; k < 3; k++)
        put(
          inMetres(new CylinderGeometry(0.007, 0.007, SCREEN_GAP, 10)),
          m.brass,
          x + side * (pitch / 2 - 0.08 - k * 0.07),
          base + SCREEN_GAP / 2,
        );
    put(block(0.42, 0.012, 0.3), m.darkSteel, x, base + 0.006, 0.08);
    for (const side of [-1, 1])
      put(block(0.014, 0.03, 0.3), m.brass, x + side * 0.21, base + 0.015, 0.08);
  }
  return g;
}

/** A turned part that stands up: its outline goes by radius and height. */
const upright = (outline: Outline, sides: number) => turned(outline, sides).rotateX(-Math.PI / 2);
const POST_FOOT: Outline = [
  [0.05, 0],
  [0.05, 0.015],
  [0.036, 0.03],
  [0.034, 0.06],
];
const FINIAL: Outline = [
  [0.034, 0],
  [0.034, 0.012],
  [0.014, 0.02],
  [0.014, 0.03],
  [0.028, 0.042],
  [0.032, 0.058],
  [0.026, 0.074],
  [0.012, 0.084],
  [0.0005, 0.088],
];
const QUEUE_POST: Outline = [
  [0.17, 0],
  [0.17, 0.018],
  [0.16, 0.028],
  [0.09, 0.04],
  [0.04, 0.052],
  [0.026, 0.07],
  [0.024, QUEUE_HEIGHT - 0.12],
  [0.034, QUEUE_HEIGHT - 0.11],
  [0.034, QUEUE_HEIGHT - 0.05],
  [0.024, QUEUE_HEIGHT - 0.04],
  [0.022, QUEUE_HEIGHT - 0.02],
  [0.042, QUEUE_HEIGHT],
  [0.05, QUEUE_HEIGHT + 0.025],
  [0.042, QUEUE_HEIGHT + 0.052],
  [0.02, QUEUE_HEIGHT + 0.07],
  [0.0005, QUEUE_HEIGHT + 0.075],
];

function queuePosts(spec: FixtureSpec, m: BankMaterials & FixtureMaterials): Group {
  const g = new Group();
  const posts = Math.max(2, Math.round(spec.width / QUEUE_EVERY) + 1);
  const pitch = spec.width / (posts - 1);
  const xs = Array.from({ length: posts }, (_, i) => -spec.width / 2 + i * pitch);
  const post = upright(QUEUE_POST, 28);
  for (const x of xs) {
    const mesh = new Mesh(post, m.brass);
    mesh.position.x = x;
    g.add(mesh);
  }
  // Velvet ropes, hanging as ropes do, with a brass hook at either end.
  const hook = QUEUE_HEIGHT - 0.08;
  for (const x of xs.slice(0, -1)) {
    const path = new CatmullRomCurve3(
      Array.from({ length: 9 }, (_, i) => {
        const t = i / 8;
        return new Vector3(x + 0.05 + t * (pitch - 0.1), hook - 0.2 * 4 * t * (1 - t), 0);
      }),
    );
    g.add(new Mesh(new TubeGeometry(path, 20, 0.02, 10), m.rope));
    for (const end of [x + 0.05, x + pitch - 0.05]) {
      const cap = new Mesh(new SphereGeometry(0.026, 12, 8), m.brass);
      cap.position.set(end, hook, 0);
      g.add(cap);
    }
  }
  return g;
}

const BUILDERS = {
  tellerScreen,
  queuePosts,
} as const satisfies Record<
  FixtureSpec['kind'],
  (spec: FixtureSpec, m: BankMaterials & FixtureMaterials) => Object3D
>;

/** Which way to turn a run built along x so it lies along the spec's axis. */
const yawOf = (f: FixtureSpec) => (f.facing === '+x' || f.facing === '-x' ? Math.PI / 2 : 0);

/**
 * Dresses every bank's fixtures: the glass teller screens and the brass queue
 * posts with their ropes. Built in code (the interior kit has no such pieces)
 * and art only: nothing here collides.
 * Pattern: Strategy (one builder per fixture kind) — Why: a new fitting is one
 * more builder and one more kind in the layout.
 */
export function buildBankFixtures(
  map: GameMap,
  materials: BankMaterials,
  fixtureMaterials: FixtureMaterials = createFixtureMaterials(),
  layouts: ReadonlyMap<number, BankLayout> = BANK_LAYOUTS,
): Group {
  const root = new Group();
  root.name = 'bank-fixtures';
  const m = { ...materials, ...fixtureMaterials };
  for (const site of map.banks ?? []) {
    const layout = layouts.get(site.tier);
    if (layout) root.add(bankFixtures(layout, site, m));
  }
  return root;
}

function bankFixtures(
  layout: BankLayout,
  site: PlacedBank,
  m: BankMaterials & FixtureMaterials,
): Group {
  const bank = new Group();
  bank.name = `bank-fixtures-${layout.id}`;
  // One merged mesh per material per storey, tagged so BankLod can leave out floors nobody sees.
  for (let storey = 0; storey < layout.storeys; storey++) {
    const parts = new Group();
    for (const f of (layout.fixtures ?? []).filter((x) => x.storey === storey)) {
      const piece = BUILDERS[f.kind](f, m);
      piece.name = f.kind;
      piece.position.set(site.x + f.x, storey * layout.storeyHeight, site.z + f.z);
      piece.rotation.y = yawOf(f);
      parts.add(piece);
    }
    if (parts.children.length === 0) continue;
    const merged = mergeByMaterial(parts, `storey-${storey}`);
    merged.userData = { bankTier: site.tier, storey, fine: true };
    bank.add(merged);
  }
  return bank;
}
