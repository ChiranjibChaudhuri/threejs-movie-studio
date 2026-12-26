import * as T from 'three';
import { seeded } from './motion.js';

function instances(parent, geometry, items, lit = false) {
  const material = lit
    ? new T.MeshStandardMaterial({ roughness: 0.83, side: T.DoubleSide })
    : new T.MeshBasicMaterial({ side: T.DoubleSide });
  const mesh = new T.InstancedMesh(geometry, material, items.length);
  const obj = new T.Object3D();
  items.forEach(([x, y, z, w, h, d, rz, ry, color], i) => {
    obj.position.set(x, y, z);
    obj.scale.set(w, h, d);
    obj.rotation.set(0, ry, rz);
    obj.updateMatrix();
    mesh.setMatrixAt(i, obj.matrix);
    mesh.setColorAt(i, new T.Color(color));
  });
  mesh.receiveShadow = lit;
  parent.add(mesh);
  return mesh;
}

export function glowMap() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d'),
    g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [r, a] of [
    [0, 1],
    [0.06, 0.88],
    [0.18, 0.41],
    [0.41, 0.13],
    [0.7, 0.034],
    [1, 0],
  ])
    g.addColorStop(r, 'rgba(255,255,255,' + a + ')');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new T.CanvasTexture(canvas);
}
export function glow(parent, map, color, size, opacity = 1) {
  const sprite = new T.Sprite(
    new T.SpriteMaterial({
      map,
      color,
      opacity,
      blending: T.AdditiveBlending,
      depthWrite: false,
      fog: false,
      transparent: true,
      toneMapped: false,
    }),
  );
  sprite.scale.setScalar(size);
  parent.add(sprite);
  return sprite;
}
export function valley(scene, seed, halo) {
  const rand = seeded(seed);
  const sky = new T.Mesh(
    new T.SphereGeometry(100, 48, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      vertexShader:
        'varying vec3 ray; void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: [
        'varying vec3 ray;',
        'void main(){vec3 dir=normalize(ray);float h=dir.y+.028;',
        'vec3 col=mix(vec3(1.,.55,.34),vec3(.69,.38,.57),smoothstep(-.06,.094,h));',
        'col=mix(col,vec3(.195,.24,.51),smoothstep(.038,.245,h));',
        'col=mix(col,vec3(.023,.055,.18),smoothstep(.148,.51,h));',
        'float sun=length(dir-normalize(vec3(.22,.155,-1.)));',
        'col+=vec3(.49,.22,.06)*exp(-sun*5.);',
        'float moon=length(dir-normalize(vec3(.065,.181,-1.)));',
        'col+=vec3(.55,.37,.2)*exp(-moon*16.);',
        'col=mix(col,vec3(1.,.941,.785),1.-smoothstep(.048,.049,moon));',
        'gl_FragColor=vec4(col,1.);}',
      ].join('\n'),
    }),
  );
  sky.renderOrder = -10;
  scene.add(sky);
  const stars = [];
  for (let i = 0; i < 1300; i++) {
    const x = rand() * 145 - 77,
      y = 6 + rand() * 33;
    const r = 0.009 + rand() ** 5 * 0.071;
    stars.push([x, y, -51, r, r, r, 0, 0, 0xffead3]);
  }
  const field = instances(scene, new T.IcosahedronGeometry(1, 0), stars);
  field.material.fog = false;
  field.material.toneMapped = false;
  for (let i = 0; i < 5; i++) {
    const z = [-40, -29, -21, -14, -8][i],
      base = [3.6, 2.24, 1.04, 0.42, -0.64][i];
    const colors = [0x886582, 0x604979, 0x3c4666, 0x213755, 0x10293a];
    const trees = [],
      verts = [];
    function ridge(x) {
      return (
        base +
        Math.sin(x * 0.311 + i * 1.8) * 0.61 +
        Math.cos(1.03 * x + i) * 0.23 +
        Math.abs(Math.sin(x * 0.194 + 2 * i)) * (1.65 - i * 0.24) +
        Math.max(0, Math.abs(x) - 4) * 0.081
      );
    }
    let prev;
    for (let n = 0; n <= 370; n++) {
      const x = (n / 370 - 0.5) * (-z * 3.3 + 20),
        y = ridge(x) + rand() * 0.28;
      if (prev) verts.push(...prev, x, -12, z, x, y, z, ...prev, prev[0], -12, z, x, -12, z);
      prev = [x, y, z];
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
    scene.add(new T.Mesh(geo, new T.MeshBasicMaterial({ color: colors[i], side: T.DoubleSide })));
    if (i > 1) {
      for (let j = 0; j < 260; j++) {
        const x = (rand() - 0.5) * (-z * 3 + 20),
          y = ridge(x),
          h = 0.33 + rand() ** 3 * 1.54;
        for (let k = 0; k < 3; k++)
          trees.push([
            x,
            y + h * (0.1 + k * 0.27),
            z + 0.12,
            h * (0.29 - k * 0.057),
            (0.73 - k * 0.042) * h,
            h * 0.16,
            0,
            0,
            colors[i],
          ]);
      }
      instances(scene, new T.ConeGeometry(1, 1, 6), trees);
    }
  }
  const ground = (x, z) =>
    -0.009 - 0.034 * z * z - 0.019 * x * x + 0.095 * Math.sin(2.3 * x + z) * Math.min(1, Math.abs(z));
  const hill = new T.PlaneGeometry(32, 19, 100, 75);
  hill.rotateX(-Math.PI / 2);
  const p = hill.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i)));
  hill.computeVertexNormals();
  const soil = new T.Mesh(hill, new T.MeshStandardMaterial({ color: 0x112b37, roughness: 1 }));
  soil.receiveShadow = true;
  scene.add(soil);
  const grass = [],
    flowers = [],
    stems = [],
    stones = [];
  for (let i = 0; i < 8800; i++) {
    const x = rand() * 14 - 7,
      z = rand() * 9 - 6,
      y = ground(x, z);
    const trail = Math.min(1, Math.hypot(x + 0.82, z) * 0.85);
    const h = (0.075 + 0.315 * rand() ** 2) * trail;
    const color = [0x31806a, 0x194452, 0x43765f, 0x125159, 0x94a552][i % 5];
    grass.push([x, y + h * 0.35, z, h * 0.143, h, h * 0.066, rand() - 0.64, rand() * 6, color]);
    if (i % 18 === 0 && trail > 0.64) {
      const r = 0.019 + rand() ** 3 * 0.049;
      stems.push([x, y + h * 0.46, z, 0.006, h, 0.006, 0, 0, 0x507358]);
      for (let petal = 0; petal < 5; petal++) {
        const a = petal * 1.2566;
        flowers.push([
          x + Math.cos(a) * r * 0.58,
          y + h * 0.93,
          z + Math.sin(a) * r * 0.58,
          r * 0.61,
          r * 0.43,
          r * 0.61,
          0,
          a,
          [0xffc065, 0xff8063, 0xf0ccd9, 0xbb9dff][(i / 18) % 4],
        ]);
      }
      flowers.push([x, y + h * 0.93 + 0.39 * r, z, r * 0.52, r * 0.46, r * 0.52, 0, 0, 0xffb536]);
    }
    if (i % 77 === 0 && trail > 0.72) {
      const r = 0.058 + rand() ** 4 * 0.36;
      stones.push([x, y - 0.039, z, r * 1.6, r * 0.9, r, 0.18, rand() * 6, 0x384356]);
    }
  }
  instances(scene, new T.ConeGeometry(1, 1, 3), grass, true);
  instances(scene, new T.IcosahedronGeometry(1, 0), stones, true);
  instances(scene, new T.CylinderGeometry(1, 1, 1, 4), stems, true);
  instances(scene, new T.IcosahedronGeometry(1, 0), flowers, true);
  const motes = [];
  for (let i = 0; i < 102; i++) {
    const x = rand() * 16 - 8,
      y = rand() * 4 + 0.28,
      z = -rand() * 6 - 0.72;
    const dot = glow(scene, halo, 0xffb13d, 0.24 + rand() * 0.52);
    const bulb = new T.Mesh(
      new T.SphereGeometry(0.017 + rand() * 0.016, 8, 6),
      new T.MeshBasicMaterial({ color: 0xffef85, toneMapped: false }),
    );
    dot.add(bulb);
    motes.push({ dot, x, y, z, phase: rand() * 6.283 });
  }
  return (time, camera) => {
    sky.position.copy(camera.position);
    for (const [i, m] of motes.entries()) {
      const f =
        i < 8 ? 0.44 : T.MathUtils.smoothstep(time, 5.3 + (1.8 * i) / 102, 6.6 + (1.8 * i) / 102);
      const pulse = 0.63 + 0.37 * Math.sin(m.phase + time * 3.9);
      m.dot.visible = f > 0.002;
      m.dot.position.set(
        m.x + 0.62 * Math.sin(time * 0.86 + m.phase),
        m.y + 0.39 * Math.sin(time * 1.44 + m.phase) - 1.16 * (1 - f),
        m.z + 0.44 * Math.cos(m.phase + time),
      );
      m.dot.material.opacity = f * pulse;
      m.dot.children[0].scale.setScalar(f * pulse);
    }
  };
}
