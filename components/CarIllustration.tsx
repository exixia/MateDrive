'use client'

import { useId } from 'react'
import { usePreferences } from '@/components/PreferencesProvider'
import { carAsset, carModelLabel, type CarModelId } from '@/lib/car-models'
import { colorTitle, getPaintFilterTables, paintPalette } from '@/lib/tesla-image'

interface CarIllustrationProps {
  modelId: CarModelId
  exteriorColor: string | null
  bouncing?: boolean
  onClick?: () => void
  interactive?: boolean
  className?: string
}

export default function CarIllustration({
  modelId,
  exteriorColor,
  bouncing = false,
  onClick,
  interactive = true,
  className,
}: CarIllustrationProps) {
  const { t, isHKRegion } = usePreferences()
  const asset = carAsset(modelId)
  const paint = paintPalette(exteriorColor)
  const localizedModel = carModelLabel(modelId, t)
  const localizedPaint = colorTitle(exteriorColor, t, { isHKRegion })
  // Cybertruck (mask === null) 跳过第 2、3 层，直接渲染不锈钢原色底图
  const shouldTint = Boolean(asset.mask)
  // Safari/WebKit 对 filter: url(#...) 中的冒号敏感，清洗 useId() 生成安全唯一滤镜 ID
  const rawId = useId()
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '')
  const filterId = `md-paint-${safeId}`
  const ambientShadowId = `md-amb-${safeId}`
  const contactShadowId = `md-cnt-${safeId}`
  const filterTables = shouldTint ? getPaintFilterTables(paint) : null

  const maskStyle: React.CSSProperties | undefined = asset.mask
    ? {
        WebkitMaskImage: `url(${asset.mask})`,
        maskImage: `url(${asset.mask})`,
        WebkitMaskSize: '100% 100%',
        maskSize: '100% 100%',
        WebkitMaskRepeat: 'no-repeat',
        maskRepeat: 'no-repeat',
      }
    : undefined

  const stageContent = (
    <>
      {/* 深色主题下柔和棚拍环境背光（纯 CSS 驱动，零水合闪烁） */}
      <div
        aria-hidden="true"
        className={`car-stage-backlight pointer-events-none absolute inset-x-[4%] inset-y-[10%] rounded-full ${
          paint.isDarkPaint ? 'car-stage-backlight--dark-paint' : ''
        }`}
      />

      {/* 与 1000×520 车型底图严格 1:1 像素对齐的舞台容器 */}
      <div className="relative aspect-[1000/520] w-full">
        {/* 3/4 透视精准贴地投影：斜向底盘柔影 + 三处轮胎接地接触 AO，彻底消除后轮悬空感 */}
        <svg
          viewBox="0 0 1000 520"
          aria-hidden="true"
          focusable="false"
          className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
        >
          <defs>
            <radialGradient id={ambientShadowId} cx="50%" cy="50%" r="50%">
              <stop offset="0%" style={{ stopColor: 'var(--car-shadow-ambient-0)' }} />
              <stop offset="58%" style={{ stopColor: 'var(--car-shadow-ambient-58)' }} />
              <stop offset="100%" style={{ stopColor: 'var(--car-shadow-zero)' }} />
            </radialGradient>
            <radialGradient id={contactShadowId} cx="50%" cy="50%" r="50%">
              <stop offset="0%" style={{ stopColor: 'var(--car-shadow-contact-0)' }} />
              <stop offset="52%" style={{ stopColor: 'var(--car-shadow-contact-52)' }} />
              <stop offset="100%" style={{ stopColor: 'var(--car-shadow-zero)' }} />
            </radialGradient>
          </defs>
          {/* 整车斜向底盘环境影（沿 3/4 透视地板轴倾斜，覆盖前唇至后轮） */}
          <ellipse
            cx="520"
            cy="440"
            rx="395"
            ry="50"
            transform="rotate(-6.5 520 440)"
            fill={`url(#${ambientShadowId})`}
          />
          {/* 前后轮门槛连线承托柔影（实测车轮接地轴倾角 -10.7°） */}
          <ellipse
            cx="690"
            cy="448"
            rx="235"
            ry="23"
            transform="rotate(-10.7 690 448)"
            fill={`url(#${ambientShadowId})`}
          />
          {/* 三处可见轮胎精准接地接触影（远前轮 / 近前轮 / 近后轮） */}
          <ellipse cx="168" cy="454" rx="72" ry="13" fill={`url(#${contactShadowId})`} />
          <ellipse cx="495" cy="488" rx="88" ry="16" fill={`url(#${contactShadowId})`} />
          <ellipse cx="882" cy="415" rx="74" ry="14" fill={`url(#${contactShadowId})`} />
        </svg>

        {/* 车身外层容器严格设置 isolation: isolate，防止混合模式穿透到页面背景 */}
        <div
          className={`car-stage-body relative h-full w-full ${
            paint.isDarkPaint ? 'car-stage-body--dark-paint' : ''
          }`}
          style={{ isolation: 'isolate' }}
        >
        {/* 内联 SVG 滤镜定义（禁止使用 display:none，保持在渲染树中以确保 Safari/iOS PWA 生效） */}
        {shouldTint && filterTables ? (
          <svg
            width="0"
            height="0"
            aria-hidden="true"
            focusable="false"
            className="pointer-events-none absolute h-0 w-0 overflow-hidden"
          >
            <defs>
              <filter
                id={filterId}
                colorInterpolationFilters="sRGB"
                x="0%"
                y="0%"
                width="100%"
                height="100%"
              >
                <feColorMatrix
                  type="matrix"
                  values="0.2126 0.7152 0.0722 0 0  0.2126 0.7152 0.0722 0 0  0.2126 0.7152 0.0722 0 0  0 0 0 1 0"
                  result="lum"
                />
                <feGaussianBlur in="lum" stdDeviation="0.55" result="smooth" />
                <feComponentTransfer in="smooth" result="painted">
                  <feFuncR type="table" tableValues={filterTables.r} />
                  <feFuncG type="table" tableValues={filterTables.g} />
                  <feFuncB type="table" tableValues={filterTables.b} />
                </feComponentTransfer>
                <feComposite in="painted" in2="SourceAlpha" operator="in" />
              </filter>
            </defs>
          </svg>
        ) : null}

        {/* 第 1 层：去底透明基准 PNG（完整保留车灯、轮毂、轮胎、玻璃天幕与车标） */}
        {/* eslint-disable-next-line @next/next/no-img-element -- 需与 CSS mask-image 像素级对齐叠色 */}
        <img
          src={asset.base}
          alt={localizedModel}
          draggable={false}
          className="block h-full w-full object-contain"
        />

        {/* 第 2 层：3D 钣金曲面 65 阶金属清漆 LUT 映射层（受漆面 Alpha 遮罩裁切） */}
        {shouldTint ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={maskStyle}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- 应用 SVG LUT 滤镜的同源底图副本 */}
            <img
              src={asset.base}
              alt=""
              aria-hidden="true"
              draggable={false}
              className="block h-full w-full object-contain"
              style={{ filter: `url(#${filterId})` }}
            />
          </div>
        ) : null}

        {/* 第 3 层：棚拍柔光与地平线反射层（soft-light），塑造引擎盖天光与腰线金属光泽 */}
        {shouldTint && paint.sheenOpacity > 0 ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              ...maskStyle,
              background: `radial-gradient(ellipse 68% 34% at 40% 34%, rgba(${paint.sheenRgb}, ${paint.sheenOpacity}) 0%, rgba(${paint.sheenRgb}, 0) 72%), linear-gradient(178deg, rgba(${paint.sheenRgb}, ${(paint.sheenOpacity * 0.95).toFixed(3)}) 0%, rgba(180, 190, 205, 0.04) 42%, rgba(10, 12, 16, 0.24) 70%, rgba(190, 198, 210, 0.09) 100%)`,
              mixBlendMode: 'soft-light',
            }}
          />
        ) : null}
        </div>
      </div>
    </>
  )

  const baseClass = `relative mx-auto block select-none py-2 ${
    className ?? 'w-[90%] max-w-[460px]'
  }`

  if (!interactive) {
    return (
      <div aria-hidden="true" className={baseClass}>
        {stageContent}
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={onClick}
      title={t('home.carRefreshTitle')}
      aria-label={t('home.carRefreshAria', { model: localizedModel, paint: localizedPaint })}
      className={`${baseClass} transition-transform duration-150 active:scale-[0.985] ${
        bouncing ? 'car-bounce' : ''
      }`}
    >
      {stageContent}
    </button>
  )
}
