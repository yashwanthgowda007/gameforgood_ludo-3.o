import * as T from 'three'

// Depth-dependent circle of confusion, kept below three pixels at full focus.
export function focusLens(renderer, camera) {
  const target = new T.WebGLRenderTarget(1, 1)
  target.depthTexture = new T.DepthTexture(1, 1)
  const uniforms = {
    colorMap: { value: target.texture },
    depthMap: { value: target.depthTexture },
    pixel: { value: new T.Vector2() },
    near: { value: camera.near },
    far: { value: camera.far },
    focus: { value: 0 },
    amount: { value: 0 },
  }
  const material = new T.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: 'varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `varying vec2 coord;uniform sampler2D colorMap,depthMap;
      uniform vec2 pixel;uniform float near,far,focus,amount;
      void main(){float depth=texture2D(depthMap,coord).r;
      float z=near*far/(far-depth*(far-near));
      vec2 r=pixel*amount*smoothstep(.65,6.,abs(z-focus))*2.8;
      vec4 c=texture2D(colorMap,coord)*2.;
      for(int i=0;i<8;i++){float a=float(i)*.785398;c+=texture2D(colorMap,coord+vec2(cos(a),sin(a))*r);}
      gl_FragColor=c*.1;
      #include <colorspace_fragment>
      }`,
  })
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  const screen = new T.Scene()
  screen.add(quad)
  const screenCamera = new T.Camera(),
    pos = new T.Vector3()
  return (scene, die, strength) => {
    if (strength < 0.005) {
      renderer.render(scene, camera)
      return
    }
    const size = renderer.getDrawingBufferSize(uniforms.pixel.value)
    target.setSize(size.x, size.y)
    size.set(1 / size.x, 1 / size.y)
    uniforms.focus.value = -pos.copy(die.position).applyMatrix4(camera.matrixWorldInverse).z
    uniforms.amount.value = strength
    renderer.setRenderTarget(target)
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
    renderer.render(screen, screenCamera)
  }
}
