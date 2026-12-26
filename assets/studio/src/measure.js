// Optional review helpers. Call after the rig, camera and world matrices have been posed.
// Capture rigid segment lengths before animation, then measure fractional stretch after posing.
export function skeletonCheck(T, root, include = () => true) {
  const pairs = [],
    a = new T.Vector3(),
    b = new T.Vector3();
  const length = (node) => node.getWorldPosition(a).distanceTo(node.parent.getWorldPosition(b));
  root.traverse((node) => {
    if (node.isBone && node.parent?.isBone && include(node)) {
      const rest = length(node);
      if (!Number.isFinite(rest)) throw Error('Invalid rest length for ' + node.name);
      if (rest > 1e-7) pairs.push({ node, rest });
    }
  });
  if (!pairs.length) throw Error('No measurable bones');
  return () => {
    let maximum = 0,
      bone = null;
    for (const { node, rest } of pairs) {
      const drift = Math.abs(length(node) / rest - 1);
      if (!Number.isFinite(drift)) throw Error('Invalid pose for ' + node.name);
      if (drift > maximum) {
        maximum = drift;
        bone = node.name;
      }
    }
    return { segments: pairs.length, maximum, bone };
  };
}
// Use tight vertex bounds for hero props, never include shadows, halos or debug geometry.
export function measure(T, root, { camera, include = () => true } = {}) {
  root.updateWorldMatrix(true, true);
  const box = new T.Box3(),
    pt = new T.Vector3(),
    matrix = new T.Matrix4(),
    inst = new T.Matrix4();
  const ndc = new T.Box3();
  let behind = false,
    vertices = 0;
  if (camera) camera.updateWorldMatrix(true, false);
  root.traverseVisible((o) => {
    if (!o.isMesh || o.isBatchedMesh || !include(o)) return;
    if (o.isSkinnedMesh) o.skeleton.update();
    for (let i = 0; i < (o.isInstancedMesh ? o.count : 1); i++) {
      matrix.copy(o.matrixWorld);
      if (o.isInstancedMesh) {
        o.getMatrixAt(i, inst);
        matrix.multiply(inst);
      }
      const count = o.geometry.getAttribute('position').count;
      for (let j = 0; j < count; j++) {
        o.getVertexPosition(j, pt);
        pt.applyMatrix4(matrix);
        box.expandByPoint(pt);
        vertices++;
        if (camera) {
          pt.applyMatrix4(camera.matrixWorldInverse);
          if (pt.z >= -camera.near) {
            behind = true;
            continue;
          }
          ndc.expandByPoint(pt.applyMatrix4(camera.projectionMatrix));
        }
      }
    }
  });
  if (!vertices) throw Error('No visible mesh vertices selected');
  const result = {
    min: box.min.toArray(),
    max: box.max.toArray(),
    size: box.getSize(new T.Vector3()).toArray(),
  };
  if (camera) {
    result.nearClipped = behind;
    if (!ndc.isEmpty()) {
      result.screen = {
        left: (1 + ndc.min.x) / 2,
        right: (1 + ndc.max.x) / 2,
        top: (1 - ndc.max.y) / 2,
        bottom: (1 - ndc.min.y) / 2,
      };
    }
  }
  return result;
}

// Signed clearance and tangent travel. A negative clearance is overlap on the chosen axis.
export function opening(actor, floor, lintel) {
  if (![floor, lintel, actor.min[1], actor.max[1]].every(Number.isFinite) || lintel <= floor)
    throw Error('Invalid opening');
  return {
    headroom: lintel - actor.max[1],
    floorGap: actor.min[1] - floor,
    fill: actor.size[1] / (lintel - floor),
  };
}

// Samples must use seconds, unwrapped radians and the same units for distance and radius.
// For a wheel, use signed path distance along the direction of roll and local axle angle.
export function motion(samples, { metersPerUnit = 1, radius } = {}) {
  if (
    samples.length < 2 ||
    !Number.isFinite(metersPerUnit) ||
    metersPerUnit <= 0 ||
    (radius !== undefined && !(Number.isFinite(radius) && radius > 0))
  )
    throw Error('Invalid motion sampling parameters');
  const rows = [];
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1],
      b = samples[i],
      dt = b.t - a.t;
    if (!(dt > 0) || ![a.t, b.t, a.d, b.d].every(Number.isFinite))
      throw Error('Use finite, time-ordered samples');
    const v = ((b.d - a.d) * metersPerUnit) / dt;
    const r = { t: (a.t + b.t) * 0.5, v };
    if (i > 1) {
      const last = rows.at(-1);
      r.acceleration = (v - last.v) / (r.t - last.t);
      r.accelerationTime = a.t;
    }
    if (radius !== undefined) {
      if (![a.angle, b.angle].every(Number.isFinite)) throw Error('Missing wheel angle');
      r.slipMeters = (b.d - a.d - radius * (b.angle - a.angle)) * metersPerUnit;
    }
    rows.push(r);
  }
  return rows;
}

// Measure a specified attachment, not the centers of the two meshes.
export function separation(T, a, b) {
  const world = ({ node, local = [0, 0, 0] }) => node.localToWorld(new T.Vector3(...local));
  return world(a).distanceTo(world(b));
}

// On a level floor with Y up, yaw zero looks down +Z and positive wheel spin drives forward.
// For a turning vehicle, sample each wheel center and its own steering angle separately.
export function rolling(samples, radius, metersPerUnit = 1) {
  let d = 0;
  const rows = samples.map((s, i) => {
    if (![s.x, s.z, s.yaw, s.angle].every(Number.isFinite))
      throw Error('Need x,z,yaw,angle on every wheel sample');
    const a = samples[Math.max(0, i - 1)],
      yaw = (s.yaw + a.yaw) / 2;
    const dx = s.x - a.x,
      dz = s.z - a.z;
    d += dx * Math.sin(yaw) + dz * Math.cos(yaw);
    return {
      t: s.t,
      d,
      angle: s.angle,
      side: (dx * Math.cos(yaw) - dz * Math.sin(yaw)) * metersPerUnit,
    };
  });
  if (radius === undefined) throw Error('Specify the effective rolling radius');
  return motion(rows, { radius, metersPerUnit }).map((s, i) => ({
    ...s,
    lateralMeters: rows[i + 1].side,
  }));
}

// Approximate texel density from world area and texture coordinates on a static, single-map mesh.
// Use the same physical unit and same texture channel across assets when comparing them.
export function texels(T, mesh, map = mesh.material?.map, metersPerUnit = 1) {
  if (
    !mesh.isMesh ||
    mesh.isInstancedMesh ||
    mesh.isBatchedMesh ||
    mesh.isSkinnedMesh ||
    Array.isArray(mesh.material)
  )
    throw Error('Select one ordinary single-material mesh');
  const g = mesh.geometry,
    pos = g.getAttribute('position'),
    uv = g.getAttribute(map?.channel ? 'uv' + map.channel : 'uv');
  const w = map?.image?.width,
    h = map?.image?.height;
  if (!uv || !w || !h || !(Number.isFinite(metersPerUnit) && metersPerUnit > 0))
    throw Error('Need loaded texture dimensions, matching UVs and positive world scale');
  if (map.matrixAutoUpdate) map.updateMatrix();
  mesh.updateWorldMatrix(true, false);
  const p = [0, 1, 2].map(() => new T.Vector3()),
    q = p.map(() => new T.Vector2());
  const count = g.index?.count ?? pos.count,
    densities = [];
  let collapsedUV = 0,
    zeroArea = 0;
  for (let i = 0; i + 2 < count; i += 3) {
    for (let j = 0; j < 3; j++) {
      const idx = g.index ? g.index.getX(i + j) : i + j;
      p[j].fromBufferAttribute(pos, idx).applyMatrix4(mesh.matrixWorld);
      q[j].fromBufferAttribute(uv, idx).applyMatrix3(map.matrix);
    }
    const area = p[1].sub(p[0]).cross(p[2].sub(p[0])).length() * metersPerUnit ** 2;
    const pixels = Math.abs(q[1].sub(q[0]).cross(q[2].sub(q[0]))) * w * h;
    if (!Number.isFinite(area) || !Number.isFinite(pixels)) throw Error('Invalid triangle coordinates');
    if (area === 0) zeroArea++;
    else if (pixels === 0) collapsedUV++;
    else densities.push(Math.sqrt(pixels / area));
  }
  densities.sort((a, b) => a - b);
  const pct = (x) => densities[Math.floor(x * (densities.length - 1))] ?? null;
  return {
    triangles: Math.floor(count / 3),
    zeroArea,
    collapsedUV,
    p10: pct(0.1),
    median: pct(0.5),
    p90: pct(0.9),
  };
}

// Rectangles use normalized frame coordinates with top-left origin.
export function framing(rect, { margin = 0, protectedRects = [] } = {}) {
  const valid = (r) =>
    r &&
    [r.left, r.top, r.right, r.bottom].every(Number.isFinite) &&
    r.left <= r.right &&
    r.top <= r.bottom;
  if (
    !valid(rect) ||
    !protectedRects.every(valid) ||
    !Number.isFinite(margin) ||
    margin < 0 ||
    margin >= 0.5
  )
    throw Error('Need normalized screen rectangles and margin in [0, 0.5)');
  const edges = { left: rect.left, top: rect.top, right: 1 - rect.right, bottom: 1 - rect.bottom };
  return {
    outside: Object.keys(edges).filter((side) => edges[side] < margin - 1e-9),
    overlaps: protectedRects.flatMap((r, i) => {
      const w = Math.min(rect.right, r.right) - Math.max(rect.left, r.left);
      const h = Math.min(rect.bottom, r.bottom) - Math.max(rect.top, r.top);
      return w > 0 && h > 0 ? [{ i, area: w * h }] : [];
    }),
  };
}
