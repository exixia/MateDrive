'use client'

/**
 * 客户端 Pro UI 插槽注册入口（MIT 社区版默认为空实现）。
 *
 * 在包含 `ee/` 的私有主仓构建中，本文件负责引入 `@/ee/client` 并调用 `registerProClientSlots(...)`；
 * 与 `lib/pro-server-registry.ts` 物理分离，防止 Node.js 服务端依赖进入浏览器打包产物。
 * 通过 `scripts/sync-oss.sh` 同步至公开 MIT 仓库时，本文件自动重置为下方空实现。
 */
export function ensureProClientRegistered(): void {
  // Community Edition no-op
}
