import * as T from 'three';
import { pip } from '../shared/pip.js';
import { valley, glowMap, glow } from '../shared/valley.js';
import { ease, mix, release } from '../shared/motion.js';
import { cinema } from '../shared/cinema.js';

export function build({ renderer, width, height, seed }) {
  const scene = new T.Scene();
  scene.fog = new T.FogExp2(0xb18097, 0.021);
  const camera = new T.PerspectiveCamera(38, width / height, 0.04, 145);
  const halo = glowMap(),
    landscape = valley(scene, seed, halo);
  const hero = pip(scene);
  const shadow = new T.Mesh(
    new T.PlaneGeometry(2.45, 1.37),
    new T.MeshBasicMaterial({
      map: halo,
      color: 0x020326,
      transparent: true,
      opacity: 0.99,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(-0.82, 0.006, 0.04);
  scene.add(shadow);
  scene.add(new T.HemisphereLight(0x89a9ff, 0xca947b, 1.08));
  const key = new T.DirectionalLight(0xffdfb2, 1.82);
  key.position.set(5, 5, 3);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -4, right: 4, bottom: -4, top: 4, near: 0.1, far: 18 });
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.normalBias = 0.012;
  key.shadow.bias = -0.00034;
  scene.add(key);
  const rim = new T.DirectionalLight(0xffab62, 4.7);
  rim.position.set(-2, 3, -5);
  scene.add(rim);
  const cold = new T.DirectionalLight(0x76adff, 1.55);
  cold.position.set(-5, 1, 0.2);
  scene.add(cold);
  const friend = new T.Group();
  scene.add(friend);
  const light = new T.PointLight(0xffac29, 1, 2.9, 1.65);
  friend.add(light);
  const center = new T.Mesh(
    new T.SphereGeometry(0.073, 24, 14),
    new T.MeshBasicMaterial({ color: 0xfffaac, toneMapped: false }),
  );
  friend.add(center);
  const radiance = glow(friend, halo, 0xffad26, 1.13);
  const wings = [1, -1].map((side) => {
    const joint = new T.Group();
    friend.add(joint);
    const wing = new T.Mesh(
      new T.SphereGeometry(1, 16, 10),
      new T.MeshBasicMaterial({ color: 0xffedab, transparent: true, opacity: 0.92, toneMapped: false }),
    );
    wing.scale.set(0.054, 0.119, 0.017);
    wing.position.y = 0.14;
    joint.add(wing);
    joint.position.y = 0.037;
    return { side, joint };
  });
  const entry = new T.CatmullRomCurve3(
    [
      [2.82, 1.93, -1.4],
      [1.25, 1.45, -0.72],
      [0.75, 2.11, 0.33],
      [0.18, 1.73, 0.53],
    ].map((p) => new T.Vector3(...p)),
  );
  const spark = glow(hero.bulb, halo, 0xff9543, 0.72);
  const look = new T.Vector3(),
    contact = new T.Vector3();
  function draw({ shot, time, u }) {
    const hand = hero.act(time);
    const hover = 0.037 * Math.sin(time * 5.7);
    contact.copy(hand).add(new T.Vector3(0.04, 0.244 + hover, 0.012));
    friend.position.copy(entry.getPointAt(ease(time, 0.12, 2.68))).lerp(contact, ease(time, 2.08, 3.14));
    const fly = ease(time, 6.04, 9.87);
    friend.position.x += fly * (1.56 + 0.34 * Math.sin(time * 3));
    friend.position.y += fly * (1.52 + 0.11 * Math.cos(time * 4));
    friend.position.z -= fly * 0.84;
    const pulse = 0.81 + 0.19 * Math.sin(8 * time);
    light.intensity = 1.15 * pulse;
    radiance.material.opacity = pulse;
    spark.material.opacity = 0.08 + 0.83 * ease(time, 5.5, 6.8) * pulse;
    for (const { side, joint } of wings) joint.rotation.z = side * (0.83 + 0.46 * Math.sin(time * 48));
    const p = ease(u);
    if (shot.camera === 'arrival') {
      camera.position.set(mix(2.25, 1.44, p), mix(1.38, 1.69, p), mix(6.4, 4.96, p));
      look.set(0.04, 1.318, 0.08);
      camera.fov = 36;
    } else if (shot.camera === 'whisper') {
      camera.position.set(mix(1.12, 1.27, p), 1.63 + u * 0.086, 3.23 - 0.17 * p);
      look.set(-0.376, 1.59 + 0.073 * p, 0.23);
      camera.fov = 29.8;
    } else if (shot.camera === 'reveal') {
      camera.position.set(1.6 - 2.58 * p, 1.33 + 0.32 * p, 4.42 + 3.57 * p);
      look.set(-0.07 + 0.2 * p, 1.48 + 0.28 * p, 0.1);
      camera.fov = 38;
    } else throw Error('Unknown camera ' + shot.camera);
    camera.lookAt(look);
    camera.updateProjectionMatrix();
    landscape(time, camera);
  }
  const film = cinema(renderer, scene, camera, draw);
  return {
    scene,
    camera,
    draw: film.draw,
    dispose() {
      film.dispose();
      release(scene);
    },
  };
}
