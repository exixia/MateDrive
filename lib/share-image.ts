export async function waitForFontsReady(timeoutMs = 1500): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts?.ready) return
  try {
    await Promise.race([
      document.fonts.ready,
      new Promise<void>((resolve) => {
        setTimeout(resolve, timeoutMs)
      }),
    ])
  } catch {
    // 字体检测异常时直接继续渲染，不阻塞导出
  }
}

export function getExportPixelRatio(): number {
  if (typeof window === 'undefined') return 3
  const dpr = Number(window.devicePixelRatio)
  if (!Number.isFinite(dpr) || dpr <= 0) return 3
  return Math.max(3, Math.min(4, dpr))
}

export function canSharePngFiles(): boolean {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function' ||
    typeof File === 'undefined'
  ) {
    return false
  }
  try {
    const probe = new File([], 'probe.png', { type: 'image/png' })
    return navigator.canShare({ files: [probe] })
  } catch {
    return false
  }
}

export function canvasToPngBlob(canvas: HTMLCanvasElement | null): Promise<Blob | null> {
  if (!canvas) return Promise.resolve(null)
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), 'image/png')
    } catch {
      resolve(null)
    }
  })
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

export type ShareImageResult = 'shared' | 'downloaded' | 'empty'

/**
 * 将高分屏 Canvas 转为 PNG File：
 * - 支持系统文件分享（如 iOS Safari 一键“存储图像”或转发微信）时优先触发 navigator.share
 * - 不支持文件分享或用户取消分享时，静默降级为标准图片下载，不抛出报错红框
 */
export async function shareOrDownloadPng(
  canvas: HTMLCanvasElement | null,
  options: { filename: string; title?: string }
): Promise<ShareImageResult> {
  const blob = await canvasToPngBlob(canvas)
  if (!blob) return 'empty'

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    typeof File !== 'undefined'
  ) {
    try {
      const file = new File([blob], options.filename, { type: 'image/png' })
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: options.title,
        })
        return 'shared'
      }
    } catch {
      // 用户取消分享（AbortError）或浏览器限制时，静默降级为标准图片下载
    }
  }

  triggerBlobDownload(blob, options.filename)
  return 'downloaded'
}
