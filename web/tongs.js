import * as T from 'three'

export function makeTongs(scene, material, attributes) {
  const grip = new T.Group()
  const pivot = new T.Group()
  grip.add(pivot)
  scene.add(grip)
  const steel = material()
  function iron(parent, geometry) {
    attributes(geometry, 3, 0.75)
    const part = new T.Mesh(geometry, steel)
    parent.add(part)
    return part
  }
  const arms = []
  for (const sign of [-1, 1]) {
    const arm = new T.Group()
    pivot.add(arm)
    arms.push(arm)
    const path = new T.CatmullRomCurve3(
      [
        [-0.79, 0.179],
        [-0.725, 0.217],
        [-0.57, 0.225],
        [-0.405, 0.177],
        [-0.22, 0.095],
        [0, 0],
        [0.28, -0.091],
        [0.57, -0.115],
        [2.65, -0.18],
      ].map(([x, y]) => new T.Vector3(x, sign * y, sign * 0.017)),
    )
    iron(arm, new T.TubeGeometry(path, 48, 0.017, 10))
  }
  const pin = iron(pivot, new T.CylinderGeometry(0.046, 0.046, 0.078, 16))
  pin.rotation.x = Math.PI / 2
  iron(pivot, new T.SphereGeometry(0.027, 12, 8)).position.set(0, 0, 0.038)
  iron(pivot, new T.SphereGeometry(0.027, 12, 8)).position.set(0, 0, -0.038)
  grip.visible = false
  let release,
    side,
    lastPosition = new T.Vector3()
  function update(stack, time) {
    const loading = [...stack.logs].find((log) => log.carry)
    if (!loading && !grip.visible) return false
    if (loading) {
      side = loading.carry.side
      grip.visible = true
      lastPosition.copy(loading.body.position)
      grip.quaternion.copy(loading.body.quaternion)
      pivot.rotation.y = -Math.atan2(0.82, side * 0.57)
      pivot.position.set(side * (loading.length * 0.21 + 0.69 * 0.57), 0, 0.69 * 0.82)
      for (const [i, arm] of arms.entries()) {
        const sign = i ? 1 : -1
        const reach = Math.max(
          ...loading.body.shapes.flatMap((shape) => shape.vertices.map((v) => sign * v.y)),
        )
        arm.scale.y = reach / 0.222
      }
      release = null
    } else if (release === null) release = time
    const t = loading ? 0 : Math.min(1, (time - release) / 0.57)
    const opening = Math.sin(Math.min(1, t * 3.7) * Math.PI * 0.5) * 0.24
    arms[0].rotation.z = opening
    arms[1].rotation.z = -opening
    grip.position.copy(lastPosition)
    grip.position.x += side * 2.85 * t * t
    grip.position.z += 2.38 * t * t
    grip.position.y += 0.43 * t
    if (t === 1) grip.visible = false
    return true
  }
  return update
}
