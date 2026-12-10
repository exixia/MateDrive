'use client'

import { FormEvent, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import InstallPrompt from '@/components/InstallPrompt'

export default function SettingsPage() {
  const router = useRouter()
  const [amap, setAmap] = useState({ jsKeyMask: null as string | null, securityConfigured: false, webConfigured: false })
  const [message, setMessage] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [nextPassword, setNextPassword] = useState('')
  const [jsKey, setJsKey] = useState('')
  const [security, setSecurity] = useState('')
  const [webKey, setWebKey] = useState('')

  function reload() {
    fetch('/api/settings')
      .then((response) => response.json())
      .then((data) => {
        setAmap(data.amap || { jsKeyMask: null, securityConfigured: false, webConfigured: false })
      })
      .catch(() => setMessage('设置读取失败'))
  }

  useEffect(() => {
    reload()
  }, [])

  async function save(body: unknown) {
    setMessage('')
    const response = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
      setMessage(data.error || '保存失败')
      return
    }
    setMessage('已保存')
    setJsKey('')
    setSecurity('')
    setWebKey('')
    setCurrentPassword('')
    setNextPassword('')
    reload()
  }

  return (
    <div className="space-y-10 pt-6">
      <h1 className="text-2xl">设置</h1>

      <form
        className="space-y-3"
        onSubmit={(event: FormEvent) => {
          event.preventDefault()
          save({ password: { current: currentPassword, next: nextPassword } })
        }}
      >
        <h2 className="text-sm text-neutral-400">密码</h2>
        <input type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} placeholder="当前密码" className="w-full border-b bg-transparent py-2" />
        <input type="password" value={nextPassword} onChange={(event) => setNextPassword(event.target.value)} placeholder="新密码" className="w-full border-b bg-transparent py-2" />
        <button type="submit" className="text-sm text-[#3b6ff5]">修改密码</button>
      </form>

      <form
        className="space-y-3"
        onSubmit={(event: FormEvent) => {
          event.preventDefault()
          save({ amap: { jsKey, security, webKey } })
        }}
      >
        <h2 className="text-sm text-neutral-400">高德</h2>
        <p className="text-xs text-neutral-400">JS API Key {amap.jsKeyMask || '未配置'}。安全密钥{amap.securityConfigured ? '已配置' : '未配置'}。Web 服务 Key {amap.webConfigured ? '已配置' : '未配置'}。留空表示不修改。</p>
        <input value={jsKey} onChange={(event) => setJsKey(event.target.value)} placeholder="JS API Key" className="w-full border-b bg-transparent py-2" autoComplete="off" />
        <input value={security} onChange={(event) => setSecurity(event.target.value)} placeholder="安全密钥" className="w-full border-b bg-transparent py-2" autoComplete="off" />
        <input value={webKey} onChange={(event) => setWebKey(event.target.value)} placeholder="Web 服务 Key" className="w-full border-b bg-transparent py-2" autoComplete="off" />
        <div className="flex gap-4 text-sm">
          <button type="submit" className="text-[#3b6ff5]">保存钥匙</button>
          <button type="button" className="text-neutral-400" onClick={() => save({ amap: { clearJs: true, clearSecurity: true, clearWeb: true } })}>清除</button>
        </div>
      </form>

      <InstallPrompt />
      <button
        type="button"
        className="text-sm text-neutral-400"
        onClick={async () => {
          await fetch('/api/auth/logout', { method: 'POST' })
          router.replace('/login')
          router.refresh()
        }}
      >
        退出登录
      </button>
      {message ? <p className="text-sm text-neutral-500">{message}</p> : null}
    </div>
  )
}
