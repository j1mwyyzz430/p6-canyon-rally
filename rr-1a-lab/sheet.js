// Rendered from the current road object. Distance along each fork is normalized
// to shared progress on this plot; the simulator still uses its own edge length.
export function drawSheet(canvas, road, driver, mode = 'sheet') {
  const w = innerWidth,
    h = innerHeight,
    d = Math.min(devicePixelRatio, 2)
  canvas.width = w * d
  canvas.height = h * d
  const ctx = canvas.getContext('2d')
  ctx.scale(d, d)
  const ink = '#102c48',
    muted = '#476583',
    mint = '#006e77',
    amber = '#b84a10',
    blue = '#1f59cb'
  const scale = Math.min(w / 1100, h / 640),
    fs = Math.max(11, 15 * scale)
  function text(s, x, y, c = ink, size = fs, align = 'left') {
    ctx.fillStyle = c
    ctx.font = '700 ' + size + 'px system-ui, sans-serif'
    ctx.textAlign = align
    ctx.fillText(s, x, y)
  }
  function path(pts, c, l = 1) {
    ctx.strokeStyle = c
    ctx.lineWidth = l
    ctx.beginPath()
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
    ctx.stroke()
  }
  const left = w * 0.067,
    right = w * 0.94,
    top = h * 0.25
  if (mode === 'map' || mode === 'side') {
    const side = mode === 'side'
    const zoom = w / (2 * Math.max(1420, (465 * w) / h))
    const p = (e, u) => {
      const q = e.at(e.length * u).p
      return [w / 2 + (-q.z - 990) * zoom, h * 0.5 + (side ? 86 - q.y : q.x - 100) * zoom]
    }
    text(side ? '03   /   三維道路側視' : '01   /   三維道路俯視', left, h * 0.22, ink, fs * 1.45)
    text('起步 → 終點   ·   正交投影', right, h * 0.22, muted, fs, 'right')
    for (const [id, u, name, c] of [
      ['S09', 0.57, 'S09   飛橋', blue],
      ['S10', 0.51, 'S10   高拱', blue],
      ['L', 0.3, '左線   ↑', mint],
      ['R', 0.3, '右線   ↓', amber],
      ['OUT', 0.44, '合流', blue],
    ]) {
      const [x, y] = p(road.edges[id], u),
        base = h * (id === 'R' || (id === 'S10' && !side) ? 0.745 : 0.32)
      path(
        [
          [x, y],
          [x, base],
        ],
        c,
        1.3,
      )
      ctx.fillStyle = c
      ctx.beginPath()
      ctx.arc(x, y, 3, 0, 7)
      ctx.fill()
      text(name, x, base + (base < y ? -8 : fs + 6), c, fs, 'center')
    }
    text('測試幾何   /   C 級參數', left, h * 0.89, muted)
    text(
      '左線 ' +
        road.edges.L.length.toFixed(1) +
        '    ·    右線 ' +
        road.edges.R.length.toFixed(1) +
        '    單位',
      right,
      h * 0.89,
      ink,
      fs,
      'right',
    )
    return
  }
  const bottom = h * 0.515,
    x = (s) => left + ((right - left) * s) / road.total
  const y = (v) => bottom - ((bottom - top) * (v + 50)) / 340
  text('02   /   道路高度', left, top - fs * 0.9, ink, fs * 1.45)
  text('測試單位  ·  分支按共同進度對齊', right, top - fs * 0.9, muted, fs, 'right')
  for (const a of [0, 100, 200]) {
    path(
      [
        [left, y(a)],
        [right, y(a)],
      ],
      '#c0d2e2',
    )
    text(a, left - 10, y(a) + 5, muted, fs * 0.85, 'right')
  }
  for (const edge of Object.values(road.edges)) {
    const points = edge.frames.map((f) => [x(road.progress(edge.id, f.s)), y(f.p.y)])
    path(points, edge.id === 'L' ? mint : edge.id === 'R' ? amber : blue, 3.4)
  }
  const a = road.edges.S09.length,
    b = a + road.airLength
  ctx.fillStyle = '#99bdde38'
  ctx.fillRect(x(a), top, x(b) - x(a), bottom - top)
  for (const [id, dist] of [
    ['S09', 0],
    ['斷口', a],
    ['S10', b],
    ['S11', road.join],
    ['合流', road.join + road.forkLength],
  ]) {
    path(
      [
        [x(dist), top],
        [x(dist), bottom],
      ],
      '#aac4de',
    )
    text(id, x(dist) + 2, bottom + fs * 1.25, muted, fs * 0.87)
  }
  const mark = x(driver.progress)
  path(
    [
      [mark, top],
      [mark, bottom],
    ],
    '#f26d3b',
    2,
  )
  text('03   /   道路截面', left, h * 0.634, ink, fs * 1.45)
  text('藍線為截面，橙線為法線', right, h * 0.634, muted, fs, 'right')
  const width = (right - left) / 3
  const points = [
    [driver.id, driver.s, '車位投影'],
    ['S10', road.edges.S10.length * 0.62, '高拱彎道'],
    ['L', road.edges.L.length * 0.5, '上層支路'],
  ]
  points.forEach(([id, s, label], i) => {
    const f = road.edges[id].at(s),
      cx = left + (i + 0.5) * width,
      cy = h * 0.792
    const radius = Math.min(0.39 * width, h * 0.117)
    const a = Math.asin(f.r.y),
      dx = Math.cos(a),
      dy = -Math.sin(a)
    path(
      [
        [cx - radius * 1.1, cy],
        [cx + radius * 1.1, cy],
      ],
      '#9eb6d1',
    )
    path(
      [
        [cx - radius * dx, cy - radius * dy],
        [cx + radius * dx, cy + radius * dy],
      ],
      blue,
      5,
    )
    path(
      [
        [cx, cy],
        [cx + dy * radius * 0.8, cy - dx * radius * 0.8],
      ],
      '#ef6b34',
      3,
    )
    text(label + '   /   ' + id, cx, h * 0.683, muted, fs * 0.85, 'center')
    text(
      '寬 ' + f.w.toFixed(1) + '  ·  橫坡 ' + ((a * 180) / Math.PI).toFixed(1) + '°',
      cx,
      h * 0.944,
      ink,
      fs,
      'center',
    )
  })
}
