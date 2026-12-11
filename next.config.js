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

/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: false,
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
  output: 'standalone',
  async rewrites() {
    return [
      { source: '/_AMapService/:path*', destination: '/amap-service/:path*' },
    ]
  },
}

module.exports = nextConfig
