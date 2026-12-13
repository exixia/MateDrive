import pkg from '@/package.json'

export const APP_VERSION: string = typeof pkg.version === 'string' && pkg.version ? pkg.version : '0.1.0'

/**
 * GitHub 仓库配置（格式：<owner>/<repo>）
 * 上线前直接替换此常量，或在部署时通过环境变量 MATEDRIVE_GITHUB_REPO 覆盖
 */
export const DEFAULT_GITHUB_REPO = 'exixia/MateDrive'

export function getGithubRepo(): string {
  const fromEnv = typeof process !== 'undefined' ? process.env.MATEDRIVE_GITHUB_REPO?.trim() : ''
  if (fromEnv && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(fromEnv)) {
    return fromEnv
  }
  return DEFAULT_GITHUB_REPO
}

export function getGithubRepoUrl(): string {
  return `https://github.com/${getGithubRepo()}`
}

export interface VersionInfo {
  currentVersion: string
  latestVersion: string | null
  hasUpdate: boolean
  releaseUrl: string | null
  repoUrl: string
  status: 'update_available' | 'up_to_date' | 'unavailable'
  checkedAt: string
}

export function parseSemver(raw: string): [number, number, number] | null {
  const cleaned = raw.trim().replace(/^[vV]/, '').split(/[-+]/)[0]
  if (!cleaned) return null
  const parts = cleaned.split('.')
  if (parts.length === 0 || parts.length > 3) return null
  const nums = parts.map((part) => Number.parseInt(part, 10))
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null
  return [nums[0] ?? 0, nums[1] ?? 0, nums[2] ?? 0]
}

export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a)
  const pb = parseSemver(b)
  if (!pa && !pb) return 0
  if (!pa) return -1
  if (!pb) return 1
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i]
  }
  return 0
}

export function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^[vV]/, '')
}

export function isNewerVersion(remote: string | null | undefined, local: string): boolean {
  if (!remote) return false
  if (!parseSemver(remote) || !parseSemver(local)) return false
  return compareSemver(remote, local) > 0
}
