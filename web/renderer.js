import emberColor from './ember-color.glsl'
import { GLÖDBÄDD } from './scenes.js'
import { createGlod } from './glod.js'
import { createFronts } from './fronts.js'
import * as T from 'three'
import { createHearth, noiseVolume } from './hearth.js'
import { createSparks } from './sparks.js'
import { createFluid } from './fluid.js'
import { createStack } from './wood.js'
import grid from './grid.glsl'
import flame from './fire.glsl'
import smoke from './smoke.glsl'
import reconstruct from './reconstruct.glsl'
import lighting from './lighting.glsl'
import light from './light.glsl'
import probes from './probes.glsl'
import shadows from './shadows.glsl'

const vertexShader = `
varying vec2 screen;
void main(){
    screen=uv;
    gl_Position=vec4(position.xy,0.,1.);
}`

export function hearthCamera() {
  const camera = new T.PerspectiveCamera(29.6, 16 / 9, 0.1, 12)
  camera.position.set(0, 1.18, 4.4)
  camera.lookAt(0, 1.048, 0)
  camera.updateMatrixWorld()
  return camera
}

export function createRenderer(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: false, antialias: false })
  const camera = hearthCamera()
  const grain = noiseVolume()
  const hearth = new T.WebGLRenderTarget(1, 1, { count: 2 })
  for (const texture of hearth.textures) {
    texture.generateMipmaps = true
    texture.minFilter = T.LinearMipmapLinearFilter
  }
  const emitters = new T.WebGLRenderTarget(3, 2, { depthBuffer: false })
  const irradiance = new T.WebGLRenderTarget(1, 1, { depthBuffer: false })
  const rays = new T.WebGLRenderTarget(1, 1, { depthBuffer: false })
  const haze = new T.WebGLRenderTarget(1, 1, { depthBuffer: false })
  const fire = new T.WebGLRenderTarget(1, 1, {
    minFilter: T.LinearMipMapLinearFilter,
    generateMipmaps: true,
    depthBuffer: false,
  })
  const fluid = createFluid(renderer, grain, pass)
  const uniforms = {}
  for (const [key, value] of Object.entries({
    charcoalView: null,
    smoke: null,
    haze: null,
    onCoals: false,
    state: fluid.texture,
    species: fluid.species,
    exposed: null,
    lag: 0,
    bed: 1,
    bedHeat: null,
    grain,
    hearth: hearth.texture,
    surface: hearth.textures[1],
    probes: emitters.texture,
    irradiance: irradiance.texture,
    sources: fluid.sources,
    rays: rays.texture,
    fire: fire.texture,
    eye: camera.position,
    inverseView: new T.Matrix4(),
    viewProjection: new T.Matrix4(),
    time: 0,
    gasTime: 0,
    strength: 0,
    steps: 0,
    exposure: 1,
    flash: 0,
    popPoint: new T.Vector3(),
    lod: 0,
  }))
    uniforms[key] = { value }
  function pass(fragmentShader, params = uniforms) {
    return new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: params,
        depthTest: false,
        depthWrite: false,
      }),
    )
  }
  const burn = pass(grid + flame),
    traceSmoke = pass(grid + smoke),
    resolve = pass(reconstruct),
    composite = pass(grid + lighting + emberColor + light)
  const locate = pass(grid + probes),
    cast = pass(grid + lighting + shadows)
  const sparks = createSparks(hearth.texture, fluid, pass)
  let fronts, glod
  let flash = 0,
    gasTime = 0
  let current = -1,
    stack,
    model,
    previousTime = 0,
    lag = 0,
    heatAge = 0,
    burnAge = 0
  function draw(time, settings, quality) {
    const onCoals = settings.scene === GLÖDBÄDD
    if (current !== settings.scene) {
      if (glod && model) model.scene.remove(glod.occluder)
      model?.dispose()
      model = null
      glod?.dispose()
      glod = onCoals ? createGlod(renderer, grain, pass) : null
      stack = createStack(onCoals ? 0 : settings.scene, Math.random, glod?.bank)
      previousTime = time
      current = settings.scene
      uniforms.onCoals.value = onCoals
      uniforms.charcoalView.value = glod?.lit ?? null
    }
    const dt = time - previousTime
    previousTime = time
    const events = stack.tick(dt, settings)
    if (glod) {
      const loaded = stack.logs.size || stack.cinders.size
      const quiet = glod.draw(dt, settings, canvas.width, canvas.height, loaded)
      if (!loaded) {
        if (model) {
          model.scene.remove(glod.occluder)
          model.dispose()
          model = null
        }
        return { ...quiet, events, canAdd: stack.canAdd() }
      }
    }
    const changed = !model
    if (changed) {
      model = createHearth(grain, onCoals ? 0 : settings.scene, onCoals)
      if (glod) model.scene.add(glod.occluder)
      lag = flash = 0
    }
    const moved = model.update(stack, time)
    const strength = settings.intensity / 100
    if (changed || moved) fluid.feed(stack, changed, model.pieces)
    if (changed) {
      heatAge = burnAge = 0
      gasTime = time + Math.random() * 64
      fluid.prime(gasTime, strength)
    }
    const maxSteps = quality >= 600 ? 3 : quality >= 500 ? 2 : 1
    const gasDelta = Math.min(dt * 2.35, maxSteps / 32)
    gasTime += gasDelta
    lag += gasDelta
    while (lag >= 1 / 32) {
      lag -= 1 / 32
      fluid.advance(gasTime - lag, strength)
    }
    heatAge += dt
    burnAge += dt * settings.speed
    const heated = changed || moved || heatAge >= 0.12
    if (heated) {
      model.setScorchMap(fluid.updateScorch(heatAge, burnAge), fluid.slots)
      heatAge = burnAge = 0
    }
    uniforms.lag.value = lag
    uniforms.bed.value = stack.bed
    uniforms.bedHeat.value = fluid.updateBed(dt, stack.bed, changed)
    flash *= Math.exp(-dt * 13)
    for (const event of events) {
      flash = Math.max(flash, event.power * 0.26)
      uniforms.popPoint.value.set(event.x, event.y, event.z)
    }
    const { brightness } = settings
    const w = canvas.width,
      h = canvas.height
    const resized =
      changed ||
      w !== hearth.width ||
      h !== hearth.height ||
      (glod && !camera.quaternion.equals(glod.camera.quaternion))
    if (resized) {
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      if (glod) {
        camera.position.copy(glod.camera.position).multiplyScalar(0.5)
        camera.position.y += 0.018
        camera.quaternion.copy(glod.camera.quaternion)
        camera.fov = glod.camera.fov
      } else {
        camera.copy(hearthCamera())
        camera.aspect = w / h
        camera.fov = 29.6 * Math.min(1, 16 / 9 / camera.aspect)
      }
      camera.updateMatrixWorld()
      camera.updateProjectionMatrix()
      uniforms.inverseView.value.multiplyMatrices(
        camera.matrixWorld,
        camera.projectionMatrixInverse,
      )
      uniforms.viewProjection.value.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      )
      hearth.setSize(w, h)
    }
    if (heated || resized) {
      renderer.setRenderTarget(hearth)
      renderer.render(model.scene, camera)
    }
    const scale = Math.min(1, quality / Math.max(w, h * 1.45))
    fire.setSize(Math.round(w * scale), Math.round(h * scale))
    uniforms.time.value = time
    uniforms.gasTime.value = gasTime
    uniforms.strength.value = strength
    uniforms.steps.value = quality >= 900 ? 52 : quality >= 600 ? 35 : 22
    uniforms.flash.value = flash
    uniforms.exposure.value = 0.35 + brightness * 0.008
    uniforms.lod.value = Math.log2(fire.height / 540)
    irradiance.setSize(Math.ceil(fire.width / 3), Math.ceil(fire.height / 3))
    renderer.setRenderTarget(emitters)
    renderer.render(locate, camera)
    rays.setSize(fire.width, fire.height)
    uniforms.exposed.value = fluid.expose()
    renderer.setRenderTarget(rays)
    renderer.render(burn, camera)
    fronts ??= createFronts(uniforms)
    fronts(renderer, camera, rays, model.pieces)
    renderer.setRenderTarget(fire)
    renderer.render(resolve, camera)
    renderer.setRenderTarget(irradiance)
    renderer.render(cast, camera)
    uniforms.smoke.value = fluid.smoke
    uniforms.haze.value = fluid.smoke ? haze.texture : null
    if (fluid.smoke) {
      haze.setSize(Math.ceil(fire.width / 2), Math.ceil(fire.height / 2))
      renderer.setRenderTarget(haze)
      renderer.render(traceSmoke, camera)
    }
    renderer.setRenderTarget(null)
    renderer.render(composite, camera)
    glod?.drawAsh(dt, hearth.texture)
    sparks.draw(
      renderer,
      camera,
      dt,
      glod ? { ...settings, sparks: settings.sparks * stack.flamePower } : settings,
      stack,
      events,
      changed,
      gasDelta,
    )
    return {
      events,
      bed: stack.bed,
      airflow: glod?.bank.airflow,
      canAdd: stack.canAdd(),
      fuel: stack.fuel(),
      stage: stack.stage,
      capacity: stack.capacity,
      flamePower: stack.flamePower,
    }
  }
  draw.add = () => stack?.add()
  draw.fan = () => glod?.fan()
  // Sample the six light probes for sound without stalling the animation.
  const samples = new Uint8Array(24)
  let reading = false
  draw.samplePlume = async () => {
    if (glod && !stack?.flamePower) return 0.03
    if (reading) return
    reading = true
    const source = stack
    try {
      await renderer.readRenderTargetPixelsAsync(emitters, 0, 0, 3, 2, samples)
      if (source !== stack) return
      let heat = 0
      for (let i = 0; i < samples.length; i += 4) {
        const height = samples[i + 1] / 255
        const energy = samples[i + 3] / 255
        heat += height * energy
      }
      return heat
    } finally {
      reading = false
    }
  }
  return draw
}
