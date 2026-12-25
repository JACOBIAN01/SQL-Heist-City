import { Box3, Group, Mesh, type Object3D, PerspectiveCamera, Scene, Sphere, Vector3 } from 'three';
import { uniform } from 'three/tsl';
import { createRenderer } from '../render/createRenderer';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { visibility } from '../render/haze';
import { addLighting } from '../render/lighting';
import { skyAt } from '../render/dayNight';
import { computeViewport } from '../render/viewport';
import { BANK_LAYOUTS, mapById } from '@heist/shared';
import { loadCity } from '../world/city/loadCity';
import { createCityArt, DEFAULT_STREAM } from '../world/city/CityRenderer';
import { layoutPreview } from '../world/city/kitPreview';
import { createTreeMaterial } from '../world/nature/treeMaterial';
import { createFurnitureMaterial } from '../world/street/furniture/furnitureMaterial';
import { propGeometry } from '../world/street/furniture/propShapes';
import { isTree, PROP_KINDS } from '../world/street/planStreet';
import { BankPictures, createBankMaterials } from '../world/bank/bankMaterials';
import { buildPiece } from '../world/bank/BankFurnitureArt';
import { loadFurnishings, SCANS } from '../world/bank/furniture/furnishings';
import { BUILT } from '../world/bank/furniture/pieces';

// Standalone page (kit.html): all that stands in the streets laid out on a grid, to check it by eye.
// ?piece=bench shows one thing close up; ?set=interior the furniture of the banks; ?city[=seed] draws the whole city (?lod: as streamed
// from the centre), ?block=ix,iz one block of it.
const params = new URLSearchParams(location.search);
const label = document.getElementById('kit-info');
const { renderer } = await createRenderer({ plain: true });
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);
const scene = new Scene();
const camera = new PerspectiveCamera(55, 1, 0.1, 1200);
const lighting = addLighting(scene);
// ?hour=21 shows the kit at that time of day (lit windows glow at night).
lighting.apply(skyAt(Number(params.get('hour') ?? 11)));

// ?set=interior shows the bank furniture instead (?piece=Name for one of them).
const interiorSet = params.get('set') === 'interior';
const furniture = interiorSet ? await bankFurniture() : undefined;

/** Everything the banks are furnished with: what is built here, and what was scanned. */
async function bankFurniture(): Promise<Map<string, Object3D>> {
  const pictures = new BankPictures();
  const materials = createBankMaterials(pictures);
  const [scans] = await Promise.all([loadFurnishings(), pictures.load()]);
  const out = new Map<string, Object3D>();
  for (const id of Object.keys(BUILT) as (keyof typeof BUILT)[])
    out.set(id, buildPiece(id, materials));
  for (const scan of SCANS)
    out.set(scan, new Group().add(...scans[scan].map((p) => new Mesh(p.geometry, p.material))));
  return out;
}

/** Things side by side, each on a spot of its own size. */
function laidOut(things: ReadonlyMap<string, Object3D>): Object3D {
  const info = (id: string) => {
    const box = new Box3().setFromObject(things.get(id) as Object3D);
    return { min: box.min.toArray(), size: box.getSize(new Vector3()).toArray() };
  };
  const createPiece = (id: string) => things.get(id) as Object3D;
  return layoutPreview({ info, createPiece }, [...things.keys()], 24).root;
}

const parts = await loadCity().catch((error: unknown) => {
  if (label) label.textContent = `The city failed to load: ${String(error)}`;
  throw error;
});
const only = params.get('piece');
const block = params.get('block');
const citySeed = params.get('city');
const cityLayout =
  params.has('city') || block ? mapById(citySeed ? `city:${citySeed}` : 'city')?.city : undefined;
let summary: string;
let root;
if (cityLayout) {
  // ?lod shows the city as the game streams it from the centre; otherwise everything in detail.
  const lod = params.has('lod');
  const art = createCityArt(parts, cityLayout, BANK_LAYOUTS, {
    ...DEFAULT_STREAM,
    ...(lod
      ? {}
      : { detailRange: Infinity, detailExit: Infinity, primeRange: Infinity, drawRange: Infinity }),
  });
  art.prime(0, 0);
  root = art.root;
  if (block) {
    const keep = `chunk-${block.replace(',', '-')}`;
    for (const chunk of [...root.children]) if (chunk.name !== keep) root.remove(chunk);
  }
  const st = art.stats;
  summary = `${st.chunks} chunks · ${st.detailed} detailed · ${st.impostors} impostors · ${st.drawCalls} draw calls`;
} else if (furniture) {
  root = laidOut(new Map([...furniture].filter(([id]) => !only || only === id)));
  summary = `${root.children.length} furniture pieces (front faces +z, toward the camera)`;
} else {
  const looks = {
    thing: createFurnitureMaterial(uniform(lighting.state.night)),
    tree: createTreeMaterial(),
  };
  const shapes = new Map(
    PROP_KINDS.flatMap((kind) => {
      if (kind === 'signal' || kind === 'sign' || (only && only !== kind)) return [];
      const mesh = new Mesh(propGeometry(kind), isTree(kind) ? looks.tree : looks.thing);
      mesh.castShadow = mesh.receiveShadow = true;
      return [[kind as string, mesh] as const];
    }),
  );
  root = laidOut(shapes);
  summary = `${shapes.size} things that stand in the streets (front faces +z)`;
}
scene.add(root);
parts.setNight(lighting.state.night, lighting.state.hour);
// An overview is framed from hundreds of metres away: through the game's haze it would look pale.
if (cityLayout && !block) visibility.value = 1e6;

// Frame everything from the front-right, a little above.
const bounds = new Box3().setFromObject(root).getBoundingSphere(new Sphere());
const controls = new OrbitControls(camera, renderer.domElement);
const d = bounds.radius * 1.9;
camera.position.copy(bounds.center).add({ x: d * 0.45, y: d * 0.5, z: d * 0.75 });
controls.target.copy(bounds.center);
controls.update();
lighting.sun.target.position.copy(bounds.center);
lighting.sun.position.copy(bounds.center).add({ x: 30, y: 50, z: 40 });

if (label) label.textContent = summary;

const resize = (): void => {
  const v = computeViewport(window.innerWidth, window.innerHeight, window.devicePixelRatio);
  renderer.setPixelRatio(v.pixelRatio);
  renderer.setSize(v.width, v.height);
  camera.aspect = v.aspect;
  camera.updateProjectionMatrix();
};
resize();
window.addEventListener('resize', resize);
renderer.setAnimationLoop(() => {
  controls.update();
  lighting.frame(camera);
  renderer.render(scene, camera);
});
