import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import fragmentShader from './material.glsl'

export function randomGenerator(start) {
  let state = start
  return () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
}

export function noiseVolume() {
  const random = randomGenerator(2307)
  const data = Uint8Array.from({ length: 64 ** 3 * 4 }, () => random() * 256)
  const noise = new T.Data3DTexture(data, 64, 64, 64)
  noise.minFilter = noise.magFilter = T.LinearFilter
  noise.wrapS = noise.wrapT = noise.wrapR = T.RepeatWrapping
  noise.needsUpdate = true
  return noise
}

const vertexShader = `
attribute float typeId, variation;
attribute vec3 grainPoint;
uniform float offsetX;
varying vec3 world, local, norm;
varying float kind,seed;
void main(){
    world=(modelMatrix*vec4(position,1.)).xyz;
    local=grainPoint+vec3(offsetX,0.,0.);
    norm=mat3(modelMatrix)*(normal/vec3(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz),length(modelMatrix[2].xyz)));
    kind=typeId;
    seed=variation;
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`

export function createHearth(noise, sceneId) {
  const scene = new T.Scene()
  const random = randomGenerator(42 + sceneId)
  const chunks = []
  const pieces = new Map()
  function material(offsetX = 0) {
    return new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        grain: { value: noise },
        birch: { value: sceneId },
        offsetX: { value: offsetX },
        charring: { value: 1 },
        remaining: { value: 1 },
      },
    })
  }
  function attributes(geo, kind, seed) {
    const count = geo.attributes.position.count
    geo.setAttribute('typeId', new T.BufferAttribute(new Float32Array(count).fill(kind), 1))
    geo.setAttribute('variation', new T.BufferAttribute(new Float32Array(count).fill(seed), 1))
    geo.setAttribute('grainPoint', geo.attributes.position.clone())
  }
  function mesh(geo, kind, x, y, z, rz = 0, ry = 0) {
    if (geo.index) geo = geo.toNonIndexed()
    attributes(geo, kind, random())
    geo.rotateZ(rz).rotateY(ry).translate(x, y, z)
    chunks.push(geo)
  }
  function logMesh(log) {
    const { length, radius, seed, offset } = log
    const geo = new T.CylinderGeometry(radius, radius, length, 64, 96).rotateZ(Math.PI / 2)
    const pos = geo.attributes.position
    const phase = seed * 20
    const jitter = randomGenerator(1 + Math.floor(seed * 100000))
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i) + offset,
        v = pos.getY(i),
        w = pos.getZ(i),
        a = Math.atan2(v, w)
      const k =
        1 +
        0.052 * Math.sin(5 * a + phase + u) +
        0.044 * Math.sin(8 * a + u * 2) +
        0.019 * Math.sin(a * 33 + phase + u * 4) +
        0.027 * Math.sin(u * 11 + phase + a * 3) +
        0.033 * jitter()
      const split = log.fragment ? 0.038 * Math.sin(54 * v + phase) * Math.cos(22 * w) : 0
      pos.setXYZ(
        i,
        u - offset + 0.008 * jitter() + 0.019 * Math.sin(20 * w + phase) + split,
        v * k + 0.011 * Math.sin(u * 5 + phase),
        w * k,
      )
    }
    geo.computeVertexNormals()
    attributes(geo, 0, seed)
    const part = new T.Mesh(geo, material(offset))
    scene.add(part)
    pieces.set(log, part)
    return part
  }
  mesh(new T.BoxGeometry(5, 4, 0.1), 2, 0, 1, -1.05)
  for (const s of [-1, 1]) mesh(new T.BoxGeometry(0.1, 4, 3), 2, s * 1.72, 1, 0)
  mesh(new T.BoxGeometry(4, 0.05, 3), 2, 0, 0.01, 0)
  for (let i = 0; i < 960; i++) {
    const x = (random() - 0.5) * 3.3,
      z = random() * 1.5 - 0.59
    const r = 0.026 + random() ** 2 * 0.078
    const geo = new T.DodecahedronGeometry(r, 1)
    geo.scale(1.3, 0.35 + random() * 0.43, 0.91)
    mesh(geo, 1, x, 0.058 + 0.098 * random() + r * 0.24, z, random(), random() * 5)
  }
  mesh(new T.BoxGeometry(2.97, 0.052, 0.082), 3, 0, 0.189, 0.77)
  for (let i = -3; i <= 3; i++) {
    mesh(new T.BoxGeometry(0.049, 0.054, 1.45), 3, i * 0.463, 0.185, 0.1)
    mesh(new T.BoxGeometry(0.055, 0.327, 0.06), 3, i * 0.463, 0.206, 0.786, -0.012)
  }
  scene.add(new T.Mesh(mergeGeometries(chunks), material()))
  function dispose(part) {
    part.geometry.dispose()
    part.material.dispose()
  }
  function update(stack) {
    let dirty = false
    for (const [log, part] of pieces) {
      if (!stack.logs.has(log)) {
        scene.remove(part)
        dispose(part)
        pieces.delete(log)
        dirty = true
      }
    }
    for (const log of stack.logs) {
      const part = pieces.get(log) || logMesh(log)
      const { position, quaternion } = log.body
      const scale = Math.sqrt(log.remaining)
      const char = Math.min(1, log.temperature * (1.28 - log.remaining * 0.49))
      const u = part.material.uniforms
      if (
        part.position.distanceToSquared(position) < 1e-8 &&
        Math.abs(part.quaternion.dot(quaternion)) > 0.9999999 &&
        Math.abs(part.scale.y - scale) < 0.001 &&
        Math.abs(u.charring.value - char) < 0.004
      )
        continue
      part.position.copy(position)
      part.quaternion.copy(quaternion)
      part.scale.set(1, scale, scale)
      u.charring.value = char
      u.remaining.value = log.remaining
      dirty = true
    }
    return dirty
  }
  return { scene, update, dispose: () => scene.children.forEach(dispose) }
}
