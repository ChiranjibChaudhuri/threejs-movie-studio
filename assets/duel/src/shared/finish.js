import * as T from 'three';
// The lens works on linear highlights. Grade once, at display output.
export function grade(renderer, scene, camera, w, h) {
  const hdr = new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, samples: 4 });
  const mini = new T.WebGLRenderTarget(Math.ceil(w / 4), Math.ceil(h / 4), {
    type: T.HalfFloatType,
    depthBuffer: false,
  });
  const cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    screen = new T.Scene();
  const shared = {
    beauty: { value: hdr.texture },
    bloom: { value: mini.texture },
    pixel: { value: new T.Vector2(1 / w, 1 / h) },
    f: { value: 0 },
    punch: { value: 0 },
  };
  function mat(source) {
    return new T.ShaderMaterial({
      uniforms: shared,
      depthTest: false,
      depthWrite: false,
      vertexShader: 'varying vec2 tex;void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:
        'varying vec2 tex;uniform sampler2D beauty,bloom;uniform vec2 pixel;uniform float f,punch;\n' +
        source,
    });
  }
  const down = mat(`
 void main(){vec3 c=vec3(0.);
 for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
   vec3 s=texture2D(beauty,tex+pixel*vec2(i,j)*1.5).rgb;
   c+=max(vec3(0.),min(s,vec3(9.))-.94);
 }
 gl_FragColor=vec4(c/9.,1.);
 }`);
  const film = mat(`
 void main(){
 vec2 p=tex-.5;
 vec3 c=texture2D(beauty,tex).rgb;
 vec3 glare=vec3(0.);
 for(int i=0;i<16;i++){
  float theta=float(i)*2.4;
  vec2 q=vec2(cos(theta),sin(theta))*sqrt(float(i)+.5);
  glare+=texture2D(bloom,tex+q*vec2(.0048,.0086)).rgb;
 }
 c+=glare*.026;
 c*=vec3(.94,.996,1.054)*.84;
 c+=punch*vec3(.65,.89,1.);
 c*=1.-.57*dot(p*vec2(1.22,1.),p*vec2(1.22,1.));
 c=pow(max(c,vec3(0.)),vec3(1.075));
 gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 gl_FragColor.rgb=mix(vec3(.008,.013,.023),gl_FragColor.rgb,vec3(.996));
 #include <colorspace_fragment>
 float grain=fract(52.982*fract(dot(gl_FragCoord.xy+mod(f,117.),vec2(.06711056,.00583715))))-.5;
 gl_FragColor.rgb+=grain*.022;
 gl_FragColor.rgb*=smoothstep(-1.,8.,f)*(1.-smoothstep(419.,431.,f));
 }`);
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), film);
  screen.add(quad);
  function present(texture, f, flash, output) {
    shared.beauty.value = texture;
    shared.f.value = f;
    shared.punch.value = flash;
    renderer.setRenderTarget(mini);
    quad.material = down;
    renderer.render(screen, cam);
    renderer.setRenderTarget(output);
    quad.material = film;
    renderer.render(screen, cam);
  }
  return {
    present,
    draw(f, flash) {
      const output = renderer.getRenderTarget();
      renderer.setRenderTarget(hdr);
      renderer.render(scene, camera);
      present(hdr.texture, f, flash, output);
    },
    dispose() {
      quad.geometry.dispose();
      hdr.dispose();
      mini.dispose();
      down.dispose();
      film.dispose();
    },
  };
}
