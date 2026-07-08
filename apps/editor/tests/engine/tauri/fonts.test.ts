import { afterEach, describe, expect, test, vi } from 'bun:test'

import { fontManager } from '@open-pencil/core/text'

import { clearTauriMocks, mockTauriIPC } from '#tests/helpers/tauri/mocks'

class MockFontFace {
  family: string

  constructor(family: string) {
    this.family = family
  }

  async load() {
    return this
  }
}

function installFontFaceMocks() {
  const addedFaces: MockFontFace[] = []
  Object.assign(globalThis, {
    FontFace: MockFontFace,
    document: {
      fonts: {
        add(face: MockFontFace) {
          addedFaces.push(face)
        }
      }
    }
  })
  return addedFaces
}

afterEach(async () => {
  const { refreshFontLibrary } = await import('@/app/editor/fonts')
  refreshFontLibrary()
  await clearTauriMocks()
  vi.restoreAllMocks()
  Reflect.deleteProperty(globalThis, 'document')
  Reflect.deleteProperty(globalThis, 'FontFace')
})

describe('Tauri font helpers', () => {
  test('lists system font families through mocked Tauri IPC', async () => {
    let calls = 0
    await mockTauriIPC((cmd) => {
      expect(cmd).toBe('list_system_fonts')
      calls += 1
      return [{ family: 'PingFang SC', styles: ['Regular', 'Bold'] }]
    })

    const { listFamilies, listFonts } = await import('@/app/editor/fonts')

    await expect(listFamilies()).resolves.toContainEqual({ family: 'PingFang SC', source: 'local' })
    await expect(listFonts()).resolves.toEqual([
      { family: 'PingFang SC', styles: ['Regular', 'Bold'] }
    ])
    expect(calls).toBe(1)
  })

  test('preloads desktop font families and reuses the cached family list', async () => {
    let calls = 0
    await mockTauriIPC((cmd) => {
      expect(cmd).toBe('list_system_fonts')
      calls += 1
      return [{ family: `Cached Family ${calls}`, styles: ['Regular'] }]
    })

    const { listFamilies, preloadFonts, refreshFontLibrary } = await import('@/app/editor/fonts')

    await preloadFonts()
    expect(calls).toBe(1)
    await expect(listFamilies()).resolves.toEqual([
      { family: 'Cached Family 1', source: 'local' }
    ])
    await expect(listFamilies()).resolves.toEqual([
      { family: 'Cached Family 1', source: 'local' }
    ])
    expect(calls).toBe(1)

    refreshFontLibrary()
    await expect(listFamilies()).resolves.toEqual([
      { family: 'Cached Family 2', source: 'local' }
    ])
    expect(calls).toBe(2)
  })

  test('loads system font bytes and registers the face', async () => {
    const addedFaces = installFontFaceMocks()
    await mockTauriIPC((cmd, args) => {
      expect(cmd).toBe('load_system_font')
      expect(args).toEqual({ family: 'PingFang SC', style: 'Bold Italic' })
      return [1, 2, 3, 4]
    })

    const { loadFont } = await import('@/app/editor/fonts')
    const buffer = await loadFont('PingFang SC', 'Bold Italic')

    expect([...new Uint8Array(buffer ?? new ArrayBuffer(0))]).toEqual([1, 2, 3, 4])
    expect(fontManager.isLoaded('PingFang SC', 'Bold Italic')).toBe(true)
    expect(addedFaces.map((face) => face.family)).toEqual(['PingFang SC'])
  })

  test('coalesces concurrent system font loads for the same style', async () => {
    const addedFaces = installFontFaceMocks()
    let calls = 0
    await mockTauriIPC((cmd, args) => {
      expect(cmd).toBe('load_system_font')
      expect(args).toEqual({ family: 'Concurrent Family', style: 'Regular' })
      calls += 1
      return [5, 6, 7, 8]
    })

    const { loadFont } = await import('@/app/editor/fonts')
    const [first, second] = await Promise.all([
      loadFont('Concurrent Family', 'Regular'),
      loadFont('Concurrent Family', 'Regular')
    ])

    expect(first).toBe(second)
    expect(calls).toBe(1)
    expect(addedFaces.map((face) => face.family)).toEqual(['Concurrent Family'])
  })

  test('reports missing desktop fonts instead of falling back to remote loading', async () => {
    await mockTauriIPC((cmd) => {
      expect(cmd).toBe('load_system_font')
      throw new Error('missing system font')
    })
    const loadFontSpy = vi.spyOn(fontManager, 'loadFont')

    const { loadFont } = await import('@/app/editor/fonts')

    await expect(loadFont('Missing Family', 'Regular')).resolves.toBeNull()
    expect(loadFontSpy).not.toHaveBeenCalled()
  })
})
