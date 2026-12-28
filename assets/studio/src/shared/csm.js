import * as T from 'three';
import { CSM } from 'three/addons/csm/CSM.js';

// Multi-cascade shadow maps wrapper around Three.js's built-in CSM addon.
export function cascadeShadows({
  scene,
  camera,
  cascades = 3,
  maxFar = 80,
  direction = new T.Vector3(-0.5, -1, -0.5),
  intensity = 2.5,
  color = 0xffffff,
  mapSize = 2048,
  mode = 'practical',
  shadowBias = -0.0002,
} = {}) {
  if (!scene || !camera) throw Error('cascadeShadows requires scene and camera');
  const dir = direction.clone().normalize();
  const csm = new CSM({
    maxFar,
    cascades,
    mode,
    parent: scene,
    shadowMapSize: mapSize,
    lightDirection: dir,
    lightIntensity: intensity,
    lightColor: new T.Color(color),
    camera,
  });
  for (const light of csm.lights) {
    light.shadow.bias = shadowBias;
    light.shadow.normalBias = 0.02;
  }
  return {
    csm,
    setupMaterial(material) {
      csm.setupMaterial(material);
      return material;
    },
    update() {
      csm.update();
    },
    dispose() {
      csm.dispose();
    },
  };
}
