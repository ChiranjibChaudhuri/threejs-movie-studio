// World space is in metres. Armour is authored on a +X facing figure.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { segments, smoothProfile } from './human-detail.js';
export { T };
const density = (parent, n, min = 3) => segments(parent.userData.detail ?? 'standard', n, min);
export const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z),
  TAU = 2 * Math.PI,
  Y = V(0, 1, 0);
export const clamp = (x) => Math.min(1, Math.max(0, x)),
  lerp = (a, b, t) => a + (b - a) * t;
export function ramp(a, b, x) {
  let k = clamp((x - a) / (b - a));
  return k * k * (3 - 2 * k);
}
export function rng(seed) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
}
export function keys(rows, t) {
  let i = 1;
  while (i < rows.length - 1 && t > rows[i][0]) i++;
  const a = rows[i - 1],
    b = rows[i],
    f = clamp((t - a[0]) / (b[0] - a[0])),
    mu = f * 0.18 + 0.82 * f * f * (3 - 2 * f);
  return a.slice(1).map((v, k) => lerp(v, b[k + 1], mu));
}
export function add(p, m, x = 0, y = 0, z = 0) {
  p.add(m);
  m.position.set(x, y, z);
  return m;
}
export function group(p, ...xyz) {
  const o = add(p, new T.Group(), ...xyz);
  o.userData.detail = p.userData.detail;
  return o;
}
export function mesh(p, g, m, ...xyz) {
  const obj = new T.Mesh(g, m);
  obj.castShadow = !m.transparent;
  obj.receiveShadow = true;
  return add(p, obj, ...xyz);
}
export const flat = (c) => new T.MeshBasicMaterial({ color: c });
export function metal(c, metalness = 0.55, roughness = 0.38, opts = {}) {
  return new T.MeshStandardMaterial({ color: c, metalness, roughness, ...opts });
}
export function orb(p, m, x, y, z, a, b, c, seg = 20) {
  seg = density(p, seg, 8);
  const o = mesh(p, new T.SphereGeometry(1, seg, Math.max(8, Math.round(seg * 0.65))), m, x, y, z);
  o.scale.set(a, b, c);
  return o;
}
export function box(p, m, x, y, z, a, b, c) {
  return mesh(p, new T.BoxGeometry(a, b, c), m, x, y, z);
}
export function rod(p, m, a, b, r, rt = r, s = 12) {
  const d = b.clone().sub(a),
    mid = a.clone().lerp(b, 0.5);
  const o = mesh(
    p,
    new T.CylinderGeometry(rt, r, d.length(), density(p, s, 5)),
    m,
    ...mid.toArray(),
  );
  o.quaternion.setFromUnitVectors(Y, d.normalize());
  return o;
}
export function loop(p, m, x, y, z, r, t = 0.005, axis = 0, sy = 1, n = 32) {
  const o = mesh(p, new T.TorusGeometry(r, t, density(p, 7, 5), density(p, n, 12)), m, x, y, z);
  if (axis === 0) o.rotation.x = Math.PI / 2;
  if (axis === 1) o.rotation.y = Math.PI / 2;
  o.scale.y = sy;
  return o;
}
export function wire(p, m, pts, r, s = 7) {
  const path = new T.CatmullRomCurve3(pts.map((v) => V(...v)));
  return mesh(
    p,
    new T.TubeGeometry(
      path,
      density(p, Math.max(9, pts.length * 3), 6),
      r,
      density(p, s, 5),
      false,
    ),
    m,
  );
}
// A swept profile. Each row sets height, chest depth, width and forward bias.
export function shell(p, m, rows, ribs = 0, amp = 0, n = 32) {
  if (p.userData.detail === 'high') {
    n = Math.max(density(p, n), 4 * ribs);
    rows = smoothProfile(rows);
  } else if (p.userData.detail === 'draft') {
    n = density(p, n, 12);
    amp *= 0.45;
  }

  const pos = [],
    uv = [],
    idx = [];
  for (let j = 0; j < rows.length; j++) {
    const [y, d, w, dx = 0, dz = 0, drop = 0] = rows[j];
    for (let i = 0; i <= n; i++) {
      let t = (i * TAU) / n,
        k = 1 + amp * Math.cos(ribs * t),
        c = Math.cos(t),
        s = Math.sin(t);
      pos.push(dx + d * c * k, y - drop * Math.pow(Math.max(0, c), 4), dz + w * s * k);
      uv.push(i / n, j / (rows.length - 1));
      let a = j * (n + 1) + i;
      if (j && i) idx.push(a - n - 2, a - 1, a, a - n - 2, a, a - n - 1);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // The UV seam uses separate vertices but shares its shading normal.
  const normal = g.attributes.normal;
  for (let row = 0; row < rows.length; row++) {
    const i = row * (n + 1),
      a = V()
        .fromBufferAttribute(normal, i)
        .add(V().fromBufferAttribute(normal, i + n))
        .normalize();
    normal.setXYZ(i, ...a);
    normal.setXYZ(i + n, ...a);
  }
  return mesh(p, g, m);
}
export function lamina(p, m, points, thick = 0.012) {
  const h = V(...points[1])
    .sub(V(...points[0]))
    .cross(V(...points[2]).sub(V(...points[0])))
    .normalize();
  const uv = [],
    pos = [],
    idx = [],
    n = points.length;
  for (let j of [0, 1])
    for (let i = 0; i < n; i++) {
      let pt = V(...points[i]).addScaledVector(h, j * thick);
      pos.push(...pt.toArray());
      uv.push(pt.x + pt.z, pt.y);
      if (i > 1) idx.push(0, i, i - 1, n, n + i - 1, n + i);
      let a = (i + 1) % n;
      if (!j) idx.push(i, a, i + n, a, a + n, i + n);
    }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return mesh(p, g, m);
}
export function fuse(root) {
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert(),
    batch = new Map(),
    old = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.material.transparent || o.isSkinnedMesh) return;
    let g = o.geometry.clone();
    if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
    g.applyMatrix4(inv.clone().multiply(o.matrixWorld));
    if (!g.attributes.uv)
      g.setAttribute(
        'uv',
        new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2),
      );
    if (!batch.has(o.material)) batch.set(o.material, []);
    batch.get(o.material).push(g);
    old.push(o);
  });
  for (let o of old) {
    o.removeFromParent();
    o.geometry.dispose();
  }
  for (let [m, list] of batch) {
    const g = mergeGeometries(list, false);
    mesh(root, g, m);
    for (let t of list) t.dispose();
  }
  return root;
}
function texture(n) {
  let c = document.createElement('canvas');
  c.width = c.height = n;
  return c.getContext('2d');
}
export function scuff(seed = 9, cloth = false) {
  if (typeof document === 'undefined') return new T.Texture();
  const n = 512,
    ctx = texture(n),
    a = ctx.createImageData(n, n),
    ran = rng(seed);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      let l =
        178 +
        ran() * 64 +
        6 * Math.sin(x * 0.15 + 3 * Math.sin(y * 0.01)) +
        7 * Math.cos(y * 1.7) +
        (cloth ? 20 * Math.sin((x + y) * 2) * Math.sin(y * 1.6) : 0);
      let i = 4 * (x + y * n);
      a.data[i] = a.data[i + 1] = a.data[i + 2] = l;
      a.data[i + 3] = 255;
    }
  ctx.putImageData(a, 0, 0);
  if (!cloth)
    for (let i = 0; i < 1100; i++) {
      const x = ran() * n,
        y = ran() * n,
        w = ran() * ran() * 85,
        phi = ran() * 4;
      ctx.strokeStyle = ran() > 0.45 ? 'rgba(0,0,0,.23)' : 'rgba(255,255,255,.9)';
      ctx.lineWidth = ran() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w * Math.cos(phi), y + w * Math.sin(phi));
      ctx.stroke();
    }
  let tex = new T.CanvasTexture(ctx.canvas);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}
let halo;
export function spot(p, c, x, y, z, w, h = w, opacity = 0.7) {
  if (!halo && typeof document === 'undefined') halo = new T.Texture();
  if (!halo) {
    let t = texture(128),
      g = t.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (let [s, a] of [
      [0, 1],
      [0.09, 0.76],
      [0.22, 0.46],
      [0.45, 0.17],
      [0.72, 0.045],
      [1, 0],
    ])
      g.addColorStop(s, 'rgba(255,255,255,' + a + ')');
    t.fillStyle = g;
    t.fillRect(0, 0, 128, 128);
    halo = new T.CanvasTexture(t.canvas);
  }
  let o = add(
    p,
    new T.Sprite(
      new T.SpriteMaterial({
        color: c,
        map: halo,
        opacity,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    ),
    x,
    y,
    z,
  );
  o.scale.set(w, h, 1);
  return o;
}
export function inst(p, g, m, n) {
  const o = add(p, new T.InstancedMesh(g, m, n));
  o.frustumCulled = false;
  o.instanceMatrix.setUsage(T.DynamicDrawUsage);
  return o;
}
const temp = new T.Object3D();
export function set(o, i, x, y, z, w, h, d, a = 0, b = 0, c = 0) {
  temp.position.set(x, y, z);
  temp.rotation.set(a, b, c);
  temp.scale.set(w, h, d);
  temp.updateMatrix();
  o.setMatrixAt(i, temp.matrix);
}
export function cloud(p, m, n) {
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3));
  let o = add(p, new T.Points(geo, m));
  o.frustumCulled = false;
  return o.geometry.attributes.position;
}
