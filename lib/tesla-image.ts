const COLOR_CODES: Record<string, string> = {
  SolidBlack: 'PBSB',
  MidnightSilver: 'PMNG',
  MidnightSilverMetallic: 'PMNG',
  DeepBlue: 'PPSB',
  DeepBlueMetallic: 'PPSB',
  PearlWhite: 'PPSW',
  PearlWhiteMultiCoat: 'PPSW',
  RedMultiCoat: 'PPMR',
  UltraWhite: 'PN01',
  Quicksilver: 'PR01',
  SilverMetallic: 'PMSS',
}

const COLOR_NAMES: Record<string, string> = {
  SolidBlack: '纯黑',
  MidnightSilver: '星空灰',
  MidnightSilverMetallic: '星空灰',
  DeepBlue: '深蓝',
  DeepBlueMetallic: '深海蓝',
  PearlWhite: '珍珠白',
  PearlWhiteMultiCoat: '珍珠白',
  RedMultiCoat: '中国红',
  UltraWhite: '冷光白',
  Quicksilver: '快银',
  SilverMetallic: '银色',
}

const COLOR_SWATCH: Record<string, string> = {
  SolidBlack: '#171717',
  MidnightSilver: '#5c5e66',
  MidnightSilverMetallic: '#5c5e66',
  DeepBlue: '#1d3f73',
  DeepBlueMetallic: '#1d3f73',
  PearlWhite: '#f4f4f2',
  PearlWhiteMultiCoat: '#f4f4f2',
  RedMultiCoat: '#9b2335',
  UltraWhite: '#f7f7f5',
  Quicksilver: '#8d8f98',
  SilverMetallic: '#c5c7cb',
}

const WHEEL_CODES: Record<string, string> = {
  Induction20Black: 'WY20P',
  Gemini19: 'WY19B',
}

function modelCode(model: string | null): string {
  return (model || '').trim().toLowerCase().replace(/\s+/g, '')
}

export function teslaCutoutUrl(model: string | null, color: string | null, wheel: string | null): string {
  const code = modelCode(model)
  const colorCode = (color && COLOR_CODES[color]) || 'PPSW'
  const base = 'https://static-assets.tesla.com/configurator/compositor'
  const tail = 'view=STUD_FRONT34&size=1920&bkba_opt=1&crop=0,0,0,0&overlay=0'
  if (code === '3' || code === 'model3') {
    return `${base}?context=design_studio_2&options=$MT372,$${colorCode},$W38A,$IPB2&${tail}&model=m3`
  }
  if (code === 's' || code === 'models') {
    return `${base}?context=design_studio_2&options=$MTS13,$${colorCode},$WT20,$IBC00&${tail}&model=ms`
  }
  if (code === 'x' || code === 'modelx') {
    return `${base}?context=design_studio_2&options=$MTX13,$${colorCode},$WX00,$IBC00&${tail}&model=mx`
  }
  if (code === 'y' || code === 'modely') {
    const wheelCode = (wheel && WHEEL_CODES[wheel]) || 'WY19B'
    return `${base}?context=design_studio_2&options=$MTY13,$${colorCode},$${wheelCode},$INPB0&${tail}&model=my`
  }
  if (code.includes('cyber')) {
    return 'https://digitalassets.tesla.com/tesla-contents/image/upload/f_auto,q_auto/Mega-Menu-Vehicles-Cybertruck.png'
  }
  return ''
}

export function modelTitle(model: string | null): string {
  const code = modelCode(model)
  if (code === '3' || code === 'model3') return 'Model 3'
  if (code === 'y' || code === 'modely') return 'Model Y'
  if (code === 's' || code === 'models') return 'Model S'
  if (code === 'x' || code === 'modelx') return 'Model X'
  if (code.includes('cyber')) return 'Cybertruck'
  return model || '—'
}

export function trimTitle(marketingName: string | null, trimBadging: string | null): string {
  const raw = `${marketingName || ''} ${trimBadging || ''}`.trim()
  if (!raw) return '—'
  const text = raw.toLowerCase()
  if (text.includes('plaid')) return 'Plaid'
  if (text.includes('performance')) return '高性能全轮驱动'
  if (text.includes('lr awd') || text.includes('long range awd') || text.includes('long range dual') || text.includes('74d')) {
    return '长续航全轮驱动'
  }
  if (text.includes('long range') || text.includes('lr rwd')) return '长续航后轮驱动'
  if (text.includes('sr+') || text.includes('standard range plus')) return '标准续航升级版'
  if (text.includes('standard range') || /(^|\s)sr($|\s)/.test(text)) return '标准续航'
  if (text.includes('awd') || text.includes('dual motor')) return '全轮驱动'
  if (text.includes('rwd')) return '后轮驱动'
  return raw
}

export function colorTitle(color: string | null): string {
  if (!color) return '—'
  return COLOR_NAMES[color] || color
}

export function colorSwatch(color: string | null): string {
  if (!color) return '#d4d4d4'
  return COLOR_SWATCH[color] || '#d4d4d4'
}
