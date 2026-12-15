/* Temporary: a plain block standing in for each device until src/view/devices.ts lands.
   Delete this file and import createDevice from './devices' in room.ts when it does. */
import * as THREE from 'three';
import type { DeviceId } from '../rules';
import type { DeviceModel } from './types';

export function createDevice(id: DeviceId): DeviceModel {
  const root = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x9c7a3c, roughness: 0.5, metalness: 0.5 });
  const face = new THREE.MeshStandardMaterial({ color: 0xe8e0cc, roughness: 0.6 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.22), mat);
  base.position.y = 0.02;
  const token = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.012, 20), face);
  token.position.y = 0.1;
  root.add(base, token);
  const show = (hit: boolean) => {
    face.color.set(hit ? 0xe8c97a : 0x5a5248);
  };
  return {
    id,
    root,
    pickables: [base, token],
    round(t, _cosmetic, hit) {
      token.position.y = 0.1 + Math.sin(Math.min(1, t * 1.5) * Math.PI) * 0.12;
      token.rotation.x = t * 12;
      if (t >= 2 / 3) {
        token.rotation.x = 0;
        show(hit);
      } else face.color.set(0xb0a890);
    },
    rest(last) {
      token.position.y = 0.1;
      token.rotation.x = 0;
      if (last) show(last.hit);
      else face.color.set(0xb0a890);
    },
    tool() {},
    dispose() {
      base.geometry.dispose();
      token.geometry.dispose();
      mat.dispose();
      face.dispose();
    },
  };
}
