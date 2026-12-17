// RR00 v0.1. Synthetic fixture, in UI-01 game units. No map or image inputs.
import { Vector3 as V, Quaternion, Ray, Box3, CatmullRomCurve3 } from './vendor/three.module.min.js'
export const C = { height: 1, bank: 1, width: 1, gravity: 11.4, preview: 0.45, roll: 0.35, damping: 0.2 }
export const D = { sourceCenterline: null, scale: null, grade: null, bank: null, camera: null, flight: null }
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
        const da = head ? new V(0, -2, -70) : tangent,
          db = head ? tangent : new V(0, 2, -70)
        return out
          .copy(a)
          .lerp(b, smooth(u))
          .addScaledVector(da, u * (1 - u) ** 2)
          .addScaledVector(db, u * u * (u - 1))
      }
    }
    curve.arcLengthDivisions = 4096
    const lengths = curve.getLengths(),
      n = keys.length - 1
    const stations = keys.map((_, i) => lengths[Math.round((i / n) * 4096)])
    this.length = lengths.at(-1)
    const count = Math.ceil(this.length / 2.2)
    this.ds = this.length / count
    this.frames = []
    let up = Y.clone(),
      prev,
      ki = 0
    for (let i = 0; i <= count; i++) {
      const s = i * this.ds
      while (ki < n - 1 && s > stations[ki + 1]) ki++
      const a = keys[ki],
        b = keys[ki + 1],
        h = smooth(clamp((s - stations[ki]) / (stations[ki + 1] - stations[ki]), 0, 1))
      const p = curve.getPointAt(i / count),
        t = curve.getTangentAt(i / count)
      if (prev) up.applyQuaternion(new Quaternion().setFromUnitVectors(prev, t))
      const right = t.clone().cross(up).normalize()
      up = right.clone().cross(t).normalize()
      this.frames.push({
        p,
        t,
        s,
        up,
        w: config.width * blend(a[3], b[3], h),
        bank: (config.bank * blend(a[4], b[4], h) * Math.PI) / 180,
      })
      prev = t
    }
    // Distribute residual transport twist so shared split/merge boundaries are level.
    const end = this.frames.at(-1)
    const level = end.t.clone().cross(Y).cross(end.t).normalize()
    const twist = Math.atan2(end.t.dot(end.up.clone().cross(level)), end.up.dot(level))
    for (const f of this.frames) {
      f.up.applyAxisAngle(f.t, f.bank + smooth(f.s / this.length) * twist)
      f.r = f.t.clone().cross(f.up).normalize()
      f.lipL = point(f, -f.w / 2)
      f.lipR = point(f, f.w / 2)
    }
    // Exact same two faces and winding as the rendered deck, grouped for broad phase.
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
    const k = Math.min(this.frames.length - 2, Math.floor(s / this.ds))
    const a = this.frames[k],
      b = this.frames[k + 1],
      f = clamp(s / this.ds - k, 0, 1)
    const r = unit(a.r, b.r, f),
      t = unit(a.t, b.t, f)
    const n = r.clone().cross(t).normalize()
    r.crossVectors(t, n).normalize()
    const p = a.p.clone().lerp(b.p, f).addScaledVector(r, u)
    // The surface partial derivative changes along a bank transition off centre.
    const along = point(b, u).sub(point(a, u))
    const metric = along.length() / this.ds
    // Use the spline tangent at the centre, then account for the rate
    // of change of the lateral basis at offset u. Blend to the matching
    // endpoint frame on the last and first tessellation interval.
    const rim = smooth(clamp(Math.min(s, this.length - s) / this.ds, 0, 1))
    const derivative = t.clone().addScaledVector(b.r.clone().sub(a.r), (u * rim) / this.ds)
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
    const ray = new Ray(from, delta.normalize()),
      bounds = new Box3().setFromPoints([from, to])
    const v = new V()
    let best = null
    for (const { box, i, last } of this.blocks) {
      if (!bounds.intersectsBox(box)) continue
      for (let j = i; j < last; j++) {
        const a = this.frames[j],
          b = this.frames[j + 1]
        if (
          !(
            ray.intersectTriangle(a.lipL, a.lipR, b.lipL, true, v) ||
            ray.intersectTriangle(b.lipL, a.lipR, b.lipR, true, v)
          )
        )
          continue
        const d = from.distanceTo(v)
        if (d > len + 1e-7 || (best && d >= best.distance)) continue
        const axis = b.p.clone().sub(a.p)
        const s = a.s + this.ds * clamp(v.clone().sub(a.p).dot(axis) / axis.lengthSq(), 0, 1)
        const center = this.at(s),
          u = v.clone().sub(center.p).dot(center.r)
        const hit = this.at(s, u)
        if (hit.normal.dot(delta) >= 0) continue
        best = { ...hit, id: this.id, distance: d, contact: v.clone(), fraction: d / len }
      }
    }
    return best
  }
}

export function build(settings = {}) {
  const cfg = { ...C, ...settings },
    h = cfg.height,
    x = 10.5 * cfg.width
  // [x, height, z, full width, bank degrees]. All values are adjustable C fixtures.
  const start = new Edge(
    'S09',
    [
      [0, -12, 188, 38, 0],
      [0, -7, 126, 38, 0],
      [0, 7, 58, 36, 0],
      [0, 20, 0, 36, 0],
    ],
    cfg,
  )
  const arch = new Edge(
    'S10',
    [
      [0, -22, -185, 54, 0],
      [0, -17, -260, 54, 0],
      [0, -7, -345, 45, 0],
      [0, 20, -444, 40, 0],
      [12, 95 * h, -565, 38, 6],
      [67, 173 * h, -656, 37, 18],
      [159, 206 * h, -716, 38, 5],
      [258, 196 * h, -775, 39, -22],
      [291, 152 * h, -860, 40, -48],
      [242, 95 * h, -957, 40, -38],
      [124, 42, -1025, 39, -10],
      [47, 22, -1110, 40, 16],
      [40, 14, -1190, 42, 0],
      [40, 12, -1260, 42, 0],
    ],
    cfg,
  )
  // Separate edges share the two halves of the entry and exit cross sections.
  function fork(side) {
    const top = side < 0
    return new Edge(
      top ? 'L' : 'R',
      [
        [40 + side * x, 12, -1260, 21, 0],
        [40 + side * (x + 13 * cfg.width), top ? 17 : 7, -1330, 21, 0],
        [40 + side * 52 * cfg.width, top ? 36 : 0, -1430, 24, side * 16],
        [40 + side * 108 * cfg.width, top ? 74 * h : -14, -1535, 26, side * 25],
        [40, top ? 85 * h : -27, -1680, 25, -side * 18],
        [40 - side * 111 * cfg.width, top ? 42 : -16, -1815, 26, -side * 24],
        [40 - side * 60 * cfg.width, top ? 17 : 2, -1930, 24, side * 12],
        [40 - side * (x + 13 * cfg.width), top ? 17 : 7, -2020, 21, 0],
        [40 - side * x, 12, -2090, 21, 0],
      ],
      cfg,
    )
  }
  const left = fork(-1),
    right = fork(1)
  const exit = new Edge(
    'OUT',
    [
      [40, 12, -2090, 42, 0],
      [40, 14, -2160, 42, 0],
      [40, 26, -2260, 42, 0],
      [40, 45, -2380, 42, 0],
    ],
    cfg,
  )
  const edges = { S09: start, S10: arch, L: left, R: right, OUT: exit }
  const next = { S09: ['S10'], S10: ['L', 'R'], L: ['OUT'], R: ['OUT'], OUT: [] }
  const forkLength = (left.length + right.length) / 2
  const airLength = 185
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
  return { cfg, edges, next, total, progress, join, forkLength, airLength }
}
