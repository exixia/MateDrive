export const CAR_MODELS = [
  { id: 'model3-legacy', label: 'Model 3 旧款' },
  { id: 'model3-refresh', label: 'Model 3 焕新' },
  { id: 'modely-legacy', label: 'Model Y' },
  { id: 'modely-refresh', label: '焕新版 Model Y' },
  { id: 'models', label: 'Model S' },
  { id: 'modelx', label: 'Model X' },
  { id: 'cybertruck', label: 'Cybertruck' },
] as const

export type CarModelId = (typeof CAR_MODELS)[number]['id']

const MODEL_IDS = new Set<string>(CAR_MODELS.map((model) => model.id))

export function isCarModelId(value: string): value is CarModelId {
  return MODEL_IDS.has(value)
}

const CAR_IMAGES: Record<CarModelId, string> = {
  'model3-legacy': '/cars/model3-legacy.jpg',
  'model3-refresh': '/cars/model3-refresh.jpg',
  'modely-legacy': '/cars/modely-legacy.jpg',
  'modely-refresh': '/cars/modely-refresh.jpg',
  'models': '/cars/models.jpg',
  'modelx': '/cars/modelx.jpg',
  'cybertruck': '/cars/cybertruck.jpg',
}

export function carImageSrc(modelId: string): string {
  return isCarModelId(modelId) ? CAR_IMAGES[modelId] : CAR_IMAGES['modely-legacy']
}

export function inferCarModel(model: string | null, marketingName: string | null): CarModelId {
  const text = `${model || ''} ${marketingName || ''}`.toLowerCase()
  const code = (model || '').trim().toLowerCase()
  const refreshed = text.includes('juniper') || text.includes('highland') || text.includes('焕新') || text.includes('2025') || text.includes('2026')
  if (code === 'cybertruck' || text.includes('cyber')) return 'cybertruck'
  if (code === 'x' || text.includes('model x') || text.includes('modelx')) return 'modelx'
  if (code === 's' || text.includes('model s') || text.includes('models')) return 'models'
  if (code === 'y' || text.includes('model y') || text.includes('modely')) {
    return refreshed ? 'modely-refresh' : 'modely-legacy'
  }
  if (code === '3' || text.includes('model 3') || text.includes('model3') || text.includes('highland')) {
    return refreshed || text.includes('2024') ? 'model3-refresh' : 'model3-legacy'
  }
  return 'model3-legacy'
}

export function carModelLabel(id: string): string {
  return CAR_MODELS.find((model) => model.id === id)?.label || 'Model Y'
}
