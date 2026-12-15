import * as T from 'three'
import { createHearth, noiseVolume } from './hearth.js'
import { createSparks } from './sparks.js'
import { createFluid } from './fluid.js'
import { createStack } from './wood.js'
import grid from './grid.glsl'
import flame from './fire.glsl'
import light from './light.glsl'

export const scenes = ['Oak Hearth', 'Silver Birch']

const vertexShader = `
varying vec2 screen;
void main(){
    screen=uv;
    gl_Position=vec4(position.xy,0.,1.);
}`

export function createRenderer(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: false, antialias: false })
  const camera = new T.PerspectiveCamera(27.2, 16 / 9, 0.1, 12)
  camera.position.set(0, 1.35, 4.4)
  camera.lookAt(0, 0.942, 0)
  camera.updateMatrixWorld()
  const grain = noiseVolume()
  const hearth = new T.WebGLRenderTarget(1, 1)
  const fire = new T.WebGLRenderTarget(1, 1, {
    minFilter: T.LinearMipMapLinearFilter,
    generateMipmaps: true,
    depthBuffer: false,
  })
  const fluid = createFluid(renderer, grain, pass)
  const uniforms = {}
  for (const [key, value] of Object.entries({
    state: fluid.texture,
    lag: 0,
    bed: 1,
    grain,
    hearth: hearth.texture,
    fire: fire.texture,
    eye: camera.position,
    inverseView: new T.Matrix4(),
    time: 0,
    strength: 0,
    steps: 0,
    exposure: 1,
    flash: 0,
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
    composite = pass(light)
  const sparks = createSparks(hearth.texture)
  let current = -1,
    stack,
    model,
    previousTime = 0,
    lag = 0
  function draw(time, settings, flash, quality, pop) {
    const changed = current !== settings.scene
    if (changed) {
      stack = createStack(settings.scene)
      model?.dispose()
      model = createHearth(grain, settings.scene)
      previousTime = time
      lag = 0
    }
    const dt = time - previousTime
    previousTime = time
    const events = stack.tick(dt, settings)
    const moved = model.update(stack)
    const strength = settings.intensity / 100
    if (changed || moved) fluid.feed(stack)
    if (changed) fluid.prime(time, strength)
    lag += dt
    while (lag >= 1 / 32) {
      lag -= 1 / 32
      fluid.advance(time - lag, strength)
    }
    uniforms.lag.value = lag
    uniforms.bed.value = stack.bed
    for (const event of events) sparks.burst(event.x, Math.ceil(settings.sparks * 0.29 * event.power))
    const { scene, brightness } = settings
    const w = canvas.width,
      h = canvas.height
    const resized = w !== hearth.width || h !== hearth.height
    if (resized) {
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.fov = 27.2 * Math.min(1, 16 / 9 / camera.aspect)
      camera.updateProjectionMatrix()
      uniforms.inverseView.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse)
      hearth.setSize(w, h)
    }
    if (changed || resized || moved) {
      current = scene
      renderer.setRenderTarget(hearth)
      renderer.render(model.scene, camera)
    }
    const scale = Math.min(1, quality / Math.max(w, h * 1.45))
    fire.setSize(Math.round(w * scale), Math.round(h * scale))
    uniforms.time.value = time
    uniforms.strength.value = strength
    uniforms.steps.value = quality >= 900 ? 52 : quality >= 600 ? 35 : 22
    uniforms.flash.value = flash
    uniforms.exposure.value = 0.35 + brightness * 0.008
    uniforms.lod.value = Math.log2(fire.height / 540)
    renderer.setRenderTarget(fire)
    renderer.render(burn, camera)
    renderer.setRenderTarget(null)
    renderer.render(composite, camera)
    if (pop && stack.bed > 0) sparks.burst(pop.x, Math.ceil(settings.sparks * 0.14 * pop.power))
    sparks.draw(renderer, camera, time, settings, stack.bed)
    return { events, bed: stack.bed, canAdd: stack.canAdd(), fuel: stack.fuel() }
  }
  draw.add = () => stack.add()
  return draw
}
