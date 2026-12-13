import {
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
} from 'three';

const CASE = new BoxGeometry(0.08, 0.16, 0.012);
const GLASS = new PlaneGeometry(0.07, 0.145);
const CASE_MATERIAL = new MeshStandardMaterial({ color: 0x111318, roughness: 0.4 });
const GLASS_MATERIAL = new MeshBasicMaterial({ color: 0x8fd0ff });

/** A phone in the hands: upright at its middle, the lit screen toward +z (its holder faces −z). */
export function createPhone(): Group {
  const phone = new Group();
  phone.name = 'phone';
  const screen = new Mesh(GLASS, GLASS_MATERIAL);
  screen.position.z = 0.007;
  phone.add(new Mesh(CASE, CASE_MATERIAL), screen);
  phone.rotation.x = -0.45; // tilted back, the way one is read
  return phone;
}
