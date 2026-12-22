import type { SVGProps } from 'react'

export const MATEDRIVE_LOGO_PATH_D =
  'M 210 160 C 178 136, 150 120, 126 125 C 98 130, 66 168, 46 188 C 32 202, 34 180, 42 154 C 54 112, 70 52, 90 52 C 110 52, 118 178, 140 178 C 162 178, 166 88, 184 88 C 200 88, 207 132, 210 160'

interface BrandLogoProps extends Omit<SVGProps<SVGSVGElement>, 'width' | 'height'> {
  size?: number
  /** 单色模式：轨迹与圆点均跟随 currentColor */
  monochrome?: boolean
}

/**
 * MateDrive 透明底矢量 Logo Mark：
 * - 默认线条跟随 `currentColor`（配合 `.ink-primary` 在浅色/深色模式下自动切换深炭黑与纯白）；
 * - 右下角标点默认使用品牌橙红 `#FF5A26`，开启 `monochrome` 时同步随主题文字单色展示。
 */
export default function BrandLogo({
  size = 24,
  monochrome = false,
  className = '',
  ...rest
}: BrandLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ink-primary ${className}`.trim()}
      {...rest}
    >
      <path
        d={MATEDRIVE_LOGO_PATH_D}
        stroke="currentColor"
        strokeWidth={14}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={214} cy={194} r={12} fill={monochrome ? 'currentColor' : '#FF5A26'} />
    </svg>
  )
}
