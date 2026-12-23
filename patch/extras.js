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
