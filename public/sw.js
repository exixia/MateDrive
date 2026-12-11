const CACHE_VERSION = 'v5'
const CACHE_NAME = `matedrive-${CACHE_VERSION}`
const PRECACHE = ['/offline.html', '/manifest.json']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => (key.startsWith('matedrive-') || key.startsWith('tesla-dashboard-')) && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // 接口、高德代理、认证页及 Next.js RSC 动态请求绝不缓存
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/_AMapService') ||
    url.pathname.startsWith('/amap-service') ||
    url.pathname === '/login' ||
    url.pathname === '/setup' ||
    url.pathname === '/settings' ||
    request.headers.get('rsc') === '1' ||
    url.searchParams.has('_rsc')
  ) {
    return
  }

  // 页面导航始终走网络，仅断网时回退到静态离线提示页，避免退出登录后残留旧页
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-store' }).catch(() => caches.match('/offline.html'))
    )
    return
  }

  // 仅对不可变构建产物与公开静态资源使用 Cache-First
  if (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/cars/') ||
    url.pathname === '/logo.svg' ||
    url.pathname === '/apple-touch-icon.png' ||
    url.pathname === '/icon-192.png' ||
    url.pathname === '/icon-512.png' ||
    url.pathname === '/manifest.json'
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached
        return fetch(request).then((response) => {
          if (response.ok && response.type === 'basic') {
            const copy = response.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy))
          }
          return response
        })
      })
    )
  }
})
