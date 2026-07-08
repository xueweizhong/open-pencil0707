import type { Color } from './primitives'

export const BLACK: Color = { r: 0, g: 0, b: 0, a: 1 }
export const TRANSPARENT: Color = { r: 0, g: 0, b: 0, a: 0 }
export const DEFAULT_STROKE_MITER_LIMIT = 4

export type FontPlatform = 'macos' | 'windows' | 'linux'

export const SYSTEM_FONT_FAMILY_BY_PLATFORM: Record<FontPlatform, string> = {
  macos: 'PingFang SC',
  windows: 'Microsoft YaHei',
  linux: 'Noto Sans CJK SC'
}

function detectFontPlatform(): FontPlatform {
  const nav = globalThis.navigator
  const platform =
    ((nav as Navigator & { userAgentData?: { platform?: string } } | undefined)?.userAgentData
      ?.platform ??
      nav?.platform ??
      nav?.userAgent ??
      '') || ''

  if (/mac|iphone|ipad|ipod/i.test(platform)) return 'macos'
  if (/win/i.test(platform)) return 'windows'

  if (typeof process !== 'undefined') {
    if (process.platform === 'darwin') return 'macos'
    if (process.platform === 'win32') return 'windows'
  }

  return 'linux'
}

export function getDefaultFontFamily(platform: FontPlatform = detectFontPlatform()): string {
  return SYSTEM_FONT_FAMILY_BY_PLATFORM[platform]
}

export const DEFAULT_FONT_FAMILY = getDefaultFontFamily()
