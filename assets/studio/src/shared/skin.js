import * as T from 'three';

// WebGL portrait shader. Coordinates are in bind space so folds travel with the skin.
// Bind-space masks below are for Rowan in metres. Supply a mask for a different sculpt.
export function createSkinMask({ headY = 1.81, frontZ = 0.088, scale = 1 } = {}) {
  if (![headY, frontZ, scale].every(Number.isFinite) || scale <= 0)
    throw Error('createSkinMask requires finite headY, frontZ and positive scale');
  return `
  vec3 p = (vRest - vec3(0., ${headY.toFixed(5)}, ${frontZ.toFixed(5)})) / ${scale.toFixed(5)} + vec3(0., 1.81, 0.088);
  float x = abs(p.x);
  float front = smoothstep(.063, .113, p.z);
  float cheek = front * smoothstep(.012,.034,x) * (1.-smoothstep(.048,.074,x))
      * smoothstep(1.768,1.793,p.y) * (1.-smoothstep(1.81,1.834,p.y));
  float lip = front * smoothstep(.148,.165,p.z) * (1.-smoothstep(.018,.029,x))
      * (1.-smoothstep(.004,.012,abs(p.y-1.763)-.002*cos(83.*x)));
  float brow = front * (1.-smoothstep(.032,.06,x)) * smoothstep(1.843,1.862,p.y)
      * (1.-smoothstep(1.882,1.896,p.y));
  float sideEye = front * smoothstep(.035,.046,x) * (1.-smoothstep(.05,.069,x))
      * (1.-smoothstep(.007,.018,abs(p.y-1.827)));
  float pinch = front * (1.-smoothstep(.003,.015,x)) * (1.-smoothstep(.007,.02,abs(p.y-1.848)));
  float arc = p.y - .006*cos(38.*p.x) + .00042*sin(255.*p.x + 90.*p.y);
  float fold = brow * drive.x * (.46*sin(arc*1031.)+.24*sin(arc*1572.+p.x*50.))
      + pinch * drive.y * sin(1050.*x + p.y*127.)
      + sideEye * drive.z * sin((p.y-.32*x)*1390.);
`;
}

export const bodyMask = 'float brow=0.,lip=0.,cheek=0.,fold=0.;';
export const rowanMask = `
  vec3 p = vRest;
  float x = abs(p.x);
  float front = smoothstep(.063, .113, p.z);
  float cheek = front * smoothstep(.012,.034,x) * (1.-smoothstep(.048,.074,x))
      * smoothstep(1.768,1.793,p.y) * (1.-smoothstep(1.81,1.834,p.y));
  float lip = front * smoothstep(.148,.165,p.z) * (1.-smoothstep(.018,.029,x))
      * (1.-smoothstep(.004,.012,abs(p.y-1.763)-.002*cos(83.*x)));
  float brow = front * (1.-smoothstep(.032,.06,x)) * smoothstep(1.843,1.862,p.y)
      * (1.-smoothstep(1.882,1.896,p.y));
  float sideEye = front * smoothstep(.035,.046,x) * (1.-smoothstep(.05,.069,x))
      * (1.-smoothstep(.007,.018,abs(p.y-1.827)));
  float pinch = front * (1.-smoothstep(.003,.015,x)) * (1.-smoothstep(.007,.02,abs(p.y-1.848)));
  float arc = p.y - .006*cos(38.*p.x) + .00042*sin(255.*p.x + 90.*p.y);
  float fold = brow * drive.x * (.46*sin(arc*1031.)+.24*sin(arc*1572.+p.x*50.))
      + pinch * drive.y * sin(1050.*x + p.y*127.)
      + sideEye * drive.z * sin((p.y-.32*x)*1390.);
`;

// Band-limited variation in millimetres. Evaluate on undeformed skin so the
// same pores, pigmentation and lip furrows travel with every facial target.
const detailGLSL = `
float skinHash(vec2 id){
  vec3 p3=fract(vec3(id.xyx)*vec3(.1031,.1030,.0973));
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float tissue(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(skinHash(i),skinHash(i+vec2(1.,0.)),f.x),
    mix(skinHash(i+vec2(0.,1.)),skinHash(i+1.),f.x),f.y)-.5;
}
`;
export function skinResponse(material, mask = rowanMask) {
  const drive = { value: new T.Vector3() };
  const encodeSkin = { value: false };
  material.onBeforeRender = (renderer) => {
    encodeSkin.value = !!renderer.getRenderTarget()?.texture.userData.skinDepth;
  };
  material.customProgramCacheKey = () => 'skin-v4:' + mask;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.drive = drive;
    shader.uniforms.encodeSkin = encodeSkin;
    shader.vertexShader =
      'varying vec3 vRest;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n vRest=position;',
      );
    const source = T.ShaderChunk.lights_physical_pars_fragment;
    const anchor = 'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );';
    if (!source.includes(anchor)) throw Error('Recheck skin lighting with this Three.js build');
    // A warm, wrapped diffuse lobe approximates shallow scattering. Retain normal specular.
    const scattering = source.replace(
      anchor,
      `
      float raw = dot( geometryNormal, directLight.direction );
      float wrap = saturate((raw+.34)/1.34);
      vec3 scatterLight = mix(irradiance, wrap * directLight.color, vec3(.36,.16,.09));
      // Approximate back illumination in thin tissue. Extinction coefficients
      // are inverse millimetres. A grazing ray takes a longer path.
      float thin = ${mask === bodyMask ? '0.' : 'smoothstep(.061,.078,abs(vRest.x))*(1.-smoothstep(.012,.037,abs(vRest.y-1.817)))*(1.-smoothstep(.076,.108,vRest.z))'};
      float pathMM = mix(12., 1.7, thin) / max(.28, -raw);
      scatterLight += .37 * directLight.color * saturate(-raw) * exp(-pathMM*vec3(.46,1.14,1.62));
      reflectedLight.directDiffuse += scatterLight * diffuseBRDF * (1. - F);
    `,
    );
    shader.fragmentShader =
      'varying vec3 vRest;uniform vec3 drive;uniform bool encodeSkin;\n' +
      detailGLSL +
      shader.fragmentShader
        .replace(
          '#include <opaque_fragment>',
          '#include <opaque_fragment>\nif(encodeSkin)gl_FragColor.a=-vViewPosition.z;',
        )
        .replace('#include <lights_physical_pars_fragment>', scattering)
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
        ${mask}
        vec2 tissueUV=mat2(.82,.57,-.57,.82)*vec2(vRest.x+vRest.z*.37,vRest.y-vRest.z*.44)*1000.;
        float sizeMM=max(length(dFdx(tissueUV)),length(dFdy(tissueUV)));
        float fine=1.-smoothstep(.31,.79,sizeMM);
        float patches=tissue(tissueUV*.23)+.35*tissue(tissueUV*.53);
        float cells=tissue(tissueUV*1.4+patches*.37);
        float pores=tissue(tissueUV*2.67+cells*.28)*fine;
        float lines=tissue(tissueUV*vec2(1.38,.18)+patches*.24);
        float oil=clamp(.48*brow+.6*lip+.36*cheek,0.,1.);
        float detailHeight=(cells*.000031+pores*.000024+patches*.000065)*(1.-.36*lip)
                          +lip*lines*.000105;
        roughnessFactor=clamp(roughnessFactor+.03*cheek-.12*lip-.027*brow
            +patches*.088+cells*.091+pores*.073,.24,.88);
        diffuseColor.rgb*=1.-.048*cheek+.28*brow;
        diffuseColor.rgb*=vec3(1.,1.04,1.05)+vec3(.19,.235,.26)*patches
            +vec3(.185+.085*oil)*(cells+pores);
        diffuseColor.rgb*=mix(vec3(1.),vec3(1.18,.93,.98)*(1.+.28*lines),lip);

      `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
        vec3 dpdx = dFdx(-vViewPosition), dpdy = dFdy(-vViewPosition);
        vec3 r1=cross(dpdy,normal), r2=cross(normal,dpdx);
        float det=dot(dpdx,r1);
        float heightFold=0.00024*fold+detailHeight;
        vec3 slope = (dFdx(heightFold)*r1 + dFdy(heightFold)*r2);
        normal=normalize(normal-sign(det)*slope/max(abs(det),1e-12));
      `,
        );
  };
  material.needsUpdate = true;
  return (w) => {
    const both = (key) => ((w[key + 'Left'] ?? 0) + (w[key + 'Right'] ?? 0)) / 2;
    drive.value.set(
      Math.min(1, (w.browInnerUp ?? 0) + both('browOuterUp') * 0.45),
      both('browDown'),
      Math.min(1, both('cheekSquint') + both('eyeSquint')),
    );
  };
}
