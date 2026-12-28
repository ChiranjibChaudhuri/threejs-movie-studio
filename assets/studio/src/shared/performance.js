import { ease, pose } from './motion.js';
import { visemes } from './visemes.js';

// Positive gaze X is the actor's left (+X on a +Z-facing rig). All times are seconds.
const clamp = (x) => Math.max(0, Math.min(1, x));
const sides = ['Left', 'Right'];
const pair = (name, left, right = left) => ({ [name + 'Left']: left, [name + 'Right']: right });
export const expressions = {
  neutral: {},
  concern: {
    browInnerUp: 0.8,
    ...pair('browDown', 0.29, 0.39),
    ...pair('mouthFrown', 0.4, 0.28),
    ...pair('mouthPress', 0.2),
    ...pair('eyeSquint', 0.15),
  },
  surprise: {
    browInnerUp: 0.61,
    ...pair('browOuterUp', 0.72, 0.56),
    ...pair('eyeWide', 0.62),
    jawOpen: 0.22,
  },
  relief: {
    browInnerUp: 0.29,
    ...pair('cheekSquint', 0.32, 0.28),
    ...pair('eyeSquint', 0.25),
    ...pair('mouthSmile', 0.58, 0.43),
  },
  joy: {
    ...pair('mouthSmile', 0.83, 0.75),
    ...pair('cheekSquint', 0.46),
    ...pair('eyeSquint', 0.24),
    jawOpen: 0.12,
  },
  sadness: {
    browInnerUp: 0.92,
    ...pair('browDown', 0.19),
    ...pair('mouthFrown', 0.67, 0.6),
    mouthShrugLower: 0.33,
  },
  anger: {
    ...pair('browDown', 0.82, 0.74),
    ...pair('eyeSquint', 0.46),
    ...pair('mouthPress', 0.52),
    ...pair('noseSneer', 0.2),
  },
  fear: {
    browInnerUp: 0.84,
    ...pair('browDown', 0.27),
    ...pair('eyeWide', 0.72),
    ...pair('mouthStretch', 0.3),
    jawOpen: 0.17,
  },
  disgust: {
    ...pair('noseSneer', 0.56, 0.33),
    ...pair('mouthUpperUp', 0.38, 0.21),
    ...pair('eyeSquint', 0.38),
  },
  determination: {
    ...pair('browDown', 0.44, 0.46),
    ...pair('eyeSquint', 0.28),
    ...pair('mouthPress', 0.34),
    jawForward: 0.14,
  },
  skepticism: {
    browOuterUpLeft: 0.62,
    browDownRight: 0.38,
    ...pair('eyeSquint', 0.24, 0.12),
    ...pair('mouthPress', 0.24),
    mouthRight: 0.18,
  },
  awe: {
    browInnerUp: 0.48,
    ...pair('browOuterUp', 0.34),
    ...pair('eyeWide', 0.42),
    jawOpen: 0.18,
    ...pair('mouthSmile', 0.16),
  },
};
const named = {
  A: 'viseme_PP',
  B: 'viseme_SS',
  C: 'viseme_E',
  D: 'viseme_aa',
  E: 'viseme_O',
  F: 'viseme_U',
  G: 'viseme_FF',
  H: 'viseme_nn',
};
const approximate = {
  A: pair('mouthPress', 0.25),
  B: { jawOpen: 0.05, ...pair('mouthStretch', 0.2) },
  C: { jawOpen: 0.18, ...pair('mouthStretch', 0.34) },
  D: { jawOpen: 0.44 },
  E: { jawOpen: 0.24, mouthFunnel: 0.47 },
  F: { jawOpen: 0.08, mouthPucker: 0.76 },
  G: { mouthRollLower: 0.35, ...pair('mouthUpperUp', 0.16) },
  H: { jawOpen: 0.17 },
};

// A separate activity value lets silence release the jaw back to the acting track.
// Supply either complete visemes or components. A viseme which includes jaw motion must own it.
function speechTrack({ cues, start = 0, mode = 'named', fade = 0.045 }) {
  if (!Array.isArray(cues) || !Number.isFinite(fade) || fade <= 0)
    throw Error('Supply speech.cues and a positive finite fade');
  if (!['named', 'components'].includes(mode) || !Number.isFinite(start))
    throw Error('Expected named or components speech and a finite start');
  const keys = Object.keys(named);
  const map = Object.fromEntries(['X', ...keys].map((k) => [k, keys.map((j) => Number(j === k))]));
  const sample = visemes(cues, map, fade);
  const required =
    mode === 'named' ? [...new Set(cues.filter((c) => c.value !== 'X').map((c) => named[c.value]))] : [];
  const blend = (time, weights) => {
    const values = sample(time - start),
      strength = clamp(values.reduce((a, b) => a + b, 0));
    for (const key in weights) {
      if (/^(jaw|mouth|viseme_)/.test(key)) {
        const residual = /^mouth(Smile|Frown|Dimple)/.test(key) ? 0.35 : 0;
        weights[key] *= 1 - strength * (1 - residual) - values[0] * residual;
      }
    }
    values.forEach((v, i) => {
      if (!v) return;
      const k = keys[i],
        targets = mode === 'named' ? { [named[k]]: 1 } : approximate[k];
      for (const [key, value] of Object.entries(targets))
        weights[key] = clamp((weights[key] ?? 0) + value * v);
    });
  };
  return { blend, required };
}

function checkTimes(rows, length) {
  if (
    !Array.isArray(rows) ||
    !rows.length ||
    rows.some(
      (r, i) =>
        !Array.isArray(r) ||
        r.length !== length ||
        !r.every(Number.isFinite) ||
        (i && rows[i - 1][0] >= r[0]),
    )
  )
    throw Error('Expected finite keys with strictly increasing times');
}

// Keys are complete poses. Use two equal poses to hold. The optional override is per side.
export function faceTrack({
  beats = [{ at: 0 }],
  gaze = [[0, 0, 0]],
  blinks = [],
  speech,
  mouthLag = 0.06,
  muscleMix = 0,
} = {}) {
  if (!Number.isFinite(muscleMix) || muscleMix < 0 || muscleMix > 1)
    throw Error('muscleMix must be between 0 and 1');
  if (!Array.isArray(beats) || !beats.length) throw Error('Supply performance.beats');
  const rows = beats.map(({ at, mood = 'neutral', amount = 1, set = {} }, i) => {
    if (
      !Object.hasOwn(expressions, mood) ||
      !Number.isFinite(amount) ||
      amount < 0 ||
      amount > 1 ||
      !Number.isFinite(at) ||
      (i && beats[i - 1].at >= at) ||
      !set ||
      typeof set !== 'object' ||
      Array.isArray(set) ||
      Object.values(set).some((v) => !Number.isFinite(v) || v < 0 || v > 1)
    )
      throw Error('Invalid performance.beats[' + i + '] at ' + at + ' (' + mood + ')');
    const weights = Object.fromEntries(
      Object.entries(expressions[mood]).map(([k, v]) => [k, v * amount]),
    );
    return { at, weights: { ...weights, ...set } };
  });
  const names = [...new Set(rows.flatMap((r) => Object.keys(r.weights)))];
  const keys = rows.map(({ at, weights }) => [at, ...names.map((k) => weights[k] ?? 0)]);
  checkTimes(keys, names.length + 1);
  try {
    checkTimes(gaze, 3);
  } catch (err) {
    throw Error('performance.gaze — ' + err.message);
  }
  if (gaze.some(([, x, y]) => Math.max(Math.abs(x), Math.abs(y)) > 1))
    throw Error('Gaze must be within −1 to 1');
  if (!Number.isFinite(mouthLag) || !Array.isArray(blinks) || !blinks.every(Number.isFinite))
    throw Error('Invalid face timing');
  const speak = speech && speechTrack(speech);
  const sample = (time) => {
    if (!Number.isFinite(time)) throw Error('Invalid performance time');
    const upper = pose(keys, time),
      lower = pose(keys, time - mouthLag);
    const weights = Object.fromEntries(
      names.map((k, i) => [k, clamp((/^(jaw|mouth)/.test(k) ? lower : upper)[i])]),
    );
    const [x, y] = pose(gaze, time).map((v) => Math.max(-1, Math.min(1, v)));
    for (const side of sides) {
      // Couple the cheek raiser to the lip corner, and the lower lid to the cheek.
      if (muscleMix) {
        const smile = weights['mouthSmile' + side] ?? 0;
        const cheek = weights['cheekSquint' + side] ?? 0;
        weights['cheekSquint' + side] = clamp(cheek + muscleMix * 0.26 * smile * (1 - cheek));
        const tight = weights['eyeSquint' + side] ?? 0;
        weights['eyeSquint' + side] = clamp(tight + muscleMix * 0.22 * cheek * (1 - tight));
      }
      let blink = weights['eyeBlink' + side] ?? 0;
      for (const peak of blinks) {
        const t = time - peak - (side === 'Left' ? 0 : 0.007);
        blink = Math.max(blink, ease(t, -0.078, -0.009) * (1 - ease(t, 0.025, 0.146)));
      }
      weights['eyeBlink' + side] = blink;
      for (const k of ['eyeWide', 'eyeSquint'])
        weights[k + side] = (weights[k + side] ?? 0) * (1 - blink);
      const out = side === 'Left' ? x : -x;
      for (const [dir, v] of Object.entries({ Out: out, In: -out, Up: y, Down: -y }))
        weights['eyeLook' + dir + side] = clamp(v) * (1 - blink);
    }
    speak?.blend(time, weights);
    return { weights, gaze: [x, y], speechKeys: sample.speechKeys };
  };
  sample.speechKeys = speak?.required ?? [];
  return sample;
}

// Match ARKit spellings plus common Blender side suffixes, never by substring.
const normalize = (name) =>
  name
    .toLowerCase()
    .replace(/[._ -]l$/, 'left')
    .replace(/[._ -]r$/, 'right')
    .replace(/[^a-z0-9]/g, '');

function emptyShapes(m) {
  const g = m.geometry,
    rest = g.attributes.position;
  const morphs = Object.keys(m.morphTargetDictionary ?? {}),
    empty = [];
  for (const name of morphs) {
    const a = g.morphAttributes.position?.[m.morphTargetDictionary[name]];
    let moves = false;
    for (let i = 0; a && i < a.count && !moves; i++) {
      const x = a.getX(i) - (g.morphTargetsRelative ? 0 : rest.getX(i));
      const y = a.getY(i) - (g.morphTargetsRelative ? 0 : rest.getY(i));
      const z = a.getZ(i) - (g.morphTargetsRelative ? 0 : rest.getZ(i));
      moves = x * x + y * y + z * z > 1e-16;
    }
    if (!moves) empty.push(name);
  }
  return empty;
}

// Optional one-time inspection. A named position target may be empty on export.
export function inspectFace(root) {
  const meshes = [];
  root.traverse((m) => {
    if (!m.isMesh) return;
    const morphs = Object.keys(m.morphTargetDictionary ?? {}),
      empty = emptyShapes(m);
    const materials = [m.material]
      .flat()
      .filter(Boolean)
      .map((mat) => ({
        name: mat.name,
        maps: Object.keys(mat).filter((k) => mat[k]?.isTexture),
      }));
    meshes.push({ mesh: m.name, morphs, empty, materials, skinned: !!m.isSkinnedMesh });
  });
  return meshes;
}

const controls = [
  'browInnerUp',
  'cheekPuff',
  'jawOpen',
  'jawForward',
  'jawLeft',
  'jawRight',
  'mouthClose',
  'mouthFunnel',
  'mouthPucker',
  'mouthLeft',
  'mouthRight',
  'mouthRollLower',
  'mouthRollUpper',
  'mouthShrugLower',
  'mouthShrugUpper',
  'tongueOut',
  ...Object.values(named),
  ...[
    'browDown',
    'browOuterUp',
    'cheekSquint',
    'eyeBlink',
    'eyeLookDown',
    'eyeLookIn',
    'eyeLookOut',
    'eyeLookUp',
    'eyeSquint',
    'eyeWide',
    'mouthDimple',
    'mouthFrown',
    'mouthLowerDown',
    'mouthPress',
    'mouthSmile',
    'mouthStretch',
    'mouthUpperUp',
    'noseSneer',
  ].flatMap((k) => sides.map((s) => k + s)),
];

// Bind once in the neutral pose. Each draw overwrites only the channels owned by this pass.
export function bindFace(
  root,
  { aliases = {}, required = [], include = () => true, channels = controls } = {},
) {
  const index = new Map(),
    bindings = [],
    found = new Set(),
    available = new Set(),
    usable = new Set();
  for (const k of new Set([...channels, ...Object.keys(aliases)])) {
    for (const spelling of [k, ...[aliases[k] ?? []].flat()]) {
      const id = normalize(spelling);
      if (!id || (index.has(id) && index.get(id) !== k))
        throw Error('Conflicting face alias ' + spelling);
      index.set(id, k);
    }
  }
  root.traverse((node) => {
    if (!node.morphTargetDictionary || !include(node)) return;
    const empty = new Set(node.geometry?.attributes?.position ? emptyShapes(node) : []);
    const target = node.morphTargetInfluences,
      seen = new Set();
    for (const [name, i] of Object.entries(node.morphTargetDictionary)) {
      available.add(name);
      const key = index.get(normalize(name));
      if (!key) continue;
      if (!Number.isInteger(i) || !Number.isFinite(target?.[i]) || seen.has(i))
        throw Error('Invalid morph slot for ' + name);
      seen.add(i);
      bindings.push({ target, i, key });
      found.add(key);
      if (!empty.has(name)) usable.add(key);
    }
  });
  const missing = required.filter((k) => !usable.has(k));
  if (!found.size || missing.length)
    throw Error(
      'Missing face controls: ' +
        (missing.join(', ') || 'no matching morphs') +
        '. Available: ' +
        ([...available].join(', ') || 'none'),
    );
  function validateSpeech(keys = []) {
    const gaps = keys.filter((k) => !usable.has(k));
    if (gaps.length)
      throw Error(
        'Missing or empty speech shapes: ' +
          gaps.join(', ') +
          '. Map aliases or use speech.mode "components" on a compatible rig.',
      );
  }
  return {
    matched: [...found],
    available: [...available],
    validateSpeech,
    apply({ weights, speechKeys }) {
      validateSpeech(speechKeys);
      for (const { target, i, key } of bindings) {
        const v = weights[key] ?? 0;
        if (!Number.isFinite(v)) throw Error('Non-finite face weight ' + key);
        target[i] = clamp(v);
      }
    },
  };
}
