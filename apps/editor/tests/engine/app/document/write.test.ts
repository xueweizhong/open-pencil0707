import { describe, expect, test } from 'bun:test'

import { createDocumentWriter, selectDocumentWriteTarget } from '@/app/document/io/write'

function createWriter() {
  const writes: Uint8Array[] = []
  const writer = createDocumentWriter({
    state: { sceneVersion: 7 },
    getFilePath: () => null,
    getFileHandle: () =>
      ({
        async createWritable() {
          return {
            async write(data: Uint8Array) {
              writes.push(data)
            },
            async close() {}
          }
        }
      }) as FileSystemFileHandle,
    setSavedVersion() {},
    setLastWriteTime() {}
  })
  return { writer, writes }
}

describe('createDocumentWriter', () => {
  test('refuses to write non-binary fig export results', async () => {
    const { writer, writes } = createWriter()

    await expect(writer(Promise.resolve(new Uint8Array()) as unknown as Uint8Array)).rejects.toThrow(
      '导出结果不是二进制数据'
    )
    expect(writes).toHaveLength(0)
  })

  test('refuses to write bytes that are not a fig zip container', async () => {
    const { writer, writes } = createWriter()

    await expect(writer(new TextEncoder().encode('[object Promise]'))).rejects.toThrow(
      '导出结果不是有效 .fig 数据'
    )
    expect(writes).toHaveLength(0)
  })

  test('writes fig zip bytes', async () => {
    const { writer, writes } = createWriter()
    const bytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04])

    await writer(bytes)

    expect(writes).toEqual([bytes])
  })

  test('uses desktop host bridge before Tauri fs for embedded editor file paths', () => {
    expect(
      selectDocumentWriteTarget({
        hasFilePath: true,
        hasFileHandle: false,
        hasDesktopHostBridge: true,
        isTauri: true
      })
    ).toBe('desktop-host')
  })
})
