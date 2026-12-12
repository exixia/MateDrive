import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const proxyFile = path.join(root, 'proxy.ts')
const backupFile = path.join(root, '.proxy.ts.cf-bak')

// @opennextjs/cloudflare 目前对 Next.js 16 Node.js proxy.ts 中间件支持仍属实验阶段，
// 在 workerd 中会触发 Promise.prototype.then 跨 Realm 异常。
// Cloudflare 部署仅用于 DEMO_MODE=true 公开演示，/login 与 /setup 重定向已由 next.config.js redirects 接管，
// 因此在 cf:build 期间临时移出 proxy.ts，构建结束后无条件恢复，确保 Docker/Vercel 鉴权零受影响。
let moved = false
if (fs.existsSync(proxyFile)) {
  fs.renameSync(proxyFile, backupFile)
  moved = true
}

const restore = () => {
  if (moved && fs.existsSync(backupFile)) {
    fs.renameSync(backupFile, proxyFile)
    moved = false
  }
}

process.on('SIGINT', () => {
  restore()
  process.exit(130)
})
process.on('SIGTERM', () => {
  restore()
  process.exit(143)
})

let exitCode = 1
try {
  const result = spawnSync('npx', ['opennextjs-cloudflare', 'build'], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: {
      ...process.env,
      DEMO_MODE: 'true',
      NEXT_PUBLIC_DEMO_MODE: 'true',
      SKIP_DB_CONNECTION: 'true',
    },
  })
  exitCode = result.status ?? 1
} finally {
  restore()
}

process.exit(exitCode)
