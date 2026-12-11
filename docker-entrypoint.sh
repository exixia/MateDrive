#!/bin/sh
set -e

DATA_DIR="${MATEDRIVE_DATA_DIR:-/app/data}"

# 容器默认以 root 进入入口脚本，启动瞬间自动修正持久化目录属主（兼容飞牛/群晖等 NAS 宿主机目录挂载），
# 随后立即通过 su-exec 降权为非 root 用户 nextjs 运行 Next.js 服务。
if [ "$(id -u)" = "0" ]; then
  mkdir -p "$DATA_DIR" 2>/dev/null || true
  chown -R nextjs:nodejs "$DATA_DIR" 2>/dev/null || true
  exec su-exec nextjs:nodejs "$@"
fi

exec "$@"
