// Keep the supplied asset credits attached to the video when it travels alone.
// Project authors should add credits for their own assets in the final edit.
export function assetCredits(cuts) {
  const notes = [];
  const used = (fn) => cuts.some(({ shot }) => fn(shot.stage, shot.human ?? {}));
  if (
    used((stage, h) => {
      if (!h.faces) return false;
      const files =
        stage === 'portrait'
          ? h.faces.slice(0, 1)
          : stage === 'duel' && h.costume === 'martial'
            ? h.faces
            : [];
      return files.some((x) => /^media\/(rin|vale)\.json$/i.test(x));
    })
  )
    notes.push(
      'Facial contours adapted from HSRD-100 by Digital Reality Lab (2025), https://huggingface.co/datasets/digitalrealitylab/HSRD-100, CC BY 4.0 https://creativecommons.org/licenses/by/4.0/.',
    );
  if (
    used(
      (stage, h) =>
        stage === 'duel' &&
        h.motion !== 'authored' &&
        [h.capture, ...(h.pair?.takes ?? [])].some((x) =>
          /^media\/(boxing|parry-20|parry-21)\.bvh$/i.test(x),
        ),
    )
  )
    notes.push(
      'The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217. BVH conversion by Bruce Hahne.',
    );
  return notes.join(' ');
}
