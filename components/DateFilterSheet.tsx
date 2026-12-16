'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePreferences } from '@/components/PreferencesProvider'
import {
  GLOBAL_DATE_OPTIONS,
  getDefaultCustomBounds,
  useGlobalDateRange,
  type GlobalDatePreset,
} from '@/hooks/use-date-range'

interface DateFilterSheetProps {
  glass?: boolean
  preset?: GlobalDatePreset
  from?: string
  to?: string
  onSelect?: (preset: GlobalDatePreset, from: string, to: string) => void
}

interface PopoverPos {
  top: number
  right: number
}

export default function DateFilterSheet({
  glass = false,
  preset: controlledPreset,
  from: controlledFrom,
  to: controlledTo,
  onSelect,
}: DateFilterSheetProps) {
  const { t } = usePreferences()
  const globalRange = useGlobalDateRange()
  const isControlled = controlledPreset !== undefined
  const preset = isControlled ? controlledPreset : globalRange.preset
  const from = isControlled ? (controlledFrom ?? '') : globalRange.from
  const to = isControlled ? (controlledTo ?? '') : globalRange.to
  const setPreset = isControlled ? undefined : globalRange.setPreset
  const setCustomRange = isControlled ? undefined : globalRange.setCustomRange
  const triggerLabel =
    preset === 'custom' && from && to
      ? `${from.slice(5).replace('-', '.')}-${to.slice(5).replace('-', '.')}`
      : t(`date.${preset === 'custom' ? 'month' : preset}`)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [customExpanded, setCustomExpanded] = useState(false)
  const [draftFrom, setDraftFrom] = useState(from)
  const [draftTo, setDraftTo] = useState(to)
  const [pos, setPos] = useState<PopoverPos>({ top: 56, right: 16 })

  const updatePosition = useCallback(() => {
    const el = triggerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const right = Math.max(12, Math.round(window.innerWidth - rect.right))
    const top = Math.round(rect.bottom + 8)
    setPos({ top, right })
  }, [])

  function togglePopover() {
    if (open) {
      setOpen(false)
      return
    }
    const defaults = from && to ? { from, to } : getDefaultCustomBounds()
    setDraftFrom(from || defaults.from)
    setDraftTo(to || defaults.to)
    setCustomExpanded(preset === 'custom')
    updatePosition()
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    const onReposition = () => updatePosition()

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', onReposition)
    window.addEventListener('scroll', onReposition, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', onReposition)
      window.removeEventListener('scroll', onReposition, true)
    }
  }, [open, updatePosition])

  function pickPreset(next: Exclude<GlobalDatePreset, 'custom'>) {
    setPreset?.(next)
    onSelect?.(next, from, to)
    setOpen(false)
  }

  function applyCustom() {
    if (!draftFrom || !draftTo) return
    const [start, end] = draftFrom <= draftTo ? [draftFrom, draftTo] : [draftTo, draftFrom]
    setCustomRange?.(start, end)
    onSelect?.('custom', start, end)
    setOpen(false)
  }

  const popover =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div className="fixed inset-0 z-[100]" role="presentation">
            {/* 透明全屏外部点击遮罩 */}
            <div
              className="fixed inset-0"
              aria-hidden="true"
              onClick={() => setOpen(false)}
            />

            {/* 右对齐触发按钮正下方的轻量毛玻璃浮层 */}
            <div
              role="dialog"
              aria-label={t('date.selectRange')}
              className="fixed w-[252px] max-w-[calc(100vw-24px)] overscroll-contain rounded-2xl p-2"
              style={{
                top: `${pos.top}px`,
                right: `${pos.right}px`,
                background: 'var(--dock-bg)',
                backdropFilter: 'blur(20px)',
                WebkitBackdropFilter: 'blur(20px)',
                border: '1px solid var(--dock-border)',
                boxShadow: 'var(--dock-shadow)',
              }}
            >
              {/* 上方 2 列紧凑网格 */}
              <div className="grid grid-cols-2 gap-1.5">
                {GLOBAL_DATE_OPTIONS.map((option) => {
                  const selected = preset === option.key
                  return (
                    <button
                      key={option.key}
                      type="button"
                      onClick={() => pickPreset(option.key)}
                      className={`min-h-[36px] rounded-lg py-2 text-[12px] font-medium transition-opacity active:opacity-70 ${
                        selected ? 'btn-primary' : 'btn-secondary'
                      }`}
                    >
                      {t(`date.${option.key}`)}
                    </button>
                  )
                })}
              </div>

              {/* 底部自定义区间（点击后原地展开起止日期与「应用」按钮） */}
              <div className="mt-2 pt-2 hairline-t">
                <button
                  type="button"
                  onClick={() => setCustomExpanded((expanded) => !expanded)}
                  className={`flex min-h-[36px] w-full items-center justify-between rounded-lg px-3 py-2 text-[12px] font-medium transition-opacity active:opacity-70 ${
                    preset === 'custom' && !customExpanded ? 'btn-primary' : 'btn-secondary'
                  }`}
                >
                  <span>{t('date.custom')}</span>
                  <span className="text-[11px] opacity-70" aria-hidden="true">
                    {customExpanded ? '▴' : '▾'}
                  </span>
                </button>

                {customExpanded ? (
                  <div className="mt-2 space-y-2 text-[12px] tabular-nums">
                    <div className="flex items-center gap-1.5">
                      <span className="w-8 shrink-0 ink-muted">{t('date.from')}</span>
                      <input
                        type="date"
                        value={draftFrom}
                        aria-label={t('date.startDateAria')}
                        onChange={(event) => setDraftFrom(event.target.value)}
                        className="min-w-0 flex-1 rounded-lg px-2 py-1.5 outline-none ink-primary"
                        style={{ background: 'var(--surface-tint)' }}
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-8 shrink-0 ink-muted">{t('date.to')}</span>
                      <input
                        type="date"
                        value={draftTo}
                        aria-label={t('date.endDateAria')}
                        onChange={(event) => setDraftTo(event.target.value)}
                        className="min-w-0 flex-1 rounded-lg px-2 py-1.5 outline-none ink-primary"
                        style={{ background: 'var(--surface-tint)' }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={applyCustom}
                      disabled={!draftFrom || !draftTo}
                      className="btn-primary min-h-[36px] w-full rounded-lg py-2 text-[12px] font-medium active:opacity-80"
                    >
                      {t('common.apply')}
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          </div>,
          document.body
        )
      : null

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={togglePopover}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="inline-flex min-h-[36px] items-center gap-1 rounded-full px-3.5 py-1.5 text-[12px] font-medium tabular-nums ink-primary active:opacity-70"
        style={
          glass
            ? {
                background: 'var(--dock-bg)',
                backdropFilter: 'blur(14px)',
                WebkitBackdropFilter: 'blur(14px)',
                border: '1px solid var(--dock-border)',
              }
            : { background: 'var(--surface-tint)' }
        }
      >
        <span>{triggerLabel}</span>
        <span className="text-[11px] ink-muted" aria-hidden="true">
          {open ? '▴' : '▾'}
        </span>
      </button>
      {popover}
    </>
  )
}
