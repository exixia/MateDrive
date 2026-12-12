'use client'

import { useCallback, useEffect, useState } from 'react'
import { withBasePath } from '@/lib/base-path'
import { getClientCache, setClientCache } from '@/lib/client-cache'

export interface UseCachedFetchResult<T> {
  data: T | null
  error: string | null
  loading: boolean
  retry: () => void
  setData: (next: T) => void
}

/**
 * 统一的客户端 SWR 缓存请求 Hook：
 * - 命中未过期缓存时直接复用，零闪烁
 * - 网络异常或服务端错误时返回 error 与 retry()，避免页面永久停在加载态
 * - 自动处理竞态与 AbortController 清理
 */
export function useCachedFetch<T>(
  key: string | null,
  url: string | null,
  ttlMs = 20_000
): UseCachedFetchResult<T> {
  const [fetchState, setFetchState] = useState<{
    key: string
    data: T | null
    error: string | null
    attempt: number
  } | null>(null)
  const [retryState, setRetryState] = useState<{ key: string; count: number }>({
    key: '',
    count: 0,
  })

  const retryCount = key && retryState.key === key ? retryState.count : 0

  useEffect(() => {
    if (!key || !url) return
    const cached = getClientCache<T>(key)
    if (retryCount === 0 && cached && cached.ageMs < ttlMs) return

    let cancelled = false
    const controller = new AbortController()

    fetch(withBasePath(url), { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error('加载失败')
        return res.json() as Promise<T>
      })
      .then((payload) => {
        if (cancelled) return
        setClientCache(key, payload)
        setFetchState({ key, data: payload, error: null, attempt: retryCount })
      })
      .catch((err: unknown) => {
        if (cancelled) return
        if (err instanceof DOMException && err.name === 'AbortError') return
        setFetchState({
          key,
          data: cached?.data ?? null,
          error: '加载失败',
          attempt: retryCount,
        })
      })

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [key, url, ttlMs, retryCount])

  const retry = useCallback(() => {
    if (!key) return
    setRetryState((prev) => ({
      key,
      count: prev.key === key ? prev.count + 1 : 1,
    }))
  }, [key])

  const setData = useCallback(
    (next: T) => {
      if (!key) return
      setClientCache(key, next)
      setFetchState({ key, data: next, error: null, attempt: retryCount })
    },
    [key, retryCount]
  )

  const cachedData = key ? (getClientCache<T>(key)?.data ?? null) : null
  const matched = key && fetchState?.key === key ? fetchState : null
  const data = matched?.data ?? cachedData
  const error = matched && matched.attempt === retryCount ? matched.error : null
  const loading = Boolean(key && url) && data === null && error === null

  return { data, error, loading, retry, setData }
}
