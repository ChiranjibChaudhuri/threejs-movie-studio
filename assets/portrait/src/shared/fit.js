export function panels({ image, front, poses = {} }) {
  if (!poses || typeof poses !== 'object' || Array.isArray(poses))
    throw Error('Expected named pose panels');
  const inputs = [];
  for (const [key, value] of [['front', front], ...Object.entries(poses)]) {
    const { file = image, rect } = Array.isArray(value) ? { rect: value } : (value ?? {});
    if (
      !/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(key) ||
      inputs.some((p) => p.key === key) ||
      typeof file !== 'string' ||
      !/\.(png|webp|jpe?g)$/i.test(file) ||
      !Array.isArray(rect) ||
      rect.length !== 4 ||
      !rect.every(Number.isFinite) ||
      rect[0] < 0 ||
      rect[1] < 0 ||
      rect[2] <= 0 ||
      rect[3] <= 0 ||
      rect[0] + rect[2] > 1 ||
      rect[1] + rect[3] > 1
    )
      throw Error('Invalid reference panel ' + key);
    inputs.push({ key, file, rect });
  }
  return inputs;
}

// Measurements in rig millimetres, relative to the eye baseline. Absolute scale and
// the hidden side of a face cannot be recovered reliably from the front panel.
const stock = {
  jaw: 112.685,
  cheek: 138.891,
  chin: 120.178,
  mouth: 57.84,
  lip: 24.786,
  base: 74.898,
  nose: 38.813,
  noseLength: 52.218,
  depth: 19.135,
};
const limits = {
  jaw: 12,
  cheek: 10,
  chin: 8,
  mouth: 8,
  lip: 4,
  base: 4,
  nose: 6,
  noseLength: 4,
  depth: 4,
};
const clamp = (x, m) => Math.max(-m, Math.min(m, x));
const round = (x) => Number(x.toFixed(3));

export function proportions(p) {
  const distance = (a, b) => Math.hypot(p[a][0] - p[b][0], p[a][1] - p[b][1]);
  const span = distance(468, 473),
    scale = 63.2 / span;
  const [x, y] = p[468];
  const dx = (p[473][0] - x) / span,
    dy = (p[473][1] - y) / span;
  const below = (i) => scale * ((p[i][1] - y) * dx - (p[i][0] - x) * dy);
  const width = (a, b) => distance(a, b) * scale;
  if (
    !(
      span > 16 &&
      dx > 0.94 &&
      Math.abs((p[1][0] - x) / span - 0.5) < 0.16 &&
      Math.abs(p[234][2] - p[454][2]) < span * 0.42 &&
      width(13, 14) < 6 &&
      width(159, 145) > 3 &&
      width(386, 374) > 3
    )
  )
    throw Error(
      'Use a larger, straight-on neutral front view with open eyes and a relaxed closed mouth',
    );
  const measures = {
    jaw: width(172, 397),
    cheek: width(234, 454),
    chin: below(152),
    mouth: width(61, 291),
    lip: width(0, 17),
    base: below(13),
    nose: width(98, 327),
    noseLength: below(2),
    depth: (p[168][2] - p[4][2]) * scale,
  };
  if (!Object.values(measures).every(Number.isFinite)) throw Error('Incomplete facial landmarks');
  return Object.fromEntries(Object.entries(measures).map(([k, v]) => [k, round(v)]));
}

export function fitCharacter({ front, ...concepts }) {
  const target = proportions(front.points),
    shape = {},
    limited = [];
  for (const [k, v] of Object.entries(target)) {
    const delta = (v - stock[k]) * (k === 'depth' ? 0.45 : 0.83);
    if (Math.abs(delta) > limits[k]) limited.push(k);
    shape[k] = round(clamp(delta, limits[k]));
  }
  const poses = {};
  for (const [key, { channels, points: p }] of Object.entries(concepts)) {
    const pose = {};
    for (const [k, score] of Object.entries(channels)) {
      if (!/^(brow|mouth|nose|eyeSquint|eyeWide|cheek|jaw)/.test(k)) continue;
      // Remove resting tension. Eyes and blinks remain under timeline control.
      const diff = score - front.channels[k];
      if (diff > 0.038) pose[k] = round(clamp(diff, 1));
    }
    // A narrow dark gap is often missed by the jaw classifier.
    const gap = Math.hypot(p[13][0] - p[14][0], p[13][1] - p[14][1]);
    const span = Math.hypot(p[468][0] - p[473][0], p[468][1] - p[473][1]);
    if (!(span > 16)) throw Error('Face too small in ' + key);
    const open = Math.min(0.7, Math.max(0, (gap / span - 0.018) * 1.8));
    if (open > 0.02) pose.jawOpen = round(Math.max(pose.jawOpen ?? 0, open));
    poses[key] = pose;
  }
  return { character: { shape, poses }, measurements: { stock, target, limited } };
}

export function validateShape(shape) {
  for (const [name, max] of Object.entries(limits))
    if (!Number.isFinite(shape?.[name]) || Math.abs(shape[name]) > max)
      throw Error('Invalid ' + name + ' in character.json (limit ' + max + ' mm)');
  return shape;
}
