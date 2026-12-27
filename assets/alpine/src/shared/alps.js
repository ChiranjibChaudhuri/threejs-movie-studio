import * as T from 'three';
import { ease, seeded } from './motion.js';
const { sin, cos, abs, floor, pow, sqrt, min, max } = Math;
export const yaw = 0.535;
export const skyNoise = `
float hash2(vec2 a){
 vec3 p=fract(a.xyx*vec3(.1031,.103,.0973));p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
}
float value2(vec2 p){
 vec2 f=fract(p),a=floor(p);f=f*f*(3.-2.*f);
 return mix(mix(hash2(a),hash2(a+vec2(1,0)),f.x),mix(hash2(a+vec2(0,1)),hash2(a+vec2(1)),f.x),f.y);
}
float vapor(vec2 p){
 mat2 A=mat2(1.73,-1.19,1.19,1.73);
 float s=.51*value2(p);p=A*p+2.23;
 s+=.265*value2(p);p=A*p+1.73;
 s+=.134*value2(p);p=A*p;
 return s+.068*value2(p)+.033*value2(A*p);
}`;
function rng(i, j) {
  let x = Math.imul(i, 145687) + Math.imul(j, 978731);
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d);
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39);
  return ((x ^ (x >>> 15)) >>> 0) / 2147483648 - 1;
}
export function noise(x, y) {
  let i = floor(x),
    j = floor(y),
    u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  return (
    (rng(i, j) * (1 - u) + rng(i + 1, j) * u) * (1 - v) +
    (rng(i, j + 1) * (1 - u) + rng(i + 1, j + 1) * u) * v
  );
}
function peaks(x, z, chain) {
  let answer = -999;
  for (const [cx, cz, h, sx, sz] of chain) {
    const u = abs((x - cx) * sx),
      v = abs((z - cz) * sz);
    answer = max(answer, h - pow(pow(u, 1.53) + pow(v, 1.53), 1 / 1.53));
  }
  return answer;
}
function mountain(x, d, chain, s) {
  const u = x + 4.5 * s * noise(x * 0.053, d * 0.029),
    v = d + 3.1 * s * noise(x * 0.071, d * 0.05);
  let y = peaks(u, v, chain),
    px = u * 0.046,
    pz = v * 0.023,
    w = 9.2 * s,
    hold = 1;
  for (let j = 0; j < 6; j++) {
    const h = abs(noise(px, pz));
    y += w * ((1 - h) * (1 - h) - 0.48) * hold;
    hold = min(1, (1.32 - h) * 1.18);
    const a = px;
    px = 2.04 * px + 0.27 * pz + 1.89;
    pz = 2.06 * pz - 0.27 * a + 13.6;
    w *= 0.546;
  }
  return y;
}
function terrain(n, k, x1, x2, z1, z2, height) {
  const g = new T.PlaneGeometry(1, 1, n, k),
    p = g.attributes.position;
  const row = n + 1;
  for (let j = 0; j <= k; j++) {
    for (let i = 0; i <= n; i++) {
      const x = x1 + ((x2 - x1) * i) / n,
        d = z2 + ((z1 - z2) * j) / k;
      p.setXYZ(j * row + i, x, height(x, d), -d);
    }
  }
  g.computeVertexNormals();
  return g;
}
function range(scene, chain, far) {
  const n = far ? 415 : 1140,
    k = far ? 98 : 375;
  const geo = terrain(
    n,
    k,
    far ? -300 : -181,
    far ? 300 : 181,
    far ? 304 : 131,
    far ? 465 : 311,
    (x, z) => mountain(x, z, chain, far ? 1.25 : 1),
  );
  const p = geo.attributes.position;
  const nrm = geo.attributes.normal,
    colors = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const grain = noise(x * 1.24 + 0.25 * z, y * 1.55) + 0.45 * noise(x * 3, z * 3);
    const slope = nrm.getY(i),
      frost = ease((y + 0.021 * (z + 255) - 21) * 0.029 + slope * 1.21 + 0.43 * grain, 0.775, 0.95);
    const crag = new T.Color(0.091, 0.079, 0.082).multiplyScalar(
      0.8 + 0.48 * grain + 0.18 * sin(5 * y + 1.7 * x + grain * 3),
    );
    crag.lerp(new T.Color(0.93, 0.959, 1), frost);
    colors.push(...crag.toArray());
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const mountainMesh = region(scene, geo, 'snow');
  mountainMesh.material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 rockCoord;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nrockCoord=position;',
      );
    shader.fragmentShader =
      'varying vec3 rockCoord;\n' +
      skyNoise +
      '\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
  vec2 ridge=rockCoord.xy+rockCoord.z*vec2(.11,.46);
  float sediment=vapor(ridge*vec2(2.4,3.18));
  diffuseColor.rgb*=.64+.72*sediment;
  `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
    normal=normalize(normal+vec3(sediment-.5,.23*sin(7.*ridge.y+14.*sediment),0.)*.88);
  `,
        );
  };
  mountainMesh.material.customProgramCacheKey = () => 'strata';
}
function region(scene, g, role) {
  const m = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.87 });
  m.userData.role = role;
  const obj = new T.Mesh(g, m);
  scene.add(obj);
  return obj;
}
function valley(scene, time) {
  const water = new T.Mesh(
    new T.PlaneGeometry(350, 190),
    new T.MeshPhysicalMaterial({
      color: 0x037e8c,
      roughness: 0.115,
      ior: 1.333,
      specularIntensity: 1,
    }),
  );
  water.material.userData.role = 'water';
  water.material.onBeforeCompile = (program) => {
    program.uniforms.waveTime = time;
    program.vertexShader =
      'varying vec2 basin;\n' +
      program.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nbasin=position.xy;',
      );
    program.fragmentShader =
      'varying vec2 basin;uniform float waveTime;\n' +
      skyNoise +
      '\n' +
      program.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
     vec2 wave=basin*vec2(.64,2.45)+vec2(.21,-.19)*waveTime;
     float swell=vapor(wave);
     normal=normalize(normal+vec3(value2(wave*1.75)-.5,0.,swell-.5)*.24);
     diffuseColor.rgb*=.67+.62*swell;
     `,
      );
  };
  water.material.customProgramCacheKey = () => 'waves';
  water.position.set(0, -5.5, -95);
  water.rotation.x = -Math.PI / 2;
  scene.add(water);
  // A nearer broken spur separates the snow country from the two wooded banks.
  const spurs = terrain(456, 112, -146, 146, 95, 178, (x, d) => {
    const dx = x + 3 * sin(d * 0.086),
      dg = d - 141;
    const height =
      4.2 +
      abs(dx) * 0.119 +
      4.5 * sin(0.093 * dx - 1.33) +
      2.9 * cos(0.174 * dx + 0.85) -
      0.68 * abs(dg + 0.09 * dx);
    return (
      height +
      3.05 * noise(x * 0.046, d * 0.081) +
      1.6 * noise(x * 0.168, d * 0.156) +
      1.04 * noise(x * 0.341, d * 0.268) +
      0.93 * noise(x * 0.53, d * 0.67) +
      0.68 * noise(x * 1.18, d * 1.52)
    );
  });
  const p = spurs.attributes.position,
    colors = [];
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i),
      c = new T.Color(0x1b3430).lerp(new T.Color(0x526766), ease(y, 8, 25));
    colors.push(...c.multiplyScalar(0.88 + 0.41 * rng(i, 10)).toArray());
  }
  spurs.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  region(scene, spurs, 'ridge');
  const base = (x, d) => {
    const span = abs(x + 9 * sin(d * 0.049) + 2);
    const margin = 15 + 7 * sin(0.068 * d) + 1.3 * noise(x * 0.088, d * 0.07);
    return (
      -7.1 +
      0.284 * max(0, span - margin - 8) +
      0.103 * max(0, d - 79) +
      2.4 * ease(d, 86, 142) +
      3.9 * noise(x * 0.037, d * 0.038) +
      1.61 * noise(x * 0.097, d * 0.087) +
      0.81 * noise(x * 0.27, d * 0.23) +
      0.4 * noise(x * 0.7, d * 0.6) +
      4.1 * ease(d, 94, 158) * noise(x * 0.051, d * 0.037)
    );
  };
  const g = terrain(278, 208, -128, 128, 12, 211, base),
    pos = g.attributes.position,
    cols = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = -pos.getZ(i);
    const v =
      sin(0.16 * x + 0.3 * noise(x, z)) + 0.66 * noise(x * 0.15, z * 0.14) + 0.29 * noise(x, z);
    const a = new T.Color(0x264f53).lerp(new T.Color(0x69983e), 0.53 + 0.32 * v);
    a.multiplyScalar(0.81 + 0.37 * rng(i, 8));
    cols.push(...a.toArray());
  }
  g.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
  region(scene, g, 'bank');
  const r = seeded(619),
    shapes = [],
    tints = [],
    pt = (x, y, z, c) => {
      shapes.push(x, y, -z);
      tints.push(...c.toArray());
    };
  for (let i = 0; i < 34600; i++) {
    const z = 13 + 118 * r(),
      x = (r() - 0.5) * z * 1.32 + 4,
      y = base(x, z);
    if (y < -5.35 || noise(x * 0.24, z * 0.152) < -0.43) continue;
    const h = (0.52 + 1.14 * r()) * (1 + 0.31 * noise(x, z)),
      w = h * (0.129 + 0.151 * r());
    const c = new T.Color(r() < 0.53 ? 0x163e32 : 0x24493d).multiplyScalar(0.63 + 0.64 * r()),
      hi = c.clone().multiplyScalar(1.88);
    for (let j = 0; j < 2; j++) {
      const a = 2.13 * j + 0.5,
        b = w * cos(a),
        d = w * sin(a);
      for (let t = 0; t < 3; t++) {
        const w = 0.98 - 0.235 * t;
        pt(x - b * w, y + h * (t * 0.292 - 0.08), z - d * w, c);
        pt(x, y + h * (0.54 + t * 0.24), z, hi);
        pt(x + b * w, y + h * (t * 0.292 - 0.08), z + d * w, c);
      }
    }
  }
  const trees = new T.BufferGeometry();
  trees.setAttribute('position', new T.Float32BufferAttribute(shapes, 3));
  trees.setAttribute('color', new T.Float32BufferAttribute(tints, 3));
  trees.computeVertexNormals();
  region(scene, trees, 'forest');
}
export function peaksAndSky(scene, time) {
  const world = new T.Group();
  scene.add(world);
  world.rotation.y = -yaw;
  range(
    world,
    [
      [-219, 393, 63, 0.73, 0.89],
      [-140, 386, 45, 0.54, 0.77],
      [-67, 411, 44, 0.41, 0.64],
      [42, 394, 55, 0.39, 0.67],
      [158, 414, 70, 0.54, 0.73],
    ],
    true,
  );
  range(
    world,
    [
      [-144, 214, 43, 0.69, 0.91],
      [-98, 236, 36, 0.63, 0.92],
      [-78, 226, 26, 0.65, 0.88],
      [-59, 239, 19, 0.48, 0.8],
      [-35, 237, 29, 0.77, 0.81],
      [-19, 245, 39, 0.91, 0.89],
      [1, 243, 49, 1.12, 0.91],
      [14, 237, 39, 1.22, 1.23],
      [29, 256, 35, 0.76, 0.85],
      [52, 261, 29, 0.59, 0.6],
      [71, 229, 21, 0.76, 0.63],
      [94, 227, 28, 0.58, 0.85],
      [119, 245, 46, 0.84, 0.9],
      [148, 214, 43, 0.66, 0.67],
    ],
    false,
  );
  valley(world, time);
}
