import { NextResponse } from 'next/server'
import {
  APP_VERSION,
  compareSemver,
  getGithubRepo,
  getGithubRepoUrl,
  isNewerVersion,
  normalizeVersion,
  parseSemver,
  type VersionInfo,
} from '@/lib/version'

export const dynamic = 'force-dynamic'

const SUCCESS_CACHE_TTL_MS = 60 * 60 * 1000 // 1 小时
const FAILURE_CACHE_TTL_MS = 5 * 60 * 1000 // 失败静默降级后 5 分钟内不重复打扰
const GITHUB_TIMEOUT_MS = 4_000

interface CachedVersionState {
  repo: string
  payload: VersionInfo
  expiresAt: number
}

let cachedState: CachedVersionState | null = null
let inflightPromise: Promise<VersionInfo> | null = null

async function fetchGithubJson(url: string): Promise<{ ok: boolean; status: number; data: unknown }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), GITHUB_TIMEOUT_MS)
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `MateDrive/${APP_VERSION}`,
      },
      cache: 'no-store',
    })
    if (!response.ok) {
      return { ok: false, status: response.status, data: null }
    }
    const data = await response.json()
    return { ok: true, status: response.status, data }
  } finally {
    clearTimeout(timer)
  }
}

function buildDegraded(repoUrl: string, checkedAt: string): VersionInfo {
  return {
    currentVersion: APP_VERSION,
    latestVersion: null,
    hasUpdate: false,
    releaseUrl: null,
    repoUrl,
    status: 'unavailable',
    checkedAt,
  }
}

async function fetchLatestRelease(repo: string): Promise<VersionInfo> {
  const repoUrl = `https://github.com/${repo}`
  const checkedAt = new Date().toISOString()

  try {
    let resolvedRawTag = ''
    let resolvedReleaseUrl: string | null = null

    // 1. 优先读取 GitHub /releases/latest
    const releaseRes = await fetchGithubJson(`https://api.github.com/repos/${repo}/releases/latest`)
    if (releaseRes.ok && releaseRes.data && typeof releaseRes.data === 'object') {
      const data = releaseRes.data as { tag_name?: unknown; html_url?: unknown }
      const rawTag = typeof data.tag_name === 'string' ? data.tag_name.trim() : ''
      if (rawTag && parseSemver(rawTag)) {
        resolvedRawTag = rawTag
        resolvedReleaseUrl =
          typeof data.html_url === 'string' && data.html_url.startsWith('https://')
            ? data.html_url
            : `${repoUrl}/releases/latest`
      }
    }

    // 2. 若仅推送了新 Tag 尚未创建正式 Release（或返回 404），自动回退读取 /tags 的最新语义化版本号
    if (!resolvedRawTag) {
      const tagsRes = await fetchGithubJson(`https://api.github.com/repos/${repo}/tags?per_page=30`)
      if (tagsRes.ok && Array.isArray(tagsRes.data)) {
        const semverTags = tagsRes.data
          .map((item) =>
            item && typeof item === 'object' && typeof (item as { name?: unknown }).name === 'string'
              ? (item as { name: string }).name.trim()
              : ''
          )
          .filter((name) => Boolean(name && parseSemver(name)))

        if (semverTags.length > 0) {
          semverTags.sort((a, b) => compareSemver(b, a))
          resolvedRawTag = semverTags[0]
          resolvedReleaseUrl = `${repoUrl}/releases/tag/${encodeURIComponent(resolvedRawTag)}`
        }
      }
    }

    if (!resolvedRawTag) {
      const degraded = buildDegraded(repoUrl, checkedAt)
      cachedState = { repo, payload: degraded, expiresAt: Date.now() + FAILURE_CACHE_TTL_MS }
      return degraded
    }

    const latestVersion = normalizeVersion(resolvedRawTag)
    const hasUpdate = isNewerVersion(latestVersion, APP_VERSION)
    const payload: VersionInfo = {
      currentVersion: APP_VERSION,
      latestVersion,
      hasUpdate,
      releaseUrl: resolvedReleaseUrl || `${repoUrl}/releases`,
      repoUrl,
      status: hasUpdate ? 'update_available' : 'up_to_date',
      checkedAt,
    }
    cachedState = { repo, payload, expiresAt: Date.now() + SUCCESS_CACHE_TTL_MS }
    return payload
  } catch {
    const degraded = buildDegraded(repoUrl, checkedAt)
    cachedState = { repo, payload: degraded, expiresAt: Date.now() + FAILURE_CACHE_TTL_MS }
    return degraded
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
