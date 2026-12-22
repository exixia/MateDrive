'use client'

import { Component, type ErrorInfo, type ReactNode } from 'react'
import { getProClientSlot, type ProSlotName, type ProSlotProps } from '@/lib/pro-bridge'
import { ensureProClientRegistered } from '@/lib/pro-client-registry'

interface ProSlotErrorBoundaryProps {
  slotName: ProSlotName
  children: ReactNode
}

interface ProSlotErrorBoundaryState {
  hasError: boolean
}

class ProSlotErrorBoundary extends Component<
  ProSlotErrorBoundaryProps,
  ProSlotErrorBoundaryState
> {
  state: ProSlotErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ProSlotErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[MateDrive ProSlot:${this.props.slotName}] 渲染异常，已静默降级:`, error, info)
  }

  render() {
    if (this.state.hasError) return null
    return this.props.children
  }
}

export interface ProSlotComponentProps {
  name: ProSlotName
  slotProps?: ProSlotProps
  fallback?: ReactNode
}

/**
 * MIT 核心页面预留的轻量 Pro 扩展插槽。
 * - 纯开源社区版或未注册该插槽时返回 `fallback ?? null`（零额外 DOM，不破坏无框画廊排版）；
 * - 内置独立错误边界，任何 Pro 扩展异常均不影响核心页面可用性。
 */
export default function ProSlot({
  name,
  slotProps = {},
  fallback = null,
}: ProSlotComponentProps) {
  ensureProClientRegistered()
  const renderer = getProClientSlot(name)
  if (!renderer) {
    return <>{fallback}</>
  }

  return (
    <ProSlotErrorBoundary slotName={name}>
      {renderer(slotProps)}
    </ProSlotErrorBoundary>
  )
}
