import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatDateWithTimezone(date: Date | string): Date {
  return new Date(date)
}

// 简化地址显示
export function simplifyAddress(address: string | null): string {
  if (!address) return '未知位置'

  const trimmed = address.trim()
  if (!trimmed || trimmed === '未知位置') return '未知位置'

  // 移除逗号分隔的末尾国家、邮编与省级后缀（如 "昌江黎族自治县, 海南省, 中国"）
  const commaParts = trimmed
    .split(/[,，]+/)
    .map((part) => part.trim())
    .filter((part) => part && !/^\d{5,6}$/.test(part) && part !== '中国' && part !== '中华人民共和国')

  let candidate = commaParts[0] || trimmed
  if (commaParts.length >= 2 && /(?:省|自治区)$/.test(candidate)) {
    candidate = commaParts[1]
  } else if (commaParts.length >= 2 && candidate.length <= 4 && !/(?:省|自治区)$/.test(commaParts[1])) {
    candidate = `${candidate}${commaParts[1]}`
  }

  // 移除常见的前缀和后缀（保留自治县/县完整性）
  let simplified = candidate
    .replace(/^(中国|北京市|上海市|广州市|深圳市|杭州市|南京市|武汉市|成都市|重庆市)/, '')
    .replace(/(市|区|镇|街道|路|街|巷|号)$/, '')
    .replace(/\s+/g, ' ')
    .trim()

  // 如果还是太长，取前面的关键部分
  if (simplified.length > 14) {
    const parts = simplified.split(/\s+/)
    simplified = parts.slice(0, 2).join('')
    if (simplified.length > 14) {
      simplified = simplified.slice(0, 14)
    }
  }

  return simplified || candidate || '未知位置'
}


// 同步版本的生成行程标题（用于不支持异步的场景）
export function generateTripTitleSync(startAddress: string | null, endAddress: string | null): string {
  const start = simplifyAddress(startAddress)
  const end = simplifyAddress(endAddress)
  
  if (start === '未知位置' && end === '未知位置') {
    return '未知行程'
  }
  
  return `${start} → ${end}`
}

// 计算行程距离（如果没有distance字段）
export function calculateDistance(startKm: number | null, endKm: number | null): number | null {
  if (startKm !== null && endKm !== null) {
    return endKm - startKm
  }
  return null
}

// 格式化时长（全站统一紧凑英文单位：h / m）
export function formatDuration(minutes: number | null | undefined): string {
  if (minutes == null || !Number.isFinite(minutes) || minutes < 0) return '—'

  const total = Math.round(minutes)
  if (total === 0) return '<1m'
  if (total < 60) return `${total}m`

  const hours = Math.floor(total / 60)
  const remainingMinutes = total % 60

  if (remainingMinutes === 0) return `${hours}h`

  return `${hours}h ${remainingMinutes}m`
}