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
const GITHUB_TIMEOUT_MS = 6_000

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

async function fetchLatestReleaseRedirectTag(
  repo: string
): Promise<{ rawTag: string; releaseUrl: string } | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), GITHUB_TIMEOUT_MS)
  try {
    const response = await fetch(`https://github.com/${repo}/releases/latest`, {
      method: 'HEAD',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'User-Agent': `MateDrive/${APP_VERSION}`,
      },
      cache: 'no-store',
    })
    const location = response.headers.get('location')
    if (!location) return null
    const match = location.match(/\/releases\/tag\/([^/?#]+)/)
    if (!match?.[1]) return null
    const rawTag = decodeURIComponent(match[1]).trim()
    if (!rawTag || !parseSemver(rawTag)) return null
    const releaseUrl = location.startsWith('https://')
      ? location
      : `https://github.com/${repo}/releases/tag/${encodeURIComponent(rawTag)}`
    return { rawTag, releaseUrl }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function fetchJsdelivrLatestTag(
  repo: string
): Promise<{ rawTag: string; releaseUrl: string } | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), GITHUB_TIMEOUT_MS)
  try {
    const response = await fetch(`https://data.jsdelivr.com/v1/packages/gh/${repo}`, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': `MateDrive/${APP_VERSION}`,
      },
      cache: 'no-store',
    })
    if (!response.ok) return null
    const data = (await response.json()) as { versions?: unknown }
    if (!Array.isArray(data?.versions)) return null

    const semverTags = data.versions
      .map((item) => {
        if (typeof item === 'string') return item.trim()
        if (
          item &&
          typeof item === 'object' &&
          typeof (item as { version?: unknown }).version === 'string'
        ) {
          return (item as { version: string }).version.trim()
        }
        return ''
      })
      .filter((v) => Boolean(v && parseSemver(v)))

    if (semverTags.length === 0) return null
    semverTags.sort((a, b) => compareSemver(b, a))
    const best = semverTags[0]
    const rawTag = best.startsWith('v') || best.startsWith('V') ? best : `v${best}`
    return {
      rawTag,
      releaseUrl: `https://github.com/${repo}/releases/tag/${encodeURIComponent(rawTag)}`,
    }
  } catch {
    return null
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

    // 并行查询 GitHub /releases/latest 与 /tags，取语义化版本号更高者
    // 这样即使仓库已有旧 Release 且仅推送了新 Tag，也能及时识别最新版本
    const [releaseRes, tagsRes] = await Promise.all([
      fetchGithubJson(`https://api.github.com/repos/${repo}/releases/latest`).catch(() => ({
        ok: false,
        status: 0,
        data: null,
      })),
      fetchGithubJson(`https://api.github.com/repos/${repo}/tags?per_page=30`).catch(() => ({
        ok: false,
        status: 0,
        data: null,
      })),
    ])

    let releaseTag = ''
    let releaseHtmlUrl: string | null = null
    if (releaseRes.ok && releaseRes.data && typeof releaseRes.data === 'object') {
      const data = releaseRes.data as { tag_name?: unknown; html_url?: unknown }
      const rawTag = typeof data.tag_name === 'string' ? data.tag_name.trim() : ''
      if (rawTag && parseSemver(rawTag)) {
        releaseTag = rawTag
        releaseHtmlUrl =
          typeof data.html_url === 'string' && data.html_url.startsWith('https://')
            ? data.html_url
            : `${repoUrl}/releases/latest`
      }
    }

    let highestTag = ''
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
        highestTag = semverTags[0]
      }
    }

    if (highestTag && (!releaseTag || compareSemver(highestTag, releaseTag) > 0)) {
      resolvedRawTag = highestTag
      resolvedReleaseUrl = `${repoUrl}/releases/tag/${encodeURIComponent(highestTag)}`
    } else if (releaseTag) {
      resolvedRawTag = releaseTag
      resolvedReleaseUrl = releaseHtmlUrl
    }

    // 兜底 1：若 api.github.com 触发共享 IP 匿名限流（如代理节点或 Cloudflare Workers 出口），
    // 通过 HEAD /releases/latest 读取 302 Location 头提取最新 Release 版本号（不消耗 API 配额）
    if (!resolvedRawTag) {
      const redirected = await fetchLatestReleaseRedirectTag(repo)
      if (redirected) {
        resolvedRawTag = redirected.rawTag
        resolvedReleaseUrl = redirected.releaseUrl
      }
    }

    // 兜底 2：若直连 github.com 仍超时或受限，通过 jsDelivr 公共 CDN 读取仓库最新 SemVer Tag
    if (!resolvedRawTag) {
      const cdnTag = await fetchJsdelivrLatestTag(repo)
      if (cdnTag) {
        resolvedRawTag = cdnTag.rawTag
        resolvedReleaseUrl = cdnTag.releaseUrl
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
