import { garden } from './garden.js';
import * as T from 'three';
import { trail, route, V } from './climb.js';
import { noise, skyNoise } from './alps.js';
import { seeded, ease } from './motion.js';
const { sin, cos, abs, PI, sqrt } = Math;
export function edge(x) {
  return 0.505 + 0.052 * sin(3 * x) + 0.017 * cos(7 * x) + 0.035 * noise(12 * x, 3);
}
export function meadow(scene, time, seed) {
  const random = seeded(seed);
  const g = new T.PlaneGeometry(1, 1, 620, 224),
    p = g.attributes.position,
    tones = [];
  for (let i = 0; i < p.count; i++) {
    const x = 6 + 31 * p.getX(i),
      z = -3 - 16 * p.getY(i),
      path = abs(z) - edge(x);
    const h = trail(x, z) + (0.003 + 0.028 * ease(path, -0.1, 0.3)) * noise(x * 18, z * 22);
    p.setXYZ(i, x, h, z);
    const v = noise(1.1 * x, z * 2.6) * 0.35 + 0.45 + 0.17 * noise(x * 4, z * 8);
    const c = new T.Color(0x438329).lerp(new T.Color(0x96b93d), v);
    const grit = new T.Color(0x997354).lerp(
      new T.Color(0xdabe8e),
      0.55 + 0.26 * noise(x * 4, z * 7),
    );
    grit.lerp(c, ease(path + 0.06 * noise(x * 16, z * 12), -0.1, 0.08));
    grit.multiplyScalar(
      (0.82 + 0.21 * random()) * (1 - 0.5 * ease(z, 1.6, 3)) * (1 - 0.63 * ease(-z, 1.82, 4)),
    );
    tones.push(...grit.toArray());
  }
  g.setAttribute('color', new T.Float32BufferAttribute(tones, 3));
  g.computeVertexNormals();
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.91 });
  material.userData.role = 'soil';
  const soles = [new T.Vector3(), new T.Vector3()];
  material.onBeforeCompile = (s) => {
    s.uniforms.soles = { value: soles };
    s.vertexShader =
      'varying vec3 groundP;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ngroundP=position;',
      );
    s.fragmentShader =
      'uniform vec3 soles[2];varying vec3 groundP;\n' +
      skyNoise +
      '\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      vec2 q=groundP.xz;
      float grit=vapor(q*28.);
      float scatter=value2(q*233.);
      diffuseColor.rgb*=.39+.91*grit+.31*scatter+.2*value2(q*2.);
      for(int i=0;i<2;i++){
         vec3 v=groundP-soles[i];
         diffuseColor.rgb*=1.-.34*exp(-dot(v.xz*v.xz,vec2(41.,151.))-abs(v.y)*9.);
      }`,
      );
  };
  const ground = new T.Mesh(g, material);
  scene.add(ground);
  ground.receiveShadow = true;
  garden(scene, time, seed, edge);
  return (feet) => feet.forEach(({ ankle: a }, i) => soles[i].set(a.x + 0.047, a.y - 0.089, a.z));
}
