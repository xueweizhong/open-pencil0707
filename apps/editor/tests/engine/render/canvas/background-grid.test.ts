import { describe, expect, mock, test } from 'bun:test'

import { createBackgroundGrid } from '#core/canvas/background-grid'
import { render } from '#core/canvas/renderer/pipeline'
import type { SkiaRenderer } from '#core/canvas/renderer'

describe('background grid', () => {
  test('is hidden until one world pixel has enough screen spacing', () => {
    expect(
      createBackgroundGrid({
        panX: 0,
        panY: 0,
        zoom: 5,
        viewportWidth: 100,
        viewportHeight: 100
      })
    ).toBeNull()
  })

  test('draws fixed 1px screen lines aligned to world coordinates', () => {
    const grid = createBackgroundGrid({
      panX: 3,
      panY: 4,
      zoom: 8,
      viewportWidth: 40,
      viewportHeight: 40
    })

    expect(grid?.lineWidth).toBe(1)
    expect(grid?.vertical.map((line) => line.position)).toContain(3)
    expect(grid?.horizontal.map((line) => line.position)).toContain(4)
  })

  test('marks every tenth world pixel as a major line', () => {
    const grid = createBackgroundGrid({
      panX: 0,
      panY: 0,
      zoom: 10,
      viewportWidth: 120,
      viewportHeight: 120
    })

    expect(grid?.vertical.find((line) => line.position === 100)?.major).toBe(true)
    expect(grid?.vertical.find((line) => line.position === 90)?.major).toBe(false)
  })

  test('renders in screen space after scene content transforms are restored', () => {
    const operations: Array<{ op: string; args: number[]; depth: number }> = []
    let depth = 0
    const canvas = {
      clear: mock(),
      save: mock(() => {
        depth += 1
        operations.push({ op: 'save', args: [], depth })
      }),
      restore: mock(() => {
        operations.push({ op: 'restore', args: [], depth })
        depth -= 1
      }),
      scale: mock((x: number, y: number) => {
        operations.push({ op: 'scale', args: [x, y], depth })
      }),
      translate: mock((x: number, y: number) => {
        operations.push({ op: 'translate', args: [x, y], depth })
      }),
      drawRect: mock(() => {
        operations.push({ op: 'drawRect', args: [], depth })
      })
    }
    const renderer = {
      ck: {
        Color4f: mock((r: number, g: number, b: number, a: number) => [r, g, b, a]),
        LTRBRect: mock((left: number, top: number, right: number, bottom: number) => [
          left,
          top,
          right,
          bottom
        ])
      },
      surface: {
        getCanvas: mock(() => canvas),
        flush: mock()
      },
      profiler: {
        beginFrame: mock(),
        endFrame: mock(),
        beginPhase: mock(),
        endPhase: mock(),
        setScenePictureDrawTime: mock(),
        setScenePictureRecordTime: mock(),
        setFlushTime: mock(),
        setNodeCounts: mock(),
        setScenePictureMode: mock(),
        drawHUD: mock()
      },
      auxFill: {
        setAntiAlias: mock(),
        setColor: mock()
      },
      panX: 0,
      panY: 0,
      zoom: 10.88,
      dpr: 1,
      viewportWidth: 120,
      viewportHeight: 80,
      showRulers: false,
      pageColor: { r: 1, g: 1, b: 1 },
      rulerTheme: null,
      pageId: 'page',
      worldViewport: { x: 0, y: 0, w: 0, h: 0 },
      scenePicture: null,
      scenePictureVersion: -1,
      scenePicturePositionPreviewVersion: -1,
      scenePicturePageId: null,
      sceneBacking: null,
      sceneBackingBuild: null,
      sceneBackingPreviewUntil: 0,
      sceneBackingNeedsCrispRender: false,
      sceneBackingAverageRecordMs: 40,
      sceneBackingAverageViewportIntervalMs: 80,
      sceneBackingLastViewportEventAt: 0,
      lastSceneViewport: null,
      _nodeCount: 0,
      _culledCount: 0,
      labelCache: {
        update: mock()
      },
      drawSectionTitles: mock(),
      drawComponentLabels: mock(),
      drawFrameLabels: mock(),
      drawHoverHighlight: mock(),
      drawEnteredContainer: mock(),
      drawSelection: mock(),
      drawFlashes: mock(),
      drawSnapGuides: mock(),
      drawSmartSpacingOverlay: mock(),
      drawMarquee: mock(),
      drawLayoutInsertIndicator: mock(),
      drawAutoLayoutHover: mock(),
      drawNodeEditOverlay: mock(),
      drawPenOverlay: mock(),
      drawRemoteCursors: mock(),
      drawRulers: mock(),
      renderNode: mock()
    } as unknown as SkiaRenderer
    const graph = {
      rootId: 'root',
      positionPreviewVersion: 0,
      clearAbsPosCache: mock(),
      getNode: mock((id: string) =>
        id === 'page'
          ? {
              id,
              type: 'CANVAS',
              childIds: [],
              source: { fig: { rawNodeFields: { guides: [] } } }
            }
          : null
      )
    }

    render(renderer, graph as never, new Set(), { editingTextId: 'new-text' }, 1)

    const firstGridDrawIndex = operations.findIndex((operation) => operation.op === 'drawRect')
    expect(firstGridDrawIndex).toBeGreaterThan(-1)
    const currentSaveIndex = operations
      .slice(0, firstGridDrawIndex)
      .findLastIndex((operation) => operation.op === 'save')
    expect(currentSaveIndex).toBeGreaterThan(-1)
    expect(operations.slice(currentSaveIndex, firstGridDrawIndex)).not.toContainEqual({
      op: 'scale',
      args: [10.88, 10.88],
      depth: 1
    })
  })
})
