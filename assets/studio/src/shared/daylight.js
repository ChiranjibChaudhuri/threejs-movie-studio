import * as T from 'three';

export function daylight(config = {}) {
  if (
    !config ||
    typeof config !== 'object' ||
    Array.isArray(config) ||
    (config.probes !== undefined && typeof config.probes !== 'boolean')
  )
    throw Error('Expected daylight settings with a boolean probes switch');
  const d = {
    heading: 0,
    azimuth: -125,
    elevation: 29,
    power: 6.2,
    sky: 0.64,
    exposure: 1.35,
    wind: 1,
    haze: 0.004,
    probes: false,
    ...config,
  };
  for (const k of ['heading', 'azimuth', 'elevation', 'power', 'sky', 'exposure', 'wind', 'haze'])
    if (!Number.isFinite(d[k]) || (k !== 'heading' && k !== 'azimuth' && d[k] < 0))
      throw Error('Invalid daylight ' + k);
  if (d.elevation > 90 || d.exposure === 0) throw Error('Invalid sun elevation or exposure');
  const az = T.MathUtils.degToRad(d.azimuth),
    el = T.MathUtils.degToRad(d.elevation);
  const sun = new T.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  const tint = new T.Color(1, 0.66 + 0.28 * Math.sin(el), 0.39 + 0.54 * Math.sin(el));
  return { ...d, sun: sun.toArray(), tint: tint.toArray() };
}

// A linear-radiance sky without the solar disk. The directional light owns direct sunlight.
export function skyRadiance(day, dir, noise) {
  const [x, y, z] = dir,
    sun = day.sun;
  const mu = Math.max(0, x * sun[0] + y * sun[1] + z * sun[2]);
  const h = Math.max(y, 0),
    horizon = Math.exp(-9.3 * h);
  const base = new T.Color(0.045, 0.245, 0.74).lerp(new T.Color(0.88, 1.08, 1.4), horizon);
  const scale = 1 / (h + 0.23);
  let p = x * scale * 2.65,
    q = z * scale * 2.65;
  const warp = noise(p * 1.62 + q, q * 1.3 - p);
  p += 0.31 * warp;
  q += 0.29 * noise(q * 2.3, p * 1.45);
  let amplitude = 0.51,
    total = 0;
  for (let i = 0; i < 6; i++) {
    total += amplitude * noise(p, q);
    const last = p;
    p = 1.62 * last - 1.33 * q + 23.9;
    q = 1.33 * last + 1.62 * q + 2.1;
    amplitude *= 0.52;
  }
  const veil =
    T.MathUtils.smoothstep(total, 0.032, 0.514) * T.MathUtils.smoothstep(h, 0.015, 0.154);
  const light = 1.85 + 0.65 * total;
  base.lerp(new T.Color(light, light * 1.033, light * 1.11), veil);
  base.add(new T.Color(...day.tint).multiplyScalar(0.32 * mu ** 7));
  return base.multiplyScalar(day.sky * 1.32);
}
export function skyDome(day, noise) {
  const g = new T.SphereGeometry(584, 986, 282),
    pos = g.attributes.position;
  const colors = [],
    dir = new T.Vector3();
  for (let i = 0; i < pos.count; i++) {
    // Prioritize the visible horizon while retaining a closed dome for reflections.
    dir.fromBufferAttribute(pos, i).normalize();
    const u = Math.atan2(dir.x, -dir.z) - day.heading;
    const az = day.heading + u - 0.76 * Math.sin(u);
    const v = Math.asin(T.MathUtils.clamp(dir.y, -1, 1));
    const alt = v - 0.337 * Math.sin(2 * v) + 0.135 * Math.cos(v);
    dir.set(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt));
    pos.setXYZ(i, 584 * dir.x, 584 * dir.y, 584 * dir.z);
    colors.push(...skyRadiance(day, dir.toArray(), noise).toArray());
  }
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const mat = new T.MeshBasicMaterial({
    side: T.BackSide,
    vertexColors: true,
    fog: false,
    depthWrite: false,
  });
  mat.userData.role = 'sky';
  const dome = new T.Mesh(g, mat);
  dome.renderOrder = -10;
  dome.name = 'daylight';
  return dome;
}
export function sunLight(day) {
  const key = new T.DirectionalLight(new T.Color(...day.tint), day.power);
  key.target.position.set(3.4, 0.7, 0);
  key.position.copy(key.target.position).addScaledVector(new T.Vector3(...day.sun), 18);
  key.castShadow = true;
  Object.assign(key.shadow.camera, {
    left: -11,
    right: 11,
    top: 8,
    bottom: -6,
    near: 0.1,
    far: 40,
  });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.radius = 2;
  key.shadow.bias = -0.00012;
  key.shadow.normalBias = 0.0035;
  key.shadow.mapSize.set(4096, 3072);
  return key;
}
export async function outdoorLight(renderer, scene, day, dome) {
  const prevToneMapping = renderer.toneMapping;
  const prevExposure = renderer.toneMappingExposure;
  renderer.toneMapping = T.AgXToneMapping;
  renderer.toneMappingExposure = day.exposure;
  const sky = new T.Scene();
  sky.add(dome.clone());
  const generator = new T.PMREMGenerator(renderer);
  let env;
  try {
    env = generator.fromScene(sky, 0, 0.1, 680);
  } catch (err) {
    renderer.toneMapping = prevToneMapping;
    renderer.toneMappingExposure = prevExposure;
    throw err;
  } finally {
    generator.dispose();
  }
  scene.environment = env.texture;
  scene.environmentIntensity = day.probes ? 0.38 : 0.84;
  scene.fog = new T.Fog(0x92b1d8, 12, (1 / Math.max(0.00001, day.haze)) * 2.36);

  if (day.probes) {
    try {
      const { LightProbeGridWebGL } = await import('three/addons/lighting/LightProbeGridWebGL.js');
      // Bake only permanent surfaces. Moving feet, wind and falling petals must not leave ghosts.
      const hide = [];
      scene.traverse((o) => {
        if (
          o.isMesh &&
          o.visible &&
          (o.userData.mobile || o.material.userData.bend || o.userData.animated)
        ) {
          o.visible = false;
          hide.push(o);
        }
      });
      const grid = new LightProbeGridWebGL(13, 3.6, 4, 5, 2, 2);
      grid.position.set(3.8, 1.83, 0);
      grid.intensity = 0.53;
      scene.add(grid);
      try {
        grid.bake(renderer, scene, { cubemapSize: 16, bounces: 1 });
      } finally {
        hide.forEach((o) => (o.visible = true));
      }
    } catch (err) {
      scene.environment = null;
      env.dispose();
      renderer.toneMapping = prevToneMapping;
      renderer.toneMappingExposure = prevExposure;
      throw err;
    }
  }
  return () => {
    scene.environment = null;
    env.dispose();
    scene.traverse((o) => {
      if (o.isLightProbeGrid) o.dispose?.();
    });
    renderer.toneMapping = prevToneMapping;
    renderer.toneMappingExposure = prevExposure;
  };
}
