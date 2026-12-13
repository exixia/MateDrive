'use client'

import { useEffect, useState } from 'react'
import { withBasePath } from '@/lib/base-path'
import type { VersionInfo } from '@/lib/version'

const FOREGROUND_DEBOUNCE_MS = 60_000 // 切回前台 1 分钟内防抖，避免频繁切换标签页重复请求

let sharedVersionInfo: VersionInfo | null = null
let lastCheckedAt = 0
let inflightCheck: Promise<VersionInfo | null> | null = null
const listeners = new Set<(info: VersionInfo | null) => void>()

function notifyListeners(info: VersionInfo | null): void {
  sharedVersionInfo = info
  listeners.forEach((listener) => {
    listener(info)
  })
}

async function fetchVersionOnce(force = false): Promise<VersionInfo | null> {
  const now = Date.now()
  if (!force && lastCheckedAt > 0 && now - lastCheckedAt < FOREGROUND_DEBOUNCE_MS) {
    return sharedVersionInfo
  }
  if (inflightCheck) return inflightCheck

  lastCheckedAt = now
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5_000)

  const promise = fetch(withBasePath('/api/version'), {
    cache: 'no-store',
    signal: controller.signal,
  })
    .then((res) => (res.ok ? (res.json() as Promise<VersionInfo>) : null))
    .then((payload) => {
      if (payload) {
        notifyListeners(payload)
      }
      return payload
    })
    .catch(() => sharedVersionInfo)
    .finally(() => {
      clearTimeout(timer)
      if (inflightCheck === promise) {
        inflightCheck = null
      }
    })

  inflightCheck = promise
  return promise
}

/**
 * 轻量版本检查 Hook：
 * - 无 localStorage 冷却锁死
 * - 应用冷启动及从后台切回前台（visibilitychange）时自动触发（配合 1 分钟轻量防抖）
 * - 服务端维护 1 小时内存缓存保护 GitHub API 速率限制
 */
export function useVersionCheck(): VersionInfo | null {
  const [info, setInfo] = useState<VersionInfo | null>(() => sharedVersionInfo)

  useEffect(() => {
    listeners.add(setInfo)
    void fetchVersionOnce()

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void fetchVersionOnce()
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      listeners.delete(setInfo)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [])

  return info
}
