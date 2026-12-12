const CACHE_VERSION = 'v7'
const CACHE_NAME = `matedrive-${CACHE_VERSION}`

function getBasePath() {
  try {
    return new URL(self.registration.scope).pathname.replace(/\/+$/, '')
  } catch {
    return ''
  }
}

function stripBasePath(pathname, basePath) {
  if (!basePath) return pathname
  if (pathname === basePath) return '/'
  if (pathname.startsWith(`${basePath}/`)) return pathname.slice(basePath.length)
  return pathname
}

function isCacheableStaticAsset(localPath) {
  if (localPath.startsWith('/_next/static/') || localPath.startsWith('/cars/')) {
    return true
  }
  if (
    localPath === '/logo.svg' ||
    localPath === '/apple-touch-icon.png' ||
    localPath === '/icon-192.png' ||
    localPath === '/icon-512.png' ||
    localPath === '/manifest.json' ||
    localPath === '/offline.html'
  ) {
    return true
  }
  return /\.(?:woff2?|ttf|otf|png|webp|svg|ico)$/i.test(localPath)
}

self.addEventListener('install', (event) => {
  const basePath = getBasePath()
  const precache = [
    `${basePath}/offline.html`,
    `${basePath}/manifest.json`,
    `${basePath}/logo.svg`,
    `${basePath}/icon-192.png`,
  ]
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(precache))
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
            .filter(
              (key) =>
                (key.startsWith('matedrive-') || key.startsWith('tesla-dashboard-')) &&
                key !== CACHE_NAME
            )
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  )
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  const basePath = getBasePath()
  const localPath = stripBasePath(url.pathname, basePath)

  // 所有数据接口、高德代理、认证/设置页及 Next.js RSC 动态请求严格走网络、绝不缓存
  if (
    localPath.startsWith('/api/') ||
    localPath.startsWith('/_AMapService') ||
    localPath.startsWith('/amap-service') ||
    localPath === '/login' ||
    localPath === '/setup' ||
    localPath === '/settings' ||
    request.headers.get('rsc') === '1' ||
    url.searchParams.has('_rsc')
  ) {
    return
  }

  // 页面导航始终走网络，仅断网时回退到静态离线提示页，避免退出登录后残留旧页
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-store' }).catch(() => caches.match(`${basePath}/offline.html`))
    )
    return
  }

  // 仅对不可变构建产物、字体、本地车漆图与图标采用 Cache-First
  if (isCacheableStaticAsset(localPath)) {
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
