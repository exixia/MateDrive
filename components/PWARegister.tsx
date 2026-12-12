'use client'

import { useEffect } from 'react'
import { withBasePath } from '@/lib/base-path'

export default function PWARegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return
    if (!('serviceWorker' in navigator)) return

    let registration: ServiceWorkerRegistration | null = null

    const activateWaitingWorker = (reg: ServiceWorkerRegistration) => {
      if (reg.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' })
      }
    }

    const register = () => {
      navigator.serviceWorker
        .register(withBasePath('/sw.js'), { scope: withBasePath('/') })
        .then((reg) => {
          registration = reg
          activateWaitingWorker(reg)
          reg.addEventListener('updatefound', () => {
            const installing = reg.installing
            if (!installing) return
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                activateWaitingWorker(reg)
              }
            })
          })
        })
        .catch((error) => {
          console.error('Service Worker 注册失败:', error)
        })
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && registration) {
        void registration.update().catch(() => undefined)
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange)

    if (document.readyState === 'complete') {
      register()
    } else {
      window.addEventListener('load', register, { once: true })
    }

    return () => {
      window.removeEventListener('load', register)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [])

  return null
}
