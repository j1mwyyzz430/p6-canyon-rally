// RR01A v0.2. Adjustable reconstruction, in UI-01 game units. No map or image inputs.
import { Vector3 as V, Quaternion, Triangle, Box3, CatmullRomCurve3 } from './vendor/three.module.min.js'
import assumptions from './assumptions.json' with { type: 'json' }
export const fixture = assumptions
export const C = fixture.controls
export const D = fixture.unknownD
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
export const Y = new V(0, 1, 0)
const smooth = (t) => t * t * (3 - 2 * t)
const blend = (a, b, t) => a + (b - a) * t
const unit = (a, b, t) => a.clone().lerp(b, t).normalize()
const point = (f, u) => f.p.clone().addScaledVector(f.r, u)

// Dense spline chords form an arc-length LUT. Width and bank are keyed at
// the same control stations, not at equal fractions of road length.
class Edge {
  constructor(id, keys, config) {
    this.id = id
    const curve = new CatmullRomCurve3(
      keys.map(([x, y, z]) => new V(x, y, z)),
      false,
      'centripetal',
    )
    // Constrain fork endpoints to the incoming/outgoing grade. An unconstrained
    // Catmull-Rom can bow the first span into the lane next door.
    if (id === 'L' || id === 'R') {
      const sample = curve.getPoint.bind(curve),
        n = keys.length - 1
      curve.getPoint = (t, out = new V()) => {
        if (t >= 1 / n && t <= 1 - 1 / n) return sample(t, out)
        const head = t < 1 / n,
          i = head ? 0 : n - 1,
          u = t * n - i
        const j = (head ? 1 : n - 1) / n,
          eps = 0.00001
        const tangent = sample(j + eps)
          .sub(sample(j - eps))
          .multiplyScalar(0.5 / (eps * n))
        const a = curve.points[i],
          b = curve.points[i + 1]
        const diff = (a, b) => new V(...b).sub(new V(...a))
        const { S10, OUT } = fixture.geometry
        const da = head ? diff(S10.at(-2), S10.at(-1)) : tangent,
          db = head ? tangent : diff(OUT[0], OUT[1])
        return out
          .copy(a)
          .lerp(b, smooth(u))
          .addScaledVector(da, u * (1 - u) ** 2)
          .addScaledVector(db, u * u * (u - 1))
      }
    }
    const n = keys.length - 1
    // Simpson quadrature of |dP/dt|, independently invertible in every interval.
    // At a knot take the derivative on the valid side of the parameter domain.
    const derivative = (t) => {
      const l = Math.max(0, t - 1e-6),
        r = Math.min(1, t + 1e-6)
      return curve
        .getPoint(r)
        .sub(curve.getPoint(l))
        .multiplyScalar(1 / (r - l))
    }
    const countT = n * 128 * (config.density || 1)
    const lut = new Float64Array(countT + 1)
    let prevSpeed = derivative(0).length()
    for (let i = 1; i <= countT; i++) {
      const speed = derivative(i / countT).length()
      lut[i] = lut[i - 1] + (prevSpeed + 4 * derivative((i - 0.5) / countT).length() + speed) / (6 * countT)
      prevSpeed = speed
    }
    this.arc = lut
    this.length = lut[countT]
    this.toS = (t) => {
      const x = clamp(t, 0, 1) * countT,
        i = Math.min(countT - 1, Math.floor(x))
      return blend(lut[i], lut[i + 1], x - i)
    }
    this.toT = (s) => {
      let lo = 0,
        hi = countT
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1
        if (lut[mid] <= s) lo = mid
        else hi = mid
      }
      return (lo + clamp((s - lut[lo]) / (lut[hi] - lut[lo]), 0, 1)) / countT
    }
    const stations = keys.map((_, i) => lut[i * (countT / n)])
    this.stations = stations
    // Refine each control interval independently. Check at quarters as
    // well as the midpoint so an S bend cannot cancel its own sagitta.
    const limits = fixture.sampling
    const evaluate = (s, ki) => {
      const a = keys[ki],
        b = keys[ki + 1]
      const h = smooth(clamp((s - stations[ki]) / (stations[ki + 1] - stations[ki]), 0, 1))
      return {
        s,
        p: curve.getPoint(this.toT(s)),
        t: derivative(this.toT(s)).normalize(),
        w: config.width * blend(a[3], b[3], h),
        bank: (config.bank * blend(a[4], b[4], h) * Math.PI) / 180,
      }
    }
    const samples = [evaluate(0, 0)]
    const refine = (a, b, ki, depth) => {
      if (depth > 20) throw Error('Non-converging road sample ' + id)
      const mid = evaluate((a.s + b.s) / 2, ki)
      const angle = a.t.angleTo(b.t) + Math.abs(a.bank - b.bank)
      const split =
        b.s - a.s > limits.longest ||
        angle > (limits.maxAngleDeg * Math.PI) / 180 ||
        Math.abs(a.w - b.w) > limits.maxWidthStep ||
        [0.25, 0.5, 0.75].some((f) => {
          const m = f === 0.5 ? mid : evaluate(blend(a.s, b.s, f), ki)
          return (
            m.p.distanceTo(a.p.clone().lerp(b.p, f)) > limits.maxSag ||
            (Math.abs(m.bank - blend(a.bank, b.bank, f)) * m.w) / 2 > limits.maxSag
          )
        })
      if (split) {
        refine(a, mid, ki, depth + 1)
        refine(mid, b, ki, depth + 1)
      } else samples.push(b)
    }
    for (let k = 0; k < n; k++) refine(samples.at(-1), evaluate(stations[k + 1], k), k, 0)
    const count = samples.length - 1
    this.frames = []
    let up = Y.clone(),
      prev
    for (const sample of samples) {
      const { t } = sample
      if (prev) up.applyQuaternion(new Quaternion().setFromUnitVectors(prev, t))
      const right = t.clone().cross(up).normalize()
      up = right.clone().cross(t).normalize()
      this.frames.push({ ...sample, up })
      prev = t
    }
    // Transport handles inflections. Resolve the surveyed bank relative
    // to the horizontal cross-section, keeping the transported up near vertical.
    for (const f of this.frames) {
      const level = f.t.clone().cross(Y).cross(f.t)
      const weight = smooth(clamp(level.length() / 0.25, 0, 1))
      const twist = Math.atan2(f.t.dot(f.up.clone().cross(level)), f.up.dot(level))
      f.up.applyAxisAngle(f.t, f.bank + weight * twist)
      f.r = f.t.clone().cross(f.up).normalize()
      f.lipL = point(f, -f.w / 2)
      f.lipR = point(f, f.w / 2)
    }
    // Each lateral cell has the same diagonal as the corresponding display mesh.
    for (const f of this.frames)
      f.row = Array.from({ length: limits.lanes + 1 }, (_, j) =>
        f.lipL.clone().lerp(f.lipR, j / limits.lanes),
      )
    this.blocks = []
    for (let i = 0; i < count; i += 12) {
      const last = Math.min(count, i + 12),
        box = new Box3()
      for (let j = i; j <= last; j++)
        box.expandByPoint(this.frames[j].lipL).expandByPoint(this.frames[j].lipR)
      this.blocks.push({ box, i, last })
    }
  }

  at(s, u = 0) {
    s = clamp(s, 0, this.length)
    let k = 0,
      hi = this.frames.length - 1
    while (hi > k + 1) {
      const m = (hi + k) >> 1
      if (this.frames[m].s <= s) k = m
      else hi = m
    }
    const a = this.frames[k],
      b = this.frames[k + 1],
      ds = b.s - a.s,
      f = clamp((s - a.s) / ds, 0, 1)
    const r = unit(a.r, b.r, f),
      t = unit(a.t, b.t, f)
    const n = r.clone().cross(t).normalize()
    r.crossVectors(t, n).normalize()
    const p = a.p.clone().lerp(b.p, f).addScaledVector(r, u)
    // The surface partial derivative changes along a bank transition off centre.
    const along = point(b, u).sub(point(a, u))
    const metric = along.length() / ds
    // Use the spline tangent at the centre, then account for the rate
    // of change of the lateral basis at offset u. Blend to the matching
    // endpoint frame on the last and first tessellation interval.
    const rim = smooth(clamp(Math.min(s, this.length - s) / ds, 0, 1))
    const derivative = t.clone().addScaledVector(b.r.clone().sub(a.r), (u * rim) / ds)
    const normal = r.clone().cross(derivative).normalize()
    t.crossVectors(normal, r).normalize()
    return { p, r, t, normal, w: blend(a.w, b.w, f), bank: blend(a.bank, b.bank, f), s, u, metric }
  }

  // Sweep the contact point from previous to current world position. Only
  // front faces can accept a landing. A valid branch must be passed by the caller.
  sweep(from, to) {
    const delta = to.clone().sub(from),
      len = delta.length()
    if (!len) return null
    // Include both sides of a shared seam within floating-point tolerance.
    const tri = new Triangle(),
      bary = new V(),
      normal = new V()
    const test = (a, b, c) => {
      tri.set(a, b, c).getNormal(normal)
      const dot = normal.dot(delta)
      if (dot >= -1e-10) return false
      const t = v.subVectors(a, from).dot(normal) / dot
      if (t < 0 || t > 1) return false
      v.copy(from).addScaledVector(delta, t)
      tri.getBarycoord(v, bary)
      return Math.min(bary.x, bary.y, bary.z) >= -1e-8
    }
    const bounds = new Box3().setFromPoints([from, to])
    const v = new V()
    let best = null
    for (const { box, i, last } of this.blocks) {
      if (!bounds.intersectsBox(box)) continue
      for (let j = i; j < last; j++) {
        const a = this.frames[j],
          b = this.frames[j + 1]
        for (let col = 0; col < fixture.sampling.lanes; col++) {
          if (
            !(
              test(a.row[col], a.row[col + 1], b.row[col]) || test(b.row[col], a.row[col + 1], b.row[col + 1])
            )
          )
            continue
          const d = from.distanceTo(v)
          if (d > len + 1e-7 || (best && d >= best.distance)) continue
          const axis = b.p.clone().sub(a.p)
          const s = a.s + (b.s - a.s) * clamp(v.clone().sub(a.p).dot(axis) / axis.lengthSq(), 0, 1)
          const center = this.at(s),
            u = v.clone().sub(center.p).dot(center.r)
          const hit = this.at(s, u)
          if (hit.normal.dot(delta) >= 0) continue
          best = { ...hit, id: this.id, distance: d, contact: v.clone(), fraction: d / len }
        }
      }
    }
    return best
  }
}

export function build(settings = {}) {
  const cfg = { ...C, ...settings }
  const keys = fixture.geometry
  const splitX = keys.S10.at(-1)[0]
  function make(id) {
    const branch = id === 'L' || id === 'R'
    const source = id === 'R' && cfg.alternate ? fixture.alternateR : keys[id]
    const knots = source.map(([x, y, z, w, bank], i) => {
      const scaleY = (id === 'S10' && i >= 4 && i <= 11) || (id === 'L' && i >= 3 && i <= 5)
      return [
        branch
          ? x + (cfg.width - 1) * 22 * Math.sign(x - splitX) * smooth(clamp((Math.abs(i - 5) - 2) / 2, 0, 1))
          : x,
        scaleY ? y * cfg.height : y,
        z,
        w,
        bank,
      ]
    })
    return new Edge(id, knots, cfg)
  }
  const [start, arch, left, right, exit] = ['S09', 'S10', 'L', 'R', 'OUT'].map(make)
  const edges = { S09: start, S10: arch, L: left, R: right, OUT: exit }
  const next = { S09: ['S10'], S10: ['L', 'R'], L: ['OUT'], R: ['OUT'], OUT: [] }
  // Before the climb the approach runs toward -Z. Restrict the envelope
  // to the legal receive span (including the final intersected strip).
  const receiver = new Box3()
  for (const frame of arch.frames) {
    receiver.expandByPoint(frame.lipL).expandByPoint(frame.lipR)
    if (frame.s >= fixture.flight.landingEnd) break
  }
  const forkLength = (left.length + right.length) / 2
  const origin = start.frames.at(-1).p,
    end = arch.frames[0].p
  const airLength = origin.distanceTo(end)
  const axis = end.clone().sub(origin).normalize()
  const air = {
    id: 'AIR',
    length: airLength,
    layerId: 'flight',
    gates: ['launch', 'land'],
    at: (s) => origin.clone().addScaledVector(axis, clamp(s, 0, airLength)),
    project: (p) => clamp(p.clone().sub(origin).dot(axis), 0, airLength),
  }
  const ids = {
    S09: ['lip', 'start', 'launch'],
    S10: ['arch', 'land', 'fork'],
    L: ['upper', 'fork', 'merge'],
    R: ['lower', 'fork', 'merge'],
    OUT: ['shared', 'merge', 'finish'],
  }
  const graph = { S09: ['AIR'], AIR: ['S10'], S10: ['L', 'R'], L: ['OUT'], R: ['OUT'], OUT: [] }
  for (const e of Object.values(edges)) {
    const [layerId, ...gates] = ids[e.id]
    Object.assign(e, {
      edgeId: e.id,
      layerId,
      gates,
      successors: graph[e.id],
      predecessors: Object.keys(graph).filter((k) => graph[k].includes(e.id)),
    })
  }
  const join = start.length + airLength + arch.length
  const total = join + forkLength + exit.length
  function progress(id, s) {
    switch (id) {
      case 'S09':
        return s
      case 'S10':
        return start.length + airLength + s
      case 'OUT':
        return join + forkLength + s
      default:
        return join + (forkLength * s) / edges[id].length
    }
  }
  return { cfg, edges, air, graph, next, receiver, total, progress, join, forkLength, airLength }
}
