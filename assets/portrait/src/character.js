import * as T from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { setup } from './stages/portrait.js';
import { webglIdentity, verifyGpu } from './shared/gpu.js';
import { release } from './shared/motion.js';
import { expressions } from './shared/performance.js';
import { portraitTrack } from './shared/sculpt.js';
import { validateShape } from './shared/fit.js';
import original from './shared/character.json' with { type: 'json' };

const $ = (s) => document.querySelector(s);
const { film, policy } = await (await fetch('/config.json')).json();
const renderer = new T.WebGLRenderer({
  canvas: $('canvas'),
  antialias: true,
  powerPreference: policy.powerPreference,
});
window.studioGpu = verifyGpu(webglIdentity(renderer.getContext()), policy);
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
let stage, library, name;
const field = $('fieldset'),
  pose = $('#pose'),
  blink = $('#blink'),
  amount = $('#amount'),
  yaw = $('#yaw');
function draw() {
  const { actor, camera, scene } = stage;
  const [type, key] = pose.value.split('/');
  const closure = +blink.value / 100;
  const beat = {
    at: 0,
    [type]: key,
    amount: +amount.value / 100,
    set: { eyeBlinkLeft: closure, eyeBlinkRight: closure },
  };
  actor.act(portraitTrack({ beats: [beat] }, library)(0), [0, 0, 0, 0]);
  const angle = T.MathUtils.degToRad(+yaw.value);
  camera.position.set(Math.sin(angle) * 1.065, 1.829, 0.08 + Math.cos(angle) * 1.065);
  camera.lookAt(0, 1.829, 0.08);
  renderer.render(scene, camera);
  for (const el of [yaw, blink, amount])
    $('#' + el.id + 'Value').textContent = el.value + (el === yaw ? '°' : '%');
  $('#status').textContent =
    name +
    '   /   ' +
    window.studioGpu.vendor.toUpperCase() +
    '   /   ' +
    Object.keys(library).length +
    ' reference poses';
}
async function busy(work) {
  field.disabled = true;
  $('#error').textContent = '';
  try {
    await work();
  } catch (e) {
    $('#error').textContent = e.message;
    if (!stage) window.failure = e.message;
  } finally {
    field.disabled = !stage;
  }
}
async function load(data, label) {
  validateShape(data.shape);
  for (const key of Object.keys(data.poses)) {
    if (!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(key)) throw Error('Invalid pose name');
    portraitTrack({ beats: [{ at: 0, pose: key }] }, data.poses);
  }
  const next = await setup({
    renderer,
    width: 800,
    height: 800,
    seed: film.seed,
    shape: data.shape,
    lighting: { key: 1.02, fill: 1.1, environment: 0.5 },
  });
  if (stage) {
    stage.disposeLight?.();
    release(stage.scene);
  }
  stage = next;
  library = data.poses;
  name = label;
  pose.replaceChildren(new Option('Neutral', 'mood/neutral'));
  for (const k of Object.keys(library)) pose.add(new Option('Sheet  /  ' + k, 'pose/' + k));
  for (const k of Object.keys(expressions))
    if (k !== 'neutral') pose.add(new Option('Studio  /  ' + k, 'mood/' + k));
  blink.value = 0;
  amount.value = 100;
  yaw.value = 0;
  draw();
}
for (const el of [yaw, blink, amount, pose]) el.oninput = draw;
for (const button of document.querySelectorAll('[data-angle]'))
  button.onclick = () => {
    yaw.value = button.dataset.angle;
    draw();
  };
$('#load').onchange = () =>
  busy(async () => {
    const file = $('#load').files[0];
    if (!file) return;
    await load(JSON.parse(await file.text()), 'Candidate');
  });
$('#reset').onclick = () =>
  busy(async () => {
    $('#load').value = '';
    await load(original, 'Film cast');
  });
$('#export').onclick = () =>
  busy(async () => {
    const { actor } = stage;
    $('#status').textContent = 'Packaging neutral rig…';
    const restore = [];
    try {
      actor.act(portraitTrack()(0), [0, 0, 0, 0]);
      actor.root.updateMatrixWorld(true);
      // The original jacket leaves detached hands and shoes below the crop.
      // Export head and neck with their original skin and named morph channels.
      actor.root.traverse((m) => {
        if (!m.isMesh || !m.visible) return;
        if (m.material.isMeshLambertMaterial) {
          const original = m.material;
          m.material = new T.MeshStandardMaterial({
            color: original.color,
            map: original.map,
            side: original.side,
            roughness: 0.91,
          });
          restore.push(() => {
            m.material.dispose();
            m.material = original;
          });
        }
        if (m.material.name.includes('.shoes')) {
          m.visible = false;
          restore.push(() => {
            m.visible = true;
          });
        }
        if (!m.material.name.includes('.Body.')) return;
        const g = m.geometry,
          old = g.index,
          ids = [];
        restore.push(() => g.setIndex(old));
        for (let j = 0; j < old.count; j += 3) {
          const tri = [old.getX(j), old.getX(j + 1), old.getX(j + 2)];
          if (tri.every((i) => g.attributes.position.getY(i) > 1.6)) ids.push(...tri);
        }
        g.setIndex(ids);
      });
      // Export the siblings at the GLB scene root. The two wrapper groups in
      // this specific source are identity transforms and carry no skin data.
      const armature = actor.root.getObjectByName('rowanArmature');
      const bytes = await new GLTFExporter().parseAsync(
        armature.children.filter((n) => n.visible),
        { binary: true, onlyVisible: true },
      );
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([bytes], { type: 'model/gltf-binary' }));
      a.download = 'portrait.glb';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } finally {
      restore.forEach((fn) => fn());
      draw();
    }
  });
await busy(() => load(original, 'Film cast'));
