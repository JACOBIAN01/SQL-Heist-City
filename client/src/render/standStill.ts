import { Object3D } from 'three';

/**
 * For what never moves once it is there: the walls, floors and furniture of the banks.
 * Why: three.js works out the place of every single thing anew each time it draws the scene, and
 * most of the things in it are these. Nothing may be added to it or moved in it afterwards.
 */
export function standStill<T extends Object3D>(root: T): T {
  root.updateMatrixWorld(true);
  root.traverse((o) => (o.matrixAutoUpdate = false));
  root.updateMatrixWorld = (force) => {
    if (force) Object3D.prototype.updateMatrixWorld.call(root, force);
  };
  return root;
}
