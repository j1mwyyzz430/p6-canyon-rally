// Wheel volumes and route probes work in the same world space as the rendered deck.
import { Vector3 as V, Box3, Triangle } from './vendor/three.module.min.js'
import { fixture, clamp } from './road.js'
const { body, flight } = fixture

// Conservative advancement to a triangle, including its edges and corners.
// Distance to a convex set is convex along the swept segment. Advance by the
// tangent lower bound; never discard a hit merely because both ends miss.
export function sphereTriangle(p, d, r, tri) {
  const n = tri.getNormal(new V())
  if (d.dot(n) >= -1e-10 || p.clone().sub(tri.a).dot(n) < 0) return null
  const center = p.clone(),
    q = new V(),
    sep = new V()
  let t = 0
  for (let j = 0; j < 24; j++) {
    tri.closestPointToPoint(center, q)
    const gap = sep.subVectors(center, q).length() - r
    const approach = -sep.normalize().dot(d)
    if (approach <= 1e-10) return null
    if (gap <= 1e-7) return { fraction: t, contact: q, normal: n, gap }
    t += gap / approach
    if (t > 1 + 1e-8) return null
    center.copy(p).addScaledVector(d, t)
  }
  return null
}
export function sweepWheels(edge, from, to, wheels, accept) {
  const d = to.clone().sub(from),
    radius = body.wheelRadius
  const bounds = new Box3().setFromPoints([from, to]).expandByScalar(3)
  let best = null
  for (const block of edge.blocks) {
    if (!block.box.intersectsBox(bounds)) continue
    for (let j = block.i; j < block.last; j++) {
      const a = edge.frames[j],
        b = edge.frames[j + 1]
      const row = new Box3().setFromPoints([a.lipL, a.lipR, b.lipL, b.lipR])
      if (!bounds.intersectsBox(row)) continue
      for (let col = 0; col < fixture.sampling.lanes; col++) {
        row.setFromPoints([a.row[col], a.row[col + 1], b.row[col], b.row[col + 1]])
        if (!bounds.intersectsBox(row)) continue
        for (const second of [false, true]) {
          const tri = second
            ? new Triangle(b.row[col], a.row[col + 1], b.row[col + 1])
            : new Triangle(a.row[col], a.row[col + 1], b.row[col])
          for (const [index, offset] of wheels.entries()) {
            const hit = sphereTriangle(from.clone().add(offset), d, radius, tri)
            if (!hit || (best && best.fraction <= hit.fraction)) continue
            const bary = tri.getBarycoord(hit.contact, new V())
            const station = a.s + (b.s - a.s) * (second ? 1 - bary.y : bary.z)
            const center = from.clone().addScaledVector(d, hit.fraction)
            const basis = edge.at(station)
            let s = station + center.clone().sub(basis.p).dot(basis.t)
            // Project the chassis reference, not the front axle, to the surface.
            for (let k = 0; k < 3; k++) {
              const f = edge.at(s),
                u = center.clone().sub(f.p).dot(f.r)
              const g = edge.at(s, u)
              s += center.clone().sub(g.p).dot(g.t) / g.metric
            }
            const f = edge.at(s)
            const frame = edge.at(s, center.clone().sub(f.p).dot(f.r))
            const candidate = { ...frame, ...hit, center, id: edge.id, wheel: index, station }
            if (accept(candidate)) best = candidate
          }
        }
      }
    }
  }
  return best
}

export function wheelsFor(f, angle) {
  const r = f.r.clone().applyAxisAngle(f.normal, -angle)
  const t = f.t.clone().applyAxisAngle(f.normal, -angle)
  return body.axle.flatMap((z) =>
    [-1, 1].map((side) =>
      f.normal
        .clone()
        .multiplyScalar(body.wheelRadius)
        .addScaledVector(r, side * body.trackHalf)
        .addScaledVector(t, z),
    ),
  )
}
export function legalLanding(road, fromId, hit, velocity) {
  if (!hit || fromId !== 'S09' || !road.graph.AIR.includes(hit.id)) return false
  if (velocity.dot(hit.normal) >= 0) return false
  const along = velocity.dot(hit.t),
    across = velocity.dot(hit.r),
    norm = Math.hypot(along, across)
  if (!norm || along / norm < flight.minForwardDot) return false
  const w = (body.halfWidth * along + body.halfLength * Math.abs(across)) / norm
  const h = (body.halfLength * along + body.halfWidth * Math.abs(across)) / norm
  if (hit.s - h < flight.landingStart || hit.s + h > flight.landingEnd) return false
  return [-h, h].every((ds) => Math.abs(hit.u) + w <= road.edges[hit.id].at(hit.s + ds).w / 2)
}

export function crossGate(history, id, edge, before, after) {
  if (!(before < 0 && after >= 0)) return false
  const expected = ['launch/S09', 'land/S10', ['fork/L', 'fork/R'], 'merge/OUT', 'finish/OUT'][history.length]
  const key = id + '/' + edge
  if (![expected].flat().includes(key)) return false
  history.push(key)
  return true
}
export function rankKey(d) {
  return [d.gates.length, d.recovery ? 0 : clamp(d.progress / d.road.total, 0, 1)]
}
// Offline item/vehicle probes. Test world-space overlap after graph filtering,
// so karts entering the shared exit can touch across an edge boundary.
export function overlaps(road, a, b) {
  if (!(a.id === b.id || road.graph[a.id]?.includes(b.id) || road.graph[b.id]?.includes(a.id))) return false
  const delta = b.p.clone().sub(a.p)
  const height = delta.dot(a.normal)
  return (
    Math.abs(height) < (a.height + b.height) / 2 &&
    delta.addScaledVector(a.normal, -height).lengthSq() < (a.radius + b.radius) ** 2
  )
}
