/**
 * 服务端 Pro 模块注册入口（MIT 社区版默认为空实现）。
 *
 * 在包含 `ee/` 的私有主仓构建中，本文件负责引入 `@/ee/server` 并调用 `registerProServerAdapter(...)`；
 * 通过 `scripts/sync-oss.sh` 同步至公开 MIT 仓库时，本文件自动重置为下方空实现，保证纯开源构建零依赖 `ee/`。
 */
export function ensureProServerRegistered(): void {
  // Community Edition no-op
}
