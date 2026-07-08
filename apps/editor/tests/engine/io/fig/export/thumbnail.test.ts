import { beforeAll, describe, expect, test } from 'bun:test'

import { unzipSync } from 'fflate'

import { SceneGraph, SkiaRenderer } from '@open-pencil/core'
import { exportFigFile } from '@open-pencil/core/io/formats/fig'

import { expectDefined } from '#tests/helpers/assert'

let ck: Awaited<ReturnType<typeof initTestCanvasKit>>

beforeAll(async () => {
  ck = await initTestCanvasKit()
})

describe('fig export thumbnails', () => {
  test('writes a meaningful default thumbnail for an empty design', async () => {
    const graph = new SceneGraph()
    const figData = await exportFigFile(graph)
    const thumbnail = expectDefined(unzipSync(figData)['thumbnail.png'], 'thumbnail.png')

    expect(pngDimensions(thumbnail)).toEqual({ width: 400, height: 225 })
  })

  test('writes a meaningful thumbnail when renderer is available', async () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    graph.createNode('RECTANGLE', page.id, {
      x: 12,
      y: 16,
      width: 140,
      height: 80,
      fills: [
        {
          type: 'SOLID',
          color: { r: 0.2, g: 0.4, b: 0.9, a: 1 },
          opacity: 1,
          visible: true
        }
      ]
    })

    const surface = expectDefined(ck.MakeSurface(1, 1), 'surface')
    const renderer = new SkiaRenderer(ck, surface)

    try {
      const figData = await exportFigFile(graph, ck, renderer, page.id)
      const thumbnail = expectDefined(unzipSync(figData)['thumbnail.png'], 'thumbnail.png')

      expect(pngDimensions(thumbnail)).toEqual({ width: 400, height: 225 })
    } finally {
      surface.delete()
    }
  })
})

function pngDimensions(bytes: Uint8Array) {
  return {
    width: readBigEndianUint32(bytes, 16),
    height: readBigEndianUint32(bytes, 20)
  }
}

function readBigEndianUint32(bytes: Uint8Array, offset: number) {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  )
}

async function initTestCanvasKit() {
  const CanvasKitInit = (await import('canvaskit-wasm/full')).default
  const ckPath = import.meta.resolve('canvaskit-wasm/full')
  const binDir = decodeURIComponent(new URL('.', ckPath).pathname)
  return CanvasKitInit({ locateFile: (file: string) => binDir + file })
}
