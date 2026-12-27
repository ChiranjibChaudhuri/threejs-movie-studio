import * as T from 'three';
import { V } from './climb.js';
export const { sin, cos, PI } = Math;
export const tau = 2 * PI;
export const tint = (col, factor = 1) => new T.Color(col).multiplyScalar(factor);
export const yAxis = new V(0, 1, 0);
export class Growth {
  constructor() {
    this.verts = [];
    this.cols = [];
    this.weights = [];
    this.index = [];
  }
  vertex(p, c, w = 0) {
    const i = this.weights.length;
    this.verts.push(p.x, p.y, p.z);
    this.cols.push(c.r, c.g, c.b);
    this.weights.push(w);
    return i;
  }
  tri(a, b, c) {
    this.index.push(a, b, c);
  }
  blade(p, q, r, c1, c2, w = 0) {
    this.tri(this.vertex(p, c1), this.vertex(q, c1), this.vertex(r, c2, w));
  }
  branch(a, b, ra, rb, c, n = 6) {
    const axis = b.clone().sub(a).normalize();
    let x = axis.clone().cross(new V(0, 0, 1));
    if (x.lengthSq() < 0.001) x = axis.clone().cross(yAxis);
    x.normalize();
    const y = axis.clone().cross(x);
    const start = this.weights.length;
    for (let j = 0; j < n; j++) {
      const angle = (tau * j) / n,
        u = x.clone().multiplyScalar(cos(angle)).addScaledVector(y, sin(angle));
      const col = c.clone().multiplyScalar(0.8 + 0.19 * sin(45.1 * j) + 0.28 * Math.max(0, u.y));
      this.vertex(a.clone().addScaledVector(u, ra), col);
      this.vertex(b.clone().addScaledVector(u, rb), col);
      const k = start + j * 2,
        l = start + ((j + 1) % n) * 2;
      this.tri(k, l, l + 1);
      this.tri(k, l + 1, k + 1);
    }
  }
  mesh(scene, clock, amount = 0, shadows = false, shine = 0) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.verts, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.cols, 3));
    g.setAttribute('sway', new T.Float32BufferAttribute(this.weights, 1));
    g.setIndex(this.index);
    g.computeVertexNormals();
    const m = new T.MeshStandardMaterial({
      side: T.DoubleSide,
      vertexColors: true,
      roughness: 0.77,
    });
    m.userData.role = !amount ? 'bark' : shine >= 0.18 ? 'petal' : 'leaf';
    m.userData.bend = amount;
    m.userData.translucency = shine;

    const vary = `uniform float time; uniform float wind; attribute float sway;
   vec3 springPosition(vec3 p){
     float v=sin(time*2.13-.94*p.x+1.74*p.z)+.42*sin(time*4.16+3.5*p.z+1.23*p.x);
     float branch=sin(time*1.03-.33*p.x+.46*p.z);float b=v*sway+branch*.47*clamp(p.y-.45,0.,3.);
     return p+vec3(b,-abs(b)*.16,b*.24)*wind*${amount.toFixed(4)};
   }\n`;
    const breeze = (s) => {
      s.uniforms.time = clock;
      s.uniforms.wind = clock.wind;
      s.uniforms.sunDir = clock.sun;
      s.vertexShader =
        vary +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          'vec3 transformed=springPosition(position);',
        );
    };
    m.onBeforeCompile = (s) => {
      breeze(s);
      if (shine)
        s.fragmentShader =
          'uniform vec3 sunDir;\n' +
          s.fragmentShader.replace(
            '#include <opaque_fragment>',
            `
       outgoingLight+=diffuseColor.rgb*vec3(1.,.928,.76)*${shine.toFixed(3)}*max(0.,dot(-normal,mat3(viewMatrix)*sunDir))*1.9;
       #include <opaque_fragment>`,
          );
    };
    m.customProgramCacheKey = () => 'wind:' + amount + ':' + shine;
    const mesh = new T.Mesh(g, m);
    mesh.receiveShadow = true;
    mesh.castShadow = shadows;
    if (shadows && amount) {
      mesh.customDepthMaterial = new T.MeshDepthMaterial({
        depthPacking: T.RGBADepthPacking,
        side: T.DoubleSide,
      });
      mesh.customDepthMaterial.onBeforeCompile = breeze;
      mesh.customDepthMaterial.customProgramCacheKey = () => 'shadowWind:' + amount;
    }
    scene.add(mesh);
    return mesh;
  }
}
export function frame(n) {
  const a = n
    .clone()
    .cross(Math.abs(n.z) > 0.92 ? yAxis : new V(0, 0, 1))
    .normalize();
  return [a, n.clone().cross(a)];
}
export function leaf(g, o, dir, w, c, wind = 1) {
  const width = dir.clone().cross(yAxis).normalize().multiplyScalar(w);
  const middle = o.clone().addScaledVector(dir, 0.44);
  const a = g.vertex(o, c.clone().multiplyScalar(0.67), wind * 0.2),
    b = g.vertex(middle.clone().sub(width), c, wind * 0.64);
  const k = g.vertex(middle.clone().add(width), c, wind * 0.64),
    e = g.vertex(o.clone().add(dir), c.clone().multiplyScalar(1.3), wind);
  const vein = g.vertex(middle.clone().addScaledVector(yAxis, w * 0.43), c, wind * 0.64);
  g.tri(a, b, vein);
  g.tri(a, vein, k);
  g.tri(b, e, vein);
  g.tri(vein, e, k);
}
