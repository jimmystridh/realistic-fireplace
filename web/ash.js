import * as T from 'three'

const capacity = 96

export function createAsh() {
  const geometry = new T.BufferGeometry()
  const positions = new T.BufferAttribute(new Float32Array(capacity * 3), 3)
  const grains = new T.BufferAttribute(new Float32Array(capacity * 2), 2)
  geometry.setAttribute('position', positions)
  geometry.setAttribute('grain', grains)
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: { height: { value: 0 }, hearth: { value: null }, loaded: { value: false } },
    vertexShader: `
      uniform float height;
      attribute vec2 grain;
      varying vec2 mote;
      varying float depth;
      void main(){
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=max(2.,height*(grain.y>.5?.012:.006));
        depth=position.z*.5;
        mote=grain;
      }`,
    fragmentShader: `
      uniform sampler2D hearth;
      uniform bool loaded;
      varying vec2 mote;
      varying float depth;
      void main(){
        if(loaded && depth<texture(hearth,gl_FragCoord.xy/vec2(textureSize(hearth,0))).a*3.-1.8) discard;
        vec2 p=gl_PointCoord-.5;
        float r=dot(p,p);
        float ember=step(.5,mote.y);
        vec3 color=mix(vec3(.64,.55,.49),vec3(1.,.26+.54*mote.x,.075),ember);
        float shape=mix(exp(-r*32.),exp(-r*88.)+.27*exp(-r*14.),ember);
        gl_FragColor=vec4(color,shape*smoothstep(.0,.44,mote.x));
      }`,
  })
  const cloud = new T.Points(geometry, material)
  cloud.frustumCulled = false
  const motes = []
  function scatter(x, y, z, count, sparks) {
    for (let i = 0; i < count && motes.length < capacity; i++) {
      const ember = Math.random() < sparks * 0.006
      motes.push({
        x,
        y,
        z,
        ember,
        life: 1,
        vx: (Math.random() - 0.5) * 0.8,
        vy: 0.48 + Math.random() * (ember ? 2.3 : 1.1),
        vz: -Math.random() * 0.93,
      })
    }
  }
  function draw(renderer, camera, dt, hearth) {
    if (!motes.length) return
    for (let i = motes.length - 1; i >= 0; i--) {
      const m = motes[i]
      m.life -= dt * (m.ember ? 1.45 : 0.84)
      if (m.life <= 0 || m.y < 0) {
        motes.splice(i, 1)
        continue
      }
      m.x += dt * (m.vx + 0.13 * Math.sin(m.life * 15 + m.z * 7))
      m.y += dt * m.vy
      m.vy -= dt * (m.ember ? 2.3 : 1.55)
      m.z += dt * m.vz
    }
    motes.forEach((m, i) => {
      positions.setXYZ(i, m.x, m.y, m.z)
      grains.setXY(i, m.life, Number(m.ember))
    })
    geometry.setDrawRange(0, motes.length)
    positions.needsUpdate = grains.needsUpdate = true
    material.uniforms.height.value = renderer.domElement.height
    material.uniforms.hearth.value = hearth
    material.uniforms.loaded.value = !!hearth
    renderer.autoClear = false
    renderer.render(cloud, camera)
    renderer.autoClear = true
  }
  return {
    scatter,
    draw,
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
