#!/usr/bin/env bun

import { existsSync, readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { parseArgs } from 'node:util'

import * as OpenTypeSync from 'opentype.js'
import type { Paint } from 'canvaskit-wasm'

import { buildParagraph, resolveTextParagraphY } from '#core/canvas/text'
import { textNodeToOutlinePath } from '#core/canvas/text-outlines'
import { getCanvasKit } from '#core/canvaskit'
import { fontManager } from '#core/text/fonts'
import type { SceneNode } from '@open-pencil/scene-graph'
import { createDefaultNode } from '#scene-graph/node-defaults'

interface OutlineCommand {
  type: string
  x?: number
  y?: number
  x1?: number
  y1?: number
  x2?: number
  y2?: number
}

interface OutlinePath {
  commands: OutlineCommand[]
}

interface OutlineGlyph {
  advanceWidth?: number
  getPath(x: number, y: number, fontSize: number): OutlinePath
}

interface OutlineFont {
  unitsPerEm: number
  ascender: number
  descender: number
  tables: { os2?: { sTypoLineGap?: number } }
  stringToGlyphs(text: string): OutlineGlyph[]
}

interface OpenTypeModule {
  parse(buffer: ArrayBuffer): OutlineFont
}

interface FontTarget {
  family: string
  path: string
}

interface DiagnosticRow {
  font: string
  text: string
  lineHeight: string
  boxHeight: number
  mode: string
  paragraphHeight: number
  lineHeightMetric: number
  baseline: number
  ascent: number
  descent: number
  drawY: number
  inkTop: number | null
  inkBottom: number | null
  inkCenterDelta: number | null
  pixelTop: number | null
  pixelBottom: number | null
  pixelCenterDelta: number | null
  productionMode: string
  productionTop: number | null
  productionBottom: number | null
  productionCenterDelta: number | null
}

const DEFAULT_FONT_TARGETS: FontTarget[] = [
  {
    family: 'Alibaba PuHuiTi 3.0',
    path: '/Users/xueweizhong/Library/Fonts/AlibabaPuHuiTi-3-55-Regular.ttf'
  },
  {
    family: 'Noto Sans SC',
    path: 'tests/fixtures/fonts/NotoSansSC-Regular.ttf'
  },
  {
    family: 'Roboto',
    path: '/Library/Fonts/Roboto-Regular.ttf'
  },
  {
    family: 'Inter',
    path: 'dist/Inter-Regular.ttf'
  }
]

const TEXTS = ['你好', '清输入账户', 'Hg', 'Ay', 'Ag']
const LINE_HEIGHTS: Array<number | null> = [null, 17, 20]
const BOX_HEIGHTS = [24, 32]
const CJK_TEXT_PATTERN = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af]/u

const { values } = parseArgs({
  options: {
    fonts: { type: 'string' },
    text: { type: 'string' }
  }
})

function toArrayBuffer(buffer: Buffer): ArrayBuffer {
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
}

function loadFontTargets(): FontTarget[] {
  const extraFonts =
    values.fonts
      ?.split(',')
      .map((path) => path.trim())
      .filter(Boolean)
      .map((path) => ({ family: basename(path).replace(/\.(ttf|otf|ttc)$/i, ''), path })) ?? []
  return [...DEFAULT_FONT_TARGETS, ...extraFonts].filter((target) => existsSync(target.path))
}

function textSamples(): string[] {
  if (!values.text) return TEXTS
  return values.text
    .split(',')
    .map((text) => text.trim())
    .filter(Boolean)
}

function makeTextNode(
  family: string,
  text: string,
  lineHeight: number | null,
  boxHeight: number
): SceneNode {
  return createDefaultNode(() => 'diagnostic-text', 'TEXT', {
    text,
    width: 160,
    height: boxHeight,
    fontFamily: family,
    fontSize: 14,
    fontWeight: 400,
    lineHeight,
    textAlignVertical: 'CENTER',
    textAutoResize: 'NONE',
    fills: [{ type: 'SOLID', color: { r: 0, g: 0, b: 0 }, opacity: 1, visible: true }]
  })
}

function updateBounds(bounds: { top: number; bottom: number }, value: number | undefined): void {
  if (value === undefined || Number.isNaN(value)) return
  bounds.top = Math.min(bounds.top, value)
  bounds.bottom = Math.max(bounds.bottom, value)
}

function glyphInkBounds(font: OutlineFont, text: string, fontSize: number, baseline: number) {
  const bounds = { top: Number.POSITIVE_INFINITY, bottom: Number.NEGATIVE_INFINITY }
  let cursorX = 0
  for (const glyph of font.stringToGlyphs(text)) {
    const path = glyph.getPath(cursorX, baseline, fontSize)
    for (const command of path.commands) {
      updateBounds(bounds, command.y)
      updateBounds(bounds, command.y1)
      updateBounds(bounds, command.y2)
    }
    cursorX += ((glyph.advanceWidth ?? 0) / font.unitsPerEm) * fontSize
  }
  if (!Number.isFinite(bounds.top) || !Number.isFinite(bounds.bottom)) return null
  return bounds
}

function numberOrNull(value: number | null, digits = 2): number | null {
  return value === null ? null : Number(value.toFixed(digits))
}

function pixelBounds(
  node: SceneNode,
  paragraph: ReturnType<typeof buildParagraph>,
  drawY: number,
  width: number
) {
  const surface = ck.MakeSurface(width, node.height)
  if (!surface) return null
  const canvas = surface.getCanvas()
  canvas.clear(ck.TRANSPARENT)
  canvas.drawParagraph(paragraph, 0, drawY)
  surface.flush()
  const image = surface.makeImageSnapshot()
  const pixels = image.readPixels(0, 0, {
    width,
    height: node.height,
    colorType: ck.ColorType.RGBA_8888,
    alphaType: ck.AlphaType.Unpremul,
    colorSpace: ck.ColorSpace.SRGB
  })
  image.delete()
  surface.delete()
  if (!pixels) return null

  let top = node.height
  let bottom = -1
  for (let y = 0; y < node.height; y++) {
    const row = y * width * 4
    for (let x = 0; x < width; x++) {
      if (pixels[row + x * 4 + 3] === 0) continue
      top = Math.min(top, y)
      bottom = Math.max(bottom, y + 1)
    }
  }
  if (bottom < 0) return null
  return { top, bottom }
}

function alphaBounds(width: number, height: number, pixels: Uint8Array | null) {
  if (!pixels) return null
  let top = height
  let bottom = -1
  for (let y = 0; y < height; y++) {
    const row = y * width * 4
    for (let x = 0; x < width; x++) {
      if (pixels[row + x * 4 + 3] === 0) continue
      top = Math.min(top, y)
      bottom = Math.max(bottom, y + 1)
    }
  }
  if (bottom < 0) return null
  return { top, bottom }
}

function productionPixelBounds(
  node: SceneNode,
  paragraph: ReturnType<typeof buildParagraph>,
  drawY: number,
  paint: Paint,
  width: number
): { mode: string; bounds: { top: number; bottom: number } | null } {
  const surface = ck.MakeSurface(width, node.height)
  if (!surface) return { mode: 'none', bounds: null }
  const canvas = surface.getCanvas()
  canvas.clear(ck.TRANSPARENT)
  canvas.save()
  canvas.clipRect(ck.LTRBRect(0, 0, node.width, node.height), ck.ClipOp.Intersect, false)

  let mode = 'paragraph'
  if (CJK_TEXT_PATTERN.test(node.text)) {
    const path = textNodeToOutlinePath({ ck } as Parameters<typeof textNodeToOutlinePath>[0], node)
    if (path) {
      mode = 'outline'
      canvas.drawPath(path, paint)
      path.delete()
    } else {
      canvas.drawParagraph(paragraph, 0, drawY)
    }
  } else {
    canvas.drawParagraph(paragraph, 0, drawY)
  }

  canvas.restore()
  surface.flush()
  const image = surface.makeImageSnapshot()
  const pixels = image.readPixels(0, 0, {
    width,
    height: node.height,
    colorType: ck.ColorType.RGBA_8888,
    alphaType: ck.AlphaType.Unpremul,
    colorSpace: ck.ColorSpace.SRGB
  })
  image.delete()
  surface.delete()
  return { mode, bounds: alphaBounds(width, node.height, pixels) }
}

function printTable(rows: DiagnosticRow[]): void {
  console.table(
    rows.map((row) => ({
      font: row.font,
      text: row.text,
      lh: row.lineHeight,
      boxH: row.boxHeight,
      mode: row.mode,
      paraH: row.paragraphHeight,
      lineH: row.lineHeightMetric,
      baseline: row.baseline,
      ascent: row.ascent,
      descent: row.descent,
      drawY: row.drawY,
      inkTop: row.inkTop,
      inkBottom: row.inkBottom,
      inkDelta: row.inkCenterDelta,
      pxTop: row.pixelTop,
      pxBottom: row.pixelBottom,
      pxDelta: row.pixelCenterDelta,
      prod: row.productionMode,
      prodTop: row.productionTop,
      prodBottom: row.productionBottom,
      prodDelta: row.productionCenterDelta
    }))
  )
}

const ck = await getCanvasKit()
const fontProvider = ck.TypefaceFontProvider.Make()
fontManager.attachProvider(ck, fontProvider)
const textPaint = new ck.Paint()
textPaint.setAntiAlias(true)
textPaint.setColor(ck.Color4f(0, 0, 0, 1))

const fonts = loadFontTargets()
if (fonts.length === 0) {
  console.error('No diagnostic fonts found. Pass --fonts=/path/font.ttf,/path/other.ttf')
  process.exit(1)
}

const rows: DiagnosticRow[] = []
const opentype = OpenTypeSync as OpenTypeModule

for (const target of fonts) {
  const fontData = toArrayBuffer(readFileSync(target.path))
  fontManager.markLoaded(target.family, 'Regular', fontData)
  const outlineFont = opentype.parse(fontData.slice(0))

  console.log(
    `${target.family}: units=${outlineFont.unitsPerEm}, asc=${outlineFont.ascender}, desc=${outlineFont.descender}, typoGap=${outlineFont.tables.os2?.sTypoLineGap ?? 0}`
  )

  for (const text of textSamples()) {
    for (const lineHeight of LINE_HEIGHTS) {
      for (const boxHeight of BOX_HEIGHTS) {
        for (const halfLeading of [false, true]) {
          const node = makeTextNode(target.family, text, lineHeight, boxHeight)
          const paragraph = buildParagraph(
            { ck, fontProvider, fontsLoaded: true },
            node,
            undefined,
            { halfLeading }
          )
          const paragraphHeight = paragraph.getHeight()
          const metrics = paragraph.getLineMetrics()[0]
          const drawY = resolveTextParagraphY(node, paragraphHeight)
          const inkBounds = metrics
            ? glyphInkBounds(outlineFont, text, node.fontSize, drawY + metrics.baseline)
            : null
          const rasterBounds = pixelBounds(node, paragraph, drawY, 220)
          const production = productionPixelBounds(node, paragraph, drawY, textPaint, 220)
          const inkCenter = inkBounds ? (inkBounds.top + inkBounds.bottom) / 2 : null
          const pixelCenter = rasterBounds ? (rasterBounds.top + rasterBounds.bottom) / 2 : null
          const productionCenter = production.bounds
            ? (production.bounds.top + production.bounds.bottom) / 2
            : null
          const boxCenter = boxHeight / 2
          rows.push({
            font: target.family,
            text,
            lineHeight: lineHeight === null ? 'auto' : String(lineHeight),
            boxHeight,
            mode: halfLeading ? 'halfLeading' : 'default',
            paragraphHeight: Number(paragraphHeight.toFixed(2)),
            lineHeightMetric: Number((metrics?.height ?? 0).toFixed(2)),
            baseline: Number((metrics?.baseline ?? 0).toFixed(2)),
            ascent: Number((metrics?.ascent ?? 0).toFixed(2)),
            descent: Number((metrics?.descent ?? 0).toFixed(2)),
            drawY: Number(drawY.toFixed(2)),
            inkTop: numberOrNull(inkBounds?.top ?? null),
            inkBottom: numberOrNull(inkBounds?.bottom ?? null),
            inkCenterDelta: numberOrNull(inkCenter === null ? null : inkCenter - boxCenter),
            pixelTop: numberOrNull(rasterBounds?.top ?? null),
            pixelBottom: numberOrNull(rasterBounds?.bottom ?? null),
            pixelCenterDelta: numberOrNull(pixelCenter === null ? null : pixelCenter - boxCenter),
            productionMode: production.mode,
            productionTop: numberOrNull(production.bounds?.top ?? null),
            productionBottom: numberOrNull(production.bounds?.bottom ?? null),
            productionCenterDelta: numberOrNull(
              productionCenter === null ? null : productionCenter - boxCenter
            )
          })
          paragraph.delete()
        }
      }
    }
  }
}

printTable(rows)
textPaint.delete()
fontProvider.delete()
