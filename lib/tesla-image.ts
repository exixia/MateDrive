export interface PaintPalette {
  key: string
  name: string
  swatch: string
  /** 顶部受光色（0%） */
  top: string
  /** 腰线中调色（50%） */
  mid: string
  /** 下部暗面色（100%） */
  bottom: string
  /** 金属斜向反光层（mix-blend-mode: screen）强度 */
  specularOpacity: number
  /** 金属反光高光 RGB（默认冷白 225, 232, 245；星光金等暖漆使用暖白） */
  specularRgb?: string
  /** 是否属于深色车漆：深色主题下增加柔和背光与轮廓分离 */
  isDarkPaint: boolean
}

const PAINT_MAP: Record<string, PaintPalette> = {
  StealthGrey: {
    key: 'StealthGrey',
    name: '星空灰',
    swatch: '#444954',
    top: '#6E7482',
    mid: '#444954',
    bottom: '#252830',
    specularOpacity: 0.28,
    isDarkPaint: true,
  },
  MidnightSilver: {
    key: 'MidnightSilver',
    name: '冷光银',
    swatch: '#5E6570',
    top: '#7D8490',
    mid: '#5B626D',
    bottom: '#393F48',
    specularOpacity: 0.26,
    isDarkPaint: true,
  },
  MidnightSilverMetallic: {
    key: 'MidnightSilver',
    name: '冷光银',
    swatch: '#5E6570',
    top: '#7D8490',
    mid: '#5B626D',
    bottom: '#393F48',
    specularOpacity: 0.26,
    isDarkPaint: true,
  },
  Quicksilver: {
    key: 'Quicksilver',
    name: '快银',
    swatch: '#949CA6',
    top: '#C4CBD4',
    mid: '#949CA6',
    bottom: '#636A73',
    specularOpacity: 0.34,
    isDarkPaint: false,
  },
  GlacierBlue: {
    key: 'GlacierBlue',
    name: '冰河蓝',
    swatch: '#7396B2',
    top: '#9EC0D9',
    mid: '#7396B2',
    bottom: '#4E6D87',
    specularOpacity: 0.28,
    isDarkPaint: false,
  },
  StarlightGold: {
    key: 'StarlightGold',
    name: '星光金',
    swatch: '#B6B4B0',
    top: '#E6E5E2',
    mid: '#B6B4B0',
    bottom: '#66635E',
    specularOpacity: 0.4,
    specularRgb: '255, 255, 255',
    isDarkPaint: false,
  },
  PearlWhite: {
    key: 'PearlWhite',
    name: '珍珠白',
    swatch: '#F3F5F8',
    top: '#FFFFFF',
    mid: '#F5F7FA',
    bottom: '#E5EAF0',
    specularOpacity: 0.14,
    isDarkPaint: false,
  },
  PearlWhiteMultiCoat: {
    key: 'PearlWhite',
    name: '珍珠白',
    swatch: '#F3F5F8',
    top: '#FFFFFF',
    mid: '#F5F7FA',
    bottom: '#E5EAF0',
    specularOpacity: 0.14,
    isDarkPaint: false,
  },
  UltraWhite: {
    key: 'PearlWhite',
    name: '珍珠白',
    swatch: '#F3F5F8',
    top: '#FFFFFF',
    mid: '#F5F7FA',
    bottom: '#E5EAF0',
    specularOpacity: 0.14,
    isDarkPaint: false,
  },
  SolidBlack: {
    key: 'SolidBlack',
    name: '纯黑',
    swatch: '#26292F',
    top: '#444852',
    mid: '#292C33',
    bottom: '#16181C',
    specularOpacity: 0.26,
    isDarkPaint: true,
  },
  ObsidianBlack: {
    key: 'SolidBlack',
    name: '纯黑',
    swatch: '#26292F',
    top: '#444852',
    mid: '#292C33',
    bottom: '#16181C',
    specularOpacity: 0.26,
    isDarkPaint: true,
  },
  DeepBlue: {
    key: 'DeepBlue',
    name: '深海蓝',
    swatch: '#254275',
    top: '#3B5E99',
    mid: '#264376',
    bottom: '#16284A',
    specularOpacity: 0.28,
    isDarkPaint: true,
  },
  DeepBlueMetallic: {
    key: 'DeepBlue',
    name: '深海蓝',
    swatch: '#254275',
    top: '#3B5E99',
    mid: '#264376',
    bottom: '#16284A',
    specularOpacity: 0.28,
    isDarkPaint: true,
  },
  UltraRed: {
    key: 'UltraRed',
    name: '烈焰红',
    swatch: '#9D1F28',
    top: '#C4323B',
    mid: '#9B1E26',
    bottom: '#671218',
    specularOpacity: 0.28,
    isDarkPaint: false,
  },
  RedMultiCoat: {
    key: 'RedMultiCoat',
    name: '中国红',
    swatch: '#B8252E',
    top: '#D93B44',
    mid: '#B6242C',
    bottom: '#80171E',
    specularOpacity: 0.25,
    isDarkPaint: false,
  },
  RedMulticoat: {
    key: 'RedMultiCoat',
    name: '中国红',
    swatch: '#B8252E',
    top: '#D93B44',
    mid: '#B6242C',
    bottom: '#80171E',
    specularOpacity: 0.25,
    isDarkPaint: false,
  },
  MidnightCherryRed: {
    key: 'MidnightCherryRed',
    name: '午夜樱桃红',
    swatch: '#621926',
    top: '#852838',
    mid: '#611825',
    bottom: '#3B0D15',
    specularOpacity: 0.28,
    isDarkPaint: true,
  },
  SilverMetallic: {
    key: 'SilverMetallic',
    name: '经典银',
    swatch: '#A8B0BA',
    top: '#CFD5DC',
    mid: '#A8B0BA',
    bottom: '#7E8690',
    specularOpacity: 0.26,
    isDarkPaint: false,
  },
  StainlessSteel: {
    key: 'StainlessSteel',
    name: '不锈钢原色',
    swatch: '#B7BFC9',
    top: '#FFFFFF',
    mid: '#FFFFFF',
    bottom: '#FFFFFF',
    specularOpacity: 0,
    isDarkPaint: false,
  },
}

const DEFAULT_PAINT: PaintPalette = PAINT_MAP.PearlWhite

function modelCode(model: string | null): string {
  return (model || '').trim().toLowerCase().replace(/\s+/g, '')
}

export function paintPalette(color: string | null | undefined): PaintPalette {
  if (!color) return DEFAULT_PAINT
  if (PAINT_MAP[color]) return PAINT_MAP[color]
  const normalized = color.trim().toLowerCase()
  for (const [key, value] of Object.entries(PAINT_MAP)) {
    if (key.toLowerCase() === normalized) return value
  }
  if (normalized.includes('gold') || normalized.includes('starlight')) return PAINT_MAP.StarlightGold
  if (normalized.includes('black')) return PAINT_MAP.SolidBlack
  if (normalized.includes('stealth')) return PAINT_MAP.StealthGrey
  if (normalized.includes('midnight') && normalized.includes('cherry')) return PAINT_MAP.MidnightCherryRed
  if (normalized.includes('midnight') || normalized.includes('grey') || normalized.includes('gray')) {
    return PAINT_MAP.MidnightSilver
  }
  if (normalized.includes('quicksilver')) return PAINT_MAP.Quicksilver
  if (normalized.includes('silver')) return PAINT_MAP.SilverMetallic
  if (normalized.includes('glacier')) return PAINT_MAP.GlacierBlue
  if (normalized.includes('blue')) return PAINT_MAP.DeepBlue
  if (normalized.includes('ultra') && normalized.includes('red')) return PAINT_MAP.UltraRed
  if (normalized.includes('red')) return PAINT_MAP.RedMultiCoat
  if (normalized.includes('white')) return PAINT_MAP.PearlWhite
  return DEFAULT_PAINT
}

export function modelTitle(model: string | null): string {
  const code = modelCode(model)
  if (code === '3' || code === 'model3') return 'Model 3'
  if (code === 'y' || code === 'modely') return 'Model Y'
  if (code === 'yl' || code === 'modelyl') return 'Model YL'
  if (code === 's' || code === 'models') return 'Model S'
  if (code === 'x' || code === 'modelx') return 'Model X'
  if (code.includes('cyber') || code === 'c') return 'Cybertruck'
  return model || '—'
}

export function trimTitle(
  marketingName: string | null,
  trimBadging: string | null,
  t?: (key: string) => string
): string {
  const raw = `${marketingName || ''} ${trimBadging || ''}`.trim()
  if (!raw) return '—'
  const text = raw.toLowerCase()
  const pick = (key: string, fallback: string) => {
    if (!t) return fallback
    const translated = t(key)
    return translated !== key ? translated : fallback
  }
  if (text.includes('plaid')) return pick('car.trim.plaid', 'Plaid')
  if (text.includes('performance')) return pick('car.trim.performance', '高性能全轮驱动')
  if (text.includes('lr awd') || text.includes('long range awd') || text.includes('long range dual') || text.includes('74d')) {
    return pick('car.trim.lrAwd', '长续航全轮驱动')
  }
  if (text.includes('long range') || text.includes('lr rwd')) return pick('car.trim.lrRwd', '长续航后轮驱动')
  if (text.includes('sr+') || text.includes('standard range plus')) return pick('car.trim.srPlus', '标准续航升级版')
  if (text.includes('standard range') || /(^|\s)sr($|\s)/.test(text)) return pick('car.trim.sr', '标准续航')
  if (text.includes('awd') || text.includes('dual motor')) return pick('car.trim.awd', '全轮驱动')
  if (text.includes('rwd')) return pick('car.trim.rwd', '后轮驱动')
  return raw
}

export function colorTitle(color: string | null, t?: (key: string) => string): string {
  if (!color) return '—'
  const palette = paintPalette(color)
  if (t) {
    const key = `car.paint.${palette.key}`
    const translated = t(key)
    if (translated !== key) return translated
  }
  return palette.name
}

export function colorSwatch(color: string | null): string {
  if (!color) return '#d4d4d4'
  return paintPalette(color).swatch
}
