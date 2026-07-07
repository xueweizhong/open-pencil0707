import { describe, expect, test } from 'bun:test'

import { defaultQRCodeData } from '@/app/gaotuya-tools/metadata'
import { createQRCodeMatrix, isQRCodeDark } from '@/app/gaotuya-tools/qrcode-matrix'

describe('gaotuya QR code matrix', () => {
  test('creates a stable matrix for a semantic QR node', () => {
    const data = defaultQRCodeData()
    const first = createQRCodeMatrix(data)
    const second = createQRCodeMatrix(data)

    expect(first).not.toBeNull()
    expect(first).toBe(second)
    expect(first?.size).toBeGreaterThan(0)
    expect(first?.modules.some(Boolean)).toBe(true)
  })

  test('does not generate an empty QR value', () => {
    expect(createQRCodeMatrix({ ...defaultQRCodeData(), value: '   ' })).toBeNull()
  })

  test('reads out-of-bounds modules as light', () => {
    const matrix = createQRCodeMatrix(defaultQRCodeData())
    if (!matrix) throw new Error('Expected QR matrix')
    expect(isQRCodeDark(matrix, -1, 0)).toBe(false)
    expect(isQRCodeDark(matrix, 0, matrix.size)).toBe(false)
  })
})
