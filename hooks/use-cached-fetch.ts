'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { withBasePath } from '@/lib/base-path'
import { getClientCache, setClientCache } from '@/lib/client-cache'

export interface UseCachedFetchOptions<T> {
  initialData?: T | null
  slowThresholdMs?: number
  timeoutMs?: number
  onSuccess?: (data: T) => void
}

export interface UseCachedFetchResult<T> {
  data: T | null
  error: string | null
  loading: boolean
  isRevalidating: boolean
  isSlow: boolean
  isTimedOut: boolean
  retry: () => void
  setData: (next: T) => void
}

/**
 * 统一的客户端 SWR 缓存请求 Hook：
 * - 命中未过期内存缓存或持久化快照时立即展示，零白屏
 * - 弱网场景支持 isRevalidating / isSlow (默认 1.2s) / isTimedOut (默认 10s) 精细反馈
 * - 自动处理竞态与 AbortController 清理
 */
export function useCachedFetch<T>(
  key: string | null,
  url: string | null,
  ttlMs = 20_000,
  options?: UseCachedFetchOptions<T>
): UseCachedFetchResult<T> {
  const initialData = options?.initialData ?? null
  const slowThresholdMs = options?.slowThresholdMs ?? 1_200
  const timeoutMs = options?.timeoutMs ?? 10_000
  const onSuccessRef = useRef(options?.onSuccess)
  useEffect(() => {
    onSuccessRef.current = options?.onSuccess
  }, [options?.onSuccess])

  const [fetchState, setFetchState] = useState<{
    key: string
    data: T | null
    error: string | null
    attempt: number
    timedOut: boolean
  } | null>(null)
  const [phaseState, setPhaseState] = useState<{
    key: string
    attempt: number
    pending: boolean
    slow: boolean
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
    let timedOut = false
    const controller = new AbortController()
    let slowTimer: ReturnType<typeof setTimeout> | null = null
    let timeoutTimer: ReturnType<typeof setTimeout> | null = null

    const markPendingTimer = setTimeout(() => {
      if (!cancelled) {
        setPhaseState({ key, attempt: retryCount, pending: true, slow: false })
      }
    }, 0)

    if (slowThresholdMs > 0) {
      slowTimer = setTimeout(() => {
        if (!cancelled) {
          setPhaseState({ key, attempt: retryCount, pending: true, slow: true })
        }
      }, slowThresholdMs)
    }

    if (timeoutMs > 0) {
      timeoutTimer = setTimeout(() => {
        if (cancelled) return
        timedOut = true
        controller.abort()
        setPhaseState({ key, attempt: retryCount, pending: false, slow: false })
        setFetchState({
          key,
          data: cached?.data ?? null,
          error: '请求超时',
          attempt: retryCount,
          timedOut: true,
        })
      }, timeoutMs)
    }

    fetch(withBasePath(url), { signal: controller.signal })
      .then((res) => {
        if (res.status === 504) {
          const timeoutErr = new Error('请求超时') as Error & { isTimeout?: boolean }
          timeoutErr.isTimeout = true
          throw timeoutErr
        }
        if (!res.ok) throw new Error('加载失败')
        return res.json() as Promise<T>
      })
      .then((payload) => {
        if (cancelled) return
        if (slowTimer) clearTimeout(slowTimer)
        if (timeoutTimer) clearTimeout(timeoutTimer)
        setClientCache(key, payload)
        onSuccessRef.current?.(payload)
        setPhaseState({ key, attempt: retryCount, pending: false, slow: false })
        setFetchState({
          key,
          data: payload,
          error: null,
          attempt: retryCount,
          timedOut: false,
        })
      })
      .catch((err: unknown) => {
        if (cancelled || timedOut) return
        if (slowTimer) clearTimeout(slowTimer)
        if (timeoutTimer) clearTimeout(timeoutTimer)
        if (err instanceof DOMException && err.name === 'AbortError') return
        const isTimeout = Boolean((err as { isTimeout?: boolean } | null)?.isTimeout)
        setPhaseState({ key, attempt: retryCount, pending: false, slow: false })
        setFetchState({
          key,
          data: cached?.data ?? null,
          error: isTimeout ? '请求超时' : '加载失败',
          attempt: retryCount,
          timedOut: isTimeout,
        })
      })

    return () => {
      cancelled = true
      clearTimeout(markPendingTimer)
      if (slowTimer) clearTimeout(slowTimer)
      if (timeoutTimer) clearTimeout(timeoutTimer)
      controller.abort()
    }
  }, [key, url, ttlMs, retryCount, slowThresholdMs, timeoutMs])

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
      setPhaseState({ key, attempt: retryCount, pending: false, slow: false })
      setFetchState({ key, data: next, error: null, attempt: retryCount, timedOut: false })
    },
    [key, retryCount]
  )

  const cachedData = key ? (getClientCache<T>(key)?.data ?? null) : null
  const matched = key && fetchState?.key === key ? fetchState : null
  const data = matched?.data ?? cachedData ?? initialData
  const error = matched && matched.attempt === retryCount ? matched.error : null
  const isTimedOut = Boolean(matched && matched.attempt === retryCount && matched.timedOut)
  const activePhase =
    key && phaseState?.key === key && phaseState.attempt === retryCount ? phaseState : null
  const pending = Boolean(activePhase?.pending)
  const loading = Boolean(key && url) && data === null && error === null
  const isRevalidating = Boolean(data !== null && pending)
  const isSlow = Boolean(loading && activePhase?.slow)

  return { data, error, loading, isRevalidating, isSlow, isTimedOut, retry, setData }
}
