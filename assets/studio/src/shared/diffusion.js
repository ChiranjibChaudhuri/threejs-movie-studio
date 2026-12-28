import * as T from 'three';

// A separable skin diffusion profile in linear light. Negative half-float alpha
// carries view depth only for skin pixels. Exclude other materials and depth edges.
export function diffusionPass(width, height, vertexShader) {
  const target = () =>
    new T.WebGLRenderTarget(width, height, { type: T.HalfFloatType, depthBuffer: false });
  const x = target(),
    y = target();
  const uniforms = {
    picture: { value: null },
    stepUV: { value: new T.Vector2() },
    radius: { value: 0 },
  };
  const material = new T.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    blending: T.NoBlending,
    toneMapped: false,
    vertexShader,
    fragmentShader: `
      varying vec2 texCoord;
      uniform sampler2D picture;
      uniform vec2 stepUV;
      uniform float radius;
      void main(){
        vec4 center=texture2D(picture,texCoord);
        if(center.a>=0.){gl_FragColor=center;return;}
        float z=-center.a;
        vec3 value=center.rgb, norm=vec3(1.);
        for(int i=-5;i<=5;i++){
          if(i==0)continue;
          float u=float(i)*.2;
          vec4 q=texture2D(picture,texCoord+stepUV*u/max(z,.001));
          float edge=1.-smoothstep(radius*.45,radius*1.8,abs(q.a-center.a));
          if(q.a>=0.||edge<=0.)continue;
          // Relative diffusion widths in red, green and blue.
          // Narrow epidermal lobe plus a broader dermal tail. Preserve
          // energy in each channel by normalizing surviving taps at edges.
          vec3 kernel=(.63*exp(-u*u*vec3(9.,23.,42.))+.37*exp(-u*u*vec3(1.65,6.,13.)))*edge;
          value+=q.rgb*kernel;
          norm+=kernel;
        }
        float peak=max(center.r,max(center.g,center.b));
        float protection=1.-smoothstep(.55,1.6,peak);
        gl_FragColor=vec4(mix(center.rgb,value/norm,vec3(.52,.36,.27)*protection),center.a);
      }`,
  });
  return {
    apply(renderer, screen, quad, ortho, input, radius, camera) {
      const projection = camera.projectionMatrix.elements;
      quad.material = material;
      renderer.autoClear = true;
      uniforms.picture.value = input;
      uniforms.radius.value = radius;
      uniforms.stepUV.value.set(radius * projection[0] * 0.5, 0);
      renderer.setRenderTarget(x);
      renderer.render(screen, ortho);
      uniforms.picture.value = x.texture;
      uniforms.stepUV.value.set(0, radius * projection[5] * 0.5);
      renderer.setRenderTarget(y);
      renderer.render(screen, ortho);
      return y.texture;
    },
    dispose() {
      material.dispose();
      x.dispose();
      y.dispose();
    },
  };
}
