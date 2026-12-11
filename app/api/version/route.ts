import { NextResponse } from 'next/server'
import {
  APP_VERSION,
  getGithubRepo,
  getGithubRepoUrl,
  isNewerVersion,
  normalizeVersion,
  type VersionInfo,
} from '@/lib/version'

export const dynamic = 'force-dynamic'

const SUCCESS_CACHE_TTL_MS = 6 * 60 * 60 * 1000 // 6 小时
const FAILURE_CACHE_TTL_MS = 15 * 60 * 1000 // 失败静默降级后 15 分钟内不重复打扰
const GITHUB_TIMEOUT_MS = 3_000

interface CachedVersionState {
  repo: string
  payload: VersionInfo
  expiresAt: number
}

let cachedState: CachedVersionState | null = null
let inflightPromise: Promise<VersionInfo> | null = null

async function fetchLatestRelease(repo: string): Promise<VersionInfo> {
  const repoUrl = `https://github.com/${repo}`
  const checkedAt = new Date().toISOString()

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), GITHUB_TIMEOUT_MS)

  try {
    const response = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      signal: controller.signal,
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `MateDrive/${APP_VERSION}`,
      },
      cache: 'no-store',
    })

    if (!response.ok) {
      const degraded: VersionInfo = {
        currentVersion: APP_VERSION,
        latestVersion: null,
        hasUpdate: false,
        releaseUrl: null,
        repoUrl,
        status: 'unavailable',
        checkedAt,
      }
      cachedState = { repo, payload: degraded, expiresAt: Date.now() + FAILURE_CACHE_TTL_MS }
      return degraded
    }

    const data = (await response.json()) as {
      tag_name?: unknown
      html_url?: unknown
    }
    const rawTag = typeof data.tag_name === 'string' ? data.tag_name.trim() : ''
    if (!rawTag) {
      const degraded: VersionInfo = {
        currentVersion: APP_VERSION,
        latestVersion: null,
        hasUpdate: false,
        releaseUrl: null,
        repoUrl,
        status: 'unavailable',
        checkedAt,
      }
      cachedState = { repo, payload: degraded, expiresAt: Date.now() + FAILURE_CACHE_TTL_MS }
      return degraded
    }

    const latestVersion = normalizeVersion(rawTag)
    const hasUpdate = isNewerVersion(latestVersion, APP_VERSION)
    const releaseUrl =
      typeof data.html_url === 'string' && data.html_url.startsWith('https://')
        ? data.html_url
        : `${repoUrl}/releases/latest`

    const payload: VersionInfo = {
      currentVersion: APP_VERSION,
      latestVersion,
      hasUpdate,
      releaseUrl,
      repoUrl,
      status: hasUpdate ? 'update_available' : 'up_to_date',
      checkedAt,
    }
    cachedState = { repo, payload, expiresAt: Date.now() + SUCCESS_CACHE_TTL_MS }
    return payload
  } catch {
    const degraded: VersionInfo = {
      currentVersion: APP_VERSION,
      latestVersion: null,
      hasUpdate: false,
      releaseUrl: null,
      repoUrl,
      status: 'unavailable',
      checkedAt,
    }
    cachedState = { repo, payload: degraded, expiresAt: Date.now() + FAILURE_CACHE_TTL_MS }
    return degraded
  } finally {
    clearTimeout(timer)
  }
}

export async function GET() {
  const repo = getGithubRepo()
  const now = Date.now()

  if (cachedState && cachedState.repo === repo && cachedState.expiresAt > now) {
    return NextResponse.json(cachedState.payload)
  }

  if (!inflightPromise) {
    inflightPromise = fetchLatestRelease(repo).finally(() => {
      inflightPromise = null
    })
  }

  try {
    const payload = await inflightPromise
    return NextResponse.json(payload)
  } catch {
    return NextResponse.json<VersionInfo>({
      currentVersion: APP_VERSION,
      latestVersion: null,
      hasUpdate: false,
      releaseUrl: null,
      repoUrl: getGithubRepoUrl(),
      status: 'unavailable',
      checkedAt: new Date().toISOString(),
    })
  }
}
