import { Body, Box, Vec3 } from 'cannon-es'

export const MAX_CINDERS = 80
const floorGroup = 2
const charcoalGroup = 4

// The logs span the grate. Smaller pieces can settle into the ash below it.
export function createCharcoal(world, random) {
  const cinders = new Set()
  world.addBody(
    new Body({
      mass: 0,
      position: new Vec3(0, 0.068, 0),
      shape: new Box(new Vec3(1.75, 0.068, 0.88)),
      collisionFilterGroup: floorGroup,
      collisionFilterMask: charcoalGroup,
    }),
  )

  function discard(cinder) {
    cinders.delete(cinder)
    world.removeBody(cinder.body)
  }

  function crumble(log) {
    const length = log.length / log.zones.length
    for (const [i, zone] of log.zones.entries()) {
      if (cinders.size >= MAX_CINDERS) discard(cinders.values().next().value)
      const radius = log.radius * zone.width
      const half = new Vec3(length * (0.35 + 0.11 * random()), radius * 0.72, radius * 0.78)
      const center = new Vec3((i + 0.5) * length - log.length / 2, 0, 0)
      const position = log.body.pointToWorldFrame(center)
      const velocity = log.body.getVelocityAtWorldPoint(position, new Vec3())
      velocity.x += (random() - 0.5) * 0.24
      velocity.y += 0.035 + random() * 0.23
      velocity.z += (random() - 0.5) * 0.41
      const body = new Body({
        mass: 850 * half.x * half.y * half.z,
        shape: new Box(half.clone()),
        position,
        velocity,
        quaternion: log.body.quaternion,
        angularVelocity: new Vec3(7 * random() - 3.5, 3 * random() - 1.5, 5 * random() - 2.5),
        collisionFilterGroup: charcoalGroup,
        angularDamping: 0.67,
        sleepSpeedLimit: 0.09,
        sleepTimeLimit: 0.48,
      })
      world.addBody(body)
      const lifetime = 145 + zone.fuel * 260 + radius * 550 + random() * 125
      cinders.add({ body, half, lifetime, remaining: 1, seed: random(), size: 1 })
    }
  }

  function cool(seconds) {
    for (const piece of cinders) {
      piece.remaining -= seconds / piece.lifetime
      if (piece.remaining <= 0) {
        discard(piece)
        continue
      }
      const size = Math.sqrt(piece.remaining)
      if (piece.size - size < 0.09) continue
      piece.size = size
      const { body, half } = piece
      const shape = body.shapes[0]
      half.scale(size, shape.halfExtents)
      shape.updateConvexPolyhedronRepresentation()
      shape.updateBoundingSphereRadius()
      body.updateBoundingRadius()
      body.aabbNeedsUpdate = true
      body.updateMassProperties()
      body.wakeUp()
    }
  }
  return { cinders, crumble, cool, charcoalGroup }
}
