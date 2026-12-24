// 虛擬球員跑六點，加入步法錯誤與骨架誤差，檢查 solo.js。用法：node patch/solo-sim.mjs
import { analyseSolo, CORNERS as MARKS, courtMap, summarise } from './solo.js'

const TARGETS = [[-2.1, 1.2], [2.1, 1.2], [-2.2, 3.6], [2.2, 3.6], [-2, 6], [2, 6]], BASE = [0, 3.6]
const CORNERS = MARKS.map(mark => mark.metres)
function random(seed) {
  const next = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
  return { u: (a = 0, b = 1) => a + (b - a) * next(), n: (sd = 1) => sd * Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()) }
}
// 針孔相機；手機架在底線後方
function camera({ x = .4, y = 12, z = 2.6, fov = 65, aspect = 16 / 9 }) {
  const f = [0 - x, 3.5 - y, .5 - z], len = Math.hypot(...f), F = f.map(v => v / len)
  const R = [F[1], -F[0], 0], rl = Math.hypot(...R), r = R.map(v => v / rl), U = [r[1] * F[2] - r[2] * F[1], r[2] * F[0] - r[0] * F[2], r[0] * F[1] - r[1] * F[0]]
  const k = .5 / Math.tan(fov * Math.PI / 360)
  return p => { const d = [p[0] - x, p[1] - y, p[2] - z], dot = v => v[0] * d[0] + v[1] * d[1] + v[2] * d[2]; return [.5 + k * dot(r) / dot(F), .5 - k * aspect * dot(U) / dot(F)] }
}
const ease = u => { u = Math.min(1, Math.max(0, u)); return u ** 3 * (10 - 15 * u + 6 * u * u) }

export function session(kind, seed, { fps = 15, noise = .026, drop = .15, view = {}, tripN = 12, cornerErr = .004, gap = 4000, severity = 1, word = 0, late = 0, slower = 0, tired = 0, passer = 0, weak = -1, weakStart = 0, weakRecover = 1 } = {}) {
  const R = random(seed), cam = camera(view), aspect = 16 / 9, skill = R.u(.9, 1.12)
  const cues = Array.from({ length: tripN }, (_, i) => 1000 + i * gap), truth = [], legs = []
  let here = [BASE[0] + late, BASE[1] + late], order = []
  const begin = here
  cues.forEach((cue, i) => {
    if (!order.length) order = TARGETS.map(t => [R.u(), t]).sort((a, b) => a[0] - b[0]).map(t => t[1])
    const to = order.pop(), target = TARGETS.indexOf(to), hits = R.u() < .75   // 犯錯的人也不是每趟都錯
    const known = word * 2 / 3   // 聽到第二個字才知道方向
    const start = known + (slower + tired * i / tripN + R.u(330, 520) + (kind === 'start' && hits ? R.u(300, 550) * severity : 0) + (target === weak ? weakStart : 0)) * skill
    const dist = Math.hypot(to[0] - here[0], to[1] - here[1]), travel = (350 + 260 * dist) * skill
    const dwell = R.u(150, 350), recover = (300 + 250 * dist) * skill * (kind === 'recover' && hits ? 1 + R.u(.6, 1) * severity : 1) * (target === weak ? weakRecover : 1)
    const stop = kind === 'offBase' && hits ? R.u(.4, .6) * severity : R.n(.06)
    const rest = [to[0] + (BASE[0] - to[0]) * (1 - Math.abs(stop)), to[1] + (BASE[1] - to[1]) * (1 - Math.abs(stop))]
    const a = cue + start, b = a + travel, c = b + dwell, d = c + recover
    truth.push({ start, travel, recover, target })
    legs.push({ a, b, c, d, from: here, to, rest, tangle: kind === 'crosses' && hits && R.u() < severity, back: to[1] > 5 })
    here = rest
  })
  const at = t => { let p = [...begin]; for (const l of legs) { if (t < l.a) break; const u = ease((t - l.a) / (l.b - l.a)), v = ease((t - l.c) / (l.d - l.c)); p = [0, 1].map(i => t < l.c ? l.from[i] + (l.to[i] - l.from[i]) * u : l.to[i] + (l.rest[i] - l.to[i]) * v) } return p }
  const foot = (t, side) => {   // 兩腳輪流跨步，每步 280 ms
    const period = 280, phase = t / period + (side > 0 ? .5 : 0), n = Math.floor(phase), u = Math.min(1, (phase - n) / .5)
    const land = m => {
      const when = (m - (side > 0 ? .5 : 0) + .5) * period, l = legs.find(l => when > l.a && when < l.b), h = at(when + 70)
      const k = l ? Math.floor((when - l.a) / period) : -1
      const over = l && side > 0 && (l.tangle ? k % 2 === 0 : l.back && k === 1)
      return [h[0] + (over ? -.42 : side * .2), h[1]]
    }
    const p = land(n - 1), q = land(n)
    return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, .08 + .07 * Math.sin(Math.PI * u) * (Math.hypot(q[0] - p[0], q[1] - p[1]) > .1)]
  }
  const endMs = cues.at(-1) + gap, frames = []
  let hidden = 0
  // 有人從手機和球員中間走過，追蹤程式改追那個人一陣子
  const near = (view.y ?? 12) < 0 ? -.8 : 8.6, walks = Array.from({ length: passer }, () => { const from = R.u(cues[0], endMs - 2500); return { from, to: from + R.u(1000, 2500), way: R.u() < .5 ? -1 : 1 } })
  for (let t = 0; t < endMs; t += 1000 / fps) {
    if (hidden > t || R.u() < drop) { if (R.u() < .08) hidden = t + R.u(100, 350); continue }
    const walk = walks.find(w => t >= w.from && t < w.to), wx = walk && walk.way * (-1.6 + (t - walk.from) / 1000 * 1.3)
    const h = walk ? [wx, near] : at(t), swing = walk ? .3 * Math.sin(t / 180) : 0
    const L = walk ? [wx - swing, near, .08] : foot(t, -1), Q = walk ? [wx + swing, near, .08] : foot(t, 1), low = .9 - .2 * Math.min(1, Math.hypot(h[0] - BASE[0], h[1] - BASE[1]) / 2)
    const world = [[h[0] - .12, h[1], low], [h[0] + .12, h[1], low], ...[L, Q].map((p, i) => [(p[0] + h[0] + (i ? .12 : -.12)) / 2, (p[1] + h[1]) / 2 - .12, low / 2]), L, Q, L, Q, L, Q]
    let points = world.map(cam)
    const leg = Math.abs(points[0][1] - points[4][1])
    // 中位誤差約為腿長 noise 倍，另有 5% 明顯跳點、1% 左右標反（取自先前真實影片測試）
    points = points.map(([x, y]) => { const s = leg * noise / 1.18 * (R.u() < .05 ? 6 : 1); return [x + R.n(s) / aspect, y + R.n(s), .9] })
    if (R.u() < .01) points = points.map((_, i) => points[i ^ 1])
    // 跑出畫面就拍不到
    if (points.some(([x, y]) => x < 0 || x > 1 || y < 0 || y > 1)) continue
    frames.push({ t, points })
  }
  const image = CORNERS.map(([x, y]) => cam([x, y, 0]).map(v => v + R.n(cornerErr)))
  return { frames, cues, truth, known: cues.map(() => word * 2 / 3), endMs, aspect, map: courtMap(image, CORNERS) }
}

const KINDS = ['none', 'start', 'recover', 'offBase', 'crosses']
const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * q))] }
export function evaluate(options, { calibrated = true, runs = 60, seed = 1, first = false } = {}) {
  const table = {}, error = { start: [], travel: [], recover: [] }; let missing = 0, total = 0
  for (const kind of KINDS) for (let r = 0; r < runs; r++) {
    const s = session(kind, seed * 1e5 + r * 7 + KINDS.indexOf(kind) * 1009, options)
    // 同一個人先前正常練過一場，當作他的平常速度
    const before = session('none', seed * 1e5 + r * 7 + KINDS.indexOf(kind) * 1009, options)
    let got, usual
    try {
      if (!first) usual = summarise(analyseSolo(before.frames, before.cues, { ...before, map: calibrated ? before.map : undefined }).map((trip, i) => ({ ...trip, id: i + 1 }))).pace
      const trips = analyseSolo(s.frames, s.cues, { ...s, map: calibrated ? s.map : undefined })
      trips.forEach((t, i) => { total++; if (!t.ok) { missing++; return } for (const k in error) if (t[k] !== null) error[k].push(t[k] - s.truth[i][k]) })
      got = summarise(trips.map((trip, i) => ({ ...trip, id: i + 1 })), usual).problem ?? 'none'
    } catch { got = 'fail' }
    ;(table[kind] ??= {})[got] = (table[kind][got] ?? 0) + 1
  }
  const right = KINDS.map(k => (table[k][k] ?? 0) / runs)
  return { correct: right.reduce((a, b) => a + b) / KINDS.length, each: Object.fromEntries(KINDS.map((k, i) => [k, right[i]])), table, missing: missing / total,
    error: Object.fromEntries(Object.entries(error).map(([k, v]) => [k, { bias: Math.round(pct(v, .5)), p90: Math.round(pct(v.map(e => Math.abs(e - pct(v, .5))), .9)) }])) }
}
const show = (name, r) => console.log(name.padEnd(26), (r.correct * 100).toFixed(0).padStart(3) + '%', JSON.stringify(Object.fromEntries(Object.entries(r.each).map(([k, v]) => [k, Math.round(v * 100)]))), '漏', (r.missing * 100).toFixed(0) + '%', JSON.stringify(r.error))
if (process.argv[1]?.endsWith('solo-sim.mjs')) {
  show('有標球場 15fps', evaluate({})); show('沒標球場 15fps', evaluate({}, { calibrated: false }))
  console.log(JSON.stringify(evaluate({}).table))
}
