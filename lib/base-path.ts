/**
 * 规范化可选的子路径反向代理前缀（BASE_PATH / NEXT_PUBLIC_BASE_PATH）：
 * - 空值或仅 "/" 返回 ""（保持默认根路径零配置体验）；
 * - 非空值统一为以 "/" 开头、不以 "/" 结尾，例如 "matedrive/" -> "/matedrive"。
 */
export function normalizeBasePath(raw: string | null | undefined): string {
  if (!raw) return ''
  const trimmed = raw.trim()
  if (!trimmed || trimmed === '/') return ''
  const stripped = trimmed.replace(/^\/+|\/+$/g, '')
  return stripped ? `/${stripped}` : ''
}

export const BASE_PATH = normalizeBasePath(
  process.env.NEXT_PUBLIC_BASE_PATH || process.env.BASE_PATH || ''
)

/**
 * 为根相对路径（如 /api/...、/cars/...、/manifest.json、/sw.js）拼接 BASE_PATH。
 * - 默认 BASE_PATH === "" 时原样返回；
 * - 外部 URL、data: URI 或已带 BASE_PATH 前缀的路径保持不变，避免重复拼接。
 */
export function withBasePath(path: string): string {
  if (!path || !BASE_PATH) return path
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(path)) return path
  const normalized = path.startsWith('/') ? path : `/${path}`
  if (
    normalized === BASE_PATH ||
    normalized.startsWith(`${BASE_PATH}/`) ||
    normalized.startsWith(`${BASE_PATH}?`)
  ) {
    return normalized
  }
  return `${BASE_PATH}${normalized}`
}
