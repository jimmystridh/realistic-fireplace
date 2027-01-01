import * as T from 'three'
import grid from './grid.glsl'
import scorch from './scorch.glsl'
import embers from './embers.glsl'
import solver from './solver.glsl'
import { MAX_PIECES, gratePitch, cutDepth, secondDepth, splitAngle } from './wood.js'

export function createFluid(renderer, grain, pass) {
  const half = renderer.extensions.has('EXT_color_buffer_float')
  const target = (count = 1) =>
    new T.WebGLRenderTarget(480, 384, {
      depthBuffer: false,
      count,
      type: half ? T.HalfFloatType : T.UnsignedByteType,
    })
  const transported = target(2),
    state = target(2),
    advected = target(2),
    sources = target(2),
    pressure = [target(), target()]
  const heat = Array.from(
    { length: 2 },
    () =>
      new T.WebGLRenderTarget(64, 128 * MAX_PIECES, {
        depthBuffer: false,
        wrapS: T.RepeatWrapping,
        type: T.UnsignedByteType,
      }),
  )
  const slots = new Map()
  const profile = new T.DataTexture(new Uint8Array(MAX_PIECES * 16 * 4), 16, MAX_PIECES)
  const drying = new T.DataTexture(new Uint8Array(MAX_PIECES * 16), 16, MAX_PIECES, T.RedFormat)
  drying.magFilter = drying.minFilter = T.LinearFilter
  const fumes = [target(), target()]
  let smokeLife = 0
  profile.minFilter = profile.magFilter = T.LinearFilter
  const uniforms = { profile: { value: profile } }
  const bodies = () => Array.from({ length: MAX_PIECES }, () => new T.Vector4())
  for (const [key, value] of Object.entries({
    grain,
    drying,
    previousSmoke: null,
    smokeSource: sources.textures[1],
    gratePitch,
    strips: bodies(),
    seeds: new Float32Array(MAX_PIECES),
    fresh: new Float32Array(MAX_PIECES),
    elapsed: 0,
    burnSeconds: 0,
    roundingPhase: 0,
    history: heat[0].texture,
    previousBed: null,
    bedPower: 1,
    resetBed: false,
    gas: state.texture,
    updraft: null,
    transported: transported.texture,
    species: state.textures[1],
    movedSpecies: transported.textures[1],
    state: state.texture,
    pressure: pressure[0].texture,
    sources: sources.texture,
    centers: bodies(),
    axes: bodies(),
    endPorts: Array.from({ length: 2 * MAX_PIECES }, () => new T.Vector4()),
    firstCut: bodies(),
    secondCut: bodies(),
    sections: new Float32Array(MAX_PIECES),
    time: 0,
    count: 0,
    bed: 1,
    strength: 0.73,
  }))
    uniforms[key] = { value }
  const camera = new T.Camera()
  const shaders = { SCORCH: pass(grid + scorch, uniforms) }
  for (const name of ['SOURCE', 'ADVECT', 'DIVERGENCE', 'JACOBI', 'PROJECT']) {
    shaders[name] = pass('#define ' + name + '\n' + grid + solver, uniforms)
  }
  shaders.TRANSPORT = pass('#define TRANSPORT\n#define ADVECT\n' + grid + solver, uniforms)
  function run(name, target) {
    renderer.setRenderTarget(target)
    renderer.render(shaders[name], camera)
  }
  function feed(stack, reset, pieces) {
    const wasSmoking = smokeLife > 0
    if (reset) smokeLife = 0
    if (reset) slots.clear()
    const active = new Set([...stack.logs].map((log) => log.trunk))
    for (const id of slots.keys()) if (!active.has(id)) slots.delete(id)
    const used = new Set(slots.values())
    const added = new Set()
    for (const id of active) {
      if (slots.has(id)) continue
      let slot = 0
      while (used.has(slot)) slot++
      used.add(slot)
      slots.set(id, slot)
      added.add(id)
    }
    let i = 0
    for (const log of stack.logs) {
      uniforms.seeds.value[i] = log.seed
      uniforms.fresh.value[i] = Number(added.has(log.trunk))
      uniforms.strips.value[i].set(slots.get(log.trunk), log.originalLength, log.offset, log.face)
      const p = log.body.position
      const axis = log.body.quaternion.vmult({ x: 1, y: 0, z: 0 })
      uniforms.centers.value[i].set(p.x, p.y, p.z, log.radius)
      uniforms.axes.value[i].set(axis.x, axis.y, axis.z, log.length * 0.5)
      const ends = pieces?.get(log).userData.ends
      for (let side = 0; side < 2; side++) {
        const port = uniforms.endPorts.value[2 * i + side]
        const end = ends?.[side]
        if (end) port.set(end.world.x, end.world.y, end.world.z, end.heat)
        else port.set(0, 0, 0, 0)
      }
      const plane = (angle) =>
        log.body.quaternion.vmult({ x: 0, y: Math.sin(angle), z: Math.cos(angle) })
      const first = plane(log.face),
        second = plane(log.face - splitAngle)
      uniforms.firstCut.value[i].set(first.x, first.y, first.z, cutDepth)
      uniforms.secondCut.value[i].set(second.x, second.y, second.z, secondDepth)
      uniforms.sections.value[i] = log.zones.length
      for (const [j, z] of log.zones.entries()) {
        const offset = 4 * (16 * i + j)
        drying.image.data[offset / 4] = Math.round(255 * z.smoke)
        if (z.smoke > 0.01) smokeLife = 3
        profile.image.data[offset] = Math.round(255 * z.width)
        profile.image.data[offset + 2] = Math.round(255 * z.temperature * (1 - z.water))
        profile.image.data[offset + 3] = Math.round(255 * z.fuel)
        profile.image.data[offset + 1] = Math.round(
          255 *
            Math.min(1, z.flame * z.temperature * (1 - z.water * 0.86) + 0.48 * z.pilot) *
            Math.min(1, z.fuel * 4.6),
        )
      }
      i++
    }
    if (!wasSmoking && smokeLife > 0) {
      renderer.setRenderTarget(fumes[0])
      renderer.clear()
    }
    profile.needsUpdate = true
    drying.needsUpdate = true
    uniforms.count.value = i
    uniforms.bed.value = stack.bed * Math.min(1, stack.fuel() * 23)
    const bed = uniforms.bed.value
    uniforms.bed.value *= Math.min(1, stack.flamePower ?? 1)
    run('SOURCE', sources)
    uniforms.bed.value = bed
  }
  function updateScorch(elapsed, seconds) {
    uniforms.elapsed.value = elapsed
    uniforms.burnSeconds.value = seconds
    if (seconds > 0) uniforms.roundingPhase.value = (uniforms.roundingPhase.value + 0.618033989) % 1
    uniforms.history.value = heat[0].texture
    run('SCORCH', heat[1])
    heat.reverse()
    uniforms.fresh.value.fill(0)
    return heat[0].texture
  }
  let bedMaps
  function updateBed(elapsed, power, reset) {
    if (!bedMaps) {
      bedMaps = Array.from(
        { length: 2 },
        () =>
          new T.WebGLRenderTarget(64, 32, {
            depthBuffer: false,
            generateMipmaps: true,
            minFilter: T.LinearMipmapLinearFilter,
          }),
      )
      shaders.EMBERS = pass(grid + embers, uniforms)
    }
    if (!reset && !elapsed && power === uniforms.bedPower.value) return bedMaps[0].texture
    uniforms.bedPower.value = power
    uniforms.resetBed.value = reset || power === 0
    uniforms.elapsed.value = elapsed
    uniforms.species.value = state.textures[1]
    uniforms.previousBed.value = uniforms.resetBed.value ? null : bedMaps[0].texture
    run('EMBERS', bedMaps[1])
    bedMaps.reverse()
    return bedMaps[0].texture
  }
  let exposureDirty = true
  let updraft
  function measureUpdraft() {
    if (!updraft) {
      updraft = new T.WebGLRenderTarget(1, 16, { depthBuffer: false })
      shaders.FLUX = pass('#define FLUX\n' + grid + solver, uniforms)
      uniforms.updraft.value = updraft.texture
    }
    uniforms.state.value = state.texture
    run('FLUX', updraft)
  }
  function advance(time, strength) {
    uniforms.time.value = time
    uniforms.strength.value = strength
    uniforms.species.value = state.textures[1]
    measureUpdraft()
    run('TRANSPORT', transported)
    run('ADVECT', advected)
    uniforms.state.value = advected.texture
    uniforms.species.value = advected.textures[1]
    run('DIVERGENCE', pressure[0])
    for (let i = 0; i < 5; i++) {
      uniforms.pressure.value = pressure[i % 2].texture
      run('JACOBI', pressure[(i + 1) % 2])
    }
    uniforms.pressure.value = pressure[1].texture
    run('PROJECT', state)
    if (smokeLife > 0) {
      shaders.SMOKE ??= pass('#define SMOKE\n' + grid + solver, uniforms)
      uniforms.state.value = state.texture
      uniforms.previousSmoke.value = fumes[0].texture
      run('SMOKE', fumes[1])
      fumes.reverse()
      smokeLife -= 1 / 32
    }
    exposureDirty = true
  }
  // Projection finishes before the camera samples the gas. Its scratch
  // buffer is free until DIVERGENCE overwrites it on the next step.
  function expose() {
    if (!exposureDirty) return pressure[0].texture
    uniforms.state.value = state.texture
    uniforms.species.value = state.textures[1]
    shaders.EXPOSE ??= pass('#define EXPOSE\n' + grid + solver, uniforms)
    run('EXPOSE', pressure[0])
    exposureDirty = false
    return pressure[0].texture
  }
  function prime(time, strength) {
    renderer.setRenderTarget(fumes[0])
    renderer.clear()
    renderer.setRenderTarget(state)
    renderer.setClearColor(new T.Color().setRGB(128 / 255, 128 / 255, 128 / 255), 0)
    renderer.clear()
    const gl = renderer.getContext()
    gl.clearBufferfv(gl.COLOR, 1, new Float32Array(4))
    renderer.setClearColor(0x000000, 1)
    for (let i = 32; i >= 0; i--) advance(time - i / 32, strength)
  }
  return {
    get smoke() {
      return smokeLife > 0 ? fumes[0].texture : null
    },
    sources: sources.texture,
    texture: state.texture,
    species: state.textures[1],
    feed,
    expose,
    updateScorch,
    updateBed,
    slots,
    advance,
    prime,
  }
}
