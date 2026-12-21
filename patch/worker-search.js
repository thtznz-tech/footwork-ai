// 由 apply.mjs 插入 pose.worker：整張畫面找不到球員時，放大局部再找。
const FW_NEAR_MS = 400, FW_SEARCH_MS = 300, FW_ZOOM_MS = 1000
let fwLastSearch = -Infinity, fwZoomUntil = -Infinity

// 長邊方向三個互相重疊的正方形，遠處的球員在每塊裡會放大近兩倍。
function fwTiles(w, h) {
  const side = Math.min(w, h)
  return [0, .5, 1].map(k => ({ side, left: Math.round((w - side) * k), top: Math.round((h - side) * k) }))
}

function fwAround(track, w, h) {
  const side = Math.min(w, h, Math.round(Math.max(.25, track.size * 6) * h))
  const place = (center, length) => Math.max(0, Math.min(length - side, Math.round(center * length - side / 2)))
  return [{ side, left: place(track.x, w), top: place(track.y, h) }]
}

async function fwDetect(model, image, squares) {
  const found = []
  for (const { side, left, top } of squares) {
    const part = await createImageBitmap(image, left, top, side, side)
    try {
      for (const pose of model.detect(part).landmarks)
        found.push(pose.map(p => ({ ...p, x: (p.x * side + left) / image.width, y: (p.y * side + top) / image.height })))
    } finally { part.close() }
  }
  return found
}

// 畫面裡有觀眾、裁判時，取身形最大的一位。後腳常被擋住，六個下肢關節有四個清楚即可先鎖定。
function fwLargest(poses) {
  const height = pose => (pose[27].y + pose[28].y - pose[11].y - pose[12].y) / 2
  return poses.filter(pose => pose.slice(23, 29).filter(p => p.visibility >= .55).length >= 4).sort((a, b) => height(b) - height(a)).slice(0, 1)
}

// 單人模式的一格：放大追蹤有效時直接用；否則先看整張，再放大找。image 需為 ImageBitmap。
async function fwTrack(video, still, picker, image, time, confirming) {
  const { width: w, height: h } = image, before = picker.track
  const near = before && time - before.time < FW_NEAR_MS
  const attempt = poses => {
    const result = picker.select(poses, time, w, h), track = picker.track
    picker.track = before
    if (result.points || result.partial) return { poses, result, track }
  }
  const use = ({ poses, result, track }) => { picker.track = track; return { poses, result } }
  const zoom = async () => attempt(await fwDetect(still, image, fwAround(before, w, h)))
  // 放大後只看到部分關節時，仍要試整張；整張也不行才採用部分結果。
  const zoomed = near && time < fwZoomUntil
  let hit = zoomed ? await zoom() : undefined
  if (hit?.result.points) return use(hit)
  const poses = video.detectForVideo(image, time).landmarks
  const result = picker.select(poses, time, w, h), after = picker.track
  if (result.points) {
    fwZoomUntil = -Infinity
    return { poses, result }
  }
  picker.track = before
  if (near && !zoomed) hit = await zoom()
  if (hit) {
    fwZoomUntil = time + FW_ZOOM_MS
    return use(hit)
  }
  if (!near && (confirming || time - fwLastSearch >= FW_SEARCH_MS)) {
    fwLastSearch = time
    const found = fwLargest(await fwDetect(still, image, fwTiles(w, h)))
    if (found.length) {
      const next = picker.select(found, time, w, h)
      if (next.points || picker.track !== before) return { poses: found, result: next }
      return { poses: found, result }
    }
  }
  picker.track = after
  return { poses, result }
}
