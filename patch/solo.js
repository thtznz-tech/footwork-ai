// 單人六點練習分析：由指令時間與下肢點位，找出每趟的時間與最需要改善的一件事。
// 點位順序與網站相同：左右髖、膝、踝、跟、趾，各為 [x, y, 可見度]，x 與 y 是畫面比例。
import { median } from './extras.js'

// 標球場時依序點選的位置；座標為公尺，原點在球網中央。手機在哪一側都能用，左右相反不影響距離。
export const CORNERS = [
  { name: '畫面左邊的單打邊線與前發球線交點', metres: [-2.59, 1.98] },
  { name: '畫面右邊的單打邊線與前發球線交點', metres: [2.59, 1.98] },
  { name: '畫面右邊的單打邊線與底線交點', metres: [2.59, 6.7] },
  { name: '畫面左邊的單打邊線與底線交點', metres: [-2.59, 6.7] },
]

// 由四個球場角落（畫面比例 → 公尺）求地面轉換。
export function courtMap(image, metres) {
  // 依序繞一圈時，每個轉角都朝同一邊；點錯順序會變成交叉，照算會把正常人說成沒有回位
  const turns = image.map((a, i) => { const b = image[(i + 1) % 4], c = image[(i + 2) % 4]; return Math.sign((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) })
  if (Math.abs(turns.reduce((sum, turn) => sum + turn, 0)) !== 4) throw Error('四個角落的順序不對，請按「重新標球場」再點一次。')
  const rows = image.flatMap(([x, y], i) => {
    const [u, v] = metres[i]
    return [[x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]]
  })
  for (let c = 0; c < 8; c++) {
    const pivot = rows.slice(c).reduce((best, row, i) => Math.abs(row[c]) > Math.abs(rows[best][c]) ? i + c : best, c)
    ;[rows[c], rows[pivot]] = [rows[pivot], rows[c]]
    if (Math.abs(rows[c][c]) < 1e-9) throw Error('四個角落無法構成球場，請重新點選。')
    for (let r = 0; r < 8; r++) if (r !== c) {
      const k = rows[r][c] / rows[c][c]
      for (let j = c; j < 9; j++) rows[r][j] -= k * rows[c][j]
    }
  }
  const h = rows.map((row, i) => row[8] / row[i])
  return ([x, y]) => { const w = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w] }
}

// 沒有標球場時，以腿長當單位（1 腿長約 0.85 公尺），前後移動會被透視壓縮。
function legMap(frames, aspect) {
  const leg = median(frames.map(({ points: p }) => Math.hypot((p[0][0] + p[1][0] - p[4][0] - p[5][0]) / 2 * aspect, (p[0][1] + p[1][1] - p[4][1] - p[5][1]) / 2)))
  return ([x, y]) => [x * aspect / leg * .85, y / leg * .85]
}

// 最後一趟只看到平常的出題間隔為止，之後走回去按停止不算步法。
// 中途暫停出題時，走去按手機那段也不算，所以間隔超過平常兩倍的趟次一樣截短。
export function tripEnds(cues, durationMs) {
  const gaps = cues.slice(1).map((cue, i) => cue - cues[i]), usual = median(gaps)
  return cues.map((cue, i) => gaps.length === 0 ? durationMs : gaps[i] <= usual * 2 ? cues[i + 1] : Math.min(durationMs, cue + usual))
}

// 模擬顯示有效點位每秒 8.6 格時不會冤枉人，低於 7 格開始亂指，寧可不給建議。
const MIN_FPS = 8

// 用髖部的左右順序當基準：球員轉身面向鏡頭時，畫面左右會整個相反，不能算交叉。
// 側身時兩髖幾乎重疊，分不出左右，也不算。
export function feetCrossed(p, aspect) {
  const hips = (p[1][0] - p[0][0]) * aspect, feet = (p[5][0] - p[4][0]) * aspect
  const leg = Math.abs((p[4][1] + p[5][1] - p[0][1] - p[1][1]) / 2)
  return Math.abs(hips) > leg * .1 && hips * feet < 0
}

// 語音唸到第二個字（左前、右中）才知道往哪跑，所以從唸完三分之二起算反應時間。
// 沒有量到唸了多久時，用一般語音的 0.7 秒。
// 固定六點的順序本來就知道，不必扣。
export const knownAfter = (task, mode) => task.voice && mode !== '固定六點' ? (task.said ?? 700_000) / 1000 * 2 / 3 : 0

// 計時報告：反應和到位都扣掉還聽不出方向的時間
export function fromKnown(row, task, mode) {
  const cut = value => value === null ? null : Math.max(0, value - knownAfter(task, mode) / 1000)
  return { ...row, reaction: cut(row.reaction), arrival: cut(row.arrival) }
}

// 每秒有幾格拍到腳。暫停或提早離開時人不在畫面裡，那幾趟不算影像不好
const MIN_TRIP_FPS = 5
export function tripFps(frames, cues, ends) {
  const trips = cues.map((cue, i) => ({ seen: frames.filter(({ t }) => t >= cue && t < ends[i]).length, seconds: (ends[i] - cue) / 1000 })).filter(({ seen, seconds }) => seen >= seconds * MIN_TRIP_FPS)
  return trips.length ? trips.reduce((sum, trip) => sum + trip.seen, 0) / trips.reduce((sum, trip) => sum + trip.seconds, 0) : 0
}

// known：每個指令發出後，過多久才知道方向（毫秒）
export function analyseSolo(frames, cues, { map, aspect, endMs, known = [] }) {
  const ends = tripEnds(cues, endMs)
  if (tripFps(frames, cues, ends) < MIN_FPS) throw Error('影像品質不足，無法判斷步法。請改善光線或拍攝位置後重錄。')
  const legs = legMap(frames, aspect), ground = map ?? legs
  const raw = frames.map(({ t, points: p }) => { const feet = [(p[4][0] + p[5][0]) / 2, (p[4][1] + p[5][1]) / 2]; return { t, at: ground(feet), near: legs(feet), cross: feetCrossed(p, aspect) } })
  // 前後各 100 ms 的中位數，去掉單格跳點
  const path = raw.map(({ t, cross }, i) => {
    const near = []
    for (let j = i; j >= 0 && t - raw[j].t <= 100; j--) near.push(raw[j])
    for (let j = i + 1; j < raw.length && raw[j].t - t <= 100; j++) near.push(raw[j])
    return { t, x: median(near.map(n => n.at[0])), y: median(near.map(n => n.at[1])), lx: median(near.map(n => n.near[0])), ly: median(near.map(n => n.near[1])), cross }
  })
  // 中心取每次指令當下位置的中位數；只看第一題的話，還沒站好就會整場誤判
  const waits = path.filter(p => cues.some(cue => Math.abs(p.t - cue) < 300))
  if (waits.length < 2) throw Error('指令發出時沒有拍到雙腳。')
  const base = [median(waits.map(p => p.x)), median(waits.map(p => p.y))]
  const trips = cues.map((cue, i) => {
    const end = ends[i], seen = path.filter(p => p.t >= cue && p.t < end)
    if (seen.length < (end - cue) / 1000 * MIN_TRIP_FPS) return { ok: false }
    const from = seen.slice(0, 3), sx = median(from.map(p => p.lx)), sy = median(from.map(p => p.ly))
    // 啟動一律用腿長量：從球網側拍攝時，標球場會放大遠處的誤差，反而量不準
    const moved = seen.map(p => Math.hypot(p.lx - sx, p.ly - sy)), home = seen.map(p => Math.hypot(p.x - base[0], p.y - base[1]))
    const far = Math.max(...home), peak = home.indexOf(far)
    if (far < .5) return { ok: false }
    let go = moved.findIndex(d => d > .35)
    if (go < 0) return { ok: false }   // 這趟沒有離開原地
    while (go > 0 && moved[go - 1] > .12) go--
    let arrive = home.findIndex(d => d > far - .25), leave = peak
    if (arrive < go) arrive = go
    while (leave < home.length - 1 && home[leave + 1] > far - .25) leave++
    const back = home.findIndex((d, j) => j > leave && d < Math.max(.5, far * .25))
    // 左右腳交叉維持兩格以上才算一次，避免左右腳瞬間標反
    let crosses = 0
    for (let j = 1; j < seen.length; j++) if (seen[j].cross && seen[j - 1].cross && !(seen[j - 2]?.cross)) crosses++
    return {
      ok: true, start: seen[go].t - cue - (known[i] ?? 0), travel: seen[arrive].t - seen[go].t,
      recover: back < 0 ? null : seen[back].t - seen[leave].t, offBase: median(home.slice(-3)), crosses,
    }
  })
  return trips
}

// shortcut: 門檻只用模擬球員設定，累積真人單人練習影片後要重新校準。
// 每個人的快慢差很多，所以啟動和回位主要跟自己以前比（SLOWER）；LIMITS 只抓慢到明顯不對的。
// 時間是「量到的值」：啟動會比真實晚約 0.23 秒，回位短約 0.47 秒，因為頭尾的慢速移動看不出來。
const START_LAG = 225
export const LIMITS = { start: 1180, recover: 1500, offBase: .8, crosses: 2 }
const SLOWER = { start: 250, recover: 300 }

// 自己同模式最近五場的平常速度；還沒有紀錄就回傳 undefined
export function usualPace(sessions, current) {
  const past = sessions.filter(item => item.id !== current.id && item.mode === current.mode && item.created < current.created && item.solo?.pace).sort((a, b) => b.created - a.created).slice(0, 5)
  return past.length ? { start: median(past.map(item => item.solo.pace.start)), recover: median(past.map(item => item.solo.pace.recover)) } : undefined
}

export const FLAG_NAMES = { start: '啟動偏慢', recover: '回位偏慢', offBase: '沒有回到基本位置', crosses: '腳步交叉偏多' }
const ADVICE = {
  start: '啟動偏慢：聽到指令後先做啟動步，再移動。',
  recover: '回位偏慢：擊球動作做完立刻推回，不要停留。',
  offBase: '下一題出來時，還沒回到基本位置：打完立刻推回中心。一直來不及的話，先把出題間隔調長。',
  crosses: '腳步容易交叉：練習一次交叉後就接跨步。',
}

function pace(trips) {
  const middle = key => Math.round(median(trips.map(trip => trip[key]).filter(value => value !== null)) || 0)
  return { start: middle('start'), recover: middle('recover') }
}

// 一次只給一個重點：至少三成趟次超過門檻，取比例最高的；同分時取超過最多的。
export function summarise(trips, usual) {
  const limits = { ...LIMITS }
  if (usual) for (const key in SLOWER) limits[key] = Math.min(LIMITS[key], usual[key] + SLOWER[key])
  const good = trips.filter(trip => trip.ok)
  const rows = trips.map(trip => ({ id: trip.id, ok: trip.ok, ...(trip.ok ? { start: Math.round(trip.start), recover: trip.recover === null ? null : Math.round(trip.recover) } : {}), flags: trip.ok ? Object.keys(limits).filter(key => trip[key] !== null && trip[key] >= limits[key]) : [] }))
  const scores = Object.entries(limits).map(([key, limit]) => {
    const values = good.map(trip => trip[key]).filter(value => value !== null)
    return { key, share: values.filter(value => value >= limit).length / Math.max(1, values.length), ratio: median(values) / limit }
  }).filter(score => score.share >= .3).sort((a, b) => b.share - a.share || b.ratio - a.ratio)
  // 來不及回位常常是啟動或回位太慢造成的，先講原因
  const main = scores[0]?.key === 'offBase' && scores.find(score => score.key in SLOWER) || scores[0]
  const enough = good.length >= 6
  return { problem: enough && main ? main.key : null, share: main?.share ?? 0, trips: rows, ...(enough ? { pace: pace(good), first: !usual } : {}) }
}

// 哪個方向最弱：同模式最近六組合起來，跟自己的其他方向比，不需要以前的正常紀錄。
// 只有兩組時模擬會亂指方向，所以至少三組、每個方向五趟。
// 回位時間受距離和拍攝角度影響，只跟左右對稱的方向比，只用有標球場的場次；
// 只有三組時會亂指，要累積五組。
// 兩種都要四分之三的趟次比對照慢才算，免得旁人入鏡的一兩趟影響結果。
// shortcut: 門檻只用模擬球員設定，累積真人影片後要重新校準。
const WEAK = { sets: 3, latest: 6, each: 5, courtSets: 5, gap: 250 }
const mirror = name => name.replace(/[左右]/, side => side === '左' ? '右' : '左')

export function weakSpot(sessions, current, names) {
  const sets = sessions.filter(item => item.mode === current.mode && item.created <= current.created && item.solo && enoughTrips(item.solo) && item.solo.trips.some(trip => trip.ok && Number.isFinite(trip.start)))
    .sort((a, b) => b.created - a.created).slice(0, WEAK.latest)
  if (sets.length < WEAK.sets) return { more: WEAK.sets - sets.length }
  const start = Object.fromEntries(names.map(name => [name, []])), recover = Object.fromEntries(names.map(name => [name, []]))
  for (const { solo, tasks } of sets) {
    const good = solo.trips.filter(trip => trip.ok && Number.isFinite(trip.start)), usual = median(good.map(trip => trip.start))
    for (const trip of good) {
      const to = tasks.find(task => task.id === trip.id)?.target
      if (!start[to]) continue
      start[to].push(trip.start - usual)   // 扣掉當天整體的快慢
      if (solo.court && Number.isFinite(trip.recover)) recover[to].push(trip.recover)
    }
  }
  const unseen = names.filter(name => start[name].length < WEAK.each)
  if (unseen.length) return { unseen }
  const compared = names.every(name => recover[name].length >= WEAK.each) && sets.filter(item => item.solo.court).length >= WEAK.courtSets
  const slower = (name, key, values, base) => {
    const low = [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 4)]
    return { name, key, gap: low - base >= WEAK.gap / 3 ? median(values) - base : 0 }
  }
  const found = names.flatMap(name => [
    slower(name, 'start', start[name], median(names.filter(other => other !== name).map(other => median(start[other])))),
    ...(compared ? [slower(name, 'recover', recover[name], median(recover[mirror(name)]))] : []),
  ]).filter(item => item.gap >= WEAK.gap).sort((a, b) => b.gap - a.gap)
  return { sets: sets.length, worst: found[0] ?? null, recover: compared }
}

export function weakText({ more, unseen, worst, recover }) {
  if (more) return '再練 ' + more + ' 組並分析步法，就能比較六個方向。'
  if (unseen) return unseen.join('、') + '拍到的次數還不夠，暫時無法比較。請確認跑到那裡時雙腳都在畫面內。'
  if (worst) return worst.name + (worst.key === 'start' ? '的啟動比其他方向慢約 ' : '的回位比' + mirror(worst.name) + '慢約 ') + (worst.gap / 1000).toFixed(1) + ' 秒。'
  return recover ? '六個方向的啟動差不多，左右兩邊的回位也差不多。' : '六個方向的啟動差不多。'
}

export const enoughTrips = ({ trips }) => trips.filter(trip => trip.ok).length >= 6

export const startSeconds = ({ pace }) => (Math.max(0, pace.start - START_LAG) / 1000).toFixed(2)

export function adviceText({ problem, trips, first }) {
  if (!enoughTrips({ trips })) return '可分析的趟次不足 6 趟，請確認雙腳都在畫面內、沒有旁人入鏡，再錄一次。'
  if (!problem && first) return '站位和腳步交叉沒有明顯的問題。啟動和回位的快慢要跟自己比，再練一組才能判斷。'
  return problem ? ADVICE[problem] : '這次沒有明顯的問題。'
}

// 匯入的備份也會經過這裡，格式不對就不能進到畫面。
export function validSolo(solo) {
  return solo === undefined || !!solo && (solo.problem === null || Object.hasOwn(LIMITS, solo.problem)) && Number.isFinite(solo.share) && (solo.pace === undefined || !!solo.pace && Number.isFinite(solo.pace.start) && Number.isFinite(solo.pace.recover)) && Array.isArray(solo.trips) && (solo.court === undefined || typeof solo.court === 'boolean')
    && solo.trips.every(trip => trip && Number.isSafeInteger(trip.id) && typeof trip.ok === 'boolean' && (trip.start === undefined || Number.isFinite(trip.start)) && (trip.recover === undefined || trip.recover === null || Number.isFinite(trip.recover)) && Array.isArray(trip.flags) && trip.flags.every(flag => Object.hasOwn(LIMITS, flag)))
}
