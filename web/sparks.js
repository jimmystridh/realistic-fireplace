import * as T from 'three'
import grid from './grid.glsl'

const count = 128

// Particle state stays on the GPU so every ember can follow the same velocity
// field as the flame without reading the volume back to the CPU.
const advance =
  grid +
  `
layout(location=1) out vec4 motion;
uniform sampler2D state, positions, velocities, births, sources;
uniform float delta,flowScale;
uniform bool reset;
void main(){
    ivec2 id=ivec2(gl_FragCoord.xy);
    vec4 prev=texelFetch(positions,id,0);
    vec4 old=texelFetch(velocities,id,0);
    vec4 spawn=texelFetch(births,id,0);
    vec3 p=origin+prev.xyz*dims*dx;
    vec3 v=(old.xyz-.5)*8.;
    float life=reset?0.:prev.w;
    float size=old.w;
    if(spawn.w>0.){
        p=spawn.xyz;
        vec4 kick=texelFetch(births,id+ivec2(0,1),0);
        v=kick.xyz;
        life=spawn.w;
        size=kick.w;
    }
    if(life>0.){
        vec3 c=(p-origin)/dx;
        vec4 gas=interp(state,c);
        vec3 air=(gas.rgb-128./255.)*8.;
        v=mix(v,air*flowScale,1.-exp(-delta*(6.-3.2*size)));
        v.y+=delta*(1.9*gas.a-2.8*size);
        p+=delta*v;
        life-=delta*(.67+.39*size+.94*interp(sources,c).g);
    }
    gl_FragColor=vec4((p-origin)/(dims*dx),max(0.,life));
    motion=vec4(.5+v/8.,size);
}`

const vertexShader = `
uniform sampler2D positions,velocities;
uniform float height;
varying float energy;
varying vec3 location;
varying vec2 stretch;
void main(){
    vec4 particle=texelFetch(positions,ivec2(gl_VertexID,0),0);
    vec4 drift=texelFetch(velocities,ivec2(gl_VertexID,0),0);
    vec3 p=particle.xyz*vec3(3.2,2.56,1.44)-vec3(1.6,0.,.72);
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    stretch=(drift.xy-.5)*8.*vec2(1.,-1.);
    float speed=length(stretch);
    energy=particle.w*(1.26+.66*drift.w);
    gl_PointSize=height*(.008+.008*drift.w+.0065*speed)*4./gl_Position.w;
    location=vec3(gl_Position.xy/gl_Position.w*.5+.5,p.z);
    if(particle.w<=0.)gl_Position=vec4(3.,3.,3.,1.);
}`
const fragmentShader = `
uniform sampler2D hearth;
varying float energy;
varying vec3 location;
varying vec2 stretch;
void main(){
    if(textureLod(hearth,location.xy,0.).a*3.-1.8>location.z) discard;
    vec2 p=gl_PointCoord-.5;
    float halo=exp(-dot(p,p)*24.);
    vec2 axis=normalize(stretch+vec2(.0001));
    float l=dot(axis,p), w=dot(vec2(axis.y,-axis.x),p);
    float core=exp(-w*w*420.-l*l*93./(1.+length(stretch)*2.));
    gl_FragColor=vec4((vec3(1.,.51,.12)*core+vec3(.39,.066,.005)*halo)*energy,1.);
}`

export function createSparks(hearth, fluid, pass) {
  const targets = Array.from(
    { length: 2 },
    () =>
      new T.WebGLRenderTarget(count, 1, {
        type: fluid.texture.type,
        count: 2,
        depthBuffer: false,
        minFilter: T.NearestFilter,
        magFilter: T.NearestFilter,
      }),
  )
  const data = new Float32Array(count * 8)
  const births = new T.DataTexture(data, count, 2, T.RGBAFormat, T.FloatType)
  const uniforms = {
    state: { value: fluid.texture },
    sources: { value: fluid.sources },
    hearth: { value: hearth },
    positions: { value: null },
    velocities: { value: null },
    delta: { value: 0 },
    flowScale: { value: 1 },
    reset: { value: true },
    births: { value: births },
    height: { value: 0 },
  }
  const integrate = pass(advance, uniforms)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(new Float32Array(count * 3), 3))
  const points = new T.Points(
    geo,
    new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms,
      transparent: true,
      blending: T.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    }),
  )
  points.frustumCulled = false
  let next = 0,
    frame = 0
  function burst({ x, y, z, power }, n) {
    for (let i = 0; i < n; i++) {
      const index = (next++ % count) * 4
      data.set([x, y, z, 0.32 + 0.68 * Math.random()], index)
      data.set(
        [
          (Math.random() - 0.5) * power * 2.35,
          0.67 + Math.random() * 1.94 * power,
          Math.random() * 0.76 - 0.28,
          Math.random(),
        ],
        count * 4 + index,
      )
    }
  }
  function bind(target) {
    uniforms.positions.value = target.textures[0]
    uniforms.velocities.value = target.textures[1]
  }
  function draw(renderer, camera, dt, settings, stack, events, changed, gasDelta) {
    const amount = settings.sparks * 0.01
    if (!amount || !stack.bed) {
      uniforms.reset.value = true
      return
    }
    if (Math.random() < dt * amount * stack.bed * 6) burst(stack.spark(), 1)
    for (const event of events)
      burst(event, Math.ceil(amount * (event.type === 'snap' ? 10 : 22) * event.power))
    if (changed) uniforms.reset.value = true
    bind(targets[frame])
    frame = 1 - frame
    uniforms.delta.value = dt
    if (dt > 0) uniforms.flowScale.value = gasDelta / dt
    births.needsUpdate = true
    renderer.setRenderTarget(targets[frame])
    renderer.render(integrate, camera)
    data.fill(0)
    uniforms.reset.value = false
    bind(targets[frame])
    uniforms.height.value = renderer.domElement.height
    renderer.setRenderTarget(null)
    renderer.autoClear = false
    renderer.render(points, camera)
    renderer.autoClear = true
  }
  return { draw }
}
