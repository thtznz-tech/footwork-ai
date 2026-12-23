import { knownAfter, lastTripEnd } from './solo.js'

// 匯入 ESP32 接收器的腳步紀錄，用「同一隻腳連踏三下」和影片對時，再依指令切成每一趟。
const FEET = ['LEFT', 'RIGHT'], MAX_STEPS = 4000

export function readSteps(text) {
  let data
  try { data = JSON.parse(text) } catch { throw Error('這不是腳步紀錄檔，請選接收器下載的 footwork-steps.json。') }
  if (data?.type !== 'footwork-esp32' || data.version !== 1 || !Array.isArray(data.steps)) throw Error('檔案格式不符，請選接收器下載的 footwork-steps.json。')
  if (data.steps.length > MAX_STEPS || !data.steps.every(step => step && Number.isFinite(step.t) && step.t >= 0 && FEET.includes(step.foot))) throw Error('腳步紀錄的內容有誤，可能沒有下載完整。')
  return data.steps.map(({ t, foot }) => ({ t, foot })).sort((a, b) => a.t - b.t)
}

// 走路和跑步一定左右交替，所以同一隻腳連續三下、間隔 0.25 到 1.5 秒，就是對時用的踏地。回傳第三下。
export function thirdStomp(steps) {
  for (let i = 2; i < steps.length; i++) {
    const [a, b, c] = steps.slice(i - 2, i + 1)
    const even = [b.t - a.t, c.t - b.t].every(gap => gap >= 250 && gap <= 1500)
    if (even && a.foot === b.foot && b.foot === c.foot && steps[i + 1]?.foot !== c.foot) return c.t
  }
  throw Error('找不到對時用的踏地。請在開始錄影後，用同一隻腳連續用力踏三下。')
}

// trips：{ id, cue, known }，known 是多久後才聽得出方向；cue 和 endMs 都是影片時間（毫秒）；offset：感測器時間 + offset = 影片時間
export function sensorSummary(steps, offset, trips, endMs) {
  const at = steps.map(({ t, foot }) => ({ t: t + offset, foot }))
  const lastEnd = lastTripEnd(trips.map(trip => trip.cue), endMs)
  return { trips: trips.map(({ id, cue, known = 0 }, i) => {
    const own = at.filter(step => step.t >= cue && step.t < (trips[i + 1]?.cue ?? lastEnd))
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
    const [steps, setSteps] = React.useState(null), [state, setState] = React.useState('')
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
        thirdStomp(read)
        setSteps(read)
        setState('讀到 ' + read.length + ' 步，也找到三下踏地。請把下方影片停在第三下踩到地面的畫面，再按「就是這個畫面」。')
      } catch (error) { setState(error.message) }
    }
    async function align() {
      try {
        await onSave(sensorSummary(steps, currentMs - thirdStomp(steps), trips, durationMs))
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
      steps && jsxs('button', { className: 'primary', style: { width: 'auto' }, onClick: align, children: ['就是這個畫面（', (currentMs / 1000).toFixed(2), ' 秒）'] }),
      state && jsx('p', { role: 'status', children: state }),
    ] })
  }
  return { Panel, Result }
}
