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
  // 注：StealthGrey（PN01）在台湾官网为「低調夜幕灰」，香港地区亦称「神秘灰」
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
  DiamondBlack: {
    key: 'DiamondBlack',
    name: '星钻黑',
    swatch: '#23262C',
    top: '#484D58',
    mid: '#262930',
    bottom: '#14161A',
    specularOpacity: 0.32,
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

/**
 * TeslaMate exterior_color 字段与官方 Paint Code 别名归一化映射表（全小写、去除空格/下划线/连字符）。
 * 覆盖新老款车漆名称及官方色号（PBSB / PX02 / PMNG / PN01 / PN00 / PPSW / PPSB / PB01 / PPMR / PR01 / PR00 等）。
 */
const PAINT_ALIAS_MAP: Record<string, keyof typeof PAINT_MAP> = {
  // 黑色系
  solidblack: 'SolidBlack',
  obsidianblack: 'SolidBlack',
  obsidianblackmetallic: 'SolidBlack',
  pbsb: 'SolidBlack',
  pmbl: 'SolidBlack',
  diamondblack: 'DiamondBlack',
  diamondblackmetallic: 'DiamondBlack',
  px02: 'DiamondBlack',
  // 深灰 / 银灰系
  midnightsilver: 'MidnightSilver',
  midnightsilvermetallic: 'MidnightSilver',
  pmng: 'MidnightSilver',
  stealthgrey: 'StealthGrey',
  stealthgray: 'StealthGrey',
  pn01: 'StealthGrey',
  quicksilver: 'Quicksilver',
  pn00: 'Quicksilver',
  silvermetallic: 'SilverMetallic',
  pmss: 'SilverMetallic',
  // 白 / 蓝 / 红 / 特殊系
  pearlwhite: 'PearlWhite',
  pearlwhitemulticoat: 'PearlWhite',
  ultrawhite: 'PearlWhite',
  ppsw: 'PearlWhite',
  deepblue: 'DeepBlue',
  deepbluemetallic: 'DeepBlue',
  ppsb: 'DeepBlue',
  glacierblue: 'GlacierBlue',
  pb01: 'GlacierBlue',
  redmulticoat: 'RedMultiCoat',
  ppmr: 'RedMultiCoat',
  ultrared: 'UltraRed',
  pr01: 'UltraRed',
  midnightcherryred: 'MidnightCherryRed',
  pr00: 'MidnightCherryRed',
  starlightgold: 'StarlightGold',
  stainlesssteel: 'StainlessSteel',
}

const DEFAULT_PAINT: PaintPalette = PAINT_MAP.PearlWhite

function normalizePaintToken(color: string): string {
  return color.trim().toLowerCase().replace(/[\s_-]+/g, '')
}

function formatRawPaintName(color: string): string {
  const cleaned = color
    .trim()
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return '—'
  return cleaned
    .split(' ')
    .map((word) => (word.length > 0 ? word[0].toUpperCase() + word.slice(1) : ''))
    .join(' ')
}

function resolveKnownPaint(color: string | null | undefined): PaintPalette | null {
  if (!color || !color.trim()) return null
  const compact = normalizePaintToken(color)
  const direct = PAINT_ALIAS_MAP[compact]
  if (direct) return PAINT_MAP[direct]

  if (compact.includes('diamond') && compact.includes('black')) return PAINT_MAP.DiamondBlack
  if (compact.includes('solid') && compact.includes('black')) return PAINT_MAP.SolidBlack
  if (compact.includes('stealth')) return PAINT_MAP.StealthGrey
  if (compact.includes('quicksilver')) return PAINT_MAP.Quicksilver
  if (compact.includes('midnight') && compact.includes('cherry')) return PAINT_MAP.MidnightCherryRed
  if (compact.includes('midnight') && compact.includes('silver')) return PAINT_MAP.MidnightSilver
  if (compact.includes('glacier') && compact.includes('blue')) return PAINT_MAP.GlacierBlue
  if (compact.includes('deep') && compact.includes('blue')) return PAINT_MAP.DeepBlue
  if (compact.includes('ultra') && compact.includes('red')) return PAINT_MAP.UltraRed
  if (compact.includes('red') && compact.includes('multi')) return PAINT_MAP.RedMultiCoat
  if (compact.includes('pearl') && compact.includes('white')) return PAINT_MAP.PearlWhite
  if (compact.includes('starlight') && compact.includes('gold')) return PAINT_MAP.StarlightGold
  if (compact.includes('stainless')) return PAINT_MAP.StainlessSteel
  return null
}

function modelCode(model: string | null): string {
  return (model || '').trim().toLowerCase().replace(/\s+/g, '')
}

export function paintPalette(color: string | null | undefined): PaintPalette {
  const known = resolveKnownPaint(color)
  if (known) return known
  if (!color) return DEFAULT_PAINT

  const normalized = normalizePaintToken(color)
  if (normalized.includes('gold') || normalized.includes('starlight')) return PAINT_MAP.StarlightGold
  if (normalized.includes('black')) return PAINT_MAP.SolidBlack
  if (normalized.includes('stealth')) return PAINT_MAP.StealthGrey
  if (normalized.includes('cherry')) return PAINT_MAP.MidnightCherryRed
  if (normalized.includes('midnight') || normalized.includes('grey') || normalized.includes('gray')) {
    return PAINT_MAP.MidnightSilver
  }
  if (normalized.includes('silver')) return PAINT_MAP.SilverMetallic
  if (normalized.includes('glacier')) return PAINT_MAP.GlacierBlue
  if (normalized.includes('blue')) return PAINT_MAP.DeepBlue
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

/**
 * 港澳地区（zh-HK / zh-MO）与台湾官网存在差异的车漆展示名覆盖表；
 * 仅在当前语言为 zh-TW 且命中港澳地区信号时生效，其余共通车漆沿用 locales/zh-TW.json。
 */
const HK_ZH_TW_PAINT_OVERRIDES: Readonly<Record<string, string>> = {
  StealthGrey: '神秘灰',
  UltraRed: '極致紅',
  DeepBlue: '深藍金屬漆',
  RedMultiCoat: '紅色（多塗層）',
}

export function colorTitle(
  color: string | null,
  t?: (key: string) => string,
  options?: { isHKRegion?: boolean }
): string {
  if (!color || !color.trim()) return '—'
  const known = resolveKnownPaint(color)
  if (!known) return formatRawPaintName(color)
  if (options?.isHKRegion && HK_ZH_TW_PAINT_OVERRIDES[known.key]) {
    return HK_ZH_TW_PAINT_OVERRIDES[known.key]
  }
  if (t) {
    const key = `car.paint.${known.key}`
    const translated = t(key)
    if (translated !== key) return translated
  }
  return known.name
}

export function colorSwatch(color: string | null): string {
  if (!color) return '#d4d4d4'
  return paintPalette(color).swatch
}
