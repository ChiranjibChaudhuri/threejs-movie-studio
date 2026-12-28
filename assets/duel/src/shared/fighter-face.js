import { T, V, TAU, group, mesh, metal, flat, orb, wire, rng, ramp } from './art.js';

// Retain the CC0 head, mouth and expression targets. Discard the work suit
// and original body. Mesh coordinates in this source are already in bind space.
export function fighterFace(p, model, dark, m) {
  const pivot = group(p);
  pivot.rotation.y = Math.PI / 2;
  pivot.scale.set(dark ? 1.28 : 1.16, dark ? 1.13 : 1.16, 1.16);
  const skull = group(pivot, 0, -1.816, -0.064);
  const objects = {};
  model.traverse((o) => {
    if (o.isMesh) objects[o.material.name.split('.')[1]] = o;
  });
  const loaded = [];
  function part(name, color, alpha = false) {
    const src = objects[name],
      geo = src.geometry.clone();
    if (name === 'Body') {
      const idx = geo.index.array,
        tri = [],
        v = geo.attributes.position;
      for (let i = 0; i < idx.length; i += 3) {
        if (Math.min(v.getY(idx[i]), v.getY(idx[i + 1]), v.getY(idx[i + 2])) < 1.706) continue;
        tri.push(idx[i], idx[i + 1], idx[i + 2]);
      }
      geo.setIndex(tri);
      for (let i = 0; i < v.count; i++) {
        const y = v.getY(i),
          x = v.getX(i),
          z = v.getZ(i);
        if (dark && y < 1.8) v.setX(i, x * (1 + 0.1 * ramp(1.8, 1.73, y)));
        if (!dark && z > 0.147 && y > 1.78) v.setZ(i, z - 0.004 * ramp(0.147, 0.171, z));
      }
      geo.computeVertexNormals();
    }
    const mat = metal(color, 0, name === 'Body' ? 0.43 : 0.68, {
      map: src.material.map,
      side: T.DoubleSide,
      alphaTest: alpha ? 0.2 : 0,
    });
    const o = mesh(skull, geo, mat);
    if (src.morphTargetDictionary && o.morphTargetInfluences)
      o.morphTargetDictionary = { ...src.morphTargetDictionary };
    loaded.push(mat);
    return o;
  }
  const face = part('Body', dark ? 0xb98a78 : 0xffe4ca);
  face.material.color.multiplyScalar(dark ? 2.45 : 2.72);
  const brows = part('eyebrow004', 0x332427, true);
  part('eyelashes01', 0x2d2023, true);
  const hair = part('short04', dark ? 0x24161a : 0x26212a, true);
  const h = hair.geometry.attributes.position;
  for (let i = 0; i < h.count; i++) {
    const x = h.getX(i),
      y = h.getY(i),
      z = h.getZ(i);
    h.setY(i, y + 0.013 + (dark ? 0.011 : 0.012) * ramp(1.89, 1.955, y));
    if (y < 1.824) h.setZ(i, Math.min(z, 0.018 + 5 * x * x));
  }
  const teeth = part('teeth_shape01', 0x947c70);
  const tongue = part('tongue01', 0x603b39);
  const eyes = [];
  for (let s of [-1, 1]) {
    const eye = group(skull, s * 0.0316, 1.8324, 0.1311);
    eyes.push(eye);
    orb(eye, metal(0x9a8879, 0, 0.4), 0, 0, 0, 0.01705, 0.01705, 0.01705);
    orb(eye, metal(dark ? 0x75321e : 0x144450, 0.09, 0.21), 0, 0, 0.016, 0.0066, 0.0066, 0.0016);
    orb(eye, metal(0x100a09, 0.08, 0.21), 0, 0, 0.0171, 0.0038, 0.0038, 0.0011);
    orb(eye, flat(0xfff1c0), 0.001, 0.002, 0.018, 0.0008, 0.0008, 0.0008);
  }
  // Individually combed locks and a falling tail break the head silhouettes.
  const rand = rng(dark ? 192 : 46);
  const ink = metal(dark ? 0x140d13 : 0x110f1b, 0.03, 0.55);
  const highlight = metal(dark ? 0x40252b : 0x25404b, 0.12, 0.48);
  const tie = group(skull, 0.001, 1.957, -0.005);
  if (dark) {
    orb(tie, ink, 0, 0.03, -0.017, 0.055, 0.046, 0.058);
    orb(tie, m.primary, 0, 0.004, -0.009, 0.048, 0.016, 0.048);
    for (let j = 0; j < 38; j++) {
      const a = rand() * TAU;
      wire(
        tie,
        j % 6 === 0 ? highlight : ink,
        [
          [0.033 * Math.cos(a), 0.008, 0.031 * Math.sin(a)],
          [0.057 * Math.cos(a), 0.042, 0.054 * Math.sin(a) - 0.02],
          [0.018 * Math.cos(a), 0.074, 0.025 * Math.sin(a) - 0.021],
        ],
        0.004,
        5,
      );
    }
  } else {
    orb(skull, ink, 0.003, 1.928, 0.059, 0.084, 0.051, 0.094);
    for (let j = 0; j < 92; j++) {
      const x = (rand() - 0.5) * 0.149,
        dy = rand() * 0.017 - 0.2 * Math.abs(x);
      wire(
        skull,
        j % 5 === 0 ? highlight : ink,
        [
          [x, 1.903 - 0.11 * Math.abs(x), 0.141 - 0.4 * Math.abs(x)],
          [x + 0.008, 1.954 + dy, 0.123],
          [x * 0.87 + 0.012, 1.983 + dy, 0.05],
          [x * 0.5 + 0.021, 1.956 + dy, -0.03],
        ],
        0.0034,
        5,
      );
    }
  }
  // A soft fabric head tie rather than a rigid helmet.
  const band = mesh(
    skull,
    new T.CylinderGeometry(0.093, 0.093, 0.028, 64, 1, true),
    dark ? m.primary : m.sash,
    0,
    1.889,
    0.057,
  );
  band.scale.z = 1.07;
  band.rotation.x = 0.09;
  const tails = [];
  for (let i = 0; i < 2; i++) {
    const tail = group(skull, 0.021 * i, 1.905, -0.043);
    tails.push(tail);
    const g = new T.PlaneGeometry(1, 1, 4, 18),
      a = g.attributes.position;
    for (let k = 0; k < a.count; k++) {
      let t = Math.floor(k / 5) / 18,
        u = (k % 5) / 4 - 0.5;
      a.setXYZ(
        k,
        t * (0.04 - i * 0.081) + 0.018 * u,
        -0.213 * t * t - 0.057 * t * i + 0.034 * u,
        -0.215 * t - 0.025 * Math.sin(t * 6) + 0.013 * u,
      );
    }
    g.computeVertexNormals();
    mesh(tail, g, dark ? m.primary : m.sash);
  }
  const set = (name, v) => {
    const k = face.morphTargetDictionary?.[name];
    if (k !== undefined) face.morphTargetInfluences[k] = v;
  };
  return (f, freeze) => {
    const pulse = (a, w) => Math.exp(-(((f - a) / w) ** 2));
    const pain = dark
      ? pulse(79, 4) + pulse(128, 6) + pulse(232, 6) + pulse(298, 9)
      : pulse(60, 4) + pulse(98, 5);
    const effort = dark
      ? pulse(58, 5) + pulse(94, 4) + pulse(200, 9)
      : pulse(78, 5) + pulse(124, 5) + pulse(228, 4) + pulse(289, 10) + pulse(356, 6);
    const blink = Math.min(
      1,
      (dark
        ? pulse(19, 1.5) + pulse(162, 1.7)
        : pulse(17, 1.4) + pulse(151, 1.55) + pulse(406, 1.6)) +
        pain * 0.72,
    );
    for (const side of ['Left', 'Right']) {
      set('eyeBlink' + side, blink);
      set('eyeSquint' + side, 0.3 + 0.32 * effort);
      set('browDown' + side, 0.79 + 0.17 * effort);
      set('noseSneer' + side, 0.18 + 0.35 * effort);
      set('mouthFrown' + side, 0.32);
      set('mouthStretch' + side, 0.31 * effort + 0.18 * pain);
    }
    const opening = 0.05 + 0.038 * Math.sin(f * 0.18) + 0.47 * effort + 0.59 * pain;
    set('jawOpen', opening);
    tongue.position.y = -opening * 0.012;
    teeth.position.y = -opening * 0.004;
    brows.position.y = -0.0025 - 0.002 * effort;
    for (const eye of eyes)
      eye.rotation.set(0.035 + 0.05 * Math.sin(f * 0.073), 0.17 + 0.027 * Math.sin(f * 0.24), 0);
    for (let i = 0; i < 2; i++)
      tails[i].rotation.x = -0.16 + 0.13 * Math.sin(f * 0.27 + i * 0.9) + effort * 0.32;
    for (const mat of loaded) mat.emissive.setRGB(0.04 * freeze, 0.27 * freeze, 0.38 * freeze);
  };
}
