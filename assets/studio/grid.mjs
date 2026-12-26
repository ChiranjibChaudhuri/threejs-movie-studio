// Perspective tiles share the full-frame pixel grid and a single compiled scene.
export function traceGrid(width, height, requested, bounces = 3) {
  const side = requested ?? (width >= 3840 && width % 2 === 0 && height % 2 === 0 ? 2 : 1);
  if (!Number.isInteger(side) || side < 1 || side > 8 || width % side || height % side)
    throw Error('Use a trace grid from 1 to 8 that divides both image dimensions');
  if (!Number.isInteger(bounces) || bounces < 1 || bounces > 16)
    throw Error('Expected 1 to 16 light bounces');
  return { side, bounces, w: width / side, h: height / side, count: side * side };
}
