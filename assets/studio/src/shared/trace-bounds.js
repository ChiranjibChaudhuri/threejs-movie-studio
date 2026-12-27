// The tracer refreshes skeletons internally, but caches ordinary mesh BVHs on
// BufferGeometry. A bend changes ray intersections even with a static transform.
// Call before each setScene. Retain measurements *after* compilation because
// the builder may have introduced or reordered an index on the first frame.
export function traceBounds() {
  const prior = new WeakMap();
  function visit(scene, save) {
    const seen = new Set();
    scene.traverse((obj) => {
      const g = obj.geometry;
      if (
        !obj.isMesh ||
        obj.isSkinnedMesh ||
        obj.morphTargetInfluences ||
        !g?.attributes.position ||
        seen.has(g)
      )
        return;
      seen.add(g);
      const p = g.attributes.position,
        i = g.index,
        version = p.isInterleavedBufferAttribute ? p.data.version : p.version;
      const last = prior.get(g);
      if (save) {
        prior.set(g, { p, version, count: p.count, i, indexVersion: i?.version });
        return;
      }
      if (!last) return;
      const topology = last.i !== i || last.indexVersion !== i?.version || last.count !== p.count;
      if (!topology && last.p === p && last.version === version) return;
      if (topology) g.boundsTree = null;
      else g.boundsTree?.refit();
      g.computeBoundingBox();
      g.computeBoundingSphere();
    });
  }
  return {
    refresh(scene) {
      visit(scene, false);
    },
    remember(scene) {
      visit(scene, true);
    },
  };
}
