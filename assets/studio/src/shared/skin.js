import * as T from 'three';

// WebGL portrait shader. Coordinates are in bind space so folds travel with the skin.
// Bind-space masks below are for Rowan in metres. Supply a mask for a different sculpt.
export const rowanMask = `
  vec3 p = vRest;
  float x = abs(p.x);
  float front = smoothstep(.063, .113, p.z);
  float cheek = front * smoothstep(.012,.034,x) * (1.-smoothstep(.048,.074,x))
      * smoothstep(1.768,1.793,p.y) * (1.-smoothstep(1.81,1.834,p.y));
  float lip = front * (1.-smoothstep(.018,.032,x)) * (1.-smoothstep(.004,.012,abs(p.y-1.769)));
  float brow = front * (1.-smoothstep(.032,.06,x)) * smoothstep(1.843,1.862,p.y)
      * (1.-smoothstep(1.882,1.896,p.y));
  float sideEye = front * smoothstep(.035,.046,x) * (1.-smoothstep(.05,.069,x))
      * (1.-smoothstep(.007,.018,abs(p.y-1.827)));
  float pinch = front * (1.-smoothstep(.003,.015,x)) * (1.-smoothstep(.007,.02,abs(p.y-1.848)));
  float arc = p.y - .006*cos(38.*p.x) + .00042*sin(255.*p.x + 90.*p.y);
  float fold = brow * drive.x * (.57*sin(arc*931.)+.24*sin(arc*1572.+p.x*50.))
      + pinch * drive.y * sin(1050.*x + p.y*127.)
      + sideEye * drive.z * sin((p.y-.32*x)*1390.);
`;

export function skinResponse(material, mask = rowanMask) {
  const drive = { value: new T.Vector3() };
  const encodeSkin = { value: false };
  material.onBeforeRender = (renderer) => {
    encodeSkin.value = !!renderer.getRenderTarget()?.texture.userData.skinDepth;
  };
  material.customProgramCacheKey = () => 'skin-v2:' + mask;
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
      reflectedLight.directDiffuse += scatterLight * diffuseBRDF * (1. - F);
    `,
    );
    shader.fragmentShader =
      'varying vec3 vRest;uniform vec3 drive;uniform bool encodeSkin;\n' +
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
        roughnessFactor=clamp(roughnessFactor+.08*cheek-.11*lip-.034*brow,.16,.94);
        diffuseColor.rgb*=1.-.15*cheek+.27*brow;
      `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
        vec3 dpdx = dFdx(-vViewPosition), dpdy = dFdy(-vViewPosition);
        vec3 r1=cross(dpdy,normal), r2=cross(normal,dpdx);
        float det=dot(dpdx,r1);
        float heightFold=0.00014*fold;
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
