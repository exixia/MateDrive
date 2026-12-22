export interface PosterWatermarkOptions {
  /** 右对齐锚点 X 坐标（CSS 逻辑像素） */
  rightX: number
  /** 水印整体垂直中心 Y 坐标（CSS 逻辑像素） */
  centerY: number
  /** 单色前景（跟随当前海报主题文字色） */
  color: string
  /** 是否为深色底/压图背景（浅色 50% 透明度，深色 70% + 极淡 drop-shadow） */
  isDark: boolean
  /** 版权年份（默认当前年份） */
  year?: number
}

const WATERMARK_FONT_SANS =
  '"Inter", "Geist", -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Segoe UI", sans-serif'

/**
 * 在 Canvas 2D 上绘制 100% 矢量单色 MateDrive Logo（对应 docs/screenshots/logo-mark-*.svg，viewBox 256x256）
 */
function drawMonochromeLogoMark(
  ctx: CanvasRenderingContext2D,
  leftX: number,
  topY: number,
  size: number,
  color: string
): void {
  const scale = size / 256
  ctx.save()
  ctx.translate(leftX, topY)
  ctx.scale(scale, scale)

  ctx.beginPath()
  ctx.moveTo(210, 160)
  ctx.bezierCurveTo(178, 136, 150, 120, 126, 125)
  ctx.bezierCurveTo(98, 130, 66, 168, 46, 188)
  ctx.bezierCurveTo(32, 202, 34, 180, 42, 154)
  ctx.bezierCurveTo(54, 112, 70, 52, 90, 52)
  ctx.bezierCurveTo(110, 52, 118, 178, 140, 178)
  ctx.bezierCurveTo(162, 178, 166, 88, 184, 88)
  ctx.bezierCurveTo(200, 88, 207, 132, 210, 160)
  ctx.strokeStyle = color
  ctx.lineWidth = 16
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.stroke()

  ctx.beginPath()
  ctx.arc(214, 194, 12.5, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()

  ctx.restore()
}

function setLetterSpacingSafe(ctx: CanvasRenderingContext2D, value: string): void {
  const extended = ctx as CanvasRenderingContext2D & { letterSpacing?: string }
  if ('letterSpacing' in extended) {
    extended.letterSpacing = value
  }
}

/**
 * 分享海报底部水平版权落款（Community 版默认展示，Pro 激活后可隐藏）：
 * `[Logo 16px]` + `gap 6px` + `© {year} MateDrive.app`
 */
export function drawPosterWatermark(
  ctx: CanvasRenderingContext2D,
  { rightX, centerY, color, isDark, year = new Date().getFullYear() }: PosterWatermarkOptions
): void {
  const logoSize = 16
  const gap = 6
  const baseAlpha = isDark ? 0.7 : 0.5
  const prefixText = `\u00A9 ${year} `
  const brandText = 'MateDrive.app'

  ctx.save()
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillStyle = color

  if (isDark) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.28)'
    ctx.shadowBlur = 2
    ctx.shadowOffsetX = 0
    ctx.shadowOffsetY = 1
  }

  // 精确测量两段文案宽度以实现右对齐
  ctx.font = `400 12px ${WATERMARK_FONT_SANS}`
  setLetterSpacingSafe(ctx, '0px')
  const prefixWidth = ctx.measureText(prefixText).width

  ctx.font = `600 12px ${WATERMARK_FONT_SANS}`
  setLetterSpacingSafe(ctx, '-0.02em')
  const brandWidth = ctx.measureText(brandText).width

  const totalWidth = logoSize + gap + prefixWidth + brandWidth
  const startX = rightX - totalWidth

  // 1. 单色 Logo（16x16，垂直居中）
  ctx.globalAlpha = baseAlpha
  drawMonochromeLogoMark(ctx, startX, centerY - logoSize / 2, logoSize, color)

  // 2. "© 2026 "（常规体 + 75% 相对不透明度，纯文本 ©）
  const textStartX = startX + logoSize + gap
  ctx.globalAlpha = baseAlpha * 0.75
  ctx.font = `400 12px ${WATERMARK_FONT_SANS}`
  setLetterSpacingSafe(ctx, '0px')
  ctx.fillText(prefixText, textStartX, centerY + 0.5)

  // 3. "MateDrive.app"（半粗体 + tracking-tight）
  ctx.globalAlpha = baseAlpha
  ctx.font = `600 12px ${WATERMARK_FONT_SANS}`
  setLetterSpacingSafe(ctx, '-0.02em')
  ctx.fillText(brandText, textStartX + prefixWidth, centerY + 0.5)

  ctx.restore()
}
