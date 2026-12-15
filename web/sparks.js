import * as T from 'three'

const vertexShader = `
attribute float heat;
uniform float height;
varying float energy;
varying vec3 location;
void main(){
    gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
    gl_PointSize=height*(.006+.015*heat)/gl_Position.w*4.;
    energy=heat;
    location=vec3(gl_Position.xy/gl_Position.w*.5+.5,position.z);
}`
const fragmentShader = `
uniform sampler2D hearth;
varying float energy;
varying vec3 location;
void main(){
    if(texture2D(hearth,location.xy).a*3.-1.8>location.z) discard;
    vec2 p=gl_PointCoord-.5;
    float halo=exp(-dot(p,p)*15.);
    float core=exp(-dot(p*p,vec2(180.,31.)));
    gl_FragColor=vec4((vec3(1.,.51,.12)*core+vec3(.39,.066,.005)*halo)*energy,1.);
}`

export function createSparks(hearth) {
  const count = 140
  const geo = new T.BufferGeometry()
  const position = new T.BufferAttribute(new Float32Array(count * 3), 3)
  const heat = new T.BufferAttribute(new Float32Array(count), 1)
  geo.setAttribute('position', position)
  geo.setAttribute('heat', heat)
  const uniforms = { hearth: { value: hearth }, height: { value: 720 } }
  const mat = new T.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    transparent: true,
    blending: T.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  })
  const points = new T.Points(geo, mat)
  points.frustumCulled = false
  const motes = []
  let last = 0
  function burst(x, n) {
    const y = 0.62 + Math.random() * 0.38
    for (let i = 0; i < n; i++) {
      motes.push({
        x,
        y,
        z: (Math.random() - 0.33) * 0.65,
        vx: Math.random() - 0.5,
        vy: 0.44 + Math.random() * 0.98,
        vz: Math.random() * 0.5 - 0.25,
        age: 0,
        life: 0.27 + Math.random() * 1.82,
        phase: Math.random() * 10,
      })
    }
  }
  function draw(renderer, camera, time, settings, bed) {
    const dt = Math.min(0.09, time - last)
    last = time
    const amount = (bed * settings.sparks) / 100
    if (Math.random() < dt * amount * 11) burst(Math.random() * 1.66 - 0.83, 1)
    if (motes.length > count) motes.splice(0, motes.length - count)
    let index = 0
    for (let i = motes.length - 1; i >= 0; i--) {
      const m = motes[i]
      m.age += dt
      if (m.age >= m.life || m.y > 2.45 || !amount) {
        motes.splice(i, 1)
        continue
      }
      const curl = Math.sin(6 * m.y + time * 3 + m.phase)
      m.vx += dt * (curl * 1.83 - 2.1 * m.vx - 0.34 * m.x)
      m.vy += dt * (0.52 + settings.intensity * 0.006 - m.vy * 1.45)
      m.x += dt * m.vx
      m.y += dt * m.vy
      m.z += dt * m.vz
      position.setXYZ(index, m.x, m.y, m.z)
      heat.setX(index++, (1 - m.age / m.life) * (1.13 + 0.28 * Math.sin(time * 22 + m.phase)))
    }
    if (index === 0) return
    position.needsUpdate = heat.needsUpdate = true
    geo.setDrawRange(0, index)
    uniforms.height.value = renderer.domElement.height
    renderer.autoClear = false
    renderer.render(points, camera)
    renderer.autoClear = true
  }
  return { draw, burst }
}
