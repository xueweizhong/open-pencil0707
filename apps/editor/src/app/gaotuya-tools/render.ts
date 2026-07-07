import { registerCustomNodeRenderer } from '@open-pencil/core/canvas'
import type { CanvasKit, Image as CKImage } from 'canvaskit-wasm'
import type { SkiaRenderer } from '@open-pencil/core/canvas'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'

import { createQRCodeMatrix, isQRCodeDark } from './qrcode-matrix'
import { readLogoData, readQRCodeData } from './metadata'

let registered = false
let bridgeLogoDataUrl = ''
const bridgeLogoImageCache = new WeakMap<CanvasKit, Map<string, CKImage | null>>()
const bridgeLogoImageCacheValues = new Set<Map<string, CKImage | null>>()
const MIN_BRIDGE_LOGO_GAP = 16
const GAOTUYA_RENDERER_UNREGISTER_KEY = '__gaotuyaNodeRendererUnregister'

type GaotuyaRendererGlobal = typeof globalThis & {
  [GAOTUYA_RENDERER_UNREGISTER_KEY]?: () => void
}
type ViteHotImportMeta = ImportMeta & {
  hot?: {
    dispose: (callback: () => void) => void
  }
}

export function setGaotuyaBridgeLogoDataUrl(dataUrl: string) {
  if (dataUrl !== bridgeLogoDataUrl) {
    clearBridgeLogoImageCache()
  }
  bridgeLogoDataUrl = dataUrl
}

export async function prepareGaotuyaBridgeLogoDataUrl(dataUrl: string): Promise<string> {
  if (!dataUrl || typeof Image === 'undefined' || typeof document === 'undefined') return dataUrl
  if (!dataUrl.startsWith('data:image/')) return dataUrl

  const image = await loadHtmlImage(dataUrl)
  const width = Math.max(1, image.naturalWidth || image.width || 512)
  const height = Math.max(1, image.naturalHeight || image.height || 512)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return dataUrl
  context.clearRect(0, 0, width, height)
  context.drawImage(image, 0, 0, width, height)
  return canvas.toDataURL('image/png')
}

export function registerGaotuyaNodeRenderers() {
  if (registered) return
  registered = true

  const globalScope = globalThis as GaotuyaRendererGlobal
  globalScope[GAOTUYA_RENDERER_UNREGISTER_KEY]?.()

  const unregister = registerCustomNodeRenderer(({ renderer, canvas, graph, node }) => {
    const logoData = readLogoData(node)
    if (logoData) {
      renderer.renderShape(canvas, node, graph)
      if (!logoData.bridgeLogo.visible || !bridgeLogoDataUrl) return true

      const image = getBridgeLogoImage(renderer, bridgeLogoDataUrl)
      if (!image) return true

      const mainRect = resolveMainLogoRect(renderer, graph, node, logoData)
      const destinationRect = resolveBridgeLogoDestination(
        mainRect,
        image.width(),
        image.height(),
        logoData.bridgeLogo.scale,
        logoData.bridgeLogo.offset
      )
      const source = renderer.ck.LTRBRect(0, 0, image.width(), image.height())
      const destination = renderer.ck.LTRBRect(
        destinationRect.x,
        destinationRect.y,
        destinationRect.x + destinationRect.width,
        destinationRect.y + destinationRect.height
      )
      renderer.fillPaint.setShader(null)
      renderer.fillPaint.setBlendMode(renderer.ck.BlendMode.SrcOver)
      renderer.fillPaint.setAlphaf(1)
      canvas.drawImageRectOptions(
        image,
        source,
        destination,
        renderer.ck.FilterMode.Linear,
        renderer.ck.MipmapMode.None,
        renderer.fillPaint
      )
      return true
    }

    const data = readQRCodeData(node)
    if (!data) return false

    const matrix = createQRCodeMatrix(data)
    if (!matrix) return true

    const moduleColor =
      node.fills.find((fill) => fill.visible && fill.type === 'SOLID')?.color ?? {
        r: 0.05,
        g: 0.05,
        b: 0.05,
        a: 1
      }
    const size = Math.min(node.width, node.height)
    const left = (node.width - size) / 2
    const top = (node.height - size) / 2
    const cell = size / matrix.size

    renderer.fillPaint.setShader(null)
    renderer.fillPaint.setBlendMode(renderer.ck.BlendMode.SrcOver)
    renderer.fillPaint.setAlphaf(1)
    renderer.fillPaint.setColor(renderer.ck.Color4f(1, 1, 1, 1))
    canvas.drawRect(renderer.ck.LTRBRect(0, 0, node.width, node.height), renderer.fillPaint)

    renderer.fillPaint.setColor(
      renderer.ck.Color4f(moduleColor.r, moduleColor.g, moduleColor.b, moduleColor.a)
    )
    const radius = Math.max(0, Math.min(data.cornerRadius, cell / 2))
    for (let row = 0; row < matrix.size; row += 1) {
      for (let col = 0; col < matrix.size; col += 1) {
        if (!isQRCodeDark(matrix, row, col)) continue
        const x = left + col * cell
        const y = top + row * cell
        const rect = renderer.ck.LTRBRect(x, y, x + cell, y + cell)
        if (radius > 0) canvas.drawRRect(renderer.ck.RRectXY(rect, radius, radius), renderer.fillPaint)
        else canvas.drawRect(rect, renderer.fillPaint)
      }
    }

    if (node.strokes.some((stroke) => stroke.visible)) {
      renderer.drawNodeStroke(canvas, node, renderer.ck.LTRBRect(0, 0, node.width, node.height), false)
    }
    return true
  })

  globalScope[GAOTUYA_RENDERER_UNREGISTER_KEY] = () => {
    unregister()
    clearBridgeLogoImageCache()
    globalScope[GAOTUYA_RENDERER_UNREGISTER_KEY] = undefined
  }
  ;(import.meta as ViteHotImportMeta).hot?.dispose(() => {
    globalScope[GAOTUYA_RENDERER_UNREGISTER_KEY]?.()
  })
}

export interface LogoRenderRect {
  x: number
  y: number
  width: number
  height: number
}

export function resolveBridgeLogoDestination(
  mainVisibleRect: LogoRenderRect,
  bridgeImageWidth: number,
  bridgeImageHeight: number,
  bridgeScale: number,
  bridgeOffset: number
): LogoRenderRect {
  const mainHeight = Math.max(1, mainVisibleRect.height)
  const imageRatio = Math.max(1, bridgeImageWidth) / Math.max(1, bridgeImageHeight)
  const height = Math.max(1, mainHeight * bridgeScale)
  const width = Math.max(1, height * imageRatio)
  const gap = Math.max(MIN_BRIDGE_LOGO_GAP, bridgeOffset)
  return {
    x: mainVisibleRect.x + mainVisibleRect.width + gap,
    y: mainVisibleRect.y + (mainHeight - height) / 2,
    width,
    height
  }
}

function resolveMainLogoRect(
  renderer: SkiaRenderer,
  graph: SceneGraph,
  node: SceneNode,
  logoData: NonNullable<ReturnType<typeof readLogoData>>
) {
  const padding = Math.max(0, logoData.safePadding)
  const fallback = {
    x: padding,
    y: padding,
    width: Math.max(1, node.width - padding * 2),
    height: Math.max(1, node.height - padding * 2)
  }
  const fill = node.fills.find((item) => item.visible && item.type === 'IMAGE' && item.imageHash)
  if (fill?.type !== 'IMAGE' || !fill.imageHash) return fallback
  const source = renderer.imageCache.get(fill.imageHash)
  const bytes = source ? null : graph.images.get(fill.imageHash)
  const image = source ?? (bytes ? renderer.ck.MakeImageFromEncoded(bytes) : null)
  if (!image) return fallback
  const imageWidth = image.width()
  const imageHeight = image.height()
  if (!source) image.delete()
  if (imageWidth <= 0 || imageHeight <= 0) return fallback
  if ((fill.imageScaleMode ?? 'FILL') === 'FILL') return fallback

  const scale = Math.min(fallback.width / imageWidth, fallback.height / imageHeight)
  const imageDisplayWidth = Math.max(1, imageWidth * scale)
  const imageDisplayHeight = Math.max(1, imageHeight * scale)
  const align = logoData.align
  let x = fallback.x + (fallback.width - imageDisplayWidth) / 2
  if (align === 'left') x = fallback.x
  else if (align === 'right') x = fallback.x + fallback.width - imageDisplayWidth
  const y = fallback.y + (fallback.height - imageDisplayHeight) / 2
  const alpha = logoData.asset?.alphaBounds
  if (alpha && logoData.asset?.width && logoData.asset.height) {
    const scaleX = imageDisplayWidth / logoData.asset.width
    const scaleY = imageDisplayHeight / logoData.asset.height
    return {
      x: x + alpha.x * scaleX,
      y: y + alpha.y * scaleY,
      width: Math.max(1, alpha.width * scaleX),
      height: Math.max(1, alpha.height * scaleY)
    }
  }
  return {
    x,
    y,
    width: imageDisplayWidth,
    height: imageDisplayHeight
  }
}

function getBridgeLogoImage(renderer: SkiaRenderer, dataUrl: string): CKImage | null {
  let rendererImageCache = bridgeLogoImageCache.get(renderer.ck)
  if (!rendererImageCache) {
    rendererImageCache = new Map()
    bridgeLogoImageCache.set(renderer.ck, rendererImageCache)
    bridgeLogoImageCacheValues.add(rendererImageCache)
  }
  if (rendererImageCache.has(dataUrl)) return rendererImageCache.get(dataUrl) as CKImage | null
  const bytes = dataUrlToBytes(dataUrl)
  const image = bytes ? renderer.ck.MakeImageFromEncoded(bytes) : null
  rendererImageCache.set(dataUrl, image)
  return image
}

function clearBridgeLogoImageCache() {
  for (const rendererImageCache of bridgeLogoImageCacheValues) {
    for (const image of rendererImageCache.values()) image?.delete()
    rendererImageCache.clear()
  }
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Failed to load bridge logo image'))
    image.src = src
  })
}

function dataUrlToBytes(dataUrl: string): Uint8Array | null {
  const [, rawBase64] = dataUrl.split(',', 2)
  if (!rawBase64 || typeof atob !== 'function') return null
  try {
    const binary = atob(rawBase64)
    const bytes = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index)
    }
    return bytes
  } catch {
    return null
  }
}
