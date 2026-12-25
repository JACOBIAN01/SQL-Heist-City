import { readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, resample } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';
import { AnimationMixer, Matrix4, Quaternion, Vector3 } from 'three';
import { fitSkeleton, ourBone, readFbx, readSkeleton } from './rocketbox.mjs';

// usage: node build-clips.mjs <recipe.json> <sources folder> <out.glb>
// `square` is for arms laid over other legs: the hips' turn moves into the spine, so the chest faces
// the same way whatever the legs are doing. `clip` picks one out of a file that holds several.
// The recipe names each clip the game wants and the file it comes from: a Mesh2Motion .glb, or a
// Rocketbox .fbx, whose turns are carried over to our skeleton. `speed` (m/s) retimes a walk or run
// so that its feet cover the ground at that pace, which is what GltfCharacter's NOMINAL_SPEED expects.
const [, , recipeFile, sources, outFile] = process.argv;
if (!outFile) throw new Error('usage: build-clips.mjs <recipe.json> <sources folder> <out.glb>');
const recipe = JSON.parse(readFileSync(recipeFile, 'utf8'));
const from = (file) => resolve(sources, file);
/** Recordings for the crowd are kept coarser (`fps`), without fingers, and as small numbers (`compact`). */
const FPS = recipe.fps ?? 30;
/** A cut out of a long recording ends by melting into the moment before it began (s), so that it can go round. */
const MELT = 0.5;
const ONE = new Vector3(1, 1, 1);

await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const reference = readSkeleton(await io.read(from(recipe.skeleton)));
const order = [...reference.values()];

/** A Mesh2Motion clip already speaks our skeleton: read its turns as they are. */
async function fromGlb(file, clip) {
  const all = (await io.read(file)).getRoot().listAnimations();
  const animation = clip ? all.find((a) => a.getName() === clip) : all[0];
  if (!animation) throw new Error(`${file} has no clip ${clip ?? ''}`);
  const tracks = [];
  let seconds = 0;
  for (const channel of animation.listChannels()) {
    const bone = channel.getTargetNode().getName();
    const path = channel.getTargetPath();
    if (
      !reference.has(bone) ||
      !(path === 'rotation' || (bone === 'pelvis' && path === 'translation'))
    )
      continue;
    const sampler = channel.getSampler();
    const times = sampler.getInput().getArray();
    seconds = Math.max(seconds, times.at(-1));
    tracks.push({ bone, path, times, values: sampler.getOutput() });
  }
  const frames = Math.max(1, Math.round(seconds * FPS));
  return {
    seconds,
    poses: Array.from({ length: frames + 1 }, (_, f) => {
      const t = (f / frames) * seconds;
      const pose = { turns: new Map(), hips: undefined };
      for (const { bone, path, times, values } of tracks) {
        let k = 0;
        while (k < times.length - 2 && times[k + 1] < t) k++;
        const next = Math.min(k + 1, times.length - 1);
        const mix =
          next === k ? 0 : Math.min(1, Math.max(0, (t - times[k]) / (times[next] - times[k])));
        const [a, b] = [values.getElement(k, []), values.getElement(next, [])];
        if (path === 'rotation')
          pose.turns.set(bone, new Quaternion(...a).slerp(new Quaternion(...b), mix).normalize());
        else pose.hips = new Vector3(...a).lerp(new Vector3(...b), mix);
      }
      return pose;
    }),
  };
}

/** A Rocketbox recording: where its person's bones go, said in our skeleton's terms. */
const people = new Map();
function fromRocketbox(file, restFile) {
  const person =
    people.get(restFile) ??
    (() => {
      const rest = new Map();
      readFbx(from(restFile)).traverse((bone) => {
        const ours = bone.isBone && ourBone(bone.name);
        if (!ours) return;
        const [at, turn] = [new Vector3(), new Quaternion()];
        bone.matrixWorld.decompose(at, turn, new Vector3());
        rest.set(ours, { at: at.multiplyScalar(0.01), turn });
      });
      const scale = rest.get('thigh_l').at.y / reference.get('thigh_l').at.y;
      for (const joint of rest.values()) joint.at.divideScalar(scale);
      return { rest, scale, fitted: fitSkeleton(reference, rest) };
    })();
  people.set(restFile, person);
  const { rest, scale, fitted } = person;
  const scene = readFbx(file);
  const clip = scene.animations.toSorted((a, b) => b.duration - a.duration)[0];
  const mixer = new AnimationMixer(scene);
  mixer.clipAction(clip).play();
  const bones = new Map();
  scene.traverse((n) => {
    const ours = n.isBone && ourBone(n.name);
    if (ours) bones.set(ours, n);
  });
  const root = reference.get('root') ?? reference.get('armature');
  const toRoot = new Matrix4().compose(root.at, root.turn, ONE).invert();
  // Our hip joint sits a little off theirs; it rides along with the pelvis.
  const restHips = (b) => b.get('thigh_l').at.clone().add(b.get('thigh_r').at).multiplyScalar(0.5);
  const offset = restHips(rest)
    .add(reference.get('pelvis').at)
    .sub(restHips(reference))
    .sub(rest.get('pelvis').at);
  const frames = Math.round(clip.duration * FPS);
  return {
    seconds: clip.duration,
    poses: Array.from({ length: frames + 1 }, (_, f) => {
      // Never quite the end: a looping action would be back at its first frame there.
      mixer.setTime(Math.min((f / frames) * clip.duration, clip.duration - 1e-4));
      scene.updateMatrixWorld(true);
      const world = new Map();
      const pose = { turns: new Map(), hips: undefined };
      for (const { name, parent } of order) {
        const bone = bones.get(name);
        const ref = fitted.get(name);
        if (!bone) {
          world.set(name, ref.turn.clone());
          continue;
        }
        const moved = bone
          .getWorldQuaternion(new Quaternion())
          .multiply(rest.get(name).turn.clone().invert());
        if (name === 'pelvis')
          pose.hips = bone
            .getWorldPosition(new Vector3())
            .multiplyScalar(0.01 / scale)
            .add(offset.clone().applyQuaternion(moved))
            .applyMatrix4(toRoot);
        const turn = moved.multiply(ref.turn);
        world.set(name, turn);
        pose.turns.set(name, world.get(parent).clone().invert().multiply(turn));
      }
      return pose;
    }),
  };
}

const isFinger = (bone) => /^(thumb|index|middle|ring|pinky)_/.test(bone);

/** Where both feet are in a pose, in the character's space (forward +z). */
function feet(pose) {
  const world = new Map();
  for (const { name, parent, at, turn } of order) {
    const rest = new Matrix4().compose(at, turn, ONE);
    if (!parent) {
      world.set(name, rest);
      continue;
    }
    const p = reference.get(parent);
    const local = new Matrix4().compose(p.at, p.turn, ONE).invert().multiply(rest);
    const [t, r] = [new Vector3(), new Quaternion()];
    local.decompose(t, r, new Vector3());
    if (name === 'pelvis' && pose.hips) t.copy(pose.hips);
    r.copy(pose.turns.get(name) ?? r);
    world.set(name, new Matrix4().compose(t, r, ONE).premultiply(world.get(parent)));
  }
  return ['ball_l', 'ball_r'].map((b) => new Vector3().setFromMatrixPosition(world.get(b)));
}

/** How fast the planted foot slides back under the hips: the pace this clip was made for (m/s). */
function pace({ poses, seconds }) {
  const dt = seconds / (poses.length - 1);
  const steps = poses.map(feet);
  const speeds = [];
  for (let i = 1; i < steps.length; i++) {
    const low = steps[i][0].y < steps[i][1].y ? 0 : 1;
    speeds.push((steps[i - 1][low].z - steps[i][low].z) / dt);
  }
  return speeds.toSorted((a, b) => a - b)[Math.floor(speeds.length / 2)];
}

const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene('clips');
const nodes = new Map();
for (const { name, parent } of order) {
  const node = doc.createNode(name === 'head' ? 'Head' : name);
  nodes.set(name, node);
  if (parent) nodes.get(parent).addChild(node);
  else scene.addChild(node);
}
const report = [];
for (const {
  name,
  file,
  clip: inFile,
  rest = recipe.rocketboxRest,
  speed,
  still,
  square,
  loop,
  start = 0,
  end,
} of recipe.clips) {
  let clip = file.endsWith('.fbx')
    ? fromRocketbox(from(file), rest)
    : await fromGlb(from(file), inFile);
  if (start || end) {
    const [a, b] = [start, end ?? clip.seconds].map((s) =>
      Math.round((s / clip.seconds) * (clip.poses.length - 1)),
    );
    const seconds = ((b - a) / (clip.poses.length - 1)) * clip.seconds;
    const poses = clip.poses.slice(a, b + 1);
    if (loop) {
      const melt = Math.min(a, Math.round(MELT * FPS));
      for (let k = 0; k <= melt; k++) {
        const [into, share] = [clip.poses[a - melt + k], k / melt];
        const pose = poses[poses.length - 1 - melt + k];
        poses[poses.length - 1 - melt + k] = {
          hips: pose.hips.clone().lerp(into.hips, share),
          turns: new Map(
            [...pose.turns].map(([b, q]) => [b, q.clone().slerp(into.turns.get(b), share)]),
          ),
        };
      }
    }
    clip = { seconds, poses };
  }
  if (square) {
    const [hips, parent] = ['pelvis', reference.get('pelvis').parent].map((b) => reference.get(b));
    const upright = parent.turn.clone().invert().multiply(hips.turn);
    for (const { turns } of clip.poses) {
      const spine = turns.get('spine_01');
      spine.premultiply(turns.get('pelvis')).premultiply(upright.clone().invert());
      turns.set('pelvis', upright.clone());
    }
  }
  // The server moves the body: a recording that walks off is brought back under itself.
  const [first, last] = [clip.poses[0].hips, clip.poses.at(-1).hips];
  const drift = last.clone().sub(first);
  if (speed) {
    clip.poses.forEach((pose, i) => {
      const t = i / (clip.poses.length - 1);
      pose.hips.x -= drift.x * t;
      pose.hips.y -= drift.y * t;
    });
  }
  const made = speed ? pace(clip) : undefined;
  if (speed) clip.seconds *= made / speed;
  const animation = doc.createAnimation(name);
  const add = (bone, path, poses, values) => {
    const times = poses.map((_, i) => (i / Math.max(1, clip.poses.length - 1)) * clip.seconds);
    const sampler = doc
      .createAnimationSampler()
      .setInput(
        doc.createAccessor().setType('SCALAR').setArray(Float32Array.from(times)).setBuffer(buffer),
      )
      .setOutput(
        doc
          .createAccessor()
          .setType(path === 'rotation' ? 'VEC4' : 'VEC3')
          .setArray(
            recipe.compact && path === 'rotation'
              ? Int16Array.from(values, (v) => Math.round(v * 32767))
              : Float32Array.from(values),
          )
          .setNormalized(Boolean(recipe.compact) && path === 'rotation')
          .setBuffer(buffer),
      );
    const channel = doc
      .createAnimationChannel()
      .setTargetNode(nodes.get(bone))
      .setTargetPath(path)
      .setSampler(sampler);
    animation.addSampler(sampler).addChannel(channel);
  };
  for (const bone of clip.poses[0].turns.keys()) {
    if (recipe.fingers === false && isFinger(bone)) continue;
    // Nobody sees a finger move at game distance, but a hand has to be closed round a gun: one pose each.
    const poses = isFinger(bone) || still ? clip.poses.slice(0, 1) : clip.poses;
    const hemisphere = new Quaternion();
    const turns = poses.map((p, i) => {
      const q = p.turns.get(bone);
      if (i > 0 && q.dot(hemisphere) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      return hemisphere.copy(q).toArray();
    });
    add(bone, 'rotation', poses, turns.flat());
  }
  const poses = still ? clip.poses.slice(0, 1) : clip.poses;
  add(
    'pelvis',
    'translation',
    poses,
    poses.flatMap((p) => p.hips.toArray()),
  );
  const seam = Math.max(
    ...[...clip.poses[0].turns].map(([b, q]) => q.angleTo(clip.poses.at(-1).turns.get(b))),
  );
  report.push(
    `${name.padEnd(18)} ${file.padEnd(34)} ${clip.seconds.toFixed(2)} s` +
      (made ? `, made for ${made.toFixed(2)} m/s, now ${speed}` : '') +
      `, seam ${((seam * 180) / Math.PI).toFixed(0)}°, drift ${drift.length().toFixed(2)} m`,
  );
}
await doc.transform(resample({ tolerance: 0.0005 }), dedup());
await io.write(outFile, doc);
console.log(report.join('\n'));
console.log(`${dirname(outFile)}: ${(statSync(outFile).size / 1024).toFixed(0)} kB`);
