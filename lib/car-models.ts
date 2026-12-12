import { withBasePath } from './base-path'

export const CAR_MODELS = [
  { id: 'model-y', label: 'Model Y' },
  { id: 'model-y-juniper', label: '焕新版 Model Y' },
  { id: 'model-yl', label: 'Model YL' },
  { id: 'model-3', label: 'Model 3' },
  { id: 'model-3-highland', label: '焕新版 Model 3' },
  { id: 'model-s', label: 'Model S' },
  { id: 'model-x', label: 'Model X' },
  { id: 'cybertruck', label: 'Cybertruck' },
] as const

export type CarModelId = (typeof CAR_MODELS)[number]['id']

const LEGACY_ALIASES: Record<string, CarModelId> = {
  'model3-legacy': 'model-3',
  'model3-refresh': 'model-3-highland',
  'modely-legacy': 'model-y',
  'modely-refresh': 'model-y-juniper',
  models: 'model-s',
  modelx: 'model-x',
}

const MODEL_IDS = new Set<string>(CAR_MODELS.map((model) => model.id))

export function normalizeCarModelId(value: string | null | undefined): CarModelId | null {
  if (!value) return null
  if (MODEL_IDS.has(value)) return value as CarModelId
  return LEGACY_ALIASES[value] ?? null
}

export function isCarModelId(value: string): value is CarModelId {
  return MODEL_IDS.has(value)
}

const ASSET_V = 'v3'

const CAR_ASSETS: Record<CarModelId, { base: string; mask: string | null }> = {
  'model-y': { base: `/cars/model-y.png?${ASSET_V}`, mask: `/cars/model-y-mask.png?${ASSET_V}` },
  'model-y-juniper': { base: `/cars/model-y-juniper.png?${ASSET_V}`, mask: `/cars/model-y-juniper-mask.png?${ASSET_V}` },
  'model-yl': { base: `/cars/model-yl.png?${ASSET_V}`, mask: `/cars/model-yl-mask.png?${ASSET_V}` },
  'model-3': { base: `/cars/model-3.png?${ASSET_V}`, mask: `/cars/model-3-mask.png?${ASSET_V}` },
  'model-3-highland': { base: `/cars/model-3-highland.png?${ASSET_V}`, mask: `/cars/model-3-highland-mask.png?${ASSET_V}` },
  'model-s': { base: `/cars/model-s.png?${ASSET_V}`, mask: `/cars/model-s-mask.png?${ASSET_V}` },
  'model-x': { base: `/cars/model-x.png?${ASSET_V}`, mask: `/cars/model-x-mask.png?${ASSET_V}` },
  cybertruck: { base: `/cars/cybertruck.png?${ASSET_V}`, mask: null },
}

export function carAsset(modelId: string): { base: string; mask: string | null } {
  const normalized = normalizeCarModelId(modelId)
  const raw = normalized ? CAR_ASSETS[normalized] : CAR_ASSETS['model-y']
  return {
    base: withBasePath(raw.base),
    mask: raw.mask ? withBasePath(raw.mask) : null,
  }
}

export function carImageSrc(modelId: string): string {
  return carAsset(modelId).base
}

export function inferCarModel(
  model: string | null,
  marketingName: string | null,
  trimBadging?: string | null,
  override?: string | null,
  exteriorColor?: string | null
): CarModelId {
  // 1. 优先使用 dashboard_settings 中的手动覆盖
  const manual = normalizeCarModelId(override)
  if (manual) return manual

  const code = (model || '').trim().toLowerCase()
  const marketing = (marketingName || '').trim()
  const marketingLower = marketing.toLowerCase()
  const trimLower = (trimBadging || '').trim().toLowerCase()
  const colorLower = (exteriorColor || '').trim().toLowerCase()
  const combined = `${code} ${marketingLower} ${trimLower}`

  // 2. Cybertruck：model 为 C 或包含 Cybertruck
  if (code === 'c' || combined.includes('cyber')) return 'cybertruck'
  // 3. Model S
  if (code === 's' || combined.includes('model s') || combined.includes('models')) return 'model-s'
  // 4. Model X
  if (code === 'x' || combined.includes('model x') || combined.includes('modelx')) return 'model-x'

  // 5. Model 3（老款 vs 焕新版 Highland）
  if (code === '3' || combined.includes('model 3') || combined.includes('model3') || combined.includes('highland')) {
    const isHighland =
      marketingLower.includes('highland') ||
      trimLower.includes('highland') ||
      colorLower === 'stealthgrey' ||
      colorLower === 'ultrared'
    return isHighland ? 'model-3-highland' : 'model-3'
  }

  // 6. Model Y（老款 vs 焕新版 Juniper vs YL）
  if (code === 'yl' || code === 'y' || combined.includes('model y') || combined.includes('modely')) {
    if (code === 'yl' || marketingLower.includes('yl') || /(^|[\s-])l($|[\s-])/.test(marketingLower)) {
      return 'model-yl'
    }
    if (colorLower === 'glacierblue' || marketingLower.includes('juniper') || trimLower.includes('juniper')) {
      return 'model-y-juniper'
    }
    return 'model-y'
  }

  return 'model-y'
}

export function carModelLabel(id: string, t?: (key: string) => string): string {
  const normalized = normalizeCarModelId(id) || 'model-y'
  if (t) {
    const key = `car.model.${normalized}`
    const translated = t(key)
    if (translated !== key) return translated
  }
  return CAR_MODELS.find((model) => model.id === normalized)?.label || 'Model Y'
}
