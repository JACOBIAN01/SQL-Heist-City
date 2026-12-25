import {
  AdditiveBlending,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import {
  attribute,
  float,
  mix,
  mx_noise_float,
  positionGeometry,
  smoothstep,
  uniform,
  vec3,
} from 'three/tsl';
import { SKY } from '../render/skyLight';
import { gunParts, type GunMaterials } from './gunShapes';
import { noMotion } from '../render/noMotion';

/** Name of the flash at the end of the barrel. */
export const FLASH_NAME = 'muzzle-flash';

/** Steel that has been handled: brighter and smoother where it is worn. */
function steel(): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ name: 'gun steel', metalness: 0.85 });
  const wear = mx_noise_float(positionGeometry.mul(38)).mul(0.5).add(0.5);
  const fine = mx_noise_float(positionGeometry.mul(vec3(300, 300, 60)))
    .mul(0.5)
    .add(0.5);
  m.colorNode = mix(
    vec3(0.028, 0.03, 0.034),
    vec3(0.085, 0.087, 0.092),
    smoothstep(0.55, 0.85, wear),
  );
  m.roughnessNode = mix(float(0.44), float(0.27), wear).add(fine.mul(0.12));
  return m;
}

function polymer(): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ name: 'gun polymer', metalness: 0 });
  const grain = mx_noise_float(positionGeometry.mul(700)).mul(0.5).add(0.5);
  m.colorNode = vec3(0.021, 0.022, 0.024).mul(grain.mul(0.5).add(0.75));
  m.roughnessNode = grain.mul(0.2).add(0.55);
  return m;
}

function wood(): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ name: 'gun wood', metalness: 0 });
  // Rings, drawn out along the stock.
  const at = positionGeometry.mul(vec3(60, 60, 7));
  const rings = at.y.add(mx_noise_float(at).mul(2.4)).mul(2.6).sin().mul(0.5).add(0.5);
  const pores = mx_noise_float(positionGeometry.mul(vec3(900, 900, 90)))
    .mul(0.5)
    .add(0.5);
  m.colorNode = mix(vec3(0.075, 0.03, 0.012), vec3(0.2, 0.09, 0.036), rings).mul(
    pores.mul(0.5).add(0.75),
  );
  m.roughnessNode = rings.mul(-0.1).add(0.5);
  return m;
}

let materials: GunMaterials | undefined;
const stuff = (): GunMaterials =>
  (materials ??= {
    steel: steel(),
    polymer: polymer(),
    wood: wood(),
    glass: new MeshStandardMaterial({ color: 0x10202c, roughness: 0.08, metalness: 0.4 }),
  });

/** Turned a little further with every shot, so that no two flashes look the same. */
const flashTurn = uniform(0);
export const nextFlash = (): void => {
  flashTurn.value = (flashTurn.value + 2.39996) % (Math.PI * 2);
};

let flashParts: { readonly geometry: BufferGeometry; readonly material: MeshBasicNodeMaterial };

/**
 * The flame out of the barrel: a star across it, and a tongue along it on three blades. `aFlame`
 * is (how far along or out, 0 to 1; how far sideways, −1 to 1; 1 for the tongue).
 */
function flashArt(): typeof flashParts {
  if (flashParts) return flashParts;
  const at: number[] = [];
  const flame: number[] = [];
  const corner = (x: number, y: number, z: number, u: number, v: number, tongue: number) => {
    at.push(x, y, z);
    flame.push(u, v, tongue, 0);
  };
  const LONG = 0.42;
  const WIDE = 0.075;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI;
    const [x, y] = [Math.cos(a) * WIDE, Math.sin(a) * WIDE];
    for (const [s, u] of [
      [-1, 0],
      [1, 0],
      [1, 1],
      [-1, 0],
      [1, 1],
      [-1, 1],
    ] as const)
      corner(x * s, y * s, -u * LONG, u, s, 1);
  }
  const RAYS = 5;
  for (let i = 0; i < RAYS; i++) {
    const a = (i / RAYS) * Math.PI * 2;
    const far = 0.13 + ((i * 0.37) % 1) * 0.12;
    const [x, y] = [Math.cos(a), Math.sin(a)];
    const w = 0.035;
    for (const [s, u] of [
      [-1, 0],
      [1, 0],
      [1, 1],
      [-1, 0],
      [1, 1],
      [-1, 1],
    ] as const)
      corner(x * far * u - y * w * s, y * far * u + x * w * s, -0.02 - 0.05 * u, u, s, 0);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(at, 3));
  geometry.setAttribute('aFlame', new Float32BufferAttribute(flame, 4));
  const material = new MeshBasicNodeMaterial({
    name: 'muzzle flash',
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  });
  material.mrtNode = noMotion();
  const p = positionGeometry;
  const [s, c] = [flashTurn.sin(), flashTurn.cos()];
  material.positionNode = vec3(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c)), p.z);
  const f = attribute<'vec4'>('aFlame', 'vec4').toVarying();
  // Narrow at the barrel, widest a third of the way, then to a point; rays only get thinner.
  const belly = f.x.mul(0.9).add(0.1).sqrt().mul(f.x.oneMinus()).mul(2.2);
  const width = mix(f.x.oneMinus(), belly, f.z).max(0.001);
  const ragged = mx_noise_float(vec3(f.x.mul(7), f.y.mul(3), flashTurn)).mul(0.35);
  const inside = smoothstep(0, 0.9, f.y.abs().div(width).add(ragged)).oneMinus();
  const hot = inside.mul(f.x.oneMinus().mul(0.8).add(0.25));
  material.colorNode = vec3(1, 0.62, 0.24)
    .mul(hot.mul(9))
    .add(vec3(0.5, 0.7, 1).mul(hot.pow(4).mul(5)))
    .mul(mix(1, 0.28, SKY.night));
  material.opacityNode = inside.clamp(0, 1);
  return (flashParts = { geometry, material });
}

/** How much bigger than a pistol's each gun's flash is. */
const FLASH_SIZE: Readonly<Record<string, number>> = {
  pistol: 0.75,
  smg: 0.85,
  shotgun: 1.6,
  rifle: 1.15,
  sniper: 1.7,
};
/** Height of the barrel over the grip (m), where the shapes do not say. */
const BARREL_UP: Readonly<Record<string, number>> = {
  pistol: 0.052,
  smg: 0.045,
  shotgun: 0.047,
  rifle: 0.034,
  sniper: 0.046,
};

/** The scanned guns, once they have come. */
const scans = new Map<string, Object3D>();
/** Guns in somebody's hands that still wait for theirs. */
const waiting = new Map<Group, string>();

/** Fetches the scanned guns; the ones already in people's hands change to them. */
export async function loadGuns(
  url = `${import.meta.env.BASE_URL}guns/guns.glb`,
  loader = new GLTFLoader(),
): Promise<void> {
  useScans((await loader.loadAsync(url)).scene);
}

/** Exported for tests. */
export function useScans(scene: Object3D): void {
  for (const gun of [...scene.children]) scans.set(gun.name, gun);
  for (const [gun, id] of waiting) {
    if (!scans.has(id)) continue;
    gun.clear();
    fill(gun, id);
  }
  waiting.clear();
}

function fill(gun: Group, id: string): boolean {
  const scan = scans.get(id);
  if (scan) {
    const copy = scan.clone();
    copy.traverse((o) => {
      o.castShadow = o.receiveShadow = true;
    });
    gun.add(copy);
  } else {
    const parts = gunParts(id);
    if (!parts) return false;
    for (const [what, geometry] of parts) {
      const mesh = new Mesh(geometry, stuff()[what]);
      mesh.castShadow = mesh.receiveShadow = true;
      gun.add(mesh);
    }
  }
  const { geometry, material } = flashArt();
  const flash = new Mesh(geometry, material);
  flash.name = FLASH_NAME;
  flash.position.set(0, BARREL_UP[id] ?? 0.045, frontOf(gun) - 0.004);
  flash.scale.setScalar(FLASH_SIZE[id] ?? 1);
  flash.visible = false;
  gun.add(flash);
  return true;
}

/** The end of the barrel: the front-most point (gun space, barrel along −z). */
function frontOf(gun: Group): number {
  let front = 0;
  gun.traverse((o) => {
    const { geometry } = o as Mesh;
    if (!geometry) return;
    geometry.computeBoundingBox();
    front = Math.min(front, geometry.boundingBox?.min.z ?? 0);
  });
  return front;
}

/**
 * A gun for `weaponId`, or undefined for an id with no model.
 * Presentation only: stats, range and spread come from the server's weapon table.
 */
export function createGun(weaponId: string): Group | undefined {
  const gun = new Group();
  gun.name = `gun-${weaponId}`;
  if (!fill(gun, weaponId)) return undefined;
  if (scans.size === 0) waiting.set(gun, weaponId);
  return gun;
}
