import { describe, expect, test } from 'bun:test'

import type { Fill, SceneNode } from '@open-pencil/scene-graph'

import { makeImageFillLocalMatrix } from '#core/canvas/fills'
import type { SkiaRenderer } from '#core/canvas/renderer'

type Matrix = [number, number, number, number, number, number, number, number, number]

function multiplyMatrices(a: Matrix, b: Matrix): Matrix {
  return [
    a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
    a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
    a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
    a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
    a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
    a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
    a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
    a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
    a[6] * b[2] + a[7] * b[5] + a[8] * b[8]
  ]
}

function createRenderer() {
  return {
    ck: {
      Matrix: {
        scaled(x: number, y: number): Matrix {
          return [x, 0, 0, 0, y, 0, 0, 0, 1]
        },
        translated(x: number, y: number): Matrix {
          return [1, 0, x, 0, 1, y, 0, 0, 1]
        },
        multiply(...matrices: Matrix[]): Matrix {
          return matrices.reduce((acc, matrix) => multiplyMatrices(acc, matrix))
        },
        identity(): Matrix {
          return [1, 0, 0, 0, 1, 0, 0, 0, 1]
        },
        invert(matrix: Matrix): Matrix {
          return matrix
        }
      }
    }
  } as SkiaRenderer
}

function node(width: number, height: number): SceneNode {
  return { width, height } as SceneNode
}

function fitFill(overrides: Partial<Fill> = {}): Fill {
  return {
    type: 'IMAGE',
    visible: true,
    opacity: 1,
    imageHash: 'hash',
    imageScaleMode: 'FIT',
    ...overrides
  }
}

describe('image fill FIT matrix', () => {
  test('keeps a wide image proportional inside a square node', () => {
    const matrix = makeImageFillLocalMatrix(createRenderer(), fitFill(), node(200, 200), 100, 50)

    expect(matrix[0]).toBeCloseTo(2)
    expect(matrix[4]).toBeCloseTo(2)
    expect(matrix[5]).toBeCloseTo(50)
  })

  test('keeps a tall image proportional inside a square node', () => {
    const matrix = makeImageFillLocalMatrix(createRenderer(), fitFill(), node(200, 200), 50, 100)

    expect(matrix[0]).toBeCloseTo(2)
    expect(matrix[4]).toBeCloseTo(2)
    expect(matrix[2]).toBeCloseTo(50)
  })

  test('honors FIT horizontal alignment without changing aspect ratio', () => {
    const start = makeImageFillLocalMatrix(
      createRenderer(),
      fitFill({ horizontalAlignment: 'START' }),
      node(200, 100),
      100,
      100
    )
    const end = makeImageFillLocalMatrix(
      createRenderer(),
      fitFill({ horizontalAlignment: 'END' }),
      node(200, 100),
      100,
      100
    )

    expect(start[0]).toBeCloseTo(1)
    expect(start[4]).toBeCloseTo(1)
    expect(start[2]).toBeCloseTo(0)
    expect(end[0]).toBeCloseTo(1)
    expect(end[4]).toBeCloseTo(1)
    expect(end[2]).toBeCloseTo(100)
  })
})
