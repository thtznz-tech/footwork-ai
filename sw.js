// 由 patch/apply.mjs 填入檔名後輸出成 /sw.js
const SHELL = 'footwork-shell-94e3db69'
const VISION = 'footwork-vision-v1'
const FILES = ["./","./manifest.webmanifest","./icon-192.png","./assets/field-extras-2982f48d.js","./assets/index-a594a1ac.js","./assets/index-c7cbcfd5.css","./assets/pose.worker-87618f3d.js"]

self.addEventListener('install', event => {
  event.waitUntil(caches.open(SHELL).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key.startsWith('footwork-shell-') && key !== SHELL).map(key => caches.delete(key))))
    .then(() => self.clients.claim()))
})

const tag = response => (response.headers.get('ETag') ?? '').replace(/^W\//, '')

async function refreshVision(request, cached) {
  const head = await fetch(request.url, { method: 'HEAD', cache: 'no-cache' })
  if (!head.ok || tag(head) === tag(cached)) return
  const fresh = await fetch(request.url, { cache: 'no-cache' })
  if (fresh.ok) await (await caches.open(VISION)).put(request.url, fresh)
}

// 有網路就拿最新首頁，發布新版不會被舊快取卡住。
// 連著接收器或訊號很差的 Wi-Fi 時，網路不會報錯只會一直等，所以 3 秒沒回應就用離線版。
async function openPage(request) {
  const saved = await caches.match('./')
  if (!saved) return fetch(request)
  return Promise.race([fetch(request).catch(() => saved), new Promise(resolve => setTimeout(resolve, 3000, saved))])
}

self.addEventListener('fetch', event => {
  const { request } = event, url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== location.origin || !url.href.startsWith(registration.scope)) return
  if (request.mode === 'navigate') {
    event.respondWith(openPage(request))
  } else if (url.pathname.includes('/vision/')) {
    const cached = caches.open(VISION).then(cache => cache.match(request.url))
    event.respondWith(cached.then(hit => hit ?? fetch(request)))
    event.waitUntil(cached.then(hit => hit && refreshVision(request, hit)).catch(() => {}))
  } else {
    event.respondWith(caches.match(request.url).then(hit => hit ?? fetch(request)))
  }
})
