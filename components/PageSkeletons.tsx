import type { ReactNode } from 'react'

function PulseBar({ className }: { className: string }) {
  return (
    <div
      className={`animate-pulse rounded-md ${className}`}
      style={{ background: 'var(--surface-tint)' }}
    />
  )
}

export function HomeSkeleton({
  statusHint,
  showBottomDock = false,
}: {
  statusHint?: ReactNode
  showBottomDock?: boolean
}) {
  return (
    <div
      className={
        showBottomDock
          ? 'mx-auto flex min-h-dvh w-full max-w-[460px] flex-col px-5 pb-[calc(env(safe-area-inset-bottom,0px)+5.5rem)] pt-5'
          : 'relative flex min-h-[calc(100dvh-7.5rem)] flex-col pt-5'
      }
      aria-busy="true"
    >
      {/* 顶部栏骨架：车名 + 副标题 + 右侧双图标位 */}
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <PulseBar className="h-[26px] w-32 rounded-lg" />
          <PulseBar className="mt-2 h-[16px] w-48 opacity-75" />
        </div>
        <div className="-mr-1 -mt-0.5 flex shrink-0 items-center gap-2">
          <PulseBar className="h-9 w-9 rounded-full opacity-70" />
          <PulseBar className="h-9 w-9 rounded-full opacity-70" />
        </div>
      </header>

      {/* 中部主体骨架：五格电量条 + 续航 + 车辆居中区 + 状态双行 */}
      <section className="my-auto flex flex-col pb-4 pt-2">
        <div className="mb-5 flex items-start justify-between">
          <div>
            <PulseBar className="h-[34px] w-20 rounded-lg" />
            <div className="mt-2.5 flex items-center gap-1.5">
              {[0, 1, 2, 3, 4].map((seg) => (
                <PulseBar key={seg} className="h-[6px] w-6 rounded-full" />
              ))}
            </div>
          </div>
          <div className="flex flex-col items-end">
            <PulseBar className="h-[34px] w-24 rounded-lg" />
            <PulseBar className="mt-2 h-[15px] w-32 opacity-75" />
          </div>
        </div>

        <div className="mx-auto w-[90%] max-w-[460px] py-2">
          <div
            className="aspect-[1000/520] w-full animate-pulse rounded-3xl opacity-55"
            style={{ background: 'var(--surface-tint)' }}
          />
        </div>

        <div className="mt-6 flex flex-col items-center">
          <PulseBar className="h-[18px] w-52" />
          <PulseBar className="mt-2.5 h-[16px] w-40 opacity-75" />
          {statusHint ? <div className="mt-4">{statusHint}</div> : null}
        </div>
      </section>

      {/* 页脚细线骨架 */}
      <footer className="pt-2">
        <div className="mb-2.5 flex justify-center">
          <PulseBar className="h-[15px] w-36 opacity-65" />
        </div>
        <div className="flex items-center justify-between pt-3.5 hairline-t">
          <PulseBar className="h-[15px] w-28 opacity-75" />
          <PulseBar className="h-[15px] w-24 opacity-75" />
        </div>
      </footer>

      {/* 根级冷启动时的底部悬浮导航占位 */}
      {showBottomDock ? (
        <div
          className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-5 pb-[calc(env(safe-area-inset-bottom,0px)+14px)]"
          aria-hidden="true"
        >
          <div
            className="flex h-[58px] w-full max-w-[340px] items-center justify-around rounded-full px-4 opacity-80"
            style={{ background: 'var(--surface-tint)' }}
          >
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="flex flex-col items-center gap-1">
                <div
                  className="h-4 w-4 animate-pulse rounded-full opacity-60"
                  style={{ background: 'var(--ink-muted)' }}
                />
                <div
                  className="h-2.5 w-7 animate-pulse rounded opacity-45"
                  style={{ background: 'var(--ink-muted)' }}
                />
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}

export function ChargesSkeleton() {
  return (
    <div className="pt-4" aria-busy="true">
      <div className="flex items-center justify-between gap-2">
        <PulseBar className="h-9 w-40 rounded-full" />
        <PulseBar className="h-9 w-24 rounded-full" />
      </div>
      <div className="mt-6 grid grid-cols-3 gap-3">
        {[0, 1, 2].map((i) => (
          <div key={i}>
            <PulseBar className="h-3.5 w-16 opacity-75" />
            <PulseBar className="mt-2 h-7 w-20 rounded-lg" />
          </div>
        ))}
      </div>
      <PulseBar className="mt-5 h-2 w-full rounded-full opacity-75" />
      <PulseBar className="mt-6 h-36 w-full rounded-2xl opacity-60" />
      <div className="mt-6 divide-y divide-[var(--hairline)]">
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="flex items-center justify-between py-4">
            <div>
              <PulseBar className="h-4 w-32" />
              <PulseBar className="mt-2 h-3.5 w-44 opacity-70" />
            </div>
            <div className="flex flex-col items-end">
              <PulseBar className="h-4 w-16" />
              <PulseBar className="mt-2 h-3.5 w-12 opacity-70" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function AnalyticsSkeleton() {
  return (
    <div className="pt-4" aria-busy="true">
      <div className="flex items-center justify-between">
        <PulseBar className="h-7 w-28 rounded-lg" />
        <div className="flex items-center gap-2">
          <PulseBar className="h-8 w-20 rounded-full" />
          <PulseBar className="h-8 w-20 rounded-full" />
        </div>
      </div>
      <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-5">
        {[0, 1, 2, 3].map((i) => (
          <div key={i}>
            <PulseBar className="h-3.5 w-20 opacity-75" />
            <PulseBar className="mt-2 h-7 w-24 rounded-lg" />
          </div>
        ))}
      </div>
      <PulseBar className="mt-7 h-44 w-full rounded-2xl opacity-60" />
      <div className="mt-7 space-y-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center justify-between gap-4">
            <PulseBar className="h-4 w-20" />
            <PulseBar className="h-2 flex-1 rounded-full opacity-70" />
            <PulseBar className="h-4 w-10" />
          </div>
        ))}
      </div>
    </div>
  )
}

export function FootprintSkeleton() {
  return (
    <div className="relative flex min-h-[calc(100dvh-6rem)] flex-col justify-between pt-4" aria-busy="true">
      <div className="flex items-center justify-between">
        <PulseBar className="h-9 w-40 rounded-full" />
        <PulseBar className="h-9 w-20 rounded-full" />
      </div>
      <div className="my-auto flex justify-center">
        <PulseBar className="h-48 w-48 rounded-full opacity-35" />
      </div>
      <div className="pb-4">
        <div className="mx-auto mb-3 h-1 w-9 rounded-full opacity-40" style={{ background: 'var(--ink-muted)' }} />
        <PulseBar className="h-5 w-44" />
        <PulseBar className="mt-2 h-3.5 w-32 opacity-70" />
      </div>
    </div>
  )
}

export function RecapSkeleton() {
  return (
    <div className="pt-4" aria-busy="true">
      <div className="flex items-center justify-between">
        <PulseBar className="h-7 w-20 rounded-lg" />
        <PulseBar className="h-7 w-24 rounded-lg" />
        <div className="w-12" />
      </div>
      <div className="mt-5 flex gap-2">
        {[0, 1, 2].map((i) => (
          <PulseBar key={i} className="h-8 w-20 rounded-full" />
        ))}
      </div>
      <div className="mt-8 space-y-5">
        <PulseBar className="h-4 w-28 opacity-75" />
        <PulseBar className="h-12 w-48 rounded-xl" />
        <PulseBar className="h-36 w-full rounded-2xl opacity-55" />
        <div className="grid grid-cols-2 gap-4 pt-2">
          <PulseBar className="h-16 w-full rounded-xl opacity-65" />
          <PulseBar className="h-16 w-full rounded-xl opacity-65" />
        </div>
      </div>
    </div>
  )
}
