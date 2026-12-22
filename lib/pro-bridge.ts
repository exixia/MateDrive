import type { ReactNode } from 'react'

/**
 * MateDrive Open Core 扩展桥接层（MIT License）
 *
 * 设计约束：
 * 1. 本文件属于纯 MIT 开源核心，严禁直接 import `ee/` 目录；
 * 2. 服务端扩展仅通过 `lib/pro-server-registry.ts` 注入，客户端插槽仅通过 `lib/pro-client-registry.ts` 注入，
 *    确保服务端专有逻辑（如 /app/data/pro.db SQLite、Ed25519 校验、定时调度与推送）绝不进入浏览器包；
 * 3. 在纯 MIT 社区版构建中（不含 `ee/`），两个 registry 均为空实现，所有扩展点自动静默降级（零报错、零 DOM 占位）。
 */

export type ProFeatureKey =
  | 'ai_assistant'
  | 'scheduled_reports'
  | 'travel_journal'
  | 'hd_export'
  | 'automation_alerts'
  | 'bill_export'
  | 'mcp_server'

export type ProSlotName =
  | 'settings.pro'
  | 'home.banner'
  | 'charges.export'
  | 'trip.actions'
  | 'recap.actions'
  | 'nav.extra'

export interface ProLicenseStatus {
  edition: 'community' | 'pro'
  installed: boolean
  active: boolean
  plan?: string | null
  holder?: string | null
  expiresAt?: string | null
  features: readonly ProFeatureKey[]
}

export interface ProApiContext {
  path: string[]
  method: string
}

export interface ProServerAdapter {
  /** 返回当前实例的 Pro 授权状态（供前端按需展示升级或已解锁状态） */
  getLicenseStatus: () => Promise<ProLicenseStatus> | ProLicenseStatus
  /** 处理 /api/pro/[...path] 下的全部 Pro 专属请求 */
  handleApiRequest: (request: Request, context: ProApiContext) => Promise<Response>
  /** 可选：判断某项 Pro 特性在当前授权下是否已启用 */
  isFeatureEnabled?: (feature: ProFeatureKey) => Promise<boolean> | boolean
}

export type ProSlotProps = Record<string, unknown>
export type ProSlotRenderer = (props: ProSlotProps) => ReactNode

interface ProBridgeGlobalState {
  serverAdapter: ProServerAdapter | null
  clientSlots: Partial<Record<ProSlotName, ProSlotRenderer>>
}

const globalForProBridge = globalThis as typeof globalThis & {
  __matedriveProBridge?: ProBridgeGlobalState
}

function getState(): ProBridgeGlobalState {
  if (!globalForProBridge.__matedriveProBridge) {
    globalForProBridge.__matedriveProBridge = {
      serverAdapter: null,
      clientSlots: {},
    }
  }
  return globalForProBridge.__matedriveProBridge
}

export function registerProServerAdapter(adapter: ProServerAdapter): void {
  getState().serverAdapter = adapter
}

export function getProServerAdapter(): ProServerAdapter | null {
  return getState().serverAdapter
}

export function hasProServerAdapter(): boolean {
  return getState().serverAdapter !== null
}

export function registerProClientSlots(
  slots: Partial<Record<ProSlotName, ProSlotRenderer>>
): void {
  const state = getState()
  state.clientSlots = {
    ...state.clientSlots,
    ...slots,
  }
}

export function getProClientSlot(name: ProSlotName): ProSlotRenderer | null {
  return getState().clientSlots[name] ?? null
}

export function getCommunityLicenseStatus(): ProLicenseStatus {
  return {
    edition: 'community',
    installed: false,
    active: false,
    plan: null,
    holder: null,
    expiresAt: null,
    features: [],
  }
}
