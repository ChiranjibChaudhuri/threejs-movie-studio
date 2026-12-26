import * as T from 'three';
import { surface } from './look.js';

// A close-up garment in bind space. Continuous rows run from the neck rib
// over the open shoulder seams of the original jacket, following chest motion.
export function sweater(chest, suit, body, detail, random) {
  // The stock body keeps flared skin strips under the jacket. Tuck only
  // those strips into the neck opening with a continuous falloff.
  const skin = body.geometry.attributes.position;
  for (let i = 0; i < skin.count; i++) {
    const t = 1 - T.MathUtils.smoothstep(skin.getY(i), 1.678, 1.709);
    if (t === 0 || skin.getY(i) < 1.6) continue;
    const x = skin.getX(i),
      z = skin.getZ(i) - 0.032;
    const scale = 1 - t * Math.max(0, 1 - 1 / Math.hypot(x / 0.068, z / 0.057));
    skin.setX(i, x * scale);
    skin.setZ(i, 0.032 + z * scale);
  }
  const rows = [
    // width radius, depth, center z, y at shoulder, front drop
    [0.073, 0.065, 0.032, 1.677, 0.031],
    [0.074, 0.066, 0.032, 1.68, 0.031],
    [0.079, 0.069, 0.032, 1.682, 0.031],
    [0.084, 0.071, 0.032, 1.68, 0.031],
    [0.089, 0.074, 0.032, 1.676, 0.032],
    [0.098, 0.08, 0.032, 1.666, 0.034],
    [0.102, 0.082, 0.032, 1.664, 0.035],
    [0.1025, 0.083, 0.032, 1.662, 0.035],
    [0.105, 0.084, 0.032, 1.661, 0.035],
    [0.122, 0.091, 0.031, 1.655, 0.036],
    [0.158, 0.101, 0.028, 1.645, 0.04],
    [0.19, 0.111, 0.026, 1.633, 0.043],
    [0.222, 0.122, 0.022, 1.616, 0.048],
    [0.245, 0.134, 0.017, 1.595, 0.05],
    [0.267, 0.146, 0.012, 1.55, 0.04],
    [0.27, 0.153, 0.01, 1.472, 0.024],
  ];
  const verts = [],
    indices = [],
    uv = [],
    n = 320;
  let distance = 0;
  rows.forEach(([w, d, z, y, drop], j) => {
    if (j) distance += Math.hypot(w - rows[j - 1][0], y - rows[j - 1][3]);
    for (let i = 0; i <= n; i++) {
      const u = i / n,
        a = (u - 0.5) * Math.PI * 2,
        c = Math.cos(a),
        s = Math.sin(a);
      const seam = Math.exp(-(((Math.abs(a) - 1.31 + distance * 2.6) / 0.024) ** 2));
      const fold =
        (0.0008 * Math.cos(12 * a + distance * 31) + 0.00028 * Math.cos(27 * a - distance * 15)) *
        T.MathUtils.smoothstep(distance, 0, 0.07);
      const rib = j < 7 ? 0.000155 * Math.cos(a * 116) : 0.0018 * seam;
      verts.push(w * s, y + 0.012 - c * drop + fold + rib, z + d * c + fold + rib * c);
      uv.push(u, distance / 0.64);
      if (i && j) {
        const k = j * (n + 1) + i;
        indices.push(k - n - 2, k - 1, k, k - n - 2, k, k - n - 1);
      }
    }
  });
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  const grain = detail(512, 1, (u, v) => {
    const a = u * 232 * Math.PI;
    const b = v * 2 * Math.PI * 155;
    return (
      112 +
      (v < 0.052 ? 49 : 11) * Math.cos(a) +
      44 * Math.sin(b + 1.84 * Math.cos(2 * a)) +
      random() * 42
    );
  });
  const mat = surface(suit.material, 'cloth', {
    color: 0x202c3c,
    sheenColor: 0x666573,
    sheen: 0.36,
    roughness: 0.91,
    bumpMap: grain,
    bumpScale: 0.15,
    map: null,
    side: T.DoubleSide,
  });
  const mesh = new T.Mesh(g, mat);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.name = 'Raglan crew neck';
  suit.visible = false;
  chest.attach(mesh);
}
