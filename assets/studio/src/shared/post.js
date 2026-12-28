import * as T from 'three';

const finite = Number.isFinite;
function bounded(v, lo, hi, name) {
  if (!finite(v) || v < lo || v > hi) throw Error(name + ' must be between ' + lo + ' and ' + hi);
}
function vec3(v, def, lo, hi, name) {
  if (v === undefined) return def.slice();
  if (typeof v === 'number') {
    bounded(v, lo, hi, name);
    return [v, v, v];
  }
  if (!Array.isArray(v) || v.length !== 3 || !v.every((n) => finite(n) && n >= lo && n <= hi))
    throw Error(name + ' must be a number or [r,g,b] in [' + lo + ', ' + hi + ']');
  return v.slice();
}

// Parse an Adobe/Resolve .cube 3D LUT file into a compact RGB Uint8Array.
export function parseCubeLut(text) {
  if (typeof text !== 'string' || !text.trim()) throw Error('Empty .cube LUT');
  let size = 0;
  let min = [0, 0, 0];
  let max = [1, 1, 1];
  const values = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const upper = line.toUpperCase();
    if (upper.startsWith('TITLE') || upper.startsWith('LUT_1D_SIZE')) continue;
    if (upper.startsWith('LUT_3D_SIZE')) {
      size = Number(line.split(/\s+/)[1]);
      if (!Number.isInteger(size) || size < 2 || size > 65)
        throw Error('Invalid LUT_3D_SIZE: ' + size);
      continue;
    }
    if (upper.startsWith('DOMAIN_MIN')) {
      min = line.split(/\s+/).slice(1, 4).map(Number);
      continue;
    }
    if (upper.startsWith('DOMAIN_MAX')) {
      max = line.split(/\s+/).slice(1, 4).map(Number);
      continue;
    }
    const parts = line.split(/\s+/).map(Number);
    if (parts.length === 3 && parts.every(finite)) values.push(parts);
  }
  if (!size) throw Error('Missing LUT_3D_SIZE in .cube file');
  const expected = size * size * size;
  if (values.length !== expected)
    throw Error('Expected ' + expected + ' LUT entries, got ' + values.length);
  const data = new Uint8Array(expected * 4);
  for (let i = 0; i < expected; i++) {
    const [r, g, b] = values[i];
    data[i * 4] = Math.round(Math.max(0, Math.min(1, r)) * 255);
    data[i * 4 + 1] = Math.round(Math.max(0, Math.min(1, g)) * 255);
    data[i * 4 + 2] = Math.round(Math.max(0, Math.min(1, b)) * 255);
    data[i * 4 + 3] = 255;
  }
  return { size, data, min, max };
}

// Pack a 3D LUT into a 2D (size*size) × size RGBA DataTexture for universal WebGL2 compatibility.
export function lutTexture(parsed) {
  const { size, data } = parsed;
  const width = size * size;
  const height = size;
  const packed = new Uint8Array(width * height * 4);
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const src = (b * size * size + g * size + r) * 4;
        const dst = (g * width + b * size + r) * 4;
        packed[dst] = data[src];
        packed[dst + 1] = data[src + 1];
        packed[dst + 2] = data[src + 2];
        packed[dst + 3] = 255;
      }
    }
  }
  const tex = new T.DataTexture(packed, width, height, T.RGBAFormat);
  tex.minFilter = T.LinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.wrapS = T.ClampToEdgeWrapping;
  tex.wrapT = T.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.colorSpace = T.NoColorSpace;
  tex.needsUpdate = true;
  tex.userData.lutSize = size;
  return tex;
}

export function gradeSettings(cfg = {}) {
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg))
    throw Error('shot.grade must be an object');
  const {
    exposure = 1,
    contrast = 1,
    saturation = 1,
    temperature = 0,
    tint = 0,
    vignette = 0,
    grain = 0,
    bloom = {},
    ao = {},
    lut,
    atmosphere = {},
  } = cfg;
  bounded(exposure, 0.01, 16, 'grade.exposure');
  bounded(contrast, 0, 3, 'grade.contrast');
  bounded(saturation, 0, 3, 'grade.saturation');
  bounded(temperature, -1, 1, 'grade.temperature');
  bounded(tint, -1, 1, 'grade.tint');
  bounded(vignette, 0, 1, 'grade.vignette');
  bounded(grain, 0, 0.25, 'grade.grain');
  const lift = vec3(cfg.lift, [0, 0, 0], -1, 1, 'grade.lift');
  const gamma = vec3(cfg.gamma, [1, 1, 1], 0.2, 3, 'grade.gamma');
  const gain = vec3(cfg.gain, [1, 1, 1], 0, 4, 'grade.gain');

  const b = { threshold: 1, strength: 0, radius: 1, ...bloom };
  bounded(b.threshold, 0, 100, 'grade.bloom.threshold');
  bounded(b.strength, 0, 4, 'grade.bloom.strength');
  bounded(b.radius, 0.25, 4, 'grade.bloom.radius');

  const a = { strength: 0, radius: 0.35, bias: 0.015, ...ao };
  bounded(a.strength, 0, 2, 'grade.ao.strength');
  bounded(a.radius, 0.01, 5, 'grade.ao.radius');
  bounded(a.bias, 0, 0.5, 'grade.ao.bias');

  const atm = {
    density: 0,
    color: [0.68, 0.78, 0.92],
    sunScreen: [0.5, 0.75],
    rayStrength: 0,
    rayDecay: 0.92,
    ...atmosphere,
  };
  bounded(atm.density, 0, 0.5, 'grade.atmosphere.density');
  bounded(atm.rayStrength, 0, 2, 'grade.atmosphere.rayStrength');
  bounded(atm.rayDecay, 0.5, 0.99, 'grade.atmosphere.rayDecay');
  const atmColor = vec3(atm.color, [0.68, 0.78, 0.92], 0, 4, 'grade.atmosphere.color');
  if (!Array.isArray(atm.sunScreen) || atm.sunScreen.length !== 2 || !atm.sunScreen.every(finite))
    throw Error('grade.atmosphere.sunScreen must be [x, y]');
  atm.color = atmColor;

  let lutCfg = null;
  if (lut !== undefined) {
    if (!lut || typeof lut !== 'object' || !/^\/media\/[a-z0-9_ .-]+\.cube$/i.test(lut.url ?? ''))
      throw Error('grade.lut requires { url: "/media/name.cube", intensity?: 0..1 }');
    const intensity = lut.intensity ?? 1;
    bounded(intensity, 0, 1, 'grade.lut.intensity');
    lutCfg = { url: lut.url, intensity };
  }

  const hasColorGrade =
    exposure !== 1 ||
    contrast !== 1 ||
    saturation !== 1 ||
    temperature !== 0 ||
    tint !== 0 ||
    vignette !== 0 ||
    grain !== 0 ||
    lift.some((x) => x !== 0) ||
    gamma.some((x) => x !== 1) ||
    gain.some((x) => x !== 1);

  const needsDepth = a.strength > 0 || atm.density > 0 || atm.rayStrength > 0;
  return {
    exposure,
    contrast,
    saturation,
    temperature,
    tint,
    lift,
    gamma,
    gain,
    vignette,
    grain,
    bloom: b,
    ao: a,
    atmosphere: atm,
    lut: lutCfg,
    needsDepth,
    active: hasColorGrade || b.strength > 0 || needsDepth || !!lutCfg,
  };
}

// Composable linear-light post processor: contact AO, depth fog, volumetric light shafts,
// separable bloom, color grade, tonemapping, display conversion, 3D LUT, vignette and grain.
export function postProcessor(width, height, vertexShader) {
  let bright, blurA, blurB, brightMat, blurMat, aoTarget, aoMat;
  const hw = Math.max(1, width >> 1);
  const hh = Math.max(1, height >> 1);
  const dummyTex = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  dummyTex.needsUpdate = true;

  const displayUniforms = {
    picture: { value: null },
    bloomTex: { value: dummyTex },
    aoTex: { value: dummyTex },
    depthTex: { value: dummyTex },
    lutTex: { value: dummyTex },
    bloomStrength: { value: 0 },
    aoStrength: { value: 0 },
    hasDepth: { value: 0 },
    camNear: { value: 0.1 },
    camFar: { value: 100 },
    fogDensity: { value: 0 },
    fogColor: { value: new T.Vector3(0.68, 0.78, 0.92) },
    sunScreen: { value: new T.Vector2(0.5, 0.75) },
    rayStrength: { value: 0 },
    rayDecay: { value: 0.92 },
    lutSize: { value: 0 },
    lutIntensity: { value: 0 },
    fadeAlpha: { value: 1 },
    exposure: { value: 1 },
    contrast: { value: 1 },
    saturation: { value: 1 },
    temperature: { value: 0 },
    tint: { value: 0 },
    lift: { value: new T.Vector3(0, 0, 0) },
    gamma: { value: new T.Vector3(1, 1, 1) },
    gain: { value: new T.Vector3(1, 1, 1) },
    vignette: { value: 0 },
    grain: { value: 0 },
    frameSeed: { value: 0 },
  };

  const displayMat = new T.ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    toneMapped: true,
    blending: T.NoBlending,
    uniforms: displayUniforms,
    vertexShader,
    fragmentShader: `
      varying vec2 texCoord;
      uniform sampler2D picture;
      uniform sampler2D bloomTex;
      uniform sampler2D aoTex;
      uniform sampler2D depthTex;
      uniform sampler2D lutTex;
      uniform float bloomStrength, aoStrength, hasDepth, camNear, camFar;
      uniform float fogDensity, rayStrength, rayDecay;
      uniform vec3 fogColor;
      uniform vec2 sunScreen;
      uniform float lutSize, lutIntensity;
      uniform float fadeAlpha, exposure, contrast, saturation, temperature, tint;
      uniform vec3 lift, gamma, gain;
      uniform float vignette, grain, frameSeed;

      float linearZ(float d){
        float z = d * 2.0 - 1.0;
        return (2.0 * camNear * camFar) / (camFar + camNear - z * (camFar - camNear));
      }
      vec3 sampleLUT(vec3 c, float size){
        float slice = clamp(c.b, 0.0, 1.0) * (size - 1.0);
        float s0 = floor(slice);
        float s1 = min(size - 1.0, s0 + 1.0);
        float f = slice - s0;
        float invW = 1.0 / (size * size);
        float invH = 1.0 / size;
        float rx = clamp(c.r, 0.0, 1.0) * (size - 1.0) + 0.5;
        float gy = (clamp(c.g, 0.0, 1.0) * (size - 1.0) + 0.5) * invH;
        vec3 a = texture2D(lutTex, vec2((s0 * size + rx) * invW, gy)).rgb;
        vec3 b = texture2D(lutTex, vec2((s1 * size + rx) * invW, gy)).rgb;
        return mix(a, b, f);
      }
      float grainHash(vec2 p){
        vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973) + frameSeed * 0.173);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z) - 0.5;
      }

      void main(){
        vec3 c = texture2D(picture, texCoord).rgb;
        if (aoStrength > 0.0) {
          float occ = texture2D(aoTex, texCoord).r;
          c *= mix(1.0, occ, aoStrength);
        }
        if (hasDepth > 0.5 && fogDensity > 0.0) {
          float d = linearZ(texture2D(depthTex, texCoord).r);
          float fog = 1.0 - exp(-fogDensity * d);
          c = mix(c, fogColor, clamp(fog, 0.0, 1.0));
        }
        if (hasDepth > 0.5 && rayStrength > 0.0) {
          vec2 stepVec = (texCoord - sunScreen) * (1.0 / 8.0);
          vec2 uv = texCoord;
          float illum = 1.0;
          vec3 shafts = vec3(0.0);
          for (int i = 0; i < 8; i++) {
            uv -= stepVec;
            float sd = texture2D(depthTex, clamp(uv, 0.0, 1.0)).r;
            float sky = smoothstep(0.96, 0.999, sd);
            shafts += fogColor * sky * illum;
            illum *= rayDecay;
          }
          c += shafts * (rayStrength / 8.0);
        }
        if (bloomStrength > 0.0) {
          c += texture2D(bloomTex, texCoord).rgb * bloomStrength;
        }
        c *= fadeAlpha * exposure;
        c *= vec3(1.0 + temperature * 0.25 + tint * 0.08, 1.0 - tint * 0.14, 1.0 - temperature * 0.25 + tint * 0.08);
        c = max(vec3(0.0), c * gain + lift);
        c = pow(max(c, vec3(1e-6)), 1.0 / max(gamma, vec3(0.05)));
        c = max(vec3(0.0), (c - 0.18) * contrast + 0.18);
        float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = max(vec3(0.0), mix(vec3(luma), c, saturation));

        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>

        if (lutSize > 1.0 && lutIntensity > 0.0) {
          vec3 mapped = sampleLUT(gl_FragColor.rgb, lutSize);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, mapped, lutIntensity);
        }
        if (vignette > 0.0) {
          vec2 d = (texCoord - 0.5) * 2.0;
          float v = 1.0 - vignette * smoothstep(0.45, 1.42, dot(d, d) * 0.85);
          gl_FragColor.rgb *= v;
        }
        if (grain > 0.0) {
          gl_FragColor.rgb = clamp(gl_FragColor.rgb + grainHash(gl_FragCoord.xy) * grain, 0.0, 1.0);
        }
      }`,
  });

  function ensureBloom() {
    if (bright) return;
    const opts = { type: T.HalfFloatType, depthBuffer: false };
    bright = new T.WebGLRenderTarget(hw, hh, opts);
    blurA = new T.WebGLRenderTarget(hw, hh, opts);
    blurB = new T.WebGLRenderTarget(hw, hh, opts);
    brightMat = new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: { picture: { value: null }, threshold: { value: 1 } },
      vertexShader,
      fragmentShader: `
        varying vec2 texCoord;
        uniform sampler2D picture;
        uniform float threshold;
        void main(){
          vec3 c = texture2D(picture, texCoord).rgb;
          float lum = max(c.r, max(c.g, c.b));
          float soft = max(0.0, lum - threshold) / max(lum, 1e-4);
          gl_FragColor = vec4(c * soft, 1.0);
        }`,
    });
    blurMat = new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: { picture: { value: null }, stepUV: { value: new T.Vector2() } },
      vertexShader,
      fragmentShader: `
        varying vec2 texCoord;
        uniform sampler2D picture;
        uniform vec2 stepUV;
        void main(){
          vec3 s = texture2D(picture, texCoord).rgb * 0.227027;
          s += (texture2D(picture, texCoord + stepUV * 1.384615).rgb + texture2D(picture, texCoord - stepUV * 1.384615).rgb) * 0.316216;
          s += (texture2D(picture, texCoord + stepUV * 3.230769).rgb + texture2D(picture, texCoord - stepUV * 3.230769).rgb) * 0.070270;
          gl_FragColor = vec4(s, 1.0);
        }`,
    });
  }

  function ensureAO() {
    if (aoTarget) return;
    aoTarget = new T.WebGLRenderTarget(hw, hh, { type: T.HalfFloatType, depthBuffer: false });
    aoMat = new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        depthTex: { value: null },
        near: { value: 0.1 },
        far: { value: 100 },
        radius: { value: 0.35 },
        bias: { value: 0.015 },
        invSize: { value: new T.Vector2(1 / hw, 1 / hh) },
      },
      vertexShader,
      fragmentShader: `
        varying vec2 texCoord;
        uniform sampler2D depthTex;
        uniform float near, far, radius, bias;
        uniform vec2 invSize;
        float linearZ(float d){
          float z = d * 2.0 - 1.0;
          return (2.0 * near * far) / (far + near - z * (far - near));
        }
        void main(){
          float cz = linearZ(texture2D(depthTex, texCoord).r);
          float occ = 0.0;
          float scale = clamp(radius / max(cz, 0.2), 1.0, 22.0);
          for (int i = 0; i < 8; i++) {
            float a = float(i) * 0.78539816 + (texCoord.x + texCoord.y) * 12.0;
            vec2 off = vec2(cos(a), sin(a)) * invSize * scale * (0.45 + 0.09 * float(i));
            float sz = linearZ(texture2D(depthTex, texCoord + off).r);
            float diff = cz - sz;
            occ += smoothstep(bias, bias + radius, diff) * (1.0 - smoothstep(radius, radius * 3.0, diff));
          }
          float ao = clamp(1.0 - occ / 8.0 * 1.4, 0.0, 1.0);
          gl_FragColor = vec4(ao, ao, ao, 1.0);
        }`,
    });
  }

  return {
    apply(renderer, screen, quad, ortho, inputTex, depthTex, camera, grade, fadeAlpha, frameSeed, activeLutTex = null) {
      let bloomTex = dummyTex;
      if (grade.bloom.strength > 0) {
        ensureBloom();
        brightMat.uniforms.picture.value = inputTex;
        brightMat.uniforms.threshold.value = grade.bloom.threshold;
        quad.material = brightMat;
        renderer.setRenderTarget(bright);
        renderer.render(screen, ortho);

        blurMat.uniforms.picture.value = bright.texture;
        blurMat.uniforms.stepUV.value.set((grade.bloom.radius * 1.2) / hw, 0);
        quad.material = blurMat;
        renderer.setRenderTarget(blurA);
        renderer.render(screen, ortho);

        blurMat.uniforms.picture.value = blurA.texture;
        blurMat.uniforms.stepUV.value.set(0, (grade.bloom.radius * 1.2) / hh);
        renderer.setRenderTarget(blurB);
        renderer.render(screen, ortho);
        bloomTex = blurB.texture;
      }

      let aoTex = dummyTex;
      if (grade.ao.strength > 0 && depthTex) {
        ensureAO();
        aoMat.uniforms.depthTex.value = depthTex;
        aoMat.uniforms.near.value = camera.near;
        aoMat.uniforms.far.value = camera.far;
        aoMat.uniforms.radius.value = grade.ao.radius;
        aoMat.uniforms.bias.value = grade.ao.bias;
        quad.material = aoMat;
        renderer.setRenderTarget(aoTarget);
        renderer.render(screen, ortho);
        aoTex = aoTarget.texture;
      }

      const u = displayUniforms;
      u.picture.value = inputTex;
      u.bloomTex.value = bloomTex;
      u.aoTex.value = aoTex;
      u.depthTex.value = depthTex ?? dummyTex;
      u.lutTex.value = activeLutTex ?? dummyTex;
      u.lutSize.value = activeLutTex?.userData?.lutSize ?? 0;
      u.lutIntensity.value = activeLutTex && grade.lut ? grade.lut.intensity : 0;
      u.bloomStrength.value = grade.bloom.strength;
      u.aoStrength.value = depthTex ? grade.ao.strength : 0;
      u.hasDepth.value = depthTex ? 1 : 0;
      u.camNear.value = camera.near;
      u.camFar.value = camera.far;
      u.fogDensity.value = grade.atmosphere.density;
      u.fogColor.value.set(...grade.atmosphere.color);
      u.sunScreen.value.set(...grade.atmosphere.sunScreen);
      u.rayStrength.value = grade.atmosphere.rayStrength;
      u.rayDecay.value = grade.atmosphere.rayDecay;
      u.fadeAlpha.value = fadeAlpha;
      u.exposure.value = grade.exposure;
      u.contrast.value = grade.contrast;
      u.saturation.value = grade.saturation;
      u.temperature.value = grade.temperature;
      u.tint.value = grade.tint;
      u.lift.value.set(...grade.lift);
      u.gamma.value.set(...grade.gamma);
      u.gain.value.set(...grade.gain);
      u.vignette.value = grade.vignette;
      u.grain.value = grade.grain;
      u.frameSeed.value = frameSeed;

      quad.material = displayMat;
      renderer.setRenderTarget(null);
      renderer.autoClear = true;
      renderer.render(screen, ortho);
    },
    dispose() {
      displayMat.dispose();
      dummyTex.dispose();
      bright?.dispose();
      blurA?.dispose();
      blurB?.dispose();
      brightMat?.dispose();
      blurMat?.dispose();
      aoTarget?.dispose();
      aoMat?.dispose();
    },
  };
}
