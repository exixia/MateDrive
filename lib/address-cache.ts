// 服务端专用的地址缓存模块
import {
  getCachedAddress,
  cacheAddress,
  getCachedAddressesBatch,
  cacheAddressesBatch,
  ensureMateDriveTables,
} from './database'
import { getAddressByCoordinate } from './amap'

// 坐标精度处理：保留3位小数（约100米精度）
function normalizeCoordinate(coord: number): number {
  return Math.round(coord * 1000) / 1000
}

function coordKey(lng: number, lat: number): string {
  return `${lng.toFixed(3)},${lat.toFixed(3)}`
}

const AMAP_CONCURRENCY = 3

// 带数据库缓存的地址查询（仅服务端使用）
export async function getAddressWithCache(longitude: number, latitude: number): Promise<string> {
  await ensureMateDriveTables().catch(() => {})
  return await getAddressWithCacheInternal(longitude, latitude)
}

// 批量地址查询（单次 UNNEST 读库 + 去重 + 限并发调用高德 + 批量回写）
export async function getAddressesWithCache(
  coordinates: Array<{ longitude: number | string; latitude: number | string }>
): Promise<string[]> {
  if (coordinates.length === 0) {
    return []
  }

  await ensureMateDriveTables().catch(() => {})

  const results: string[] = new Array(coordinates.length).fill('未知位置')
  const parsed: Array<{
    index: number
    rawLng: number
    rawLat: number
    normLng: number
    normLat: number
    key: string
  }> = []
  const uniqueMap = new Map<
    string,
    { rawLng: number; rawLat: number; normLng: number; normLat: number }
  >()

  for (let i = 0; i < coordinates.length; i++) {
    const coord = coordinates[i]
    const rawLng = typeof coord.longitude === 'number' ? coord.longitude : parseFloat(coord.longitude)
    const rawLat = typeof coord.latitude === 'number' ? coord.latitude : parseFloat(coord.latitude)
    if (!Number.isFinite(rawLng) || !Number.isFinite(rawLat)) {
      continue
    }
    const normLng = normalizeCoordinate(rawLng)
    const normLat = normalizeCoordinate(rawLat)
    const key = coordKey(normLng, normLat)
    parsed.push({ index: i, rawLng, rawLat, normLng, normLat, key })
    if (!uniqueMap.has(key)) {
      uniqueMap.set(key, { rawLng, rawLat, normLng, normLat })
    }
  }

  if (uniqueMap.size === 0) {
    return results
  }

  // 1. 一次批量查询数据库缓存
  const uniqueEntries = Array.from(uniqueMap.entries())
  const resolved = await getCachedAddressesBatch(
    uniqueEntries.map(([, v]) => ({ longitude: v.normLng, latitude: v.normLat }))
  )

  // 2. 对未命中的坐标限并发调用高德逆地理编码（避免触发 3 QPS 限流）
  const misses = uniqueEntries.filter(([key]) => !resolved.has(key))
  const toSave: Array<{ longitude: number; latitude: number; address: string }> = []

  if (misses.length > 0) {
    let cursor = 0
    const workerCount = Math.min(AMAP_CONCURRENCY, misses.length)
    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (cursor < misses.length) {
          const idx = cursor++
          const [key, entry] = misses[idx]
          try {
            const addr = await getAddressByCoordinate(entry.rawLng, entry.rawLat)
            if (addr && addr !== '未知位置') {
              resolved.set(key, addr)
              toSave.push({ longitude: entry.normLng, latitude: entry.normLat, address: addr })
            }
          } catch (error) {
            console.error('单个地址查询失败:', error)
          }
        }
      })
    )
  }

  // 3. 批量异步写回数据库缓存
  if (toSave.length > 0) {
    cacheAddressesBatch(toSave).catch((error) => {
      console.error('批量缓存地址到数据库失败:', error)
    })
  }

  for (const item of parsed) {
    const addr = resolved.get(item.key)
    if (addr) {
      results[item.index] = addr
    }
  }

  return results
}

// 内部地址查询函数（不处理表初始化）
async function getAddressWithCacheInternal(longitude: number, latitude: number): Promise<string> {
  const normalizedLng = normalizeCoordinate(longitude)
  const normalizedLat = normalizeCoordinate(latitude)

  try {
    const cachedAddress = await getCachedAddress(normalizedLng, normalizedLat)
    if (cachedAddress) {
      return cachedAddress
    }
  } catch (error) {
    console.error('查询数据库缓存失败:', error)
  }

  const address = await getAddressByCoordinate(longitude, latitude)

  if (address && address !== '未知位置') {
    cacheAddress(normalizedLng, normalizedLat, address).catch((error) => {
      console.error('缓存地址到数据库失败:', error)
    })
  }

  return address
}