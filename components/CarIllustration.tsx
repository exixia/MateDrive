'use client'

import { usePreferences } from '@/components/PreferencesProvider'
import { carAsset, carModelLabel, type CarModelId } from '@/lib/car-models'
import { colorTitle, paintPalette } from '@/lib/tesla-image'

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

      {/* 双主题自适应地面椭圆投影 */}
      <div
        aria-hidden="true"
        className="car-stage-shadow pointer-events-none absolute bottom-[6%] left-[10%] right-[10%] h-[11%] rounded-full"
      />

      {/* 外层容器严格设置 isolation: isolate，防止混合模式穿透到页面背景 */}
      <div
        className={`car-stage-body relative aspect-[1000/520] w-full ${
          paint.isDarkPaint ? 'car-stage-body--dark-paint' : ''
        }`}
        style={{ isolation: 'isolate' }}
      >
        {/* 第 1 层：去底透明基准 PNG */}
        {/* eslint-disable-next-line @next/next/no-img-element -- 需与 CSS mask-image 像素级对齐叠色 */}
        <img
          src={asset.base}
          alt={localizedModel}
          draggable={false}
          className="block h-full w-full object-contain"
        />

        {/* 第 2 层：三段垂直渐变漆面着色层（multiply） */}
        {shouldTint ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              ...maskStyle,
              background: `linear-gradient(180deg, ${paint.top} 0%, ${paint.mid} 50%, ${paint.bottom} 100%)`,
              mixBlendMode: 'multiply',
            }}
          />
        ) : null}

        {/* 第 3 层：受遮罩裁切的斜向金属反光带（screen），打在引擎盖与车门腰线上做出金属漆质感 */}
        {shouldTint && paint.specularOpacity > 0 ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              ...maskStyle,
              background: `linear-gradient(155deg, rgba(255, 255, 255, 0) 0%, rgba(${paint.specularRgb || '225, 232, 245'}, ${paint.specularOpacity}) 38%, rgba(255, 255, 255, 0) 65%)`,
              mixBlendMode: 'screen',
            }}
          />
        ) : null}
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
