import * as T from 'three'
import grid from './grid.glsl'
import solver from './solver.glsl'
import { MAX_PIECES } from './wood.js'

export function createFluid(renderer, grain, pass) {
  const half = renderer.extensions.has('EXT_color_buffer_float')
  const target = () =>
    new T.WebGLRenderTarget(480, 384, {
      depthBuffer: false,
      type: half ? T.HalfFloatType : T.UnsignedByteType,
    })
  const transported = target(),
    state = target(),
    advected = target(),
    sources = target(),
    pressure = [target(), target()]
  const uniforms = {}
  const bodies = () => Array.from({ length: MAX_PIECES }, () => new T.Vector4())
  for (const [key, value] of Object.entries({
    grain,
    transported: transported.texture,
    state: state.texture,
    pressure: pressure[0].texture,
    sources: sources.texture,
    centers: bodies(),
    axes: bodies(),
    burn: new Float32Array(MAX_PIECES),
    time: 0,
    count: 0,
    bed: 1,
    strength: 0.73,
  }))
    uniforms[key] = { value }
  const camera = new T.Camera()
  const shaders = {}
  for (const name of ['SOURCE', 'ADVECT', 'DIVERGENCE', 'JACOBI', 'PROJECT']) {
    shaders[name] = pass('#define ' + name + '\n' + grid + solver, uniforms)
  }
  shaders.TRANSPORT = pass('#define TRANSPORT\n#define ADVECT\n' + grid + solver, uniforms)
  function run(name, target) {
    renderer.setRenderTarget(target)
    renderer.render(shaders[name], camera)
  }
  function feed(stack) {
    let i = 0
    for (const log of stack.logs) {
      const p = log.body.position
      const axis = log.body.quaternion.vmult({ x: 1, y: 0, z: 0 })
      uniforms.centers.value[i].set(p.x, p.y, p.z, log.radius * Math.sqrt(log.remaining))
      uniforms.axes.value[i].set(axis.x, axis.y, axis.z, log.length * 0.5)
      uniforms.burn.value[i] = log.temperature * Math.min(1, log.remaining * 4.6)
      i++
    }
    uniforms.count.value = i
    uniforms.bed.value = stack.bed * Math.min(1, stack.fuel() * 23)
    run('SOURCE', sources)
  }
  function advance(time, strength) {
    uniforms.time.value = time
    uniforms.strength.value = strength
    uniforms.state.value = state.texture
    run('TRANSPORT', transported)
    run('ADVECT', advected)
    uniforms.state.value = advected.texture
    run('DIVERGENCE', pressure[0])
    for (let i = 0; i < 5; i++) {
      uniforms.pressure.value = pressure[i % 2].texture
      run('JACOBI', pressure[(i + 1) % 2])
    }
    uniforms.pressure.value = pressure[1].texture
    run('PROJECT', state)
  }
  function prime(time, strength) {
    renderer.setRenderTarget(state)
    renderer.setClearColor(new T.Color().setRGB(128 / 255, 128 / 255, 128 / 255), 0)
    renderer.clear()
    renderer.setClearColor(0x000000, 1)
    for (let i = 32; i >= 0; i--) advance(time - i / 32, strength)
  }
  return { texture: state.texture, feed, advance, prime }
}
