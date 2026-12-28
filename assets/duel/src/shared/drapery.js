import { T, V, mesh, metal } from './art.js';
import { bakeDrape } from './drape.js';

// The visible topology can change with the detail setting without changing
// the mechanical model. Interpolate the baked guides onto the render grid.
export function drapery(root, cloth, outfit, dark, hair, frames) {
  const updates = [];
  function panel(geo, drivers, base, fall, width, wind, stiffness, columns = 4, rows = 10) {
    const { widthSegments: cols, heightSegments: lines } = geo.parameters;
    const rest = Array.from({ length: columns * rows }, (_, i) => {
      const u = (i % columns) / (columns - 1) - 0.5,
        v = Math.floor(i / columns) / (rows - 1);
      const p = base.clone().addScaledVector(fall, v);
      p.z += u * width * (1 - 0.24 * v);
      p.x += 0.006 * Math.cos(u * 8 + v * 2);
      p.y += 0.014 * u * v;
      return p;
    });
    const bake = bakeDrape({ drivers, rest, columns, wind, stiffness, floor: 0.016 });
    const surface = geo.attributes.position,
      a = V(),
      b = V(),
      points = bake.sample(0);
    updates.push((time) => {
      bake.sample(time, points);
      for (let j = 0; j <= lines; j++) {
        const v = (j / lines) * (rows - 1),
          y = Math.min(Math.floor(v), rows - 2);
        for (let i = 0; i <= cols; i++) {
          const u = (i / cols) * (columns - 1),
            x = Math.min(Math.floor(u), columns - 2),
            k = y * columns + x;
          a.copy(points[k]).lerp(points[k + 1], u - x);
          b.copy(points[k + columns]).lerp(points[k + columns + 1], u - x);
          a.lerp(b, v - y);
          surface.setXYZ(j * (cols + 1) + i, a.x, a.y, a.z);
        }
      }
      surface.needsUpdate = true;
      geo.computeVertexNormals();
    });
  }
  const belts = frames.map((f) => f.belt),
    heads = frames.map((f) => f.head);
  for (let j = 0; j < 4; j++) {
    const s = j % 2 ? -1 : 1,
      tab = j >= 2;
    panel(
      cloth[j],
      belts,
      V(tab ? 0.16 : -0.146, 0.082, s * (tab ? 0.076 : 0.13)),
      V(tab ? 0.05 : -0.195, tab ? -0.28 : -0.36, 0.068 * s),
      0.082,
      V(-3, 0, s * 2),
      tab ? 18 : 26,
    );
  }
  for (let i = 0; i < 2; i++) {
    const ribbon = new T.PlaneGeometry(1, 1, 5, 20);
    mesh(root, ribbon, outfit.cloth).frustumCulled = false;
    panel(
      ribbon,
      heads,
      V(-0.119, 0.1, -0.024 * i),
      V(-0.225, -0.13 - i * 0.051, 0.045 * (i ? 1 : -1)),
      0.033,
      V(-9, 2, 2),
      36,
      3,
    );
  }
  if (hair) {
    // Independent tapered locks around the temples and behind the knot.
    const fibers = [metal(0x180f14, 0, 0.69), metal(dark ? 0x352324 : 0x2b2529, 0, 0.62)];
    for (let i = 0; i < 18; i++) {
      const s = i % 2 ? -1 : 1,
        fringe = i < 10,
        k = Math.floor(i / 2);
      const at = fringe
        ? V(0.072 - 0.009 * k, 0.095, s * (0.071 + 0.005 * k))
        : V(-0.095, 0.165, -0.052 + 0.014 * (i - 10));
      const rest = Array.from({ length: 9 }, (_, j) => {
        const t = j / 8;
        return at
          .clone()
          .add(
            fringe
              ? V(
                  (0.022 - 0.011 * k) * t,
                  -(0.085 + 0.024 * Math.sin(i * 2)) * t,
                  s * (0.028 * Math.sin(t * 2.1) + 0.015 * t),
                )
              : V(
                  -(0.091 + 0.03 * Math.cos(i)) * t,
                  0.028 * Math.sin(4 * t) - 0.066 * t,
                  s * 0.014 * t,
                ),
          );
      });
      const bake = bakeDrape({
        rest,
        columns: 1,
        drivers: heads,
        drag: 9,
        wind: V(-4, 1, 1),
        stiffness: fringe ? 500 : 194,
      });
      const geometry = new T.PlaneGeometry(1, 1, 4, 8),
        a = geometry.attributes.position;
      geometry.setIndex(
        Array.from({ length: 8 * 4 }, (_, i) => {
          const x = i + Math.floor(i / 4);
          return [x, x + 1, x + 5, x + 5, x + 1, x + 6];
        }).flat(),
      );
      mesh(root, geometry, fibers[i % 3 ? 0 : 1]).frustumCulled = false;
      const points = bake.sample(0),
        tangent = V(),
        axis = V(),
        other = V(),
        p = V();
      updates.push((time) => {
        bake.sample(time, points);
        for (let j = 0; j <= 8; j++) {
          tangent.subVectors(points[Math.min(j + 1, 8)], points[Math.max(0, j - 1)]).normalize();
          axis.set(0, 0, 1).cross(tangent).normalize();
          other.crossVectors(tangent, axis);
          const radius = (0.0012 + 0.0007 * (i % 3)) * (1 - (0.98 * j) / 8);
          for (let k = 0; k <= 4; k++) {
            const phi = (-k * Math.PI) / 2;
            p.copy(points[j])
              .addScaledVector(axis, radius * Math.cos(phi))
              .addScaledVector(other, radius * Math.sin(phi));
            a.setXYZ(j * 5 + k, p.x, p.y, p.z);
          }
        }
        a.needsUpdate = true;
        geometry.computeVertexNormals();
      });
    }
  }
  return (f) => {
    for (const update of updates) update(f / 24);
  };
}
