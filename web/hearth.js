import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import materialShader from './material.glsl'
import fiberShader from './fiber.glsl'
import { splitWood, vents, endVents } from './timber.js'
import { gratePitch } from './wood.js'
import { MAX_CINDERS } from './charcoal.js'
import { makeTongs } from './tongs.js'
const fragmentShader = fiberShader + materialShader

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

const vertexShader =
  fiberShader +
  `
attribute vec3 layers;
varying vec2 woodLayer;
attribute float typeId, variation;
attribute vec3 grainPoint;
uniform float offsetX, count, lengthX;
uniform vec4 profile[16], outlets[18];
varying float contactHeat;
float ventHeat(vec3 p, int i){
    vec4 outlet=outlets[i];
    vec3 reach=(p-outlet.xyz)*vec3(9.,22.,22.);
    return outlet.w*exp(-dot(reach,reach));
}
#ifdef USE_INSTANCING
attribute vec2 residue;
#endif
varying float charring,remaining;
varying vec3 world, local, norm;
varying float kind,seed;
void main(){
    contactHeat=0.;
    #ifdef USE_INSTANCING
    seed=residue.x;
    remaining=residue.y;
    charring=1.;
    kind=1.;
    woodLayer=vec2(0.,-1.);
    local=grainPoint*.078;
    float rough=.64*n(local*24.+seed)+.36*n(local*61.+seed);
    vec3 displaced=position*(1.+.54*(rough-.5));
    world=(instanceMatrix*vec4(displaced,1.)).xyz;
    norm=mat3(instanceMatrix)*(normal/vec3(
        dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),
        dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz),
        dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz)));
    #else
    vec3 displaced=position;
    woodLayer=layers.xy;
    local=grainPoint+vec3(offsetX,0.,0.);
    remaining=1.;
    charring=1.;
    if(typeId<.5){
        float index=clamp((grainPoint.x/lengthX+.5)*count-.5,0.,count-1.);
        vec4 zone=mix(profile[int(index)],profile[int(min(index+1.,count-1.))],fract(index));
        int first=int(index);
        contactHeat=max(ventHeat(position,first),ventHeat(position,int(min(index+1.,count-1.))));
        contactHeat=max(contactHeat,max(ventHeat(position,16),ventHeat(position,17)));
        remaining=zone.x;
        charring=clamp(zone.y*(1.31-.53*remaining)-.35*zone.z,0.,1.);
        vec3 history=burnHistory(local);
        vec4 cut=fibers(local,variation,history.gb);
        float worn=erosion(local,variation,cut,history);
        float relief=.007*(cut.z-.5)+.013*(cut.w-.5)+.012*layers.x*(cut.y-.5);
        vec2 face=splitRelief(local,variation,cut);
        relief+=((face.x-.5)*.012-.015*face.y)*(1.-layers.x);
        relief-=charring*(.014*(1.-cut.x)+.005*(1.-cut.y));
        relief-=worn*(.016+.012*(1.-cut.y)+.009*(1.-cut.x));
        relief+=layers.z*(.6*charring-.86*smoothstep(.55,.93,1.-remaining));
        displaced.yz+=local.yz*relief/.2;
        displaced.yz*=zone.w;
    }
    world=(modelMatrix*vec4(displaced,1.)).xyz;
    norm=mat3(modelMatrix)*(normal/vec3(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz),length(modelMatrix[2].xyz)));
    kind=typeId;
    seed=variation;
    #endif
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`

// A broad forged face with rounded shoulders and shallow hammer marks.
function grateBar(width, height, depth, phase, upright = false) {
  const bar = new T.BoxGeometry(width, height, depth, upright ? 6 : 152, upright ? 28 : 6, 6)
  const positions = bar.attributes.position
  const point = new T.Vector3(),
    core = new T.Vector3()
  const radius = 0.008
  const half = new T.Vector3(width, height, depth).multiplyScalar(0.5).addScalar(-radius)
  const min = half.clone().negate()
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i)
    core.copy(point).clamp(min, half)
    const along = upright ? point.y : point.x
    const mark =
      0.0016 * Math.sin(along * 53 + phase + point.z * 31) +
      0.001 * Math.cos(point.x * 29 + point.y * 63)
    point
      .sub(core)
      .setLength(radius + mark)
      .add(core)
    if (upright) {
      const t = along / height + 0.5
      point.x *= 1.24 - 0.39 * t
      point.z += 0.076 * t * t - 0.021 * t
    } else {
      point.y += 0.012 * (along * along - 0.95) + 0.004 * Math.sin(5.3 * along)
      point.z += 0.007 * Math.cos(along * 4.2)
    }
    positions.setXYZ(i, point.x, point.y, point.z)
  }
  bar.computeVertexNormals()
  return bar
}

export function createHearth(noise, sceneId, bare = false) {
  const scene = new T.Scene()
  const random = randomGenerator(42 + sceneId)
  const chunks = []
  const pieces = new Map()
  const scorchMap = { value: null }
  function material(offsetX = 0) {
    return new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        grain: { value: noise },
        scorchMap,
        strip: { value: new T.Vector2() },
        birch: { value: sceneId },
        offsetX: { value: offsetX },
        profile: { value: new Float32Array(16 * 4) },
        outlets: { value: new Float32Array(18 * 4) },
        count: { value: 0 },
        lengthX: { value: 1 },
      },
    })
  }
  function attributes(geo, kind, seed) {
    const count = geo.attributes.position.count
    geo.setAttribute('typeId', new T.BufferAttribute(new Float32Array(count).fill(kind), 1))
    geo.setAttribute('variation', new T.BufferAttribute(new Float32Array(count).fill(seed), 1))
    if (!geo.attributes.grainPoint) geo.setAttribute('grainPoint', geo.attributes.position.clone())
    if (!geo.attributes.layers)
      geo.setAttribute('layers', new T.BufferAttribute(new Float32Array(count * 3), 3))
  }
  function mesh(geo, kind, x, y, z) {
    if (geo.index) geo = geo.toNonIndexed()
    attributes(geo, kind, random())
    geo.translate(x, y, z)
    chunks.push(geo)
  }
  function logMesh(log) {
    const { length, seed, offset } = log
    const geo = splitWood(log)
    attributes(geo, 0, seed)
    const part = new T.Mesh(geo, material(offset))
    part.userData.ends = endVents(log, geo)
    part.userData.vents = [...vents(log, geo), ...part.userData.ends]
    part.material.uniforms.count.value = log.zones.length
    part.material.uniforms.lengthX.value = length
    scene.add(part)
    pieces.set(log, part)
    return part
  }
  if (!bare) {
    mesh(new T.BoxGeometry(5, 4, 0.1), 2, 0, 1, -1.05)
    for (const s of [-1, 1]) mesh(new T.BoxGeometry(0.1, 4, 3), 2, s * 1.72, 1, 0)
    mesh(new T.BoxGeometry(4, 0.05, 3), 2, 0, 0.01, 0)
    const splinters = randomGenerator(594)
    for (let i = 0; i < 960; i++) {
      const x = (random() - 0.5) * 3.3,
        z = random() * 1.24 - 0.59
      const r = 0.021 + random() ** 2 * 0.066
      const geo = new T.IcosahedronGeometry(r, 1)
      const points = geo.attributes.position
      const phase = splinters() * Math.PI * 2
      for (let j = 0; j < points.count; j++) {
        const along = points.getX(j) / r
        const across = points.getZ(j) / r
        const scale = 1 + 0.22 * Math.sin(6 * along + phase) + 0.18 * Math.cos(5 * across + phase)
        const bend = 0.27 * Math.sin(4 * along + phase)
        points.setXYZ(
          j,
          r * Math.tanh(along * 1.8) * (0.78 + 0.22 * scale),
          r * (Math.tanh((points.getY(j) / r) * 1.9) * scale + bend),
          r * Math.tanh(across * 1.6) * scale,
        )
      }
      geo.scale(1.34 + splinters() ** 2 * 2.03, 0.16 + random() * 0.39, 0.48 + 0.45 * splinters())
      geo.computeVertexNormals()
      const height = 0.051 + 0.088 * random() + r * 0.21
      geo.setAttribute('grainPoint', points.clone())
      geo.rotateZ((random() - 0.5) * 0.49).rotateY(random() * 5)
      geo.computeBoundingBox()
      // Leave room for the front rail, the side walls and the logs on top.
      const { min, max } = geo.boundingBox
      mesh(
        geo,
        1,
        T.MathUtils.clamp(x, -1.65 - min.x, 1.65 - max.x),
        Math.min(height, 0.196 - max.y),
        Math.min(z, 0.648 - max.z),
      )
    }
    mesh(grateBar(2.92, 0.058, 0.096, 2), 3, 0, 0.155, 0.712)
    for (let i = -2; i <= 2; i++) {
      const x = i * gratePitch + 0.017 * Math.cos(i * 4)
      mesh(new T.BoxGeometry(0.05, 0.054, 1.45), 3, x, 0.169, 0.053)
      mesh(
        grateBar(0.059, 0.374 + 0.013 * Math.sin(i * 7.7), 0.067, i * 1.4, true).rotateZ(
          0.045 + i * 0.068,
        ),
        3,
        x,
        0.182,
        0.775,
      )
    }
    scene.add(new T.Mesh(mergeGeometries(chunks), material()))
  }
  const chunk = new RoundedBoxGeometry(2.15, 2.1, 2.1, 2, 0.61)
  attributes(chunk, 1, 0)
  const residue = new T.InstancedBufferAttribute(new Float32Array(2 * MAX_CINDERS), 2)
  chunk.setAttribute('residue', residue)
  const charcoal = new T.InstancedMesh(chunk, material(), MAX_CINDERS)
  charcoal.count = 0
  charcoal.frustumCulled = false
  scene.add(charcoal)
  const transform = new T.Matrix4()
  const scale = new T.Vector3()
  function settle(cinders) {
    let changed = charcoal.count !== cinders.size
    let i = 0
    for (const { body, half, remaining, seed } of cinders) {
      if (
        body.sleepState !== body.constructor.SLEEPING ||
        Math.fround(seed) !== residue.getX(i) ||
        Math.abs(remaining - residue.getY(i)) > 0.005
      ) {
        residue.setXY(i, seed, remaining)
        scale.copy(half).multiplyScalar(Math.sqrt(remaining))
        charcoal.setMatrixAt(i, transform.compose(body.position, body.quaternion, scale))
        changed = true
      }
      i++
    }
    if (changed) {
      charcoal.count = i
      charcoal.instanceMatrix.needsUpdate = true
      residue.needsUpdate = true
    }
    return changed
  }
  function dispose(part) {
    if (part.isInstancedMesh) part.dispose()
    part.geometry.dispose()
    part.material.dispose()
  }
  const moveTongs = makeTongs(scene, material, attributes)
  // Keep the flame roots and the incandescent wood on the same fibers.
  function updateVents(log, part) {
    const outlets = part.material.uniforms.outlets.value
    for (const [i, source] of part.userData.vents.entries()) {
      const { point, zone, world } = source
      world.set(point.x, point.y * zone.width, point.z * zone.width)
      world.applyQuaternion(part.quaternion).add(part.position)
      const release =
        (zone.flame * zone.temperature ** 2 * (1 - zone.water) + 0.64 * zone.pilot) *
        Math.min(1, zone.fuel * 5)
      source.heat = log.carry
        ? 0
        : release *
          Math.min(1, Math.max(0.15, 1.44 - world.y)) *
          Math.exp(-2.14 * world.x ** 2) *
          (0.52 + 0.61 * zone.grain)
      if (source.sign) {
        source.direction.set(source.sign, 0, 0).applyQuaternion(part.quaternion)
        source.heat *= 1.09 * (1 - 0.6 * Math.abs(source.direction.y))
      }
      const slot = source.sign ? 16 + Number(source.sign > 0) : i
      point.toArray(outlets, slot * 4)
      outlets[slot * 4 + 3] = source.heat
    }
  }
  function update(stack, time) {
    let dirty = moveTongs(stack, time)
    if (settle(stack.cinders)) dirty = true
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
      const profile = part.material.uniforms.profile.value
      let changed = false
      for (const [i, z] of log.zones.entries()) {
        const offset = i * 4
        if (
          Math.abs(profile[offset] - z.fuel) > 0.002 ||
          Math.abs(profile[offset + 1] - z.temperature) > 0.004 ||
          Math.abs(profile[offset + 2] - z.water) > 0.006
        ) {
          profile[offset] = z.fuel
          profile[offset + 1] = z.temperature
          profile[offset + 2] = z.water
          profile[offset + 3] = z.width
          changed = true
        }
      }
      if (
        !bare &&
        !changed &&
        part.position.distanceToSquared(position) < 1e-8 &&
        Math.abs(part.quaternion.dot(quaternion)) > 0.9999999
      )
        continue
      part.position.copy(position)
      part.quaternion.copy(quaternion)
      updateVents(log, part)
      dirty = true
    }
    return dirty
  }
  return {
    scene,
    pieces,
    update,
    setScorchMap(texture, slots) {
      scorchMap.value = texture
      for (const [log, part] of pieces)
        part.material.uniforms.strip.value.set(slots.get(log.trunk), log.originalLength)
    },
    dispose: () =>
      scene.traverse((item) => {
        if (item.isMesh) dispose(item)
      }),
  }
}
