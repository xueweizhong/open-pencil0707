import { requestDesktopHost } from '@/app/desktop-host/bridge'

import type { Rect } from '@open-pencil/scene-graph/primitives'

export interface LocalLogoAsset {
  relativePath: string
  displayName: string
  size?: number
  updatedAt?: string
  hash?: string
}

export async function listLocalLogoAssets(): Promise<LocalLogoAsset[]> {
  return requestDesktopHost<LocalLogoAsset[]>('listLocalLogoAssets')
}

export async function readLocalLogoAsset(relativePath: string): Promise<ArrayBuffer> {
  return requestDesktopHost<ArrayBuffer>('readLocalLogoAsset', { relativePath })
}

export function logoMimeTypeFromPath(path: string): string | undefined {
  const lower = path.toLowerCase()
  if (lower.endsWith('.svg')) return 'image/svg+xml'
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
  if (lower.endsWith('.webp')) return 'image/webp'
  return undefined
}

export async function readLogoImageMetrics(
  bytes: Uint8Array,
  mimeType?: string
): Promise<{ width: number; height: number; alphaBounds?: Rect } | undefined> {
  if (typeof Image === 'undefined' || typeof document === 'undefined' || typeof URL === 'undefined') {
    return undefined
  }
  const blobBytes = new Uint8Array(bytes)
  const blob = new Blob([blobBytes.buffer], {
    type: mimeType || 'application/octet-stream'
  })
  const url = URL.createObjectURL(blob)
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error('无法读取 Logo 图片尺寸。'))
      img.src = url
    })
    const width = image.naturalWidth || image.width
    const height = image.naturalHeight || image.height
    if (width <= 0 || height <= 0) return undefined
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) return { width, height }
    context.clearRect(0, 0, width, height)
    context.drawImage(image, 0, 0, width, height)
    const pixels = context.getImageData(0, 0, width, height).data
    let minX = width
    let minY = height
    let maxX = -1
    let maxY = -1
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (pixels[(y * width + x) * 4 + 3] === 0) continue
        minX = Math.min(minX, x)
        minY = Math.min(minY, y)
        maxX = Math.max(maxX, x)
        maxY = Math.max(maxY, y)
      }
    }
    return {
      width,
      height,
      alphaBounds:
        maxX >= minX && maxY >= minY
          ? { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 }
          : undefined
    }
  } catch {
    return undefined
  } finally {
    URL.revokeObjectURL(url)
  }
}
