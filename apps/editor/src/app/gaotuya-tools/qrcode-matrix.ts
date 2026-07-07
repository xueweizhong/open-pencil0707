import QRCode from 'qrcode'

import type { GaotuyaQRCodeNodeData } from './metadata'

export interface QRCodeMatrix {
  size: number
  modules: boolean[]
}

const cache = new Map<string, QRCodeMatrix>()

export function createQRCodeMatrix(data: GaotuyaQRCodeNodeData): QRCodeMatrix | null {
  const value = data.value.trim()
  if (!value) return null
  const key = `${data.errorCorrectionLevel}:${value}`
  const cached = cache.get(key)
  if (cached) return cached

  const qr = QRCode.create(value, { errorCorrectionLevel: data.errorCorrectionLevel })
  const size = qr.modules.size
  const modules: boolean[] = []
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      modules.push(qr.modules.get(row, col) !== 0)
    }
  }
  const matrix = { size, modules }
  cache.set(key, matrix)
  return matrix
}

export function isQRCodeDark(matrix: QRCodeMatrix, row: number, col: number): boolean {
  if (row < 0 || col < 0 || row >= matrix.size || col >= matrix.size) return false
  return matrix.modules[row * matrix.size + col] ?? false
}
