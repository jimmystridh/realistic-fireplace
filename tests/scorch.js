import * as T from 'three'
import { createStack, gratePitch } from '../web/wood.js'
import { createBank } from '../web/bank.js'
import { createHearth, noiseVolume, randomGenerator } from '../web/hearth.js'
import { createFluid } from '../web/fluid.js'
import { createFronts } from '../web/fronts.js'
import { hearthCamera } from '../web/renderer.js'
import grid from '../web/grid.glsl'
import solver from '../web/solver.glsl'
import fiber from '../web/fiber.glsl'

function readField(renderer, target, attachment = 0) {
  const { width, height, texture } = target
  const Data = texture.type === T.HalfFloatType ? Uint16Array : Uint8Array
  const data = new Data(width * height * 4)
  renderer.readRenderTargetPixels(target, 0, 0, width, height, data, undefined, attachment)
  return data
}

function checkVapor(renderer, fluid, log) {
  // Compare the same surface on an intact log and its right half. A different
  // piece at precisely that location should release gas from different pores.
  const body = { position: new T.Vector3(0, 0.6, 0), quaternion: log.body.quaternion.clone() }
  body.quaternion.set(0, 0, 0, 1)
  function release(length, offset, seed) {
    body.position.x = offset
    const piece = { ...log, length, offset, body, seed, zones: [log.zones[0]] }
    fluid.feed({ logs: [piece], bed: 0, fuel: () => 1 }, true)
    return readField(renderer, renderer.getRenderTarget())
  }
  function sample(field) {
    // Inside the right half, at least 12 cm from either end of the cut.
    return field.filter((_, i) => i % 4 === 0 && (i / 4) % 80 >= 43 && (i / 4) % 80 < 62)
  }
  const intact = release(2, 0, log.seed)
  const half = release(1, 0.5, log.seed)
  const whole = sample(intact)
  const split = sample(half)
  const other = sample(release(1, 0.5, log.seed + 0.27))
  const changes = (field) => field.filter((v, i) => Math.abs(v - whole[i]) > 1).length
  if (changes(other) < 100 || changes(split) > 0.01 * changes(other))
    throw Error('Vapor release failed to follow the original wood grain')

  // Sample the horizontal push 2 cm below the axis, including across the new cut.
  function bend(field, x, z, channel) {
    const pixel = (14 + 64 * Math.floor(z / 6)) * 480 + (z % 6) * 80 + x
    const raw = field[4 * pixel + channel]
    return (field instanceof Uint16Array ? T.DataUtils.fromHalfFloat(raw) : raw / 255) - 128 / 255
  }
  if (
    bend(intact, 40, 20, 3) < 0.06 ||
    bend(intact, 40, 15, 3) > -0.06 ||
    Math.abs(bend(intact, 40, 30, 3)) > 0.002 ||
    bend(intact, 65, 18, 2) < 0.04 ||
    Math.abs(bend(intact, 39, 18, 2)) > 0.002 ||
    bend(half, 39, 18, 2) > -0.04
  )
    throw Error('Flames should bend around both faces and the exposed ends of split wood')

  // Lift the same pores from just above the grate to the top of the stack.
  // In the lower layer the inlet is left of the central bar. Higher up it
  // bends left, bringing the next inlet over the bar.
  function layer(row) {
    body.position.y = (row + 0.5) * 0.04
    const field = release(2, 0, log.seed)
    return (x) => {
      const column = Math.floor((x + 1.6) / 0.04)
      let total = 0
      for (let z = 0; z < 36; z++) {
        const pixel = (row + 64 * Math.floor(z / 6)) * 480 + (z % 6) * 80 + column
        const red = field[4 * pixel]
        total += field instanceof Uint16Array ? T.DataUtils.fromHalfFloat(red) : red / 255
      }
      return total
    }
  }
  const low = layer(6)
  const high = layer(25)
  const gap = -gratePitch / 2
  if (!(high(0) > low(0) && low(gap) > high(gap)))
    throw Error('Expected the grate draft to bend toward the chimney')
}

function checkUpdraft(renderer, pass) {
  const data = new Uint8Array(480 * 384 * 4)
  for (let i = 0; i < data.length; i += 4) {
    const row = Math.floor(i / (480 * 4)) % 64
    data[i + 1] = row < 20 ? 112 : 144
    data[i + 3] = row < 25 ? 64 : 128
  }
  const gas = new T.DataTexture(data, 480, 384)
  gas.needsUpdate = true
  const sample = pass('#define FLUX\n' + grid + solver, { state: { value: gas } })
  const target = new T.WebGLRenderTarget(1, 16, { depthBuffer: false })
  renderer.setRenderTarget(target)
  renderer.render(sample, new T.Camera())
  const flux = readField(renderer, target).filter((_, i) => i % 4 === 0)
  if (flux[5] || !flux[6] || Math.abs(flux[11] / flux[6] - 4) > 0.15)
    throw Error(`Updraft should exclude downdrafts and scale with squared heat: ${flux}`)
  renderer.setRenderTarget(null)
  sample.geometry.dispose()
  sample.material.dispose()
  gas.dispose()
  target.dispose()
}

function checkExposure(renderer, fluid) {
  const gas = renderer.getRenderTarget()
  const read = (target) => readField(renderer, target)
  const before = read(gas)
  fluid.expose()
  const exposure = renderer.getRenderTarget()
  const fields = read(exposure)
  if (!fields.some((v, i) => i % 4 === 2 && v && fields[i + 1]))
    throw Error('Expected hot soot in the exposure')
  if (read(gas).some((v, i) => v !== before[i])) throw Error('Camera exposure changed the gas')
  fluid.advance(1.86 + 1 / 32, 0.73)
  fluid.expose()
  if (!read(renderer.getRenderTarget()).some((v, i) => i % 4 === 3 && v !== fields[i]))
    throw Error('Expected a new exposure after advancing the gas')
}

function checkExpansion(renderer, pass) {
  // Keep the gas still and hot in all three samples. Only the amount of
  // fuel burning this step should change the pressure residual.
  const gas = new T.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1)
  const reactions = new Uint8Array(12)
  reactions[7] = 128
  reactions[11] = 255
  const species = new T.DataTexture(reactions, 3, 1)
  gas.needsUpdate = species.needsUpdate = true
  const sample = pass('#define DIVERGENCE\n' + grid + solver, {
    state: { value: gas },
    species: { value: species },
  })
  const target = new T.WebGLRenderTarget(3, 1, { depthBuffer: false })
  renderer.setRenderTarget(target)
  renderer.render(sample, new T.Camera())
  const residual = readField(renderer, target).filter((_, i) => i % 4 === 1)
  renderer.setRenderTarget(null)
  sample.geometry.dispose()
  sample.material.dispose()
  gas.dispose()
  species.dispose()
  target.dispose()
  if (residual[0] !== 128 || residual[1] >= residual[0] || residual[2] >= residual[1])
    throw Error(`Expected expansion proportional to fuel burned, got ${residual}`)
}

function checkShear(renderer, pass) {
  // A nearly still crosswind at the center of a rising column, with hot
  // gas just above and to its right. Reverse only the surrounding wind.
  const width = 480
  const height = 384
  const data = new Uint8Array(width * height * 4)
  const state = new T.DataTexture(data, width, height)
  state.minFilter = state.magFilter = T.LinearFilter
  const sample = pass('#define EXPOSE\n' + grid + solver, {
    state: { value: state },
    species: { value: state },
  })
  const target = new T.WebGLRenderTarget(width, height, { depthBuffer: false })
  const pixel = (x, y) => 4 * (y * width + x)
  function exposure(wind) {
    for (let y = 35; y <= 53; y++) {
      for (let x = 33; x <= 47; x++) {
        const hot = y >= 45 && x > 40
        data.set([y === 44 ? 128 : 128 + wind, 208, 128, hot ? 255 : 16], pixel(x, y))
      }
    }
    state.needsUpdate = true
    renderer.setRenderTarget(target)
    renderer.render(sample, new T.Camera())
    return readField(renderer, target)[pixel(40, 44) + 3]
  }
  const toward = exposure(36)
  const away = exposure(-36)
  renderer.setRenderTarget(null)
  sample.geometry.dispose()
  sample.material.dispose()
  state.dispose()
  target.dispose()
  if (toward <= away + 20) throw Error(`Exposure ignored the surrounding flow: ${toward} vs ${away}`)
}

function checkCoalBed(renderer, fluid) {
  function sample(elapsed, power, reset = false) {
    fluid.updateBed(elapsed, power, reset)
    return readField(renderer, renderer.getRenderTarget())
  }
  const hot = sample(0, 1, true)
  if (new Set(hot.filter((_, i) => i % 4 === 1)).size < 16)
    throw Error('Expected local variation across the coal bed')
  const cooling = sample(1 / 30, 0.25)
  const sum = (field, channel) => field.reduce((n, v, i) => n + (i % 4 === channel ? v : 0), 0)
  const draft = sum(cooling, 0) / sum(hot, 0)
  const flux = sum(cooling, 1) / sum(hot, 1)
  if (!(0.25 < flux && flux < draft && draft < 1))
    throw Error('Local heat should respond faster than the broad glow')
  if (sample(0, 0).some(Boolean)) throw Error('Burnout left heat in the coal bed')
  if (sample(0, 1, true).some((v, i) => v !== hot[i]))
    throw Error('Reset inherited heat from the previous scene')
}

function checkFissures(renderer, pass, grain) {
  const sample = pass(
    fiber +
      `
      varying vec2 screen;
      void main(){
        float angle=(screen.y-.5)*6.2831853;
        vec3 p=vec3(2.*screen.x-1.,.2*sin(angle),.2*cos(angle));
        float seed=.372;
        vec4 fresh=fibers(p,seed,vec2(0.));
        vec4 charred=fibers(p,seed,vec2(.72,.1));
        vec4 old=fibers(p,seed,vec2(1.,.6));
        vec3 above=vec3(p.x,.0000001,-.2);
        vec3 below=above*vec3(1.,-1.,1.);
        vec4 a=fibers(above,seed,vec2(1.));
        vec4 b=fibers(below,seed,vec2(1.));
        float seam=length(a-b)+length(splitRelief(above,seed,a)-splitRelief(below,seed,b));
        gl_FragColor=vec4(1.-fresh.x,1.-charred.x,1.-old.x,seam);
      }`,
    { grain: { value: grain } },
  )
  const target = new T.WebGLRenderTarget(384, 192, { depthBuffer: false })
  renderer.setRenderTarget(target)
  renderer.render(sample, new T.Camera())
  const data = readField(renderer, target)
  const total = [0, 0, 0]
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] > data[i + 1] || data[i + 1] > data[i + 2])
      throw Error('A crack closed as carbon and ash accumulated')
    if (data[i + 3] > 4) throw Error('The grain does not meet at the back of the log')
    for (let j = 0; j < 3; j++) total[j] += data[i + j]
  }
  const [fresh, charred, old] = total
  if (!(fresh < charred && charred < old && old < target.width * target.height * 128))
    throw Error(`Expected widening cracks separated by intact wood, got ${total}`)
  renderer.setRenderTarget(null)
  sample.geometry.dispose()
  sample.material.dispose()
  target.dispose()
}

function checkErosion(renderer, camera, model, slots) {
  // Isolate one log so that only its changing silhouette affects coverage.
  const wood = model.pieces.values().next().value
  const target = new T.WebGLRenderTarget(640, 360, { count: 2 })
  const history = new T.DataTexture(new Uint8Array(4), 1, 1)
  model.setScorchMap(history, slots)
  renderer.setClearColor(0, 0)
  function coverage(amount) {
    history.image.data.fill(amount)
    history.needsUpdate = true
    renderer.setRenderTarget(target)
    renderer.render(wood, camera)
    return readField(renderer, target).filter((v, i) => i % 4 === 3 && v).length
  }
  const cold = coverage(0)
  const worn = coverage(255)
  if (!(worn > cold * 0.6 && worn < cold * 0.98))
    throw Error(`Unexpected change in log silhouette from ${cold} pixels to ${worn}`)

  // Isolate light from the pores by removing the heat history and charring.
  const { profile, outlets } = wood.material.uniforms
  const originalProfile = profile.value
  const originalOutlets = outlets.value
  profile.value = originalProfile.map((v, i) => (i % 4 === 0 ? 1 : i % 4 === 3 ? v : 0))
  function glowingPixels(power) {
    outlets.value = originalOutlets.map((v, i) => (i % 4 === 3 ? power : v))
    coverage(0)
    return readField(renderer, target, 1).filter((v, i) => i % 4 === 2 && v).length
  }
  const dark = glowingPixels(0)
  const lit = glowingPixels(0.65)
  if (dark || lit < 10 || lit > cold * 0.5)
    throw Error(`Expected localized glowing grain at open vents, got ${dark} cold and ${lit} hot pixels`)
  profile.value = originalProfile
  outlets.value = originalOutlets
  renderer.setClearColor(0, 1)
  renderer.setRenderTarget(null)
  history.dispose()
  target.dispose()
}

function checkCoalFit(model) {
  const bounds = new T.Box3()
  const point = new T.Vector3()
  model.scene.traverse((part) => {
    if (!part.isMesh || part.isInstancedMesh) return
    const { position, typeId } = part.geometry.attributes
    for (let i = 0; i < typeId.count; i++) {
      if (typeId.getX(i) === 1) bounds.expandByPoint(point.fromBufferAttribute(position, i))
    }
  })
  if (
    bounds.isEmpty() ||
    bounds.max.y > 0.1961 ||
    bounds.max.z > 0.65 ||
    bounds.min.x < -1.651 ||
    bounds.max.x > 1.651
  )
    throw Error(`Coals must sit below the stack and behind the rail: ${JSON.stringify(bounds)}`)
}

function checkFronts(renderer, stack, grain, fluid) {
  const model = createHearth(grain, 0)
  checkCoalFit(model)
  model.update(stack, 0)
  fluid.feed(stack, false)
  const closed = readField(renderer, renderer.getRenderTarget())
  fluid.feed(stack, false, model.pieces)
  const open = readField(renderer, renderer.getRenderTarget())
  if (!open.some((value, i) => i % 4 === 0 && value > closed[i] && open[i + 1] === 0))
    throw Error('Expected additional vapor outside the open ends')
  if (open.some((value, i) => i % 4 === 1 && value !== closed[i]))
    throw Error('End vents changed the solid fraction of the wood')
  const camera = hearthCamera()
  checkErosion(renderer, camera, model, fluid.slots)
  const hearth = new T.DataTexture(new Uint8Array(4), 1, 1)
  const target = new T.WebGLRenderTarget(320, 180, { depthBuffer: false })
  const draw = createFronts({
    state: { value: fluid.texture },
    sources: { value: fluid.sources },
    hearth: { value: hearth },
    grain: { value: grain },
    gasTime: { value: 1.86 },
    strength: { value: 0.73 },
  })
  const count = (depth) => {
    hearth.image.data[3] = depth
    hearth.needsUpdate = true
    renderer.setRenderTarget(target)
    renderer.clear()
    draw(renderer, camera, target, model.pieces)
    const bytes = new Uint8Array(target.width * target.height * 4)
    renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, bytes)
    return bytes.filter((v, i) => i % 4 === 0 && v > 16).length
  }
  const visible = count(0)
  const hidden = count(255)
  const log = [...stack.logs][0]
  const end = model.pieces.get(log).userData.ends[1]
  const previous = end.world.clone()
  const previousRotation = log.body.quaternion.clone()
  log.body.quaternion.setFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 2)
  model.update(stack, 1)
  if (end.world.distanceTo(previous) < 0.5 || end.direction.z > -0.99)
    throw Error('Cut vent failed to turn with the log')
  log.body.quaternion.copy(previousRotation)
  renderer.setRenderTarget(null)
  target.dispose()
  hearth.dispose()
  model.dispose()
  if (visible < 50 || hidden !== 0)
    throw Error(`Unexpected flame pixels: ${visible} visible, ${hidden} behind wood`)
}

function checkSmoke(renderer, fluid) {
  const bank = createBank(randomGenerator(23))
  const stack = createStack(0, randomGenerator(19), bank)
  const controls = { draft: 65, intensity: 73, speed: 1 }
  stack.add()
  fluid.feed(stack, true)
  if (fluid.smoke) throw Error('Cold wood emitted smoke while being carried')
  for (let i = 0; i < 180; i++) {
    bank.advance(.1,.65)
    stack.tick(.1,controls)
  }
  fluid.feed(stack, false)
  fluid.prime(2, .73)
  const target = renderer.getRenderTarget()
  if (!fluid.smoke || target.texture !== fluid.smoke) throw Error('Missing smoke field')
  const values = readField(renderer,target)
  let rising = 0
  for(let i=0;i<values.length;i+=4){
    const row = Math.floor(i / 4 / target.width) % 64
    if(row>20 && values[i]>0) rising++
  }
  if(rising < 20) throw Error('Expected smoke above drying wood')
  for(const log of stack.logs) for(const zone of log.zones) zone.smoke=0
  fluid.feed(stack,false)
  for(let i=0;i<97;i++) fluid.advance(2+i/32,.73)
  if(fluid.smoke) throw Error('Smoke pass still active after the plume dispersed')
}

// Read the real heat atlas before and after a fracture with no intervening
// combustion. Only the fragment transforms should change.
export function checkScorch() {
  const renderer = new T.WebGLRenderer()
  const stack = createStack(0, randomGenerator(321))
  const pass = (fragmentShader, uniforms) =>
    new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        uniforms,
        fragmentShader,
        vertexShader: 'varying vec2 screen; void main(){screen=uv;gl_Position=vec4(position.xy,0.,1.);}',
      }),
    )
  const grain = noiseVolume()
  const fluid = createFluid(renderer, grain, pass)
  const read = (elapsed, seconds) => {
    fluid.updateScorch(elapsed, seconds)
    const target = renderer.getRenderTarget()
    const bytes = new Uint8Array(target.width * target.height * 4)
    renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, bytes)
    return bytes
  }
  checkUpdraft(renderer, pass)
  checkExpansion(renderer, pass)
  checkShear(renderer, pass)
  checkFissures(renderer, pass, grain)
  checkVapor(renderer, fluid, [...stack.logs][0])
  fluid.feed(stack, true)
  fluid.prime(1.86, 0.73)
  checkExposure(renderer, fluid)
  checkCoalBed(renderer, fluid)
  checkFronts(renderer, stack, grain, fluid)
  fluid.feed(stack, true)
  const cold = read(0, 0)
  // Hold the heat field steady and compare one second of burn at two step sizes.
  for (let i = 0; i < 60; i++) fluid.updateScorch(0, 1 / 60)
  const gradual = read(0, 0)
  fluid.feed(stack, true)
  read(0, 0)
  const single = read(0, 1)
  function growth(field, channel) {
    let total = 0
    for (let i = channel; i < field.length; i += 4) {
      total += field[i] - cold[i]
      if (channel === 2) total += (field[i + 1] - cold[i + 1]) / 255
    }
    return total
  }
  for (const channel of [1, 2]) {
    const ratio = growth(gradual, channel) / growth(single, channel)
    if (!(ratio > 0.93 && ratio < 1.07))
      throw Error(`Burn depends on step size in channel ${channel}: ${ratio}`)
  }
  fluid.feed(stack, true)
  read(0, 0)
  const burned = read(0.5, 44)
  const before = new Map(fluid.slots)
  const settings = { intensity: 73, speed: 30, auto: 0 }
  for (let i = 0; i < 450; i++) {
    if (stack.tick(1 / 30, settings).some((e) => e.type === 'break')) break
  }
  const piece = [...stack.logs].find((log) => log.fragment)
  if (!piece) throw new Error('test needs a fractured log')
  fluid.feed(stack, false)
  const after = read(0, 0)
  const index = before.get(piece.trunk)
  const strip = renderer.getRenderTarget().width * 128 * 4
  let charred = 0,
    ash = 0,
    lost = 0
  for (let i = strip * index; i < strip * (index + 1); i += 4) {
    if (burned[i + 1] > cold[i + 1]) charred++
    if (burned[i + 2] > cold[i + 2]) ash++
    if (
      burned[i + 1] !== after[i + 1] ||
      burned[i + 2] !== after[i + 2] ||
      burned[i + 3] !== after[i + 3]
    )
      lost++
  }
  const sameSlot = fluid.slots.get(piece.trunk) === index
  for (let i = 0; i < 350 && stack.logs.size; i++) stack.tick(0.1, settings)
  if (stack.logs.size) throw new Error('expected the original wood to burn away')
  if (!stack.add()) throw new Error('expected to add replacement wood')
  const model = createHearth(grain, 0)
  model.update(stack, 0)
  const replacementLog = [...stack.logs][0]
  if (!replacementLog.carry || model.pieces.get(replacementLog).userData.vents.some((v) => v.heat !== 0))
    throw Error('Carried wood must have no active vents')
  model.dispose()
  fluid.feed(stack, false)
  const replacement = read(0, 0)
  const fresh = replacement.subarray(0, strip).every((v, i) => i % 4 !== 1 || v < 12)
  checkSmoke(renderer, fluid)
  renderer.dispose()
  renderer.forceContextLoss()
  return { charred, ash, lost, sameSlot, fresh }
}
