// node --test patch/test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import * as FX from './extras.js'
import { adviceText, analyseSolo, CORNERS, courtMap, feetCrossed, fromKnown, knownAfter, summarise, tripEnds, usualPace, validSolo, weakSpot, weakText } from './solo.js'
import { readSteps, sensorSummary, thirdStomps, validSensor } from './sensor.js'
import { framesOf } from './solo-ui.js'
import { evaluate, session } from './solo-sim.mjs'

const S = ['左前場', '右前場', '左中場', '右中場', '左後場', '右後場']
const task = (id, cue, onset = null, arrival = null, returned = null) => ({ id, target: S[0], cue, onset, arrival, returned })

test('連點只算第一下，停頓後恢復', () => {
  const gate = FX.tapGate()
  assert.deepEqual([0, 90, 180, 270, 360, 700].map(ms => gate.accept(ms * 1000)), [true, false, false, false, false, true])
})

test('復原依序退回，最後移除整趟', () => {
  let tasks = [task(1, 1, 2, 3, 4)]
  tasks = FX.undoLast(tasks); assert.equal(tasks[0].returned, null)
  tasks = FX.undoLast(tasks); assert.equal(tasks[0].arrival, null)
  tasks = FX.undoLast(tasks); assert.equal(tasks[0].onset, null)
  assert.deepEqual(FX.undoLast(tasks), [])
  assert.deepEqual(FX.undoLast([]), [])
})

test('隨機六點每輪各一次且不連續重複', () => {
  for (let run = 0; run < 200; run++) {
    const tasks = []
    for (let i = 0; i < 24; i++) tasks.push({ target: FX.nextRandom(S, tasks) })
    for (let i = 0; i < 24; i += 6) assert.equal(new Set(tasks.slice(i, i + 6).map(t => t.target)).size, 6)
    for (let i = 1; i < 24; i++) assert.notEqual(tasks[i].target, tasks[i - 1].target)
  }
})

test('語音時間只更新尚未標記的最後一趟', () => {
  const live = { state: 'RECORDING', tasks: [task(1, 100)] }
  assert.equal(FX.moveCue(live, 1, 400).tasks[0].cue, 400)
  assert.equal(FX.moveCue({ ...live, tasks: [task(1, 100, 300)] }, 1, 400), undefined)
  assert.equal(FX.moveCue(live, 2, 400), undefined)
  assert.equal(FX.moveCue({ ...live, state: 'RECORDED' }, 1, 400), undefined)
  assert.equal(FX.moveCue(undefined, 1, 400), undefined)
})

test('只隔離壞掉的場次', () => {
  const validate = v => { if (v.sessions.some(s => s.bad) || !v.profiles.some(p => p.participant === v.player)) throw Error('壞') }
  const data = { version: 1, revision: 3, player: 'A', profiles: [{ participant: 'A' }], sessions: [{ id: 1 }, { id: 2, bad: true }, { id: 3 }] }
  assert.deepEqual(FX.salvage(data, validate).sessions.map(s => s.id), [1, 3])
  assert.equal(FX.salvage({ ...data, version: 2 }, validate), undefined)
})

test('影片片段缺漏時只取連續部分', () => {
  const part = seq => ({ seq, sid: 's', type: 'video/webm', blob: new Blob(['x']), durationMs: (seq + 1) * 1000, frames: [{ t: seq }], visualFrames: [] })
  const clip = FX.joinParts([part(0), part(1), part(3)])
  assert.deepEqual([clip.durationMs, clip.blob.size, clip.frames.length], [2000, 2, 2])
  assert.equal(FX.joinParts([part(1)]), undefined)
})

test('模擬軌跡的建議時間誤差在 250 ms 內', () => {
  // 1000 ms 啟動，1800 ms 到位，2300 ms 離開，3100 ms 回位；含點位雜訊
  const ease = u => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, u)))) / 2
  let seed = 1
  const noise = () => ((seed = seed * 16807 % 2147483647) / 2147483647 - .5) * .006
  const frames = Array.from({ length: 120 }, (_, i) => {
    const t = i * 33, x = .5 + .2 * (ease((t - 1000) / 800) - ease((t - 2300) / 800))
    const at = y => [x + noise(), y + noise(), .9]
    return { t, points: [.4, .4, .55, .55, .7, .7, .72, .72, .73, .73].map(at) }
  })
  for (const [field, truth] of [['onset', 1000], ['arrival', 1800], ['returned', 3100]]) {
    const error = Math.abs(FX.suggestTime(frames, field, 0, 4000, 16 / 9) - truth)
    assert.ok(error <= 250, field + ' ' + error)
    console.log(field, '誤差', error, 'ms')
  }
  assert.throws(() => FX.suggestTime(frames.slice(0, 25), 'onset', 0, 4000, 16 / 9), /幅度太小/)
  assert.throws(() => FX.suggestTime([], 'onset', 0, 4000, 16 / 9), /不足/)
})

test('目標重點與快慢差', () => {
  assert.ok(FX.isFocus('到位穩定', 'arrival') && !FX.isFocus('到位穩定', 'outward'))
  assert.equal(FX.spread([{ a: 1 }, { a: null }, { a: 3 }], 'a'), 2)
  assert.equal(FX.spread([{ a: 1 }], 'a'), null)
})

test('模擬單人練習：能分辨主要問題，影像太差時拒絕判斷', () => {
  const good = evaluate({}, { runs: 6, seed: 33 })
  assert.ok(good.correct >= .85, JSON.stringify(good.table))
  const poor = evaluate({ fps: 6 }, { runs: 2, seed: 33 })
  assert.ok(Object.values(poor.table).every(row => row.fail === 2), JSON.stringify(poor.table))
})

test('分析結果可存檔再讀回，壞資料會被擋下', () => {
  const trip = id => ({ id, ok: true, start: 1300, recover: null, offBase: .1, crosses: 0 })
  const result = JSON.parse(JSON.stringify(summarise([1, 2, 3, 4, 5, 6].map(trip))))
  assert.equal(result.problem, 'start')
  assert.ok(validSolo(result) && validSolo(undefined))
  assert.match(adviceText(result), /啟動偏慢/)
  assert.match(adviceText(summarise([trip(1)])), /不足 6 趟/)
  for (const bad of [null, {}, { ...result, problem: 'toString' }, { ...result, trips: [{ id: 1, ok: true, flags: [{}] }] }]) assert.ok(!validSolo(bad))
})

test('轉身面向鏡頭不算腳交叉', () => {
  const body = (hipL, hipR, footL, footR) => [[hipL, .4], [hipR, .4], [0, .55], [0, .55], [footL, .7], [footR, .7]]
  assert.equal(feetCrossed(body(.45, .55, .42, .58), 1), false)
  assert.equal(feetCrossed(body(.55, .45, .58, .42), 1), false)
  assert.equal(feetCrossed(body(.45, .55, .58, .42), 1), true)
  assert.equal(feetCrossed(body(.501, .499, .45, .55), 1), false)
})

test('感測器紀錄：認出三下踏地、對時、分趟', () => {
  // 先走六步（左右交替）、右腳踏三下、再跑兩趟
  const walk = [0, 500, 1000, 1500, 2000, 2500].map((t, i) => ({ t, foot: i % 2 ? 'RIGHT' : 'LEFT' }))
  const stomp = [4000, 4600, 5200].map(t => ({ t, foot: 'RIGHT' }))
  const run = [8500, 8700, 8900, 9100, 12700].map((t, i) => ({ t, foot: i % 2 ? 'RIGHT' : 'LEFT' }))
  const file = steps => JSON.stringify({ type: 'footwork-esp32', version: 1, durationMs: 15000, steps })
  const steps = readSteps(file([...walk, ...stomp, ...run]))
  assert.deepEqual(thirdStomps(steps), [5200])
  // 同一份紀錄連練兩組，兩次踏地都要找到
  assert.deepEqual(thirdStomps([...steps, ...steps.map(step => ({ ...step, t: step.t + 60000 }))]), [5200, 65200])
  assert.throws(() => thirdStomps(walk), /踏三下/)
  // 影片中第三下在 2200 ms，所以感測器時間要減 3000
  const summary = sensorSummary(steps, 2200 - 5200, [{ id: 1, cue: 5000 }, { id: 2, cue: 9000 }], 12000)
  assert.deepEqual(summary.trips, [{ id: 1, first: 500, left: 2, right: 2, fastest: 4 }, { id: 2, first: 700, left: 1, right: 0, fastest: 1 }])
  assert.ok(validSensor(JSON.parse(JSON.stringify(summary))) && validSensor(undefined))
  assert.ok(!validSensor({ trips: [{ id: 1, first: 'x', left: 1, right: 1, fastest: 1 }] }) && !validSensor(null))
  for (const bad of ['{', '{}', file([{ t: 1, foot: 'UP' }]), file([null])]) assert.throws(() => readSteps(bad))
})

test('單人練習：趟數以出題數計算，一組十二題後自動停', t => {
  const task = (returned, extra) => ({ returned, ...extra })
  assert.equal(FX.tripCount({ auto: true, tasks: [task(null), task(null), task(null, { void: true })] }), 2)
  assert.equal(FX.tripCount({ tasks: [task(5), task(null)] }), 1)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let cues = 0, ended = 0
  const stop = FX.runSet(4000, () => cues++, () => ended++)
  t.mock.timers.tick(9999); assert.equal(cues, 0)
  t.mock.timers.tick(1); assert.equal(cues, 1)
  for (let i = 0; i < 20; i++) t.mock.timers.tick(4000)
  assert.deepEqual([cues, ended], [12, 1])
  stop()
  const cancel = FX.runSet(4000, () => cues++, () => ended++)
  cancel(); t.mock.timers.tick(60000)
  assert.deepEqual([cues, ended], [12, 1])
  // 沒拍到人：先提醒，拍到後才出題；一直沒拍到，提醒四次後照常開始
  let lost = true, warned = 0
  const late = FX.runSet(4000, () => cues++, () => ended++, () => lost, () => warned++)
  t.mock.timers.tick(10000); assert.deepEqual([cues, warned], [12, 1])
  lost = false; t.mock.timers.tick(5000); assert.deepEqual([cues, warned], [13, 1])
  lost = true; t.mock.timers.tick(4000); assert.deepEqual([cues, warned], [14, 1])
  late()
  const never = FX.runSet(4000, () => cues++, () => ended++, () => true, () => warned++)
  for (const ms of [10000, 5000, 5000, 5000]) t.mock.timers.tick(ms)
  assert.deepEqual([cues, warned], [14, 5])
  t.mock.timers.tick(5000); assert.deepEqual([cues, warned], [15, 5])
  never()
})

test('有一趟沒有移動時只略過那一趟', () => {
  // 第一個指令站在中心，之後走到旁邊就不再回來，也不再移動
  const body = x => [[x - .02, .4], [x + .02, .4], [x - .02, .5], [x + .02, .5], [x - .02, .6], [x + .02, .6], [x, .62], [x, .62], [x, .63], [x, .63]].map(p => [...p, .9])
  const frames = Array.from({ length: 180 }, (_, i) => ({ t: i * 66, points: body(.4 + .25 * Math.min(1, Math.max(0, (i - 20) / 15))) }))
  const trips = analyseSolo(frames, [0, 4000, 8000], { aspect: 16 / 9, endMs: 11900 })
  assert.deepEqual(trips.map(trip => trip.ok), [true, false, false])
})

test('最後一趟不包含走回去按停止的時間', () => {
  assert.deepEqual(tripEnds([1000, 5000, 9000], 60000), [5000, 9000, 13000])
  assert.deepEqual(tripEnds([1000, 5000], 7000), [5000, 7000])
  assert.deepEqual(tripEnds([1000], 7000), [7000])
  // 中途暫停：走去按手機的時間不算在那一趟
  assert.deepEqual(tripEnds([1000, 5000, 60000, 64000], 90000), [5000, 9000, 64000, 68000])
  assert.deepEqual(sensorSummary([{ t: 1500, foot: 'LEFT' }, { t: 30000, foot: 'RIGHT' }], 0, [1000, 5000, 60000, 64000].map((cue, i) => ({ id: i + 1, cue })), 90000).trips.map(trip => trip.right), [0, 0, 0, 0])
})

test('四分之一的畫面沒抓到腳，仍然可以分析', () => {
  const { table } = evaluate({ fps: 15, drop: .25 }, { calibrated: false, runs: 6 })
  assert.ok(Object.values(table).every(row => !row.fail) && table.none.none === 6, JSON.stringify(table))
})

test('提早離開時，照樣分析前面有拍到的趟次', () => {
  const s = session('none', 41, { word: 700 }), left = s.frames.filter(frame => frame.t < s.cues[8])
  assert.equal(analyseSolo(left, s.cues, { ...s, map: undefined }).filter(trip => trip.ok).length, 8)
})

test('球場四角點錯順序時會請人重點，不會照算', () => {
  const metres = CORNERS.map(corner => corner.metres), near = [[.1, .8], [.9, .8], [.7, .5], [.3, .5]]
  const at = courtMap(near, metres)(near[2])
  assert.ok(Math.hypot(at[0] - 2.59, at[1] - 6.7) < 1e-6)
  const crossed = [near[0], near[1], near[3], near[2]]
  assert.throws(() => courtMap(crossed, metres), /順序不對/)
})

test('逐格讀影片：播放跳格時會補回，不留下大空隙', async () => {
  // 假影片：每次播放前進 stride 毫秒；stride 太大代表手機忙不過來
  const fake = stride => {
    const video = new EventTarget()
    let now = 0, look
    return Object.defineProperties(video, Object.getOwnPropertyDescriptors({
      requestVideoFrameCallback: f => { look = f }, pause() {},
      play: async () => { setImmediate(() => { now += stride; look(0, { mediaTime: now / 1000 }) }) },
      set currentTime(s) { now = s * 1000; setImmediate(() => video.dispatchEvent(new Event('seeked'))) },
    }))
  }
  for (const stride of [1000 / 30, 1000 / 24, 83, 400]) {
    const at = []
    for await (const t of framesOf(fake(stride), 500, 4000)) at.push(t)
    const gaps = at.slice(1).map((t, i) => t - at[i])
    assert.ok(at[0] === 500 && at.at(-1) > 3800 && Math.max(...gaps) <= 107 && Math.min(...gaps) > 0, stride + ' ' + at.length)
    // 30 和 24 fps 的影片都要真的拿到每秒約 15 格，不能每次多等一格
    if (stride < 50) assert.ok(at.length >= 3.5 * 14, stride + ' ' + at.length)
  }
})

test('語音長度不算進反應時間，第一題沒站好也不會整場誤判', () => {
  const cue = { state: 'RECORDING', tasks: [{ id: 1, cue: 1000, voice: true, onset: null }] }
  const done = FX.endCue(cue, 1, 601_000)
  assert.equal(done.tasks[0].said, 600_000)
  assert.equal(FX.endCue(done, 1, 900_000), undefined)
  assert.equal(FX.endCue({ tasks: [{ id: 1, cue: 1000 }] }, 1, 2000), undefined)
  assert.deepEqual([knownAfter(done.tasks[0]), knownAfter({}), Math.round(knownAfter({ voice: true }))], [400, 0, 467])
  for (const options of [{ word: 700 }, { late: .75 }, { view: { x: .3, y: -3.2, z: 1.5 } }]) {
    const result = evaluate(options, { runs: 6, seed: 52 })
    assert.ok(result.correct >= .85, JSON.stringify([options, result.table]))
  }
})

test('計時與感測器結果也扣掉語音時間', () => {
  const task = { voice: true, said: 600_000 }
  assert.deepEqual(fromKnown({ index: 1, reaction: 1, arrival: 2, outward: 1 }, task), { index: 1, reaction: .6, arrival: 1.6, outward: 1 })
  assert.equal(fromKnown({ reaction: null, arrival: null }, task).reaction, null)
  const steps = [{ t: 200, foot: 'LEFT' }, { t: 900, foot: 'RIGHT' }]
  assert.equal(sensorSummary(steps, 0, [{ id: 1, cue: 0, known: 400 }], 4000).trips[0].first, 500)
})

test('啟動快慢跟自己比，天生較慢的人不會被冤枉', () => {
  const slowPerson = evaluate({ word: 700, slower: 250 }, { runs: 8, seed: 71 })
  assert.ok(slowPerson.table.none.none >= 7 && slowPerson.table.start.start >= 6, JSON.stringify(slowPerson.table))
  const firstTime = evaluate({ word: 700, slower: 250 }, { runs: 8, seed: 71, first: true })
  assert.ok(firstTime.table.none.none >= 7, JSON.stringify(firstTime.table))
  // 第一場還沒有基準，不能說「沒有問題」
  const calm = { problem: null, trips: Array(6).fill({ ok: true }) }
  assert.match(adviceText({ ...calm, first: true }), /再練一組才能判斷/)
  assert.equal(adviceText(calm), '這次沒有明顯的問題。')
  const past = (id, created, start) => ({ id, created, solo: { pace: { start, recover: 500 } } })
  assert.deepEqual(usualPace([past('a', 1, 600), past('b', 2, 700), past('c', 9, 100)], { id: 'x', created: 5 }), { start: 700, recover: 500 })
  assert.equal(usualPace([], { id: 'x', created: 5 }), undefined)
  assert.equal(usualPace([{ ...past('a', 1, 600), mode: '固定六點' }], { id: 'x', created: 5, mode: '隨機六點' }), undefined)
  assert.equal(knownAfter({ voice: true }, '固定六點'), 0)
})

test('Wi-Fi 沒有網路時，3 秒後改用離線版', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let network
  const world = { self: { addEventListener() {} }, setTimeout, caches: { match: async () => 'saved' }, fetch: () => network }
  const openPage = vm.runInNewContext(readFileSync(new URL('sw.js', import.meta.url), 'utf8').replace('__FILES__', '[]') + ';openPage', world)
  const settle = async promise => { for (let i = 0; i < 9; i++) await null; t.mock.timers.tick(3000); return promise }
  network = new Promise(() => {}); assert.equal(await settle(openPage('/')), 'saved')
  network = Promise.reject(Error('offline')); assert.equal(await settle(openPage('/')), 'saved')
  network = Promise.resolve('fresh'); assert.equal(await settle(openPage('/')), 'fresh')
  world.caches.match = async () => undefined
  assert.equal(await settle(openPage('/')), 'fresh')
})

test('旁人走過鏡頭前，不會冤枉正常的球員', () => {
  const { table } = evaluate({ view: { x: .3, y: -3, z: 1.2 }, passer: 3 }, { calibrated: false, runs: 8 })
  assert.equal(table.none.none, 8)
})

test('哪個方向最弱：跟自己的其他方向比', () => {
  const names = ['左前場', '右前場', '左中場', '右中場', '左後場', '右後場']
  const practise = (seed, sets, options, court = true) => Array.from({ length: sets }, (_, k) => {
    const s = session('none', seed * 97 + k * 13 + 5, { word: 700, ...options })
    const trips = analyseSolo(s.frames, s.cues, { ...s, map: court ? s.map : undefined }).map((trip, i) => ({ ...trip, id: i + 1 }))
    return { id: k, created: k, mode: '隨機六點', solo: { ...summarise(trips), court }, tasks: s.truth.map((trip, i) => ({ id: i + 1, target: names[trip.target] })) }
  })
  const look = sessions => weakSpot(sessions, sessions.at(-1), names)
  let calm = 0, start = 0, recover = 0
  for (let i = 0; i < 12; i++) {
    const weak = i % 6
    calm += look(practise(i, 3)).worst === null
    const slow = look(practise(i, 3, { weak, weakStart: 400 })).worst
    start += slow?.name === names[weak] && slow.key === 'start'
    const stuck = look(practise(i, 5, { weak, weakRecover: 2 })).worst
    recover += stuck?.name === names[weak] && stuck.key === 'recover'
  }
  assert.ok(calm >= 11 && start >= 11 && recover >= 9, JSON.stringify({ calm, start, recover }))
  // 標球場、架在球網側又有人走過，是最容易亂指的情況
  const hard = { view: { x: .3, y: -3, z: 1.2 }, passer: 2 }
  for (let i = 0; i < 6; i++) assert.equal(look(practise(i + 50, 5, hard)).worst, null)
  const three = practise(3, 3, {}, false)
  assert.equal(look(three).recover, false)   // 沒標球場就不比回位
  assert.ok(three.every(item => validSolo(item.solo)))
  assert.deepEqual(look(three.slice(0, 2)), { more: 1 })
  assert.deepEqual(look([...three.slice(0, 2), { ...three[2], mode: '固定六點' }]), { more: 2 })
  // 舊紀錄沒有存每趟秒數，不能算進組數
  const old = three.map(item => ({ ...item, solo: { ...item.solo, trips: item.solo.trips.map(({ id, ok, flags }) => ({ id, ok, flags })) } }))
  assert.ok(old.every(item => validSolo(item.solo)))
  assert.deepEqual(look(old), { more: 3 })
  // 某個方向一直沒拍到，要講出來
  const cut = three.map(item => ({ ...item, solo: { ...item.solo, trips: item.solo.trips.map(trip => item.tasks[trip.id - 1].target === '左後場' ? { id: trip.id, ok: false, flags: [] } : trip) } }))
  assert.match(weakText(look(cut)), /^左後場拍到的次數還不夠/)
  assert.equal(weakText({ worst: { name: '左後場', key: 'recover', gap: 412 } }), '左後場的回位比右後場慢約 0.4 秒。')
})
