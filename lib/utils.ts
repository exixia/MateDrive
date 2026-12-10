import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"
// Note: getAddressByCoordinate 仅用于客户端，服务端应使用 address-cache.ts 中的函数
import { wgs84ToGcj02 } from './coordinate-transform'
 
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatDateWithTimezone(date: Date | string): Date {
  return new Date(date)
}

// 简化地址显示
export function simplifyAddress(address: string | null): string {
  if (!address) return '未知位置'
  
  // 移除常见的前缀和后缀
  let simplified = address
    .replace(/^(中国|北京市|上海市|广州市|深圳市|杭州市|南京市|武汉市|成都市|重庆市)/, '')
    .replace(/(市|区|县|镇|街道|路|街|巷|号)$/, '')
    .replace(/\s+/g, ' ')
    .trim()
  
  // 如果还是太长，取前面的关键部分
  if (simplified.length > 12) {
    const parts = simplified.split(/[,，\s]+/)
    simplified = parts.slice(0, 2).join('')
  }
  
  return simplified || '未知位置'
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

// 格式化时长
export function formatDuration(minutes: number | null): string {
  if (!minutes) return 'N/A'
  
  if (minutes < 60) {
    return `${Math.round(minutes)}分钟`
  }
  
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = Math.round(minutes % 60)
  
  if (remainingMinutes === 0) {
    return `${hours}小时`
  }
  
  return `${hours}小时${remainingMinutes}分钟`
} 