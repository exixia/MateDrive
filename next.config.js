const os = require('os')
const path = require('path')

function getLocalLanIps() {
  const ips = []
  const nets = os.networkInterfaces()
  for (const entries of Object.values(nets)) {
    for (const net of entries || []) {
      if (net.family === 'IPv4' && !net.internal && net.address) {
        ips.push(net.address)
      }
    }
  }
  return ips
}

const envAllowedDevOrigins = (process.env.ALLOWED_DEV_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

const allowedDevOrigins = Array.from(
  new Set(['127.0.0.1', 'localhost', ...getLocalLanIps(), ...envAllowedDevOrigins])
)

function normalizeBasePath(raw) {
  if (!raw) return ''
  const trimmed = String(raw).trim()
  if (!trimmed || trimmed === '/') return ''
  const stripped = trimmed.replace(/^\/+|\/+$/g, '')
  return stripped ? `/${stripped}` : ''
}

const basePath = normalizeBasePath(process.env.NEXT_PUBLIC_BASE_PATH || process.env.BASE_PATH || '')
const buildTime =
  process.env.NEXT_PUBLIC_BUILD_TIME || String(Math.floor(Date.now() / 1000))

/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(basePath ? { basePath } : {}),
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
    NEXT_PUBLIC_BUILD_TIME: buildTime,
  },
  allowedDevOrigins,
  turbopack: {
    root: path.resolve(__dirname),
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'webapi.amap.com',
      },
    ],
  },
  serverExternalPackages: ['pg'],
  ...(process.env.VERCEL ? {} : { output: 'standalone' }),
  async rewrites() {
    return [
      { source: '/_AMapService/:path*', destination: '/amap-service/:path*' },
    ]
  },
  async redirects() {
    if (
      process.env.DEMO_MODE === 'true' ||
      process.env.NEXT_PUBLIC_DEMO_MODE === 'true'
    ) {
      return [
        { source: '/login', destination: '/', permanent: false },
        { source: '/setup', destination: '/', permanent: false },
      ]
    }
    return []
  },
}

module.exports = nextConfig
