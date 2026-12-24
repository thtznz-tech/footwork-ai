// 複核頁的單人步法分析：需要時把整段影片重新逐格追蹤，再存下最主要的一個問題。
import { keepAwake } from './extras.js'
import { CORNERS, adviceText, analyseSolo, courtMap, enoughTrips, FLAG_NAMES, knownAfter, startSeconds, summarise, tripEnds, tripFps, weakText } from './solo.js'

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
