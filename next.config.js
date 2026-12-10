const path = require('path')

const allowedDevOrigins = (process.env.ALLOWED_DEV_ORIGINS || '127.0.0.1')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

/** @type {import('next').NextConfig} */
const nextConfig = {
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
