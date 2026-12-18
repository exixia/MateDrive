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
  /** 兼容保留：金属反光强度 */
  specularOpacity: number
  /** 兼容保留：金属反光高光 RGB（默认冷白 225, 232, 245；星光金等暖漆使用暖白） */
  specularRgb?: string
  /** 3D 钣金亮度 8 锚点映射表（[0..1 Rec.709 感知亮度, #RRGGBB]） */
  stops: ReadonlyArray<readonly [number, string]>
  /** 棚拍柔光与地平线反射层（mix-blend-mode: soft-light）强度 */
  sheenOpacity: number
  /** 棚拍柔光高光 RGB */
  sheenRgb: string
  /** 是否属于深色车漆：深色主题下增加柔和背光与轮廓分离 */
  isDarkPaint: boolean
}

const PAINT_MAP: Record<string, PaintPalette> = {
  // 注：StealthGrey（PN01）在台湾官网为「低調夜幕灰」，香港地区亦称「神秘灰」
  StealthGrey: {
    key: 'StealthGrey',
    name: '星空灰',
    swatch: '#434853',
    top: '#6E7482',
    mid: '#434853',
    bottom: '#21242B',
    specularOpacity: 0.2,
    sheenOpacity: 0.2,
    sheenRgb: '240, 245, 252',
    isDarkPaint: true,
    stops: [
      [0.0, '#090A0D'],
      [0.4, '#14161B'],
      [0.68, '#21242B'],
      [0.79, '#2F333C'],
      [0.87, '#434853'],
      [0.93, '#5E6573'],
      [0.97, '#808896'],
      [1.0, '#A5AEBC'],
    ],
  },
  MidnightSilver: {
    key: 'MidnightSilver',
    name: '冷光银',
    swatch: '#5A6372',
    top: '#788293',
    mid: '#5A6372',
    bottom: '#2F3540',
    specularOpacity: 0.22,
    sheenOpacity: 0.22,
    sheenRgb: '240, 245, 252',
    isDarkPaint: true,
    stops: [
      [0.0, '#0E1014'],
      [0.4, '#1D2128'],
      [0.68, '#2F3540'],
      [0.79, '#434A57'],
      [0.87, '#5A6372'],
      [0.93, '#788293'],
      [0.97, '#9AA4B5'],
      [1.0, '#C0C9D8'],
    ],
  },
  Quicksilver: {
    key: 'Quicksilver',
    name: '快银',
    swatch: '#949CA8',
    top: '#D2DAE5',
    mid: '#87909E',
    bottom: '#464D58',
    specularOpacity: 0.28,
    sheenOpacity: 0.28,
    sheenRgb: '245, 250, 255',
    isDarkPaint: false,
    stops: [
      [0.0, '#14171C'],
      [0.4, '#282D35'],
      [0.68, '#464D58'],
      [0.79, '#646C79'],
      [0.87, '#87909E'],
      [0.93, '#AEB7C4'],
      [0.97, '#D2DAE5'],
      [1.0, '#F3F7FC'],
    ],
  },
  SilverMetallic: {
    key: 'SilverMetallic',
    name: '经典银',
    swatch: '#A6AEBA',
    top: '#DCE2EA',
    mid: '#9CA4B0',
    bottom: '#5E6570',
    specularOpacity: 0.22,
    sheenOpacity: 0.22,
    sheenRgb: '245, 248, 255',
    isDarkPaint: false,
    stops: [
      [0.0, '#1A1D22'],
      [0.4, '#363B43'],
      [0.68, '#5E6570'],
      [0.79, '#7C8490'],
      [0.87, '#9CA4B0'],
      [0.93, '#BDC5D0'],
      [0.97, '#DCE2EA'],
      [1.0, '#F6F8FB'],
    ],
  },
  StarlightGold: {
    key: 'StarlightGold',
    name: '星光金',
    swatch: '#B5B0A6',
    top: '#E3DFD8',
    mid: '#A49E95',
    bottom: '#5C5852',
    specularOpacity: 0.25,
    specularRgb: '255, 252, 246',
    sheenOpacity: 0.25,
    sheenRgb: '255, 252, 246',
    isDarkPaint: false,
    stops: [
      [0.0, '#191816'],
      [0.4, '#363430'],
      [0.68, '#5C5852'],
      [0.79, '#7E7971'],
      [0.87, '#A49E95'],
      [0.93, '#C7C2B9'],
      [0.97, '#E3DFD8'],
      [1.0, '#FCFBF8'],
    ],
  },
  PearlWhite: {
    key: 'PearlWhite',
    name: '珍珠白',
    swatch: '#F3F5F8',
    top: '#FFFFFF',
    mid: '#EDF0F5',
    bottom: '#BEC5D0',
    specularOpacity: 0.12,
    sheenOpacity: 0.12,
    sheenRgb: '255, 255, 255',
    isDarkPaint: false,
    stops: [
      [0.0, '#22262E'],
      [0.4, '#5E6572'],
      [0.68, '#9DA5B2'],
      [0.79, '#BEC5D0'],
      [0.87, '#DAE0E8'],
      [0.93, '#EDF0F5'],
      [0.97, '#F7F9FC'],
      [1.0, '#FFFFFF'],
    ],
  },
  SolidBlack: {
    key: 'SolidBlack',
    name: '纯黑',
    swatch: '#1C1E24',
    top: '#343841',
    mid: '#20232A',
    bottom: '#0E1014',
    specularOpacity: 0.2,
    sheenOpacity: 0.2,
    sheenRgb: '240, 244, 250',
    isDarkPaint: true,
    stops: [
      [0.0, '#030405'],
      [0.4, '#08090C'],
      [0.68, '#0E1014'],
      [0.79, '#15171C'],
      [0.87, '#20232A'],
      [0.93, '#343841'],
      [0.97, '#575C66'],
      [1.0, '#848A94'],
    ],
  },
  DiamondBlack: {
    key: 'DiamondBlack',
    name: '星钻黑',
    swatch: '#20232A',
    top: '#3E4451',
    mid: '#262A33',
    bottom: '#111318',
    specularOpacity: 0.24,
    sheenOpacity: 0.24,
    sheenRgb: '238, 244, 252',
    isDarkPaint: true,
    stops: [
      [0.0, '#040507'],
      [0.4, '#0A0B0E'],
      [0.68, '#111318'],
      [0.79, '#191C23'],
      [0.87, '#262A33'],
      [0.93, '#3E4451'],
      [0.97, '#646C7B'],
      [1.0, '#929BA8'],
    ],
  },
  GlacierBlue: {
    key: 'GlacierBlue',
    name: '冰河蓝',
    swatch: '#6A8FA9',
    top: '#ACCBE2',
    mid: '#6287A4',
    bottom: '#2F485C',
    specularOpacity: 0.24,
    sheenOpacity: 0.24,
    sheenRgb: '235, 246, 255',
    isDarkPaint: false,
    stops: [
      [0.0, '#0C141C'],
      [0.4, '#1B2B38'],
      [0.68, '#2F485C'],
      [0.79, '#456680'],
      [0.87, '#6287A4'],
      [0.93, '#83A8C4'],
      [0.97, '#ACCBE2'],
      [1.0, '#DCECF8'],
    ],
  },
  DeepBlue: {
    key: 'DeepBlue',
    name: '深海蓝',
    swatch: '#254882',
    top: '#6B92CF',
    mid: '#284C8A',
    bottom: '#13264A',
    specularOpacity: 0.24,
    sheenOpacity: 0.24,
    sheenRgb: '225, 238, 255',
    isDarkPaint: true,
    stops: [
      [0.0, '#050A14'],
      [0.4, '#0B162B'],
      [0.68, '#13264A'],
      [0.79, '#1C3769'],
      [0.87, '#284C8A'],
      [0.93, '#3E68AD'],
      [0.97, '#6B92CF'],
      [1.0, '#A8C3EC'],
    ],
  },
  UltraRed: {
    key: 'UltraRed',
    name: '烈焰红',
    swatch: '#9B1B26',
    top: '#E35B65',
    mid: '#9B1B26',
    bottom: '#4F0D14',
    specularOpacity: 0.24,
    sheenOpacity: 0.24,
    sheenRgb: '255, 234, 236',
    isDarkPaint: false,
    stops: [
      [0.0, '#120305'],
      [0.4, '#2B070B'],
      [0.68, '#4F0D14'],
      [0.79, '#73131C'],
      [0.87, '#9B1B26'],
      [0.93, '#C42B37'],
      [0.97, '#E35B65'],
      [1.0, '#F59CA3'],
    ],
  },
  RedMultiCoat: {
    key: 'RedMultiCoat',
    name: '中国红',
    swatch: '#B5232D',
    top: '#EC6770',
    mid: '#B5232D',
    bottom: '#631118',
    specularOpacity: 0.22,
    sheenOpacity: 0.22,
    sheenRgb: '255, 236, 236',
    isDarkPaint: false,
    stops: [
      [0.0, '#170406'],
      [0.4, '#36090D'],
      [0.68, '#631118'],
      [0.79, '#8C1922'],
      [0.87, '#B5232D'],
      [0.93, '#D93A44'],
      [0.97, '#EC6770'],
      [1.0, '#F6B8BD'],
    ],
  },
  MidnightCherryRed: {
    key: 'MidnightCherryRed',
    name: '午夜樱桃红',
    swatch: '#611828',
    top: '#B8556B',
    mid: '#66182A',
    bottom: '#300A13',
    specularOpacity: 0.24,
    sheenOpacity: 0.24,
    sheenRgb: '255, 230, 238',
    isDarkPaint: true,
    stops: [
      [0.0, '#0A0204'],
      [0.4, '#1A050A'],
      [0.68, '#300A13'],
      [0.79, '#4A101D'],
      [0.87, '#66182A'],
      [0.93, '#8C283E'],
      [0.97, '#B8556B'],
      [1.0, '#E094A4'],
    ],
  },
  StainlessSteel: {
    key: 'StainlessSteel',
    name: '不锈钢原色',
    swatch: '#B7BFC9',
    top: '#E0E5EC',
    mid: '#A6AEB8',
    bottom: '#69707A',
    specularOpacity: 0,
    sheenOpacity: 0.18,
    sheenRgb: '245, 248, 252',
    isDarkPaint: false,
    stops: [
      [0.0, '#1C1F24'],
      [0.4, '#3D424A'],
      [0.68, '#69707A'],
      [0.79, '#878F99'],
      [0.87, '#A6AEB8'],
      [0.93, '#C5CCD5'],
      [0.97, '#E0E5EC'],
      [1.0, '#F5F7FA'],
    ],
  },
}

interface PaintFilterTables {
  r: string
  g: string
  b: string
}

const paintFilterTableCache = new Map<string, PaintFilterTables>()
const paintCanvasLutCache = new Map<string, Uint8ClampedArray>()

function parseHexRgb(hex: string): readonly [number, number, number] {
  const cleaned = hex.replace('#', '').trim()
  const num = parseInt(cleaned, 16)
  if (!Number.isFinite(num)) return [128, 128, 128]
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255]
}

function samplePaintStopsRgb(
  stops: ReadonlyArray<readonly [number, string]>,
  lum: number
): readonly [number, number, number] {
  if (stops.length === 0) return [128, 128, 128]
  const clamped = Math.max(0, Math.min(1, lum))
  if (clamped <= stops[0][0]) return parseHexRgb(stops[0][1])
  const last = stops[stops.length - 1]
  if (clamped >= last[0]) return parseHexRgb(last[1])

  for (let i = 0; i < stops.length - 1; i += 1) {
    const [p0, c0] = stops[i]
    const [p1, c1] = stops[i + 1]
    if (clamped >= p0 && clamped <= p1) {
      const span = p1 - p0
      const t = span > 0 ? (clamped - p0) / span : 0
      const [r0, g0, b0] = parseHexRgb(c0)
      const [r1, g1, b1] = parseHexRgb(c1)
      return [r0 + (r1 - r0) * t, g0 + (g1 - g0) * t, b0 + (b1 - b0) * t]
    }
  }
  return parseHexRgb(last[1])
}

/**
 * 为 SVG `<feComponentTransfer>` 生成 65 阶（i / 64）金属清漆 LUT tableValues（按车漆 key 缓存）。
 */
export function getPaintFilterTables(paint: PaintPalette): PaintFilterTables {
  const cached = paintFilterTableCache.get(paint.key)
  if (cached) return cached

  const steps = 64
  const rVals: string[] = []
  const gVals: string[] = []
  const bVals: string[] = []
  for (let i = 0; i <= steps; i += 1) {
    const [r, g, b] = samplePaintStopsRgb(paint.stops, i / steps)
    rVals.push((r / 255).toFixed(4))
    gVals.push((g / 255).toFixed(4))
    bVals.push((b / 255).toFixed(4))
  }
  const tables: PaintFilterTables = {
    r: rVals.join(' '),
    g: gVals.join(' '),
    b: bVals.join(' '),
  }
  paintFilterTableCache.set(paint.key, tables)
  return tables
}

/**
 * 为 Canvas 2D 海报导出生成 256 阶（256 * 3）RGB 查找表（不依赖 iOS Safari 不支持的 ctx.filter）。
 */
export function getPaintCanvasLut256(paint: PaintPalette): Uint8ClampedArray {
  const cached = paintCanvasLutCache.get(paint.key)
  if (cached) return cached

  const lut = new Uint8ClampedArray(256 * 3)
  for (let i = 0; i < 256; i += 1) {
    const [r, g, b] = samplePaintStopsRgb(paint.stops, i / 255)
    lut[i * 3] = Math.round(r)
    lut[i * 3 + 1] = Math.round(g)
    lut[i * 3 + 2] = Math.round(b)
  }
  paintCanvasLutCache.set(paint.key, lut)
  return lut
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
  if (text.includes('performance') || /(^|\s)(\d{2})?p($|\s)/.test(text)) {
    return pick('car.trim.performance', '高性能全轮驱动')
  }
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
