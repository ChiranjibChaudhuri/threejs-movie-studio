import {
  T,
  V,
  TAU,
  add,
  group,
  mesh,
  flat,
  metal,
  orb,
  box,
  rod,
  wire,
  loop,
  shell,
  lamina,
  fuse,
  scuff,
  spot,
  rng,
  clamp,
  lerp,
  ramp,
  inst,
  set,
  cloud,
} from './art.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
const noise = `
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float fb(vec2 p){float v=0.,a=.5;for(int i=0;i<6;i++){v+=a*n(p);p=mat2(1.67,1.23,-1.23,1.67)*p+2.4;a*=.5;}return v;}`;
export function court(scene, renderer) {
  const ran = rng(88581);
  const env = new T.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const tex = env.fromScene(room, 0.045);
  scene.environment = tex.texture;
  scene.environmentIntensity = 0.37;
  room.dispose();
  env.dispose();
  scene.fog = new T.FogExp2(0x333243, 0.053);
  const time = { value: 0 };
  const skyMat = new T.ShaderMaterial({
    uniforms: { time },
    side: T.BackSide,
    depthWrite: false,
    vertexShader: `varying vec3 D;void main(){D=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:
      noise +
      `
 uniform float time;varying vec3 D;
 void main(){
 vec3 d=normalize(D);vec2 p=d.xy/(.5+abs(d.z)) *1.5;
 float h=p.y;
 vec2 a=p-vec2(.005,.227);float r=length(a);float phi=atan(a.y,a.x);
 float curl=fb(vec2(3.*cos(phi),3.*sin(phi))+time*.009);
 float f=fb(vec2(p.x*2.+.013*time,p.y*6.)+fb(6.*p));
 float l=fb(vec2(p.x*3.1+.01*time,p.y*11.)+f);
 vec3 col=mix(vec3(1.14,.395,.173),vec3(.048,.081,.154),smoothstep(-.01,.52,h+.32*(f-.42)));
 col+=vec3(.38,.21,.117)*pow(l,2.);
 col=mix(col,vec3(.025,.039,.072),smoothstep(.47,.69,f+.22*(l-.54))*smoothstep(.015,.31,h));
 col+=vec3(.98,.34,.097)*.09/(r+.035);
 col+=vec3(1.6,.68,.17)*exp(-abs(r-.098)*(50.-curl*38.));
 col+=vec3(5.,2.9,.75)*exp(-abs(r-.096)*310.);
 col=mix(vec3(.028,.033,.061)+vec3(.3,.074,.016)*pow(min(r/.096,1.),11.),col,smoothstep(.093,.096,r));
 col=mix(col,vec3(.63,.214,.148),smoothstep(.59,.8,l)*.63);
 gl_FragColor=vec4(col,1.);
 }`,
  });
  mesh(scene, new T.SphereGeometry(84, 60, 44), skyMat).castShadow = false;
  // Broken ridgelines fall away in three layers of atmospheric perspective.
  for (let j = 0; j < 3; j++) {
    let geo = new T.PlaneGeometry(108, 12, 530, 21),
      a = geo.attributes.position;
    for (let i = 0; i < a.count; i++) {
      let x = a.getX(i),
        y = a.getY(i),
        u = (y + 6) / 12;
      let ridge =
        2.1 +
        Math.abs(x) * 0.22 +
        2.1 * Math.sin(x * 0.42 + j * 4) +
        1.35 * Math.sin(x * 0.91 + j * 4) +
        0.63 * Math.sin(x * 3.4) +
        ran() * 0.85;
      a.setXYZ(i, x, -4 + u * (4 + Math.max(1.2, ridge) * (1 - j * 0.19)), ran() * 0.54);
    }
    geo.computeVertexNormals();
    let o = mesh(scene, geo, flat([0x635361, 0x3c364a, 0x241c31][j]), 0, -j * 0.45, -30 + j * 7);
    o.material.side = T.DoubleSide;
    o.castShadow = false;
  }
  const skin = scuff(),
    stone = metal(0x303238, 0.22, 0.735, { map: skin, bumpMap: skin, bumpScale: 0.018 }),
    jet = metal(0x222737, 0.44, 0.32, { map: skin, bumpMap: skin, bumpScale: 0.007 }),
    brass = metal(0x9c652f, 0.74, 0.306, { map: skin }),
    gilt = metal(0xedb568, 0.65, 0.29),
    fabric = metal(0x78172b, 0.13, 0.77, { side: T.DoubleSide, map: skin });
  let floorSurf = metal(0x394253, 0.48, 0.29, {
    map: skin,
    bumpMap: skin,
    bumpScale: 0.009,
    roughnessMap: skin,
  });
  floorSurf.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 fp;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nfp=(modelMatrix*vec4(transformed,1.)).xyz;',
      );
    shader.fragmentShader =
      'varying vec3 fp;\n' +
      noise +
      '\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
  vec2 q=fp.xz;float grain=fb(q*4.)+.23*n(q*110.);
  float veins=abs(sin(5.*grain+q.y*1.8+q.x*2.));
  diffuseColor.rgb*=.46+grain*.81+.52*(1.-smoothstep(.01,.04,veins));
  diffuseColor.rgb+=vec3(.085,.097,.123)*smoothstep(.71,.89,grain);
  `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
  roughnessFactor+=smoothstep(.5,.89,grain)*.43;
  `,
        );
  };
  const stonework = group(scene),
    tiles = group(scene);
  for (let i = -7; i <= 7; i++)
    for (let j = -6; j < 6; j++) {
      const b = mesh(
        tiles,
        new T.BoxGeometry(1.071, 0.139, 0.981),
        floorSurf,
        i * 1.08 + (j % 2) * 0.33,
        -0.073 - ran() * 0.003,
        j * 0.989,
      );
      b.rotation.y = (ran() - 0.5) * 0.006;
    }
  fuse(tiles);
  tiles.traverse((o) => (o.castShadow = false));
  for (let rad of [1.1, 1.148, 2.72, 2.82, 3.01, 3.047, 4.67, 4.74]) {
    let o = mesh(stonework, new T.RingGeometry(rad, rad + 0.015, 160), brass, 0, 0.001, 0);
    o.rotation.x = -Math.PI / 2;
  }
  for (let j = 0; j < 84; j++) {
    const t = (j * TAU) / 84,
      g = group(stonework);
    g.rotation.y = t;
    box(g, brass, 2.913, 0.0001, 0, j % 7 === 0 ? 0.19 : 0.072, 0.002, 0.019);
    if (j % 7 === 0) box(g, gilt, 2.913, 0.002, 0, 0.087, 0.002, 0.087).rotation.y = 0.785;
  }
  const fire = [],
    flags = [];
  function pillar(x, z, h, r) {
    const col = group(stonework, x, 0, z);
    for (let [y, s, d] of [
      [0.03, 1.84, 0.18],
      [0.22, 1.59, 0.22],
      [0.42, 1.445, 0.18],
      [0.54, 1.29, 0.13],
      [h - 0.24, 1.21, 0.28],
      [h - 0.055, 1.44, 0.14],
    ])
      box(col, stone, 0, y, 0, s * r * 2, d, s * r * 2);
    rod(col, stone, V(0, 0.47, 0), V(0, h, 0), r * 1.07, r * 0.8, 12);
    for (let i = 0; i < 12; i++) {
      let b = (i * TAU) / 12;
      rod(
        col,
        i % 3 ? jet : brass,
        V(r * Math.sin(b), 0.61, r * Math.cos(b)),
        V(0.83 * r * Math.sin(b), h - 0.4, 0.83 * r * Math.cos(b)),
        0.075,
        0.042,
        6,
      );
    }
    for (let y of [0.63, 0.77, 1.52, h - 0.51, h - 0.39])
      rod(col, brass, V(0, y, 0), V(0, y + 0.07, 0), r * 1.14, r * 1.14);
    for (let u of [-1, 1])
      rod(col, jet, V(u * r * 0.95, h, 0), V(u * r * 1.44, h + 1.63, 0), 0.153, 0.008, 5);
    rod(col, stone, V(0, h, 0), V(0, h + 2.3, 0), r, 0.02, 6);
  }
  for (let s of [-1, 1]) {
    for (let [x, z, h, r] of [
      [3.72, -4.64, 5.76, 0.45],
      [6.79, -4.64, 4.9, 0.42],
      [5.5, -0.46, 6.3, 0.5],
      [6.14, 3.39, 5.68, 0.52],
      [2.64, -8.3, 3.58, 0.199],
      [5.27, -9.7, 4.8, 0.29],
      [8.36, -9, 7, 0.42],
      [9.32, -1.31, 4.78, 0.49],
    ])
      pillar(s * x, z, h, r);
    for (let z of [-4.64, -8.3]) {
      let t = z === -4.64 ? 1 : 0.71;
      for (let k = 0; k < 17; k++) {
        let a = ((k + 0.5) * Math.PI) / 34,
          h = 3.59 * t;
        let o = box(
          stonework,
          k % 3 === 1 ? jet : stone,
          s * h * Math.cos(a),
          t * 4.09 + h * Math.sin(a),
          z,
          0.54 * t,
          0.33 * t,
          0.61 * t,
        );
        o.rotation.z = s * a;
        let q = box(
          stonework,
          brass,
          s * (h - 0.24) * Math.cos(a),
          t * 4.09 + (h - 0.24) * Math.sin(a),
          z + 0.31,
          0.061 * t,
          0.32 * t,
          0.049,
        );
        q.rotation.z = s * a;
      }
    }
    for (let i = 0; i < 3; i++) {
      let x = s * [4.55, 2.65, 5.93][i],
        z = [-4.2, -7.42, -0.81][i],
        y = [4.96, 3.95, 5.11][i],
        w = 0.66,
        h = 2.32 + ran() * 0.97;
      let o = mesh(scene, new T.PlaneGeometry(w, h, 12, 32), fabric, x, y - h / 2, z);
      o.castShadow = false;
      flags.push({ g: o.geometry, h, w, i: s * (i + 1) });
      rod(stonework, brass, V(x - 0.58, y, z), V(x + 0.58, y, z), 0.034);
    }
    for (const [x, z, r] of [
      [2.12, -3.27, 0.9],
      [4.24, -1.78, 1.3],
      [4.7, 1.68, 1.06],
      [1.49, -7.02, 0.64],
      [6.7, -7, 0.96],
    ]) {
      let bowl = group(stonework, s * x, 0, z);
      bowl.scale.setScalar(r);
      shell(
        bowl,
        jet,
        [
          [0, 0.255, 0.255],
          [0.127, 0.298, 0.298],
          [0.19, 0.166, 0.166],
          [0.71, 0.128, 0.128],
          [0.76, 0.173, 0.173],
          [0.891, 0.371, 0.371],
          [0.935, 0.39, 0.39],
          [0.965, 0.31, 0.31],
        ],
        12,
        0.052,
        24,
      );
      for (let y of [0.143, 0.653, 0.77, 0.924])
        loop(bowl, brass, 0, y, 0, y > 0.9 ? 0.39 : 0.168, 0.025);
      for (let q = 0; q < 8; q++) {
        let t = (q * TAU) / 8;
        rod(
          bowl,
          gilt,
          V(0.137 * Math.cos(t), 0.69, 0.137 * Math.sin(t)),
          V(0.451 * Math.cos(t), 1.08, 0.451 * Math.sin(t)),
          0.031,
          0.001,
          6,
        );
      }
      let f = group(scene, s * x, r * 0.944, z);
      f.scale.setScalar(r);
      let light = add(f, new T.PointLight(0xff6921, 5.2, 4, 2), 0, 0.27, 0);
      if (x > 4.3 || z < -6) light.visible = false;
      let glow = spot(f, 0xff640d, 0, 0.29, 0, 2.7, 2.3, 1.1);
      const flameMat = new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        uniforms: { time, phase: { value: ran() * 71 } },
        vertexShader: `varying vec2 uv0;void main(){uv0=uv;vec4 mv=viewMatrix*modelMatrix*vec4(0.,0.,0.,1.);mv.xy+=position.xy*length(modelMatrix[0].xyz);gl_Position=projectionMatrix*mv;}`,
        fragmentShader:
          noise +
          `
     varying vec2 uv0;uniform float time,phase;
     void main(){
     vec2 p=uv0;float t=time+phase;
     float q=fb(vec2(p.x*6.+t*.65,p.y*4.-t*4.));
     float x=abs(p.x-.48-p.y*.20+(q-.5)*.5);
     float e=smoothstep(.04,.09,p.y)*(1.-smoothstep(.06,.48,x));
     float d=(.51-x*1.44-p.y*.65+(q-.46)*1.41)*e;
     float k=smoothstep(.01,.26,d);
     gl_FragColor=vec4(mix(vec3(5.,.26,.015),vec3(6.,3.5,.45),smoothstep(.08,.5,d)),k*(1.-smoothstep(.75,1.,p.y)));}
     `,
      });
      let firePlane = mesh(f, new T.PlaneGeometry(1.04, 1.12), flameMat, 0, 0.42, 0);
      const tongues = [];
      fire.push({ light, glow, tongues });
    }
  }
  const rubble = inst(scene, new T.DodecahedronGeometry(1, 0), stone, 820);
  for (let j = 0; j < 820; j++) {
    let t = ran() * TAU,
      rad = 3.43 + ran() * 4.21,
      h = 0.02 + ran() ** 4 * 0.38;
    set(
      rubble,
      j,
      Math.cos(t) * rad,
      h * 0.16,
      Math.sin(t) * rad,
      h * 1.2,
      h * 0.71,
      h,
      ran(),
      ran() * 4,
      ran(),
    );
  }
  for (let j = -22; j < 23; j++) {
    let x = j * 0.62;
    box(stonework, stone, x, 0.12, -5.41, 0.611, 0.27 + ran() * 0.3, 0.59);
    if (Math.abs(j) > 4 && j % 4 === 0) pillar(x, -13.53, 1.75 + ran() * 7, 0.25);
  }
  fuse(stonework);
  stonework.traverse((o) => (o.castShadow = false));
  scene.add(new T.HemisphereLight(0xa1c2ff, 0x995451, 0.36));
  const rim = add(scene, new T.DirectionalLight(0xff9757, 6.71), 1, 3, -5);
  const key = add(scene, new T.DirectionalLight(0xffdfc6, 1.32), -3.6, 6, 3);
  key.castShadow = true;
  Object.assign(key.shadow.camera, {
    left: -4.7,
    right: 4.7,
    bottom: -3.2,
    top: 3.2,
    near: 0.2,
    far: 16,
  });
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.normalBias = 0.005;
  key.shadow.bias = -0.00019;
  key.shadow.radius = 2.5;
  add(scene, new T.DirectionalLight(0x65c4ff, 1.93), 3, 2, 0.4);
  let flakes = cloud(
    scene,
    new T.PointsMaterial({
      color: 0xf8eacb,
      size: 0.018,
      opacity: 0.62,
      transparent: true,
      depthWrite: false,
    }),
    1550,
  );
  let flecks = cloud(
    scene,
    new T.PointsMaterial({
      color: new T.Color(3.2, 0.62, 0.18),
      size: 0.013,
      opacity: 0.86,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
    620,
  );
  let seeds = Array.from({ length: flakes.count }, () => [ran(), ran(), ran(), ran()]);
  function update(f) {
    let t = f / 24;
    time.value = t;
    fire.forEach(({ light, glow, tongues }, i) => {
      let k = Math.sin(t * 12.6 + i * 42) * 0.11 + Math.sin(t * 19.7 + i * 1.63) * 0.08;
      glow.material.opacity = 1.12 + k;
      light.intensity = 4.4 + 6 * k;
      tongues.forEach((v, j) => {
        const ang = t * (9 + j * 0.29) + j * 8.43 + i * 5.39,
          d = 0.063 + (0.62 + 0.56 * Math.sin(ang)) * ((j % 4) * 0.046 + 0.09);
        v.scale.set(0.058 + (j % 3) * 0.023, d, 0.083);
        v.rotation.z = 0.29 * Math.cos(ang) - 0.33;
        v.position.y = d * 0.47;
      });
    });
    flags.forEach(({ g, h, w, i }) => {
      let a = g.attributes.position;
      for (let j = 0; j < a.count; j++) {
        let u = (j % 13) / 12,
          v = Math.floor(j / 13) / 32;
        a.setXYZ(
          j,
          (u - 0.5) * w + v * v * (0.4 + 0.32 * Math.cos(4.12 * t + i - 4 * v)),
          (0.5 - v) * h + v ** 6 * (0.33 * Math.sin(u * 3.2 + i) + 0.11 * Math.sin(u * 26)),
          (0.12 + 0.11 * v) * Math.sin(7 * u + 4 * v + 2 * t + i) * v +
            0.26 * v * Math.sin(v * 4 - 4 * t + i),
        );
      }
      a.needsUpdate = true;
      g.computeVertexNormals();
    });
    seeds.forEach(([x, y, z, w], i) => {
      flakes.setXYZ(
        i,
        ((x * 16 + t * (0.74 + w * 0.45)) % 16) - 8 + 0.1 * Math.sin(y * 15 + t),
        ((y * 6 + 60 - t * (0.55 + 0.5 * w)) % 6) - 0.45,
        8 * z - 5.75,
      );
      if (i < flecks.count) {
        let b = fire[i % fire.length].light.parent.position,
          d = (y + t * (0.34 + z * 0.4)) % 1;
        flecks.setXYZ(
          i,
          b.x + 0.52 * (x - 0.5) + d * d * 1.4 + 0.06 * Math.sin(t * 8 + i),
          b.y + d * (0.45 + w * 1.68),
          b.z + 0.6 * (z - 0.5) + 0.13 * Math.sin(t + i),
        );
      }
    });
    flakes.needsUpdate = flecks.needsUpdate = true;
  }
  return { update, dispose: () => tex.dispose() };
}
