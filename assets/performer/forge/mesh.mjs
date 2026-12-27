import { Document, NodeIO } from '@gltf-transform/core';
import { PNG } from 'pngjs';

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
function smooth(v, a, b) {
  const u = clamp((v - a) / (b - a));
  return u * u * (3 - 2 * u);
}
function interpolate(keys, t) {
  let i = 1;
  while (i < keys.length - 1 && keys[i][0] < t) i++;
  const [a, x] = keys[i - 1],
    [b, y] = keys[i];
  return x + (y - x) * clamp((t - a) / (b - a));
}
function range(values) {
  let lo = Infinity,
    hi = -Infinity;
  for (const v of values) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  return [lo, hi];
}

// Preserve all components of a prop. For a biped, remove floating reconstruction specks.
export function contiguous({ positions, indices, colors }) {
  const parent = positions.map((_, i) => i);
  function find(i) {
    while (i !== parent[i]) i = parent[i] = parent[parent[i]];
    return i;
  }
  for (let k = 0; k < indices.length; k += 3) {
    const a = find(indices[k]);
    parent[find(indices[k + 1])] = a;
    parent[find(indices[k + 2])] = a;
  }
  const counts = new Map();
  parent.forEach((_, i) => counts.set(find(i), (counts.get(find(i)) ?? 0) + 1));
  const largest = [...counts].sort((a, b) => b[1] - a[1])[0][0];
  const result = { positions: [], colors: [], indices: [] };
  const remap = parent.map((_, i) => {
    if (find(i) !== largest) return -1;
    result.colors.push(...colors.slice(i * 3, i * 3 + 3));
    return result.positions.push(positions[i]) - 1;
  });
  result.indices = indices.filter((i) => remap[i] >= 0).map((i) => remap[i]);
  return result;
}

function relax({ positions: p, indices: f }) {
  const adj = p.map(() => new Set());
  for (let i = 0; i < f.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const a = f[i + k],
        b = f[i + ((k + 1) % 3)];
      adj[a].add(b);
      adj[b].add(a);
    }
  // Alternating Laplacian steps reduce voxel stair-stepping while retaining volume.
  for (const lambda of [0.46, -0.48, 0.4, -0.39, 0.38]) {
    const next = p.map((v, i) =>
      v.map((x, j) => {
        let sum = 0;
        for (const k of adj[i]) sum += p[k][j] - x;
        return x + (lambda * sum) / Math.max(1, adj[i].size);
      }),
    );
    next.forEach((v, i) => (p[i] = v));
  }
}
export function normalize(model, { height = 1.6, fit } = {}) {
  if (!Number.isFinite(height) || height <= 0) throw Error('Use a positive height in metres');
  relax(model);
  const p = model.positions;
  const [base, top] = range(p.map((v) => v[1])),
    [left, right] = range(p.map((v) => v[0])),
    [near, far] = range(p.map((v) => v[2]));
  const span = top - base;
  if (!(span > 0)) throw Error('No vertical extent');
  for (let i = 0; i < p.length; i++) {
    let [x, y, z] = p[i];
    const vDepth = z;
    x = (x - (left + right) / 2) / span;
    const row = (top - y) / span;
    y = 1 - row;
    z = (z - (near + far) / 2) / span;
    if (fit) {
      const arm = smooth(Math.abs(x), 0.132, 0.184) * smooth(row, 0.28, 0.42);
      y = 1 - interpolate(fit.rows, row) - arm * interpolate(fit.sleeve, row);
      z = vDepth / span - interpolate(fit.axis, row);
      z *= fit.depth;
    }
    p[i] = [x * height, y * height, z * height];
  }
}

// Infer a rest skeleton from a standing, front-facing A-pose. The torso and
// limbs are measured separately to avoid pulling the hands into the rib cage.
export function rigBiped(p, h) {
  const norm = p.map((v) => v.map((x) => x / h));
  const spanAt = (y, filter = () => true) => norm.filter((v) => Math.abs(v[1] - y) < 0.021 && filter(v));
  const width = range(norm.map((v) => v[0]));
  if (width[0] > -0.22 || width[1] < 0.22) throw Error('Biped requires separated arms in an A-pose');
  const pivot = (points, d) => {
    const [a, b] = range(points.map((v) => v[d]));
    if (!Number.isFinite(a + b)) throw Error('Missing limb in the A-pose');
    return (a + b) / 2;
  };
  const nodes = [];
  const add = (name, parent, x, y, z) => {
    nodes.push({ name, parent, p: [x * h, y * h, z * h] });
    return nodes.length - 1;
  };
  const hips = add('Hips', -1, 0, 0.433, 0),
    spine = add('Spine', hips, 0, 0.55, 0),
    chest = add('Chest', spine, 0, 0.678, 0);
  const neck = add('Neck', chest, 0, 0.762, 0),
    head = add('Head', neck, 0, 0.806, 0);
  const sides = [];
  for (const sign of [-1, 1]) {
    const side = sign === 1 ? 'L' : 'R';
    const half = norm.filter((v) => v[0] * sign > Math.abs(width[sign === 1 ? 1 : 0]) * 0.84);
    const handY = pivot(half, 1);
    const handX = pivot(half, 0);
    const shoulderX = sign * clamp(Math.abs(handX) * 0.326, 0.085, 0.146);
    const foot = spanAt(0.07, (v) => v[0] * sign > 0.01),
      ankleX = pivot(foot, 0);
    const kneeX = pivot(
      spanAt(0.228, (v) => v[0] * sign > 0.01),
      0,
    );
    const shoulder = add('Shoulder' + side, chest, shoulderX, 0.697, 0);
    const elbow = add(
      'Elbow' + side,
      shoulder,
      shoulderX * 0.51 + handX * 0.49,
      0.697 * 0.54 + handY * 0.46,
      -0.018,
    );
    const wrist = add('Wrist' + side, elbow, handX * 0.93, handY + 0.038, 0.018);
    const paw = add('Paw' + side, wrist, handX, handY - 0.015, 0.036);
    const hip = add('Hip' + side, hips, kneeX * 0.88, 0.419, 0);
    const knee = add('Knee' + side, hip, kneeX, 0.236, 0.03);
    const ankle = add('Ankle' + side, knee, ankleX, 0.085, 0);
    const toe = add('Toe' + side, ankle, ankleX, 0.036, 0.092);
    sides.push({ shoulder, elbow, wrist, paw, hip, knee, ankle, toe });
  }
  const joints = [],
    weights = [];
  norm.forEach(([x, y, z]) => {
    const a = Math.abs(x),
      side = sides[Number(x > 0)];
    const assign = [];
    const w = (i, weight) => {
      if (weight > 0) assign.push([i, weight]);
    };
    // Follow the sloping sleeve instead of binding the side of the belt,
    // coat hem or trousers to a passing forearm.
    const inset = 0.074 * (1 - smooth(y, 0.485, 0.679));
    const arm =
      smooth(a, 0.087 + inset, 0.168 + inset) * (1 - smooth(y, 0.668, 0.801)) * smooth(y, 0.32, 0.423);
    const leg = (1 - arm) * (1 - smooth(y, 0.368, 0.469));
    const trunk = 1 - arm - leg;
    const start = smooth(y, 0.44, 0.555),
      upper = smooth(y, 0.54, 0.663),
      n = smooth(y, 0.706, 0.782),
      face = smooth(y, 0.763, 0.812);
    w(hips, trunk * (1 - start));
    w(spine, trunk * (start - upper));
    w(chest, trunk * (upper - n));
    w(neck, trunk * (n - face));
    w(head, trunk * face);
    // Measure down the arm, rather than across the screen. This keeps
    // opposite sides of the same cuff at comparable influences.
    const along = (joint, tx, ty) =>
      tx * (a - Math.abs(nodes[joint].p[0]) / h) + ty * (nodes[joint].p[1] / h - y);
    const elbow = smooth(along(side.elbow, 0.794, 0.608), -0.078, 0.074);
    const hand = smooth(along(side.wrist, 0.59, 0.807), -0.061, 0.024);
    w(side.shoulder, arm * (1 - hand) * (1 - elbow));
    w(side.elbow, arm * (1 - hand) * elbow);
    w(side.wrist, arm * hand);
    const knee = smooth(y, 0.195, 0.274),
      ankle = smooth(y, 0.067, 0.127);
    w(side.hip, leg * knee);
    w(side.knee, leg * (1 - knee) * ankle);
    w(side.ankle, leg * (1 - ankle));
    const best = assign.sort((a, b) => b[1] - a[1]).slice(0, 4),
      total = best.reduce((s, v) => s + v[1], 0);
    if (!(total > 0)) throw Error('Unweighted vertex');
    for (let i = 0; i < 4; i++) {
      joints.push(best[i]?.[0] ?? 0);
      weights.push((best[i]?.[1] ?? 0) / total);
    }
  });
  return { nodes, joints, weights };
}

const linear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
// Optional orthographic color projection for new subjects. Test front-facing
// triangle centroids against a depth buffer. Never mirror the image onto the back.
function projectCutout(bytes, p, indices, h) {
  const { width: w, height: d, data } = PNG.sync.read(bytes);
  let x0 = w,
    y0 = d,
    x1 = 0,
    y1 = 0;
  for (let i = 0; i < w * d; i++)
    if (data[i * 4 + 3] >= 128) {
      const x = i % w,
        y = Math.floor(i / w);
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  const [left, right] = range(p.map((v) => v[0]));
  if (!(right > left && x1 > x0 && y1 > y0)) throw Error('No front silhouette for projection');
  const uvs = [],
    rgb = [],
    size = 512,
    depth = new Float32Array(size * size).fill(-Infinity);
  const pad = 64,
    atlas = new PNG({ width: w, height: d + pad });
  atlas.data.fill(255);
  data.copy(atlas.data);
  for (let i = 0; i < w * d; i++) atlas.data[i * 4 + 3] = 255;
  const projected = p.map(([x, y, z]) => {
    const u = clamp((x - left) / (right - left)),
      v = clamp(1 - y / h);
    uvs.push((x0 + 0.5 + u * (x1 - x0)) / w, (y0 + 0.5 + v * (y1 - y0)) / (d + pad));
    rgb.push(1, 1, 1);
    return [u * (size - 1), v * (size - 1), z / h];
  });
  const candidates = new Map();
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = indices.slice(t, t + 3).map((i) => projected[i]);
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      ex = c[0] - a[0],
      ey = c[1] - a[1];
    const det = dx * ey - dy * ex;
    if (det >= -1e-8) continue;
    const x = Math.round((a[0] + b[0] + c[0]) / 3),
      y = Math.round((a[1] + b[1] + c[1]) / 3);
    const u = (x0 + 0.5 + (x * (x1 - x0)) / (size - 1)) | 0,
      v = (y0 + 0.5 + (y * (y1 - y0)) / (size - 1)) | 0;
    if (data[4 * (v * w + u) + 3] >= 192) candidates.set(t, [y * size + x, (a[2] + b[2] + c[2]) / 3]);
    for (let j = Math.ceil(Math.min(a[1], b[1], c[1])); j <= Math.max(a[1], b[1], c[1]); j++) {
      for (let i = Math.ceil(Math.min(a[0], b[0], c[0])); i <= Math.max(a[0], b[0], c[0]); i++) {
        const m = ((i - a[0]) * ey - (j - a[1]) * ex) / det,
          n = (dx * (j - a[1]) - dy * (i - a[0])) / det;
        if (m < 0 || n < 0 || m + n > 1) continue;
        depth[j * size + i] = Math.max(
          depth[j * size + i],
          a[2] + m * (b[2] - a[2]) + n * (c[2] - a[2]),
        );
      }
    }
  }
  return {
    uvs,
    rgb,
    png: PNG.sync.write(atlas),
    white: [0.5, (d + pad / 2) / (d + pad)],
    visible(t) {
      if (!candidates.has(t)) return false;
      const [k, z] = candidates.get(t);
      return z >= depth[k] - 0.011;
    },
  };
}
// Two independent orthographic views, separated by a white gutter. Rear
// coordinates come from a 180-degree camera orbit about the vertical axis.
function joinViews(front, back) {
  const a = PNG.sync.read(front.png),
    b = PNG.sync.read(back.png);
  const gap = 32,
    w = a.width + gap + b.width,
    h = Math.max(a.height, b.height);
  const atlas = new PNG({ width: w, height: h });
  atlas.data.fill(255);
  PNG.bitblt(a, atlas, 0, 0, a.width, a.height, 0, 0);
  PNG.bitblt(b, atlas, 0, 0, b.width, b.height, a.width + gap, 0);
  for (const [view, image, start] of [
    [front, a, 0],
    [back, b, a.width + gap],
  ]) {
    for (let i = 0; i < view.uvs.length; i += 2) {
      view.uvs[i] = (view.uvs[i] * image.width + start) / w;
      view.uvs[i + 1] *= image.height / h;
    }
  }
  front.white = [(a.width + gap / 2) / w, 0.5];
  front.png = PNG.sync.write(atlas);
  return [a.width / w, a.height / h];
}

// Project fine front detail onto the solid. Preserve the neural color field at the rear.
// A padded atlas keeps the opposite side free of a second face or costume front.
function atlas(bytes, p, h, fit) {
  const image = PNG.sync.read(bytes),
    { width: w, height: d, data } = image;
  const uvs = [],
    rgb = [];
  const copy = Buffer.from(data);
  // Extend edge colors into transparent texels for the silhouette and lower mip levels.
  for (let pass = 0; pass < 42; pass++) {
    for (let j = 1; j < d - 1; j++)
      for (let i = 1; i < w - 1; i++) {
        const k = 4 * (i + j * w);
        if (copy[k + 3] >= 238) continue;
        for (const idx of [k - 4, k + 4, k - 4 * w, k + 4 * w])
          if (copy[idx + 3] >= 238) {
            copy.copy(data, k, idx, idx + 4);
            break;
          }
      }
    data.copy(copy);
  }
  for (let i = 0; i < data.length; i += 4) data[i + 3] = 255;
  for (let j = 0; j < 36; j++) data.fill(255, j * w * 4, (j * w + 36) * 4);
  // Duplicate vertices at the material boundary so texture coordinates do not
  // interpolate through the wrong part of the atlas.
  for (let i = 0; i < p.length; i++) {
    const [x, y, z] = p[i].map((a) => a / h),
      row = 1 - y;
    // Compress the outer sleeve into the opaque weave, away from
    // highlights at the cutout boundary. Preserve the centre of the jacket.
    const cuff = interpolate(fit.armInset, row);
    const lateral = x - Math.sign(x) * cuff * smooth(Math.abs(x), 0.115, 0.256);
    const ux = 0.5 + lateral * interpolate(fit.width, row),
      uy = 0.005 + row * 0.987;
    uvs.push(clamp(ux, 0.001, 0.999), clamp(uy, 0.002, 0.998));
    rgb.push(1, 1, 1);
  }
  return { uvs, rgb, png: PNG.sync.write(image) };
}
export async function writeModel(mesh, bytes, options) {
  const { positions: p, indices: f, colors } = mesh,
    { height: h, rig, fit } = options;
  const doc = new Document(),
    buffer = doc.createBuffer(),
    scene = doc.createScene('Character');
  doc.getRoot().setDefaultScene(scene);
  const attr = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const vec = (list, n = 3) => attr('VEC' + n, Float32Array.from(list));
  const skin = rig ? rigBiped(p, h) : null;
  const mat = doc.createMaterial('Surface').setMetallicFactor(0).setRoughnessFactor(0.79);
  const pos = p.flat(),
    index = f.slice();
  let rgb = colors.map((c) => linear(clamp(c))),
    uv;
  let frontUVScale = [1, 1];
  if (fit || options.project || options.back) {
    const result = fit ? atlas(bytes, p, h, fit) : projectCutout(bytes, p, f, h);
    let back;
    if (options.back) {
      const opposite = p.map(([x, y, z]) => [-x, y, -z]);
      back = fit ? atlas(options.back, opposite, h, fit) : projectCutout(options.back, opposite, f, h);
      frontUVScale = joinViews(result, back);
    }
    rgb = result.rgb;
    uv = result.uvs;
    mat.setBaseColorTexture(
      doc
        .createTexture(back ? 'Front and back' : 'Front detail')
        .setMimeType('image/png')
        .setImage(result.png),
    );
    const rear = new Map();
    for (let t = 0; t < f.length; t += 3) {
      const z = (p[f[t]][2] + p[f[t + 1]][2] + p[f[t + 2]][2]) / (3 * h);
      if (fit ? z >= (back ? 0 : -0.049) : result.visible(t)) continue;
      const useBack = back && (fit || back.visible(t));
      for (let j = t; j < t + 3; j++) {
        const old = f[j];
        const key = useBack ? old + p.length : old;
        if (!rear.has(key)) {
          rear.set(key, pos.length / 3);
          pos.push(...p[old]);
          if (useBack) {
            uv.push(back.uvs[2 * old], back.uvs[2 * old + 1]);
            rgb.push(1, 1, 1);
          } else {
            uv.push(...(result.white ?? [0.013, 0.013]));
            rgb.push(...colors.slice(3 * old, 3 * old + 3).map((c) => linear(clamp(c))));
          }
          if (skin)
            for (const a of [skin.joints, skin.weights]) a.push(...a.slice(old * 4, old * 4 + 4));
        }
        index[j] = rear.get(key);
      }
    }
  }
  const normals = new Float32Array(pos.length);
  for (let i = 0; i < f.length; i += 3) {
    const [a, b, c] = f.slice(i, i + 3).map((j) => p[j]);
    const u = b.map((q, k) => q - a[k]),
      v = c.map((q, k) => q - a[k]);
    for (let j = i; j < i + 3; j++)
      for (let k = 0; k < 3; k++) {
        const l = (k + 1) % 3,
          r = (k + 2) % 3;
        normals[3 * f[j] + k] += u[l] * v[r] - u[r] * v[l];
      }
  }
  for (let i = 0; i < p.length; i++) {
    const length = Math.hypot(...normals.subarray(i * 3, i * 3 + 3));
    if (length > 1e-10) for (let j = i * 3; j < i * 3 + 3; j++) normals[j] /= length;
    else normals[i * 3 + 1] = 1;
  }
  for (let i = 0; i < f.length; i++)
    if (index[i] !== f[i]) normals.set(normals.subarray(f[i] * 3, f[i] * 3 + 3), index[i] * 3);
  const prim = doc
    .createPrimitive()
    .setMaterial(mat)
    .setIndices(attr('SCALAR', Uint32Array.from(index)))
    .setAttribute('POSITION', vec(pos))
    .setAttribute('COLOR_0', vec(rgb))
    .setAttribute('NORMAL', vec(normals));
  if (uv) prim.setAttribute('TEXCOORD_0', vec(uv, 2));
  const node = doc.createNode('Performer').setMesh(doc.createMesh('Reconstruction').addPrimitive(prim));
  node.setExtras({ frontUVScale });
  scene.addChild(node);
  if (skin) {
    const skeleton = doc.createSkin('Generated A-pose');
    const bones = [],
      inverse = [];
    skin.nodes.forEach(({ name, parent, p }) => {
      const local = parent < 0 ? p : p.map((v, k) => v - skin.nodes[parent].p[k]);
      const bone = doc.createNode(name).setTranslation(local);
      bones.push(bone);
      if (parent < 0) scene.addChild(bone);
      else bones[parent].addChild(bone);
      skeleton.addJoint(bone);
      inverse.push(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -p[0], -p[1], -p[2], 1);
    });
    skeleton.setSkeleton(bones[0]).setInverseBindMatrices(attr('MAT4', Float32Array.from(inverse)));
    node.setSkin(skeleton);
    prim
      .setAttribute('JOINTS_0', attr('VEC4', Uint16Array.from(skin.joints)))
      .setAttribute('WEIGHTS_0', vec(skin.weights, 4));
  }
  return new NodeIO().writeBinary(doc);
}
