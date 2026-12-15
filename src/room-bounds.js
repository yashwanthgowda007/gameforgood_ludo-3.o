export const roomBounds = { width: 28, depth: 28, floor: -2.63, ceiling: 43 }
const clearance = 1.25

// Keep the camera's near plane inside the room along the same viewing ray.
export function roomOrbitDistance(target, direction, distance) {
  const { width, depth, floor, ceiling } = roomBounds
  const edge = (origin, rate, low, high) => {
    if (rate === 0) return Infinity
    return ((rate > 0 ? high - clearance : low + clearance) - origin) / rate
  }
  return Math.min(distance,
    edge(target.x, direction.x, -width, width),
    edge(target.y, direction.y, floor, ceiling),
    edge(target.z, direction.z, -depth, depth))
}
