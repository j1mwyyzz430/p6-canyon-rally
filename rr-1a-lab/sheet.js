// Rendered from the current road object. Distance along each fork is normalized
// to shared progress on this plot; the simulator still uses its own edge length.
export function drawSheet(canvas, road, driver, mode = 'sheet', ortho) {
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
  if (mode === 'map' || mode === 'side' || mode === 'reverse') {
    const side = mode !== 'map'
    const project = (v) => {
      const q = v.clone().project(ortho)
      return [((1 + q.x) * w) / 2, ((1 - q.y) * h) / 2]
    }
    text(
      side ? (mode === 'side' ? '03   /   左側視圖' : '04   /   右側視圖') : '01   /   三維道路俯視',
      left,
      h * 0.166,
      ink,
      fs * 1.3,
    )
    text('正交投影   ·   C 級道路', right, h * 0.166, muted, fs, 'right')
    const draw = (points, c) => path(points.map(project), c, 2.8)
    const e = road.edges
    for (const id of ['R', 'L', 'OUT', 'S10', 'S09'])
      draw(
        e[id].frames.map((f) => f.p),
        id === 'R' ? amber : id === 'L' ? mint : blue,
      )
    ctx.setLineDash([5, 4])
    draw([road.air.at(0), road.air.at(road.air.length)], '#c35e01')
    ctx.setLineDash([])
    const contact = driver.lastContact?.contact || e.S10.at(81).p
    const [cx, cy] = project(contact)
    ctx.strokeStyle = '#008359'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(cx, cy, 6, 0, 7)
    ctx.stroke()
    const [x, y] = project(driver.pose.p)
    ctx.fillStyle = '#df1959'
    ctx.beginPath()
    ctx.arc(x, y, 4, 0, 7)
    ctx.fill()
    for (const [i, [k, c]] of [
      ['S09–10 及出口', blue],
      ['斷口飛行', '#b85a10'],
      [driver.lastContact ? '本次落點' : '基準落點', '#008359'],
      ['左線主路', mint],
      ['右線候選 ' + (road.cfg.alternate ? 'B' : 'A'), amber],
    ].entries()) {
      text(k, left + (i * (right - left)) / 5, h * 0.887, c, fs * 0.95)
    }
    return
  }
  const bottom = h * 0.515,
    x = (s) => left + ((right - left) * s) / road.total
  const y = (v) => bottom - ((bottom - top) * (v + 50)) / Math.max(360, road.cfg.height * 300 + 60)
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
    ['S11', road.progress('S10', 1200)],
    ['分岔', road.join],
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
