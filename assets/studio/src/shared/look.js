import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

// Use on LDR images loaded separately from the model. GLTFLoader already tags embedded maps.
// Clone the texture first if the same bitmap doubles as both color and data.
export function prepareMap(texture, slot, { gltf = true, anisotropy = 4, renderer } = {}) {
  if (!texture?.isTexture || !/^(map|[a-zA-Z]+Map)$/.test(slot))
    throw Error('Invalid texture or map slot');
  texture.colorSpace = ['map', 'emissiveMap', 'sheenColorMap', 'specularColorMap'].includes(slot)
    ? T.SRGBColorSpace
    : T.NoColorSpace;
  texture.flipY = !gltf;
  texture.anisotropy = Math.min(
    renderer?.capabilities?.getMaxAnisotropy() ?? renderer?.getMaxAnisotropy?.() ?? 1,
    anisotropy,
  );
  texture.needsUpdate = true;
  return texture;
}

// Return a new material. Keep authored maps, UV transforms, vertex colors and alpha mode.
export function surface(source, role, overrides = {}) {
  if (!source.isMeshStandardMaterial) throw Error('Expected a standard or physical material');
  const profiles = {
    skin: { metalness: 0, roughness: 0.56, specularIntensity: 0.48 },
    cornea: { metalness: 0, roughness: 0.21, clearcoat: 0.8, clearcoatRoughness: 0.09, ior: 1.376 },
    hair: { metalness: 0, roughness: 0.64, specularIntensity: 0.34 },
    cloth: { metalness: 0, roughness: 0.87, sheen: 0.42, sheenRoughness: 0.8, sheenColor: source.color },
  };
  if (!Object.hasOwn(profiles, role)) throw Error('Unknown surface ' + role);
  const out = new T.MeshPhysicalMaterial();
  if (source.isMeshPhysicalMaterial) out.copy(source);
  else {
    T.MeshStandardMaterial.prototype.copy.call(out, source);
    out.defines.PHYSICAL = '';
  }
  out.setValues({ ...profiles[role], ...overrides });
  return out;
}

// One environment per stage. RoomEnvironment needs no downloads. HDR files must be equirectangular.
export async function environment(renderer, scene, { url, intensity = 0.35, yaw = 0 } = {}) {
  const source = url ? await new HDRLoader().loadAsync(url) : new RoomEnvironment();
  const generator = new T.PMREMGenerator(renderer);
  let target;
  try {
    target = url ? generator.fromEquirectangular(source) : generator.fromScene(source, 0.04);
  } finally {
    source.dispose();
    generator.dispose();
  }
  const previous = scene.environment,
    rotation = scene.environmentRotation.clone(),
    light = scene.environmentIntensity;
  scene.environment = target.texture;
  scene.environmentIntensity = intensity;
  scene.environmentRotation.set(0, yaw, 0);
  return () => {
    if (scene.environment === target.texture) {
      scene.environment = previous;
      scene.environmentIntensity = light;
      scene.environmentRotation.copy(rotation);
    }
    target.dispose();
  };
}

// Follow a moving hero or camera with texel-snapped directional shadow framing.
export function trackShadow(
  light,
  targetOrCamera,
  { size = 12, distance = 18, snapTexels = true } = {},
) {
  if (!light?.isDirectionalLight) throw Error('trackShadow requires a DirectionalLight');
  const dir = light.position.clone().sub(light.target.position).normalize();
  if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0);
  const center = new T.Vector3();
  const inv = new T.Matrix4();
  const cam = light.shadow.camera;
  cam.left = -size * 0.5;
  cam.right = size * 0.5;
  cam.top = size * 0.5;
  cam.bottom = -size * 0.5;
  cam.near = 0.1;
  cam.far = distance * 2.5;
  cam.updateProjectionMatrix();
  return () => {
    targetOrCamera.getWorldPosition(center);
    if (snapTexels && light.shadow.mapSize.x > 0) {
      const texel = size / light.shadow.mapSize.x;
      light.target.position.copy(center);
      light.position.copy(center).addScaledVector(dir, distance);
      light.target.updateMatrixWorld(true);
      light.updateMatrixWorld(true);
      inv.lookAt(light.position, light.target.position, light.up).invert();
      center.applyMatrix4(inv);
      center.x = Math.round(center.x / texel) * texel;
      center.y = Math.round(center.y / texel) * texel;
      inv.invert();
      center.applyMatrix4(inv);
    }
    light.target.position.copy(center);
    light.position.copy(center).addScaledVector(dir, distance);
  };
}
