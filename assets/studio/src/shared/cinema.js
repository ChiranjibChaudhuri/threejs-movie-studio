import * as T from 'three';
import { exposureSamples, lensSettings } from './direction.js';
import { diffusionPass } from './diffusion.js';
import { gradeSettings, postProcessor, parseCubeLut, lutTexture } from './post.js';

// An off-axis thin lens. A point on the focus plane stays at the same pixel.
export function shiftLens(camera, { dx, dy, focus }) {
  camera.translateX(dx);
  camera.translateY(dy);
  const m = camera.projectionMatrix.elements;
  m[8] -= (dx * m[0]) / focus;
  m[9] -= (dy * m[5]) / focus;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

function shotFade(shot, frame) {
  let alpha = 1;
  if (shot.fadeIn > 0 && frame < shot.fadeIn) alpha = Math.min(alpha, (frame + 0.5) / shot.fadeIn);
  if (shot.fadeOut > 0 && frame >= shot.frames - shot.fadeOut)
    alpha = Math.min(alpha, (shot.frames - frame - 0.5) / shot.fadeOut);
  return Math.max(0, Math.min(1, alpha));
}

// Keep samples linear and transform to the display once after averaging.
// The stage must set the absolute camera pose and actor state on every evaluation.
export function cinema(renderer, scene, camera, direct, present) {
  let frame,
    sum,
    screen,
    quad,
    ortho,
    diffusion,
    post,
    depthTex,
    linearReady = false;
  const lutCache = new Map();
  async function loadLut(url) {
    if (!url) return null;
    if (!lutCache.has(url)) {
      const res = await fetch(url);
      if (!res.ok) throw Error('Failed to load LUT ' + url);
      lutCache.set(url, lutTexture(parseCubeLut(await res.text())));
    }
    return lutCache.get(url);
  }
  const uniforms = { picture: { value: null }, weight: { value: 1 } };
  function init() {
    if (
      !renderer.extensions.has('EXT_color_buffer_float') &&
      !renderer.extensions.has('EXT_color_buffer_half_float')
    )
      throw Error('Lens integration needs floating point color buffers. Use --draft.');
    const { x, y } = renderer.getDrawingBufferSize(new T.Vector2());
    frame = new T.WebGLRenderTarget(x, y, {
      type: T.HalfFloatType,
      samples: Math.min(2, renderer.capabilities.maxSamples),
    });
    sum = new T.WebGLRenderTarget(x, y, { type: T.HalfFloatType, depthBuffer: false });
    ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2);
    screen = new T.Scene();
    const shader = (display) =>
      new T.ShaderMaterial({
        depthWrite: false,
        depthTest: false,
        toneMapped: display,
        uniforms,
        transparent: !display,
        blending: display ? T.NoBlending : T.AdditiveBlending,
        vertexShader:
          'varying vec2 texCoord; void main(){texCoord=uv;gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader:
          'varying vec2 texCoord; uniform sampler2D picture; uniform float weight; void main(){ gl_FragColor=vec4(texture2D(picture,texCoord).rgb*weight,1.);\n' +
          (display ? '#include <tonemapping_fragment>\n#include <colorspace_fragment>\n' : '') +
          '}',
      });
    quad = new T.Mesh(new T.PlaneGeometry(2, 2), shader(false));
    quad.userData.passes = [quad.material, shader(true)];
    quad.frustumCulled = false;
    screen.add(quad);
  }
  function ensureDepth() {
    if (depthTex) return depthTex;
    depthTex = new T.DepthTexture(frame.width, frame.height);
    depthTex.type = T.UnsignedIntType;
    frame.dispose();
    // DepthTexture sampling requires a non-MSAA render target in WebGL2.
    frame = new T.WebGLRenderTarget(frame.width, frame.height, {
      type: T.HalfFloatType,
      depthTexture: depthTex,
      samples: 0,
    });
    return depthTex;
  }
  return {
    async linear() {
      if (!linearReady)
        throw Error('Linear capture requires a completed multi-sample cinema exposure.');
      const { EXRExporter } = await import('three/addons/exporters/EXRExporter.js');
      return new EXRExporter().parse(renderer, sum);
    },
    async draw(timing) {
      linearReady = false;
      const lens = lensSettings(timing.shot.lens);
      const grade = gradeSettings(timing.shot.grade);
      const fadeAlpha = shotFade(timing.shot, timing.frame ?? 0);
      const needsPost = grade.active || fadeAlpha < 1;
      if (lens.samples === 1 && !lens.skinRadius && !needsPost && !present) {
        direct(timing);
        renderer.render(scene, camera);
        return;
      }
      if (!frame) init();
      if (grade.needsDepth) ensureDepth();
      const activeLut = grade.lut ? await loadLut(grade.lut.url) : null;
      frame.texture.userData.skinDepth = !!lens.skinRadius;
      if (lens.skinRadius && !diffusion)
        diffusion = diffusionPass(frame.width, frame.height, quad.userData.passes[0].vertexShader);
      if (needsPost && !post)
        post = postProcessor(frame.width, frame.height, quad.userData.passes[0].vertexShader);
      const previous = renderer.getRenderTarget(),
        auto = renderer.autoClear;
      const color = renderer.getClearColor(new T.Color()),
        alpha = renderer.getClearAlpha();
      const buffer = camera.projectionMatrix.clone();
      try {
        renderer.setRenderTarget(sum);
        renderer.setClearColor(0, 0);
        renderer.clear();
        renderer.setClearColor(color, alpha);
        quad.material = quad.userData.passes[0];
        let flash = 0;
        for (const step of exposureSamples(timing, lens)) {
          camera.projectionMatrix.copy(buffer);
          const state = direct(step);
          const focus = state?.focus;
          flash += (state?.flash ?? 0) / lens.samples;
          if (Number.isFinite(focus) && focus > 0) step.focus = focus;
          const base = camera.position.clone();
          buffer.copy(camera.projectionMatrix);
          shiftLens(camera, step);
          renderer.setRenderTarget(frame);
          renderer.autoClear = true;
          renderer.render(scene, camera);
          camera.position.copy(base);
          uniforms.picture.value = lens.skinRadius
            ? diffusion.apply(renderer, screen, quad, ortho, frame.texture, lens.skinRadius, camera)
            : frame.texture;
          quad.material = quad.userData.passes[0];
          uniforms.weight.value = 1 / lens.samples;
          renderer.autoClear = false;
          renderer.setRenderTarget(sum);
          renderer.render(screen, ortho);
        }
        linearReady = true;
        if (present && !needsPost) {
          renderer.autoClear = true;
          renderer.setRenderTarget(previous);
          present(sum.texture, timing, flash, previous);
        } else if (needsPost) {
          post.apply(
            renderer,
            screen,
            quad,
            ortho,
            sum.texture,
            depthTex,
            camera,
            grade,
            fadeAlpha,
            (timing.shot.offset ?? 0) + (timing.frame ?? 0),
            activeLut,
          );
          if (previous) {
            renderer.setRenderTarget(previous);
            renderer.render(screen, ortho);
          }
        } else {
          renderer.setRenderTarget(previous);
          renderer.autoClear = true;
          uniforms.picture.value = sum.texture;
          uniforms.weight.value = 1;
          quad.material = quad.userData.passes[1];
          renderer.render(screen, ortho);
        }
      } finally {
        camera.projectionMatrix.copy(buffer);
        camera.projectionMatrixInverse.copy(buffer).invert();
        renderer.setRenderTarget(previous);
        renderer.setClearColor(color, alpha);
        renderer.autoClear = auto;
      }
    },
    dispose() {
      if (!frame) return;
      frame.dispose();
      depthTex?.dispose();
      diffusion?.dispose();
      post?.dispose();
      for (const t of lutCache.values()) t.dispose();
      lutCache.clear();
      sum.dispose();
      quad.geometry.dispose();
      quad.userData.passes.forEach((m) => m.dispose());
    },
  };
}
