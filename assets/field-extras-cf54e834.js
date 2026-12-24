// 手機版新增邏輯。apply.mjs 會把它發布成 assets/field-extras-<hash>.js，由主程式匯入。
export const STORE_KEY = 'footwork.field.journal.v1'
const DAMAGED = STORE_KEY + '.damaged-'
const BACKUP_KEY = 'footwork.field.backup'
const TAP_GAP_US = 300_000

// ---- 計時 ----

// 連續點擊時，每一下都要離上一下超過 300 ms 才算數。
export function tapGate() {
  let last = -Infinity
  return {
    accept(now) {
      const ok = now - last >= TAP_GAP_US
      last = now
      return ok
    },
    block(now) { last = now },
  }
}

export function undoLast(tasks) {
  const last = tasks.at(-1)
  if (!last) return tasks
  const field = ['returned', 'arrival', 'onset'].find(key => last[key] !== null)
  return field ? [...tasks.slice(0, -1), { ...last, [field]: null }] : tasks.slice(0, -1)
}

// 自動出題的場次沒有人按回位，每一題都算一趟。
export function tripCount(session) {
  return session.tasks.filter(task => !task.void && (session.auto || task.returned !== null)).length
}

// 單人出題：先留時間走到中心，出滿一組就停。回傳取消函式。
// 正在錄影卻沒拍到人（lost）時先不出題，每 5 秒提醒一次；提醒四次仍沒拍到就照常開始，免得光線不好時永遠卡住。
export const SET_SIZE = 12, READY_MS = 10_000
export function runSet(everyMs, cue, finish, lost = () => false, warn = () => {}) {
  let count = 0, waits = 0, timer = setTimeout(function next() {
    if (count === 0 && waits < 4 && lost()) {
      waits++
      timer = setTimeout(next, 5000)
      return warn()
    }
    if (count === SET_SIZE) return finish()
    count++
    timer = setTimeout(next, everyMs)
    cue()
  }, READY_MS)
  return () => clearTimeout(timer)
}

// 六點洗牌：每六趟各出現一次，也不會連續兩趟同一點。
export function nextRandom(targets, tasks, random = Math.random) {
  const blockStart = tasks.length - tasks.length % targets.length
  const used = tasks.slice(blockStart).map(task => task.target)
  const pool = targets.filter(target => !used.includes(target) && target !== tasks.at(-1)?.target)
  return pool[Math.floor(random() * pool.length)]
}

// 只在這趟尚未有任何標記時，把指令時間改成語音真正開始的時間。
export function moveCue(session, taskId, now) {
  const last = session?.tasks.at(-1)
  if (session?.state !== 'RECORDING' || last?.id !== taskId || last.onset !== null || now <= last.cue) return
  return { ...session, updated: now, tasks: [...session.tasks.slice(0, -1), { ...last, cue: now, voice: true }] }
}

// 語音唸完時，記下這題唸了多久（微秒）。
export function endCue(session, taskId, now) {
  const task = session?.tasks.find(item => item.id === taskId)
  if (!task?.voice || task.said !== undefined || now <= task.cue) return
  return { ...session, tasks: session.tasks.map(item => item === task ? { ...task, said: now - task.cue } : item) }
}

// ---- 紀錄保護 ----

export function salvage(data, validate) {
  if (!data || data.version !== 1 || !Array.isArray(data.sessions) || !Array.isArray(data.profiles)) return
  const accepts = value => { try { validate(value); return true } catch { return false } }
  const base = { ...data, revision: Number.isSafeInteger(data.revision) ? data.revision : 0, profiles: [], sessions: [] }
  for (const profile of data.profiles) {
    const next = { ...base, profiles: [...base.profiles, profile], player: profile?.participant }
    if (accepts(next)) base.profiles = next.profiles
  }
  if (!base.profiles.length) return
  if (!base.profiles.some(profile => profile.participant === data.player)) base.player = base.profiles[0].participant
  for (const session of data.sessions) {
    const next = { ...base, sessions: [...base.sessions, session] }
    if (accepts(next)) base.sessions = next.sessions
  }
  return base
}

export function damagedKeys() {
  return Object.keys(localStorage).filter(key => key.startsWith(DAMAGED))
}

export function loadJournal(validate, empty) {
  const raw = localStorage.getItem(STORE_KEY)
  if (!raw) return empty()
  try {
    return validate(JSON.parse(raw))
  } catch (error) {
    let saved
    try { saved = salvage(JSON.parse(raw), validate) } catch { /* 不是 JSON，沿用原錯誤 */ }
    if (!saved) throw error
    // 原始內容先另存成功，才可以覆寫主紀錄；空間不足時會在這裡拋錯並保持原狀。
    localStorage.setItem(DAMAGED + Date.now(), raw)
    localStorage.setItem(STORE_KEY, JSON.stringify(saved))
    return saved
  }
}

export function downloadRaw() {
  const keys = [STORE_KEY, ...damagedKeys()]
  const data = Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)]))
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'footwork-raw-' + Date.now() + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export function markBackup() { localStorage.setItem(BACKUP_KEY, String(Date.now())) }

export function unsavedCount(sessions) {
  const last = Number(localStorage.getItem(BACKUP_KEY)) || 0
  return sessions.filter(session => session.state !== 'RECORDING' && session.created > last).length
}

export function keepStorage() {
  navigator.storage?.persist?.().catch(error => console.warn('無法申請持久儲存', error))
}

// ---- 螢幕保持開啟 ----

export function keepAwake() {
  let lock, ended = false
  const request = async () => {
    if (ended || document.hidden || !navigator.wakeLock) return
    try {
      const next = await navigator.wakeLock.request('screen')
      if (ended) next.release()
      else lock = next
    } catch (error) { console.warn('無法保持螢幕開啟', error) }
  }
  document.addEventListener('visibilitychange', request)
  request()
  return () => {
    ended = true
    document.removeEventListener('visibilitychange', request)
    lock?.release()
  }
}

// ---- 錄影片段暫存（獨立資料庫，不更動原本 footwork-video 的版本） ----

function parts(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('footwork-parts', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('parts', { keyPath: ['sid', 'seq'] })
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      try {
        const tx = db.transaction('parts', mode), request = run(tx.objectStore('parts'))
        tx.oncomplete = () => resolve(request.result)
        tx.onabort = () => reject(tx.error ?? Error('片段暫存中斷'))
      } catch (error) { reject(error) } finally { db.close() }
    }
  })
}

const rangeOf = sid => IDBKeyRange.bound([sid, 0], [sid, Infinity])
export const clearParts = sid => parts('readwrite', store => store.delete(rangeOf(sid)))

// 每秒存一段。暫存失敗只警告，不能讓正在進行的錄影停下來。
export function partWriter(meta, clip) {
  let seq = 0, frames = 0, visual = 0, warned = false
  let queue = clearParts(meta.sid).catch(() => {})
  const add = blob => {
    const part = {
      ...meta, seq: seq++, blob, durationMs: Math.round(performance.now() - clip.started),
      frames: clip.frames.slice(frames), visualFrames: clip.visualFrames.slice(visual),
    }
    frames = clip.frames.length
    visual = clip.visualFrames.length
    queue = queue.then(() => parts('readwrite', store => store.put(part))).catch(error => {
      if (!warned) console.warn('錄影片段暫存失敗，仍會在結束時儲存', error)
      warned = true
    })
  }
  // 正式影片存好後才清掉暫存。
  const clear = () => queue.then(() => clearParts(meta.sid)).catch(error => console.warn('片段暫存未清除', error))
  return { add, clear }
}

export function joinParts(list) {
  // 缺了中間一段的影片無法解碼，只取開頭連續的部分。
  const gap = list.findIndex((part, index) => part.seq !== index)
  const good = gap < 0 ? list : list.slice(0, gap)
  if (!good.length) return
  const { sid, participant, source, startUs, full, type } = good[0]
  return {
    sid, participant, source, startUs, full,
    blob: new Blob(good.map(part => part.blob), { type }), durationMs: good.at(-1).durationMs,
    frames: good.flatMap(part => part.frames), visualFrames: good.flatMap(part => part.visualFrames),
  }
}

export async function recoverClip(sid, save) {
  const clip = joinParts(await parts('readonly', store => store.getAll(rangeOf(sid))))
  if (!clip) return
  await save(clip)
  await clearParts(sid)
  return clip
}

// ---- 模型下載 ----

export const VISION_CACHE = 'footwork-vision-v1'
const VISION_FILES = ['vision/vision_wasm_internal.js', 'vision/vision_wasm_internal.wasm', 'vision/pose_landmarker_lite.task']
const STALL_MS = 30_000

async function download(url, onBytes) {
  const control = new AbortController()
  let timer
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => control.abort(), STALL_MS) }
  alive()
  try {
    const response = await fetch(url, { signal: control.signal })
    if (!response.ok) throw Error('HTTP ' + response.status)
    const reader = response.body.getReader(), chunks = []
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      alive()
      chunks.push(value)
      onBytes(value.length)
    }
    const headers = { 'Content-Type': response.headers.get('Content-Type') ?? 'application/octet-stream' }
    const etag = response.headers.get('ETag')
    if (etag) headers.ETag = etag
    return new Response(new Blob(chunks), { headers })
  } finally { clearTimeout(timer) }
}

// 下載到手機快取；已有的檔案略過。onProgress 收到累計 MB。
export async function fetchVision(onProgress) {
  const cache = await caches.open(VISION_CACHE)
  let bytes = 0
  for (const file of VISION_FILES) {
    const url = new URL(file, document.baseURI).href
    if (await cache.match(url)) continue
    await cache.put(url, await download(url, size => onProgress(((bytes += size) / 1e6).toFixed(1))))
  }
}

// ---- 由點位建議事件時間 ----

export const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]

// 以髖部中點離開起點的距離（除以腿長）推估。回傳影片毫秒；只供定位畫面，不直接寫入計時。
export function suggestTime(frames, field, fromMs, toMs, aspect) {
  const picked = frames.filter(frame => frame.t >= fromMs && frame.t < toMs)
  if (picked.length < 10) throw Error('這趟的有效下肢點位不足，請手動找畫面。')
  const raw = picked.map(({ t, points: p }) => ({
    t, x: (p[0][0] + p[1][0]) / 2 * aspect, y: (p[0][1] + p[1][1]) / 2,
    leg: Math.hypot((p[0][0] + p[1][0] - p[4][0] - p[5][0]) / 2 * aspect, (p[0][1] + p[1][1] - p[4][1] - p[5][1]) / 2),
  }))
  const leg = median(raw.map(point => point.leg))
  const smooth = raw.map((point, i) => {
    const near = raw.slice(Math.max(0, i - 2), i + 3)
    return { t: point.t, x: median(near.map(n => n.x)), y: median(near.map(n => n.y)) }
  })
  const start = smooth.slice(0, 3)
  const x0 = median(start.map(p => p.x)), y0 = median(start.map(p => p.y))
  const away = smooth.map(p => Math.hypot(p.x - x0, p.y - y0) / leg)
  const peak = Math.max(...away)
  if (!(peak >= .4)) throw Error('這趟的移動幅度太小，無法建議時間。')
  // shortcut: 門檻以模擬軌跡設定，累積人工校正過的實拍影片後應重新校準。
  const arrival = away.findIndex(d => d >= peak * .95)
  let index = arrival
  if (field === 'onset') {
    while (index > 0 && away[index - 1] > .08) index--
  } else if (field === 'returned') {
    index = away.findIndex((d, i) => i > arrival && d <= peak * .2)
    if (index < 0) throw Error('影片中沒有看到回到起點的動作。')
  }
  return smooth[index].t
}

// ---- 報告 ----

const FOCUS = { 步法效率: ['outward', 'recovery'], 到位穩定: ['arrival'], 效率與穩定: ['outward', 'arrival', 'recovery'] }
export const isFocus = (goal, field) => !!FOCUS[goal]?.includes(field)

export function spread(rows, field) {
  const values = rows.map(row => row[field]).filter(value => value !== null)
  return values.length < 2 ? null : Math.max(...values) - Math.min(...values)
}

if (typeof navigator !== 'undefined' && navigator.serviceWorker && globalThis.isSecureContext && typeof document !== 'undefined')
  navigator.serviceWorker.register('./sw.js').catch(error => console.warn('離線功能無法啟用', error))

// 單人六點練習分析：由指令時間與下肢點位，找出每趟的時間與最需要改善的一件事。
// 點位順序與網站相同：左右髖、膝、踝、跟、趾，各為 [x, y, 可見度]，x 與 y 是畫面比例。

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

// 複核頁的單人步法分析：需要時把整段影片重新逐格追蹤，再存下最主要的一個問題。

// 每秒看 15 格，漏掉四成仍夠分析
const STEP_MS = 1000 / 15, LONG_SIDE = 960, ENOUGH_FPS = 12, WAIT_MS = 120_000
// shortcut: 逐格分析很慢，只看前 12 趟（模擬也用 12 趟），追蹤變快後可放寬。
const MAX_TRIPS = 12

function once(target, good, act) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(reject, Error('影片讀取逾時。')), 15_000)
    const ok = () => done(resolve), bad = () => done(reject, Error('影片無法解碼。'))
    const done = (end, value) => { clearTimeout(timer); target.removeEventListener(good, ok); target.removeEventListener('error', bad); end(value) }
    target.addEventListener(good, ok)
    target.addEventListener('error', bad)
    act()
  })
}

const seek = (video, ms) => once(video, 'seeked', () => { video.currentTime = ms / 1000 })

async function openVideo(url) {
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  await once(video, 'loadedmetadata', () => { video.src = url; video.load() })
  // iPhone 要播放過才會真的載入畫面；被擋下也沒關係，後面的跳轉會再試一次
  await video.play().catch(() => {})
  video.pause()
  await seek(video, 0)
  return video
}

function closeVideo(video) {
  video.removeAttribute('src')
  video.load()
}

// 逐一交出約每 STEP_MS 一格的畫面，回傳影片毫秒。往前播放比每格跳轉快；瀏覽器不支援或擋下播放時才跳轉。
const EMPTY_MS = 30_000
export async function* framesOf(video, fromMs, toMs) {
  // goal 是固定的時間格；從上一格往後算的話，30 fps 影片每次都多等一格，實際只剩每秒 10 格
  let t = fromMs, goal = fromMs, late = 0
  await seek(video, t)
  yield t
  while (video.requestVideoFrameCallback && late < 3 && t + STEP_MS < toMs) {
    goal = Math.max(goal + STEP_MS, t + STEP_MS / 2)
    const at = await new Promise(resolve => {
      const timer = setTimeout(() => resolve(null), 3000)
      const look = (_, { mediaTime }) => {
        if (mediaTime * 1000 < goal - 8) return void video.requestVideoFrameCallback(look)
        clearTimeout(timer)
        video.pause()
        resolve(mediaTime * 1000)
      }
      video.requestVideoFrameCallback(look)
      video.play().catch(() => { clearTimeout(timer); resolve(null) })
    })
    if (at === null) break
    // 手機忙不過來時播放會跳格；回頭補上該有的那一格，連續三次就改用跳轉
    if (at - t > STEP_MS * 1.6) {
      late++
      t += STEP_MS
      goal = t
      await seek(video, t)
    } else {
      late = 0
      t = at
    }
    yield t
  }
  video.pause()
  for (t += STEP_MS; t < toMs; t += STEP_MS) {
    await seek(video, t)
    yield t
  }
}

// 依影片時間逐格送進追蹤程式，與播放速度和手機快慢無關。
async function retrack(video, spans, makeWorker, onProgress, stopped) {
  const worker = makeWorker()
  const reply = () => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('模型沒有回應，請確認網路後重試。')), WAIT_MS)
    worker.onmessage = ({ data }) => { clearTimeout(timer); data.error ? reject(Error(data.error)) : resolve(data) }
    worker.onerror = event => { clearTimeout(timer); reject(Error(event.message || '無法啟動追蹤程式')) }
  })
  try {
    await reply()
    const scale = Math.min(1, LONG_SIDE / Math.max(video.videoWidth, video.videoHeight)), canvas = document.createElement('canvas')
    canvas.width = Math.round(video.videoWidth * scale)
    canvas.height = Math.round(video.videoHeight * scale)
    const context = canvas.getContext('2d'), frames = []
    const whole = spans.reduce((sum, [from, to]) => sum + to - from, 0)
    let before = 0
    for (const [fromMs, toMs] of spans) {
      for await (const t of framesOf(video, fromMs, toMs)) {
        if (stopped()) return
        context.drawImage(video, 0, 0, canvas.width, canvas.height)
        const image = await createImageBitmap(canvas), next = reply(), done = before + t - fromMs
        worker.postMessage({ image, time: t + 1, turn: 0, probe: false }, [image])
        const { points } = await next
        if (points) frames.push({ t, points })
        if (!frames.length && done > EMPTY_MS) throw Error('影片前 30 秒都找不到人，請調整手機位置再錄一次。')
        onProgress(Math.round(done / whole * 100))
      }
      before += toMs - fromMs
    }
    return frames
  } finally { worker.terminate() }
}

export function soloUI(React, { jsx, jsxs }, makeWorker) {
  function Result({ result, weak }) {
    const flagged = result.trips.filter(trip => trip.flags.length)
    return jsxs('section', { children: [
      jsx('h2', { children: enoughTrips(result) ? '最需要改善的一件事' : '這次無法判斷' }),
      jsx('p', { className: 'finding', children: adviceText(result) }),
      result.problem && jsxs('p', { children: ['可分析的趟次中，約 ', Math.round(result.share * 100), '% 出現這個情況。'] }),
      result.pace && jsxs('p', { children: ['聽出方向後，平均約 ', startSeconds(result), ' 秒啟動。', result.first ? '這是第一場，先當作你的基準，之後會跟自己同模式的場次比快慢。' : ''] }),
      weak && jsx('h3', { children: '哪個方向最弱' }),
      weak && jsxs('p', { children: [weakText(weak), weak.sets ? '（同模式最近 ' + weak.sets + ' 組合計）' : ''] }),
      weak?.sets && !weak.recover ? jsx('small', { children: '想比較左右兩邊的回位，分析前要先標球場四角，累積約 5 組。' }) : null,
      flagged.length > 0 && jsxs('details', { children: [
        jsx('summary', { children: '建議回看的趟次' }),
        flagged.map(trip => jsxs('div', { className: 'item', children: ['第 ' + trip.id + ' 趟', jsx('small', { children: trip.flags.map(flag => FLAG_NAMES[flag]).join('、') })] }, trip.id)),
      ] }),
      jsx('small', { children: '試用功能。判斷標準來自模擬球員，尚未用真人影片校準，請回看影片確認。' }),
    ] })
  }

  function Panel({ takeAuto, mode, usual, clip, url, tasks, startUs, durationMs, onSave }) {
    const [state, setState] = React.useState(''), [busy, setBusy] = React.useState(false), [corners, setCorners] = React.useState(null)
    const run = React.useRef(0), picture = React.useRef(null), panel = React.useRef(null)
    React.useEffect(() => {
      if (takeAuto?.() && trips.length >= 6) {
        panel.current.scrollIntoView()
        start().then(() => window.scrollTo(0, 0))
      }
      return () => { run.current++ }
    }, [])
    const all = startUs === null ? [] : tasks.map(task => ({ id: task.id, void: task.void, cue: (task.cue - startUs) / 1e3, known: knownAfter(task, mode) })).filter(trip => trip.cue >= 0 && trip.cue < durationMs)
    const trips = all.slice(0, MAX_TRIPS), endMs = all[MAX_TRIPS]?.cue ?? durationMs

    async function mark() {
      let video
      try {
        video = await openVideo(url)
        const canvas = picture.current
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
        canvas.getContext('2d').drawImage(video, 0, 0)
        setCorners([])
        setState('')
      } catch (error) { setState('無法顯示畫面 · ' + error.message) } finally { if (video) closeVideo(video) }
    }
    function tap(event) {
      if (!corners || corners.length === 4) return
      const box = event.currentTarget.getBoundingClientRect(), at = [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height]
      const context = event.currentTarget.getContext('2d'), { width, height } = event.currentTarget
      context.fillStyle = '#ccff76'
      context.beginPath()
      context.arc(at[0] * width, at[1] * height, width / 90, 0, 7)
      context.fill()
      setCorners([...corners, at])
    }
    async function start() {
      const id = ++run.current, stopped = () => id !== run.current
      let video
      const release = keepAwake()
      setBusy(true)
      setState('準備影片…')
      try {
        const map = corners?.length === 4 ? courtMap(corners, CORNERS.map(corner => corner.metres)) : undefined
        const cues = trips.map(trip => trip.cue), ends = tripEnds(cues, endMs), fromMs = Math.max(0, cues[0] - 500)
        // 連續的趟次接成一段，暫停的時間跳過不看
        const spans = cues.reduce((list, cue, i) => { if (i && ends[i - 1] === cue) list.at(-1)[1] = ends[i]; else list.push([i ? cue : fromMs, ends[i]]); return list }, [])
        video = await openVideo(url)
        let frames = clip.frames.filter(frame => spans.some(([from, to]) => frame.t >= from && frame.t < to))
        if (clip.full && tripFps(frames, cues, ends) < ENOUGH_FPS)
          frames = await retrack(video, spans, makeWorker, percent => { if (!stopped()) setState('逐格分析中 ' + percent + '%，請保持此頁開啟') }, stopped)
        if (stopped()) return
        const found = analyseSolo(frames, cues, { map, aspect: video.videoWidth / video.videoHeight, endMs, known: trips.map(trip => trip.known) })
        await onSave({ ...summarise(found.map((trip, i) => ({ ...trip, id: trips[i].id })).filter((_, i) => !trips[i].void), usual), court: !!map })
        setState('分析完成，結果在影片上方。')
      } catch (error) {
        if (!stopped()) setState('無法分析 · ' + error.message)
      } finally {
        release()
        if (video) closeVideo(video)
        if (!stopped()) setBusy(false)
      }
    }
    function cancel() { run.current++; setBusy(false); setState('已取消分析。') }

    if (!tasks.length) return null
    const picking = corners && corners.length < 4
    return jsxs('div', { ref: panel, children: [
      jsx('h3', { children: '單人步法分析' }),
      jsx('p', { children: startUs === null ? '缺少對時，無法分析。' : trips.length < 6 ? '影片中的指令只有 ' + trips.length + ' 趟，至少要 6 趟。' : '找出這場最需要改善的一件事' + (all.length > MAX_TRIPS ? '，只分析前 ' + MAX_TRIPS + ' 趟' : '') + '。分析可能需要幾分鐘。建議每 4 秒以上出一題，手機架在球網另一側、面向自己最方便。' }),
      jsx('canvas', { ref: picture, hidden: !corners, onClick: tap, style: { width: '100%', maxWidth: 710, cursor: picking ? 'crosshair' : 'default' } }),
      picking && jsxs('p', { role: 'status', children: ['請點 ', corners.length + 1, '/4：', CORNERS[corners.length].name] }),
      jsxs('div', { className: 'vr-row', children: [
        busy ? jsx('button', { onClick: cancel, children: '取消分析' })
          : jsx('button', { className: 'primary', style: { width: 'auto' }, disabled: trips.length < 6 || !!picking, onClick: start, children: '分析步法' }),
        jsx('button', { disabled: busy, onClick: mark, children: corners ? '重新標球場' : '標球場四角（選用，較準）' }),
        picking && jsx('button', { onClick: () => setCorners(null), children: '不標了' }),
      ] }),
      state && jsx('p', { role: 'status', children: state }),
    ] })
  }
  return { Panel, Result }
}


// 匯入 ESP32 接收器的腳步紀錄，用「同一隻腳連踏三下」和影片對時，再依指令切成每一趟。
const FEET = ['LEFT', 'RIGHT'], MAX_STEPS = 4000

export function readSteps(text) {
  let data
  try { data = JSON.parse(text) } catch { throw Error('這不是腳步紀錄檔，請選接收器下載的 footwork-steps.json。') }
  if (data?.type !== 'footwork-esp32' || data.version !== 1 || !Array.isArray(data.steps)) throw Error('檔案格式不符，請選接收器下載的 footwork-steps.json。')
  if (data.steps.length > MAX_STEPS || !data.steps.every(step => step && Number.isFinite(step.t) && step.t >= 0 && FEET.includes(step.foot))) throw Error('腳步紀錄的內容有誤，可能沒有下載完整。')
  return data.steps.map(({ t, foot }) => ({ t, foot })).sort((a, b) => a.t - b.t)
}

// 走路和跑步一定左右交替，所以同一隻腳連續三下、間隔 0.25 到 1.5 秒，就是對時用的踏地。
// 一份紀錄可能連練好幾組，每組各踏一次，所以回傳每一次的第三下。
export function thirdStomps(steps) {
  const found = []
  for (let i = 2; i < steps.length; i++) {
    const [a, b, c] = steps.slice(i - 2, i + 1)
    const even = [b.t - a.t, c.t - b.t].every(gap => gap >= 250 && gap <= 1500)
    if (even && a.foot === b.foot && b.foot === c.foot && steps[i + 1]?.foot !== c.foot) found.push(c.t)
  }
  if (found.length) return found
  throw Error('找不到對時用的踏地。請在開始錄影後，用同一隻腳連續用力踏三下。')
}

// trips：{ id, cue, known }，known 是多久後才聽得出方向；cue 和 endMs 都是影片時間（毫秒）；offset：感測器時間 + offset = 影片時間
export function sensorSummary(steps, offset, trips, endMs) {
  const at = steps.map(({ t, foot }) => ({ t: t + offset, foot }))
  const ends = tripEnds(trips.map(trip => trip.cue), endMs)
  return { trips: trips.map(({ id, cue, known = 0 }, i) => {
    const own = at.filter(step => step.t >= cue && step.t < ends[i])
    // 每秒最多幾步：任一秒內的最大步數
    const fastest = Math.max(0, ...own.map(from => own.filter(step => step.t >= from.t && step.t < from.t + 1000).length))
    const first = own.find(step => step.t >= cue + known)
    return { id, first: first ? Math.round(first.t - cue - known) : null, left: own.filter(step => step.foot === 'LEFT').length, right: own.filter(step => step.foot === 'RIGHT').length, fastest }
  }) }
}

export function validSensor(sensor) {
  const count = value => Number.isSafeInteger(value) && value >= 0
  return sensor === undefined || !!sensor && Array.isArray(sensor.trips)
    && sensor.trips.every(trip => trip && Number.isSafeInteger(trip.id) && (trip.first === null || count(trip.first)) && count(trip.left) && count(trip.right) && count(trip.fastest))
}

export function sensorUI(React, { jsx, jsxs }) {
  function Result({ sensor, tasks }) {
    const rows = sensor.trips.flatMap(trip => { const task = tasks.find(item => item.id === trip.id); return task && !task.void ? [{ ...trip, target: task.target }] : [] })
    return jsxs('section', { children: [
      jsx('h2', { children: '腳步感測' }),
      jsxs('table', { 'aria-label': '每趟的腳步感測結果', children: [
        jsx('thead', { children: jsx('tr', { children: ['趟次', '第一步', '左／右步數', '最快步頻'].map(name => jsx('th', { children: name }, name)) }) }),
        jsx('tbody', { children: rows.map(row => jsxs('tr', { children: [
          jsx('th', { scope: 'row', children: row.id + ' ' + row.target }),
          jsx('td', { children: row.first === null ? '—' : (row.first / 1000).toFixed(2) + ' 秒' }),
          jsx('td', { children: row.left + '／' + row.right }),
          jsx('td', { children: row.fastest ? '每秒 ' + row.fastest + ' 步' : '—' }),
        ] }, row.id)) }),
      ] }),
      jsx('small', { children: '「第一步」是聽出方向後，第一次有腳落地的時間。試用功能，步數請先和慢動作影片核對。' }),
    ] })
  }

  function Panel({ mode, tasks, startUs, durationMs, currentMs, onSave }) {
    const [steps, setSteps] = React.useState(null), [state, setState] = React.useState(''), [pick, setPick] = React.useState(0)
    const trips = startUs === null ? [] : tasks.map(task => ({ id: task.id, cue: (task.cue - startUs) / 1e3, known: knownAfter(task, mode) })).filter(trip => trip.cue >= 0 && trip.cue < durationMs)
    if (!tasks.length) return null
    async function choose(event) {
      const file = event.target.files?.[0]
      event.target.value = ''
      if (!file) return
      setSteps(null)
      try {
        if (file.size > 1e6) throw Error('檔案太大，請選接收器下載的 footwork-steps.json。')
        const read = readSteps(await file.text())
        const found = thirdStomps(read)
        setSteps(read)
        setPick(found.length - 1)
        setState('讀到 ' + read.length + ' 步，也找到三下踏地。' + (found.length > 1 ? '這份紀錄有 ' + found.length + ' 次踏地，請先選這段影片是哪一次。' : '') + '請把下方影片停在第三下踩到地面的畫面，再按「就是這個畫面」。')
      } catch (error) { setState(error.message) }
    }
    async function align() {
      try {
        const sensor = sensorSummary(steps, currentMs - thirdStomps(steps)[pick], trips, durationMs)
        if (!sensor.trips.some(trip => trip.left + trip.right)) throw Error('對時後，出題期間沒有任何腳步。請確認選的踏地和影片畫面。')
        await onSave(sensor)
        setSteps(null)
        setState('已對好時間，結果在影片上方。')
      } catch (error) { setState('無法儲存 · ' + error.message) }
    }
    return jsxs('div', { children: [
      jsx('h3', { children: '腳步感測器（ESP32）' }),
      trips.length ? jsxs(React.Fragment, { children: [
        jsxs('p', { children: ['連上接收器 Wi-Fi 後，到 ', jsx('a', { href: 'http://192.168.4.1', target: '_blank', rel: 'noreferrer', children: '接收器頁面' }), ' 下載這次的腳步紀錄，再從這裡匯入。'] }),
        jsxs('label', { children: ['匯入腳步紀錄', jsx('input', { type: 'file', accept: '.json,application/json', onChange: choose })] }),
      ] }) : jsx('p', { children: startUs === null ? '缺少對時，無法匯入。' : '影片中沒有指令，無法分趟。' }),
      steps && thirdStomps(steps).length > 1 && jsxs('label', { children: ['這段影片是哪一次踏地', jsx('select', { value: pick, onChange: event => setPick(+event.target.value), children: thirdStomps(steps).map((t, i) => jsxs('option', { value: i, children: ['第 ', i + 1, ' 次（開始記錄後 ', Math.floor(t / 60000), ' 分 ', Math.floor(t / 1000) % 60, ' 秒）'] }, t)) })] }),
      steps && jsxs('button', { className: 'primary', style: { width: 'auto' }, onClick: align, children: ['就是這個畫面（', (currentMs / 1000).toFixed(2), ' 秒）'] }),
      state && jsx('p', { role: 'status', children: state }),
    ] })
  }
  return { Panel, Result }
}

// 半場照實際尺寸畫，單位是公尺：寬 6.1、深 6.7，線寬 4 公分，球網在上方。
const PAD = .45, WIDE = 6.1 + PAD * 2, TALL = 6.7 + PAD * 2, CENTER = [3.05, 3.6]
// 文字放在各區正中間，避開界線
const SPOTS = [[1.55, 1], [4.55, 1], [1.55, 3.6], [4.55, 3.6], [1.55, 5.3], [4.55, 5.3]]

export function courtUI({ jsx, jsxs }, names) {
  return function Court({ selected, onSelect, values = {} }) {
    const to = SPOTS[names.indexOf(selected)]
    return jsxs('div', { className: 'court', children: [
      jsxs('svg', { viewBox: [-PAD, -PAD, WIDE, TALL].join(' '), 'aria-hidden': 'true', children: [
        jsx('path', { className: 'lines', d: 'M0 0V6.7H6.1V0 M.46 0V6.7 M5.64 0V6.7 M0 1.98H6.1 M0 5.94H6.1 M3.05 1.98V6.7' }),
        jsx('path', { className: 'net', d: 'M-.15 0H6.25' }),
        to && jsx('path', { className: 'route', d: 'M' + CENTER + 'L' + to }),
        jsx('circle', { className: 'base', cx: CENTER[0], cy: CENTER[1], r: .16 }),
      ] }),
      names.map((name, i) => {
        const time = values[name]?.median
        const props = {
          className: 'point' + (selected === name ? ' selected' : ''),
          style: { left: (SPOTS[i][0] + PAD) / WIDE * 100 + '%', top: (SPOTS[i][1] + PAD) / TALL * 100 + '%' },
          children: [name, time != null && jsxs('b', { children: [time.toFixed(2), ' 秒'] }, 'time')],
        }
        return onSelect ? jsxs('button', { ...props, 'aria-pressed': selected === name, onClick: () => onSelect(name) }, name) : jsxs('span', props, name)
      }),
    ] })
  }
}
