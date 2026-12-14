import { Group, type Scene } from 'three';
import { MASK_SHAPES, PEOPLE } from '@heist/shared';
import type { CharacterFactory } from './CharacterRig';

/**
 * Everybody in something earned, on stage for the first frame, which is drawn behind the loading
 * screen. Returns what clears the stage again.
 * Why: the graphics card builds a shader the first time it is seen, and cloth and masks have their
 * own. Left to chance that is half a second's freeze for a whole street when one player puts on a
 * mask. The costumes are not disposed of, so what was built stays built.
 */
export function dressRehearsal(scene: Scene, createRig: CharacterFactory): () => void {
  const stage = new Group();
  for (const [i, person] of PEOPLE.entries()) {
    const rig = createRig(i, { person });
    const shape = MASK_SHAPES[i % MASK_SHAPES.length];
    rig.setLook?.({ outfit: 0x808080, ...(shape ? { mask: { shape, color: 0x808080 } } : {}) });
    stage.add(rig.object);
  }
  // Wherever the camera looks, they are drawn.
  stage.traverse((node) => (node.frustumCulled = false));
  scene.add(stage);
  return () => stage.removeFromParent();
}
