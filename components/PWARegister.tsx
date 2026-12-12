'use client'

import { useEffect } from 'react'
import { withBasePath } from '@/lib/base-path'

export default function PWARegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return
    if (!('serviceWorker' in navigator)) return

    const register = () => {
      navigator.serviceWorker
        .register(withBasePath('/sw.js'), { scope: withBasePath('/') })
        .catch((error) => {
          console.error('Service Worker 注册失败:', error)
        })
    }

    if (document.readyState === 'complete') {
      register()
      return
    }
    window.addEventListener('load', register, { once: true })
    return () => {
      window.removeEventListener('load', register)
    }
  }, [])

  return null
}
