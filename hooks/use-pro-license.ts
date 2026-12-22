'use client'

import { useCallback, useEffect, useState } from 'react'
import { withBasePath } from '@/lib/base-path'

export type ClientLicenseStatus =
  | 'unlicensed'
  | 'valid'
  | 'revoked'
  | 'expired_for_build'
  | 'invalid_format'
  | 'invalid_signature'

export interface ClientLicenseState {
  isPro: boolean
  status: ClientLicenseStatus
  edition: 'community' | 'pro'
  installed: boolean
  email: string | null
  iat: number | null
  updates_until: number | null
  buildTime: number
  error?: string | null
}

const DEFAULT_LICENSE_STATE: ClientLicenseState = {
  isPro: false,
  status: 'unlicensed',
  edition: 'community',
  installed: false,
  email: null,
  iat: null,
  updates_until: null,
  buildTime: 0,
  error: null,
}

const LICENSE_EVENT_NAME = 'matedrive:license-changed'

let cachedLicenseState: ClientLicenseState | null = null
let inflightRequest: Promise<ClientLicenseState> | null = null
const listeners = new Set<(state: ClientLicenseState) => void>()

function emitLicenseState(next: ClientLicenseState): void {
  cachedLicenseState = next
  listeners.forEach((listener) => {
    listener(next)
  })
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<ClientLicenseState>(LICENSE_EVENT_NAME, { detail: next }))
  }
}

export function getClientLicenseState(): ClientLicenseState {
  return cachedLicenseState ?? DEFAULT_LICENSE_STATE
}

export function isProClient(): boolean {
  return getClientLicenseState().isPro
}

export function setClientLicenseState(next: ClientLicenseState): void {
  emitLicenseState(next)
}

export function subscribeLicenseState(
  listener: (state: ClientLicenseState) => void
): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export async function refreshClientLicenseState(force = false): Promise<ClientLicenseState> {
  if (!force && cachedLicenseState) {
    return cachedLicenseState
  }
  if (!force && inflightRequest) {
    return inflightRequest
  }
  const req = fetch(withBasePath('/api/license'), {
    method: 'GET',
    cache: 'no-store',
  })
    .then(async (res) => {
      if (!res.ok) return cachedLicenseState ?? DEFAULT_LICENSE_STATE
      const data = (await res.json()) as Partial<ClientLicenseState>
      const normalized: ClientLicenseState = {
        isPro: Boolean(data.isPro),
        status: (data.status as ClientLicenseStatus) || 'unlicensed',
        edition: data.edition === 'pro' ? 'pro' : 'community',
        installed: Boolean(data.installed),
        email: typeof data.email === 'string' ? data.email : null,
        iat: typeof data.iat === 'number' ? data.iat : null,
        updates_until: typeof data.updates_until === 'number' ? data.updates_until : null,
        buildTime: typeof data.buildTime === 'number' ? data.buildTime : 0,
        error: typeof data.error === 'string' ? data.error : null,
      }
      emitLicenseState(normalized)
      return normalized
    })
    .catch(() => cachedLicenseState ?? DEFAULT_LICENSE_STATE)
    .finally(() => {
      if (inflightRequest === req) {
        inflightRequest = null
      }
    })

  inflightRequest = req
  return req
}

export function useProLicense() {
  const [state, setState] = useState<ClientLicenseState>(
    () => cachedLicenseState ?? DEFAULT_LICENSE_STATE
  )
  const [loading, setLoading] = useState<boolean>(() => cachedLicenseState === null)

  useEffect(() => {
    const unsubscribe = subscribeLicenseState((next) => {
      setState(next)
      setLoading(false)
    })

    if (cachedLicenseState === null) {
      void refreshClientLicenseState(false).then((next) => {
        setState(next)
        setLoading(false)
      })
    }

    return unsubscribe
  }, [])

  const refresh = useCallback(async () => {
    setLoading(true)
    const next = await refreshClientLicenseState(true)
    setState(next)
    setLoading(false)
    return next
  }, [])

  return {
    license: state,
    isPro: state.isPro,
    installed: state.installed,
    loading,
    refresh,
    setLicenseState: setClientLicenseState,
  }
}
