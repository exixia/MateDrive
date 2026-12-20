async function webServiceKey(): Promise<string> {
  const { decryptSecret, getSetting } = await import('./settings')
  const stored = await getSetting('amap_web_key')
  if (!stored) return ''
  try {
    return decryptSecret(stored)
  } catch {
    return ''
  }
}

// 地理编码响应接口
interface AmapGeoResponse {
  status: string
  info: string
  regeocode?: {
    formatted_address: string
    addressComponent: {
      country: string
      province: string
      city: string
      district: string
      township: string
      street: string
      streetNumber: string
      neighborhood: string
      building: string
    }
    pois?: Array<{
      id: string
      name: string
      type: string
      address: string
      distance: string
    }>
  }
}

// 引入坐标转换函数
import { wgs84ToGcj02 } from './coordinate-transform'
import { CACHE_TTL, TtlLruCache } from './server-cache'

// 有界 LRU 缓存，避免长期运行内存无界增长
const addressCache = new TtlLruCache<string>(2000)
const formattedCache = new TtlLruCache<string>(2000)

export function clearAmapMemoryCaches(): void {
  addressCache.clear()
  formattedCache.clear()
}

// 坐标精度处理：保留3位小数（约100米精度）
function normalizeCoordinate(coord: number): number {
  return Math.round(coord * 1000) / 1000
}

/**
 * 通过坐标获取详细地址（逆地理编码）
 * @param longitude 经度（数字或字符串）
 * @param latitude 纬度（数字或字符串）
 * @returns 详细地址字符串
 */
export async function getFormattedAddress(longitude: number, latitude: number): Promise<string | null> {
  const amapKey = await webServiceKey()
  if (!amapKey) return null
  const [gcjLng, gcjLat] = wgs84ToGcj02(latitude, longitude)
  const cacheKey = `${gcjLng.toFixed(5)},${gcjLat.toFixed(5)}`
  const cached = formattedCache.get(cacheKey)
  if (cached) return cached.value

  try {
    const url = `https://restapi.amap.com/v3/geocode/regeo?key=${encodeURIComponent(amapKey)}&location=${gcjLng},${gcjLat}&radius=1000&extensions=base`
    const response = await fetch(url, {
      headers: { 'User-Agent': 'MateDrive/1.0' },
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) return null
    const data: AmapGeoResponse = await response.json()
    const formatted = data.status === '1' ? data.regeocode?.formatted_address?.replace(/^中国/, '').trim() : ''
    if (!formatted) return null
    formattedCache.set(cacheKey, formatted, CACHE_TTL.IMMUTABLE_DETAIL_MS)
    return formatted
  } catch (error) {
    console.error('高德格式化地址调用失败:', error)
    return null
  }
}

export async function getAddressByCoordinate(longitude: number | string, latitude: number | string): Promise<string> {
  const amapKey = await webServiceKey()
  if (!amapKey) {
    return '未知位置'
  }

  // 转换坐标系：WGS84 -> GCJ-02（高德地图需要GCJ-02坐标）
  const rawLng = typeof longitude === 'number' ? longitude : parseFloat(longitude)
  const rawLat = typeof latitude === 'number' ? latitude : parseFloat(latitude)
  if (!Number.isFinite(rawLng) || !Number.isFinite(rawLat)) {
    return '未知位置'
  }
  const [gcjLng, gcjLat] = wgs84ToGcj02(rawLat, rawLng)

  // 标准化坐标精度以提高缓存命中率
  const normalizedLng = normalizeCoordinate(gcjLng)
  const normalizedLat = normalizeCoordinate(gcjLat)

  // 使用标准化后的坐标创建缓存键，确保一致性
  const cacheKey = `${normalizedLng},${normalizedLat}`

  // 检查内存缓存
  const cached = addressCache.get(cacheKey)
  if (cached) {
    return cached.value
  }
  try {
    // 使用转换后的坐标构建URL
    const url = `https://restapi.amap.com/v3/geocode/regeo?key=${encodeURIComponent(amapKey)}&location=${gcjLng},${gcjLat}&radius=1000&extensions=all&batch=false&roadlevel=1`

    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'MateDrive/1.0'
      },
      signal: AbortSignal.timeout(8000),
    })

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`)
    }

    const data: AmapGeoResponse = await response.json()

    if (data.status === '1' && data.regeocode) {
      const regeocode = data.regeocode
      const addressComponent = regeocode.addressComponent

      // 构建简化的地址
      let address = ''

      // 优先使用POI信息（小区名/建筑名/饭店/酒店等）
      if (regeocode.pois && regeocode.pois.length > 0) {
        const relevantPoi = regeocode.pois[0]
        address = relevantPoi.name
      } else if (regeocode.formatted_address) {
        address = simplifyAmapAddress(regeocode.formatted_address, addressComponent)
      } else {
        const parts = [
          addressComponent.city,
          addressComponent.district,
          addressComponent.township,
          addressComponent.street
        ].filter(part => part && part !== '[]')

        address = parts.join('')
      }

      const finalAddress = address || '未知位置'

      if (finalAddress !== '未知位置') {
        addressCache.set(cacheKey, finalAddress, CACHE_TTL.IMMUTABLE_DETAIL_MS)
      }

      return finalAddress
    } else {
      console.warn('高德地图API返回错误:', data.info)
      return '未知位置'
    }
  } catch (error) {
    console.error('高德地图API调用失败:', error)
    return '未知位置'
  }
}

/**
 * 智能简化高德地图返回的地址
 * 优先提取POI名称（小区名/建筑名/饭店/酒店等）
 */
function simplifyAmapAddress(formattedAddress: string, addressComponent?: any): string {
  if (!formattedAddress) return '未知位置'

  // 移除省市区等行政区划信息，提取有意义的地址
  let simplified = formattedAddress
    .replace(/^(中华人民共和国|中国)/, '')
    .replace(/^(.*?省)/, '')
    .replace(/^(.*?市)/, '')
    .replace(/^(.*?区)/, '')
    .replace(/^(.*?县)/, '')
    .replace(/^(.*?街道)/, '')
    .replace(/^(.*?镇)/, '')
    .replace(/^(.*?乡)/, '')
    .trim()

  // 如果简化后的地址包含具体的POI名称，优先显示
  if (simplified.length > 0) {

    // 1. 优先提取建筑物、商场、公园等POI名称
    // 匹配模式：门牌号 + POI名称，提取POI名称
    const poiPatterns = [
      // 匹配：数字号 + POI名称（如：220号南湖公园 -> 南湖公园）
      /^.*?(\d+号?\s*)(.+)$/,
      // 匹配：道路名 + 数字号 + POI名称（如：某某道784号麦佳汇 -> 麦佳汇）
      /^.*?[路街道大街]\s*\d+号?\s*(.+)$/,
      // 匹配：道路名 + POI名称（如：中山路肯德基 -> 肯德基）
      /^.*?[路街道大街]\s*(.+)$/,
    ]

    for (const pattern of poiPatterns) {
      const match = simplified.match(pattern)
      if (match) {
        const extractedPOI = match[match.length - 1].trim() // 取最后一个捕获组

        // 验证提取的POI是否合理
        if (extractedPOI.length > 0 &&
          extractedPOI.length <= 25 &&
          !extractedPOI.match(/^\d+$/) && // 不是纯数字
          !extractedPOI.match(/^[路街道大街巷弄]$/) && // 不是道路后缀
          !extractedPOI.match(/^[东南西北中]$/) // 不是方向词
        ) {
          simplified = extractedPOI
          break
        }
      }
    }

    // 2. 如果没有匹配到合适的POI，尝试其他简化方式
    if (simplified === formattedAddress.replace(/^.*?[乡镇街道]/, '').trim()) {
      // 按照常见的分隔符切分，取最后的有意义部分
      if (simplified.length > 20) {
        const parts = simplified.split(/[,，、]/)
        if (parts.length > 1) {
          const lastPart = parts[parts.length - 1].trim()
          if (lastPart.length > 0 && lastPart.length <= 20) {
            simplified = lastPart
          }
        }
      }

      // 3. 移除常见的无用后缀和前缀
      simplified = simplified
        .replace(/^(附近|周边|内部|地下|地上|室内|室外)/, '') // 移除位置前缀
        .replace(/(附近|周边|内部|地下|地上|室内|室外)$/, '') // 移除位置后缀
        .replace(/^(\d+号?-?\d*[室房间层楼]?)/, '') // 移除门牌号、房间号
        .replace(/^(\d+号?\s*)/, '') // 移除单独的门牌号
        .replace(/(停车场|停车位|车位)$/, '') // 移除停车相关后缀
        .trim()
    }

    // 如果还是太长，优先剥离末尾括号副注，再截断并清理未闭合左括号
    if (simplified.length > 25) {
      const noTailBracket = simplified
        .replace(/\s*(?:\([^()]*\)|（[^（）]*）|\[[^\[\]]*\]|【[^【】]*】)\s*$/, '')
        .trim()
      if (noTailBracket.length >= 2 && noTailBracket.length <= 25) {
        simplified = noTailBracket
      } else {
        const cut = simplified.substring(0, 25).replace(/[(（\[【][^()（）\[\]【】]*$/, '').trim()
        simplified = `${cut || simplified.substring(0, 25)}…`
      }
    }
  }

  // 如果简化后为空或者过短，尝试使用addressComponent信息
  if (!simplified || simplified.length < 2) {
    if (addressComponent) {
      const fallbackParts = [
        addressComponent.district,
        addressComponent.township,
        addressComponent.street
      ].filter(part => part && part !== '[]' && part.length > 0)

      simplified = fallbackParts.join('') || '未知位置'
    } else {
      simplified = '未知位置'
    }
  }

  return simplified || '未知位置'
}

/** 
 * 批量获取地址（使用并行单个查询替代批量API）
 * @param coordinates 坐标数组 [{longitude, latitude}]
 * @returns 地址数组
 */
export async function getAddressesByCoordinatesBatch(
  coordinates: Array<{ longitude: number | string; latitude: number | string }>
): Promise<string[]> {
  if (coordinates.length === 0) {
    return []
  }

  const results: string[] = new Array(coordinates.length).fill('未知位置')
  let cursor = 0
  const workers = Math.min(3, coordinates.length)
  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (cursor < coordinates.length) {
        const idx = cursor++
        const coord = coordinates[idx]
        try {
          results[idx] = await getAddressByCoordinate(coord.longitude, coord.latitude)
        } catch (error) {
          console.error('单个地址查询失败:', error)
        }
      }
    })
  )
  return results
}