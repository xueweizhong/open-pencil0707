import { describe, expect, test } from 'bun:test'

import { createBlankDesignFileAtPath } from '@/app/shell/menu/files'

describe('workbench blank design file creation', () => {
  test('saves the active document as a real fig file at the requested path', async () => {
    const calls: string[] = []
    const store = {
      setPlannedFilePath(path: string) {
        calls.push(`path:${path}`)
      },
      async saveFigFile() {
        calls.push('save')
      },
      startWatchingCurrentFile() {
        calls.push('watch')
      }
    }

    await createBlankDesignFileAtPath(store, '/Users/me/设计模板/未命名设计.fig')

    expect(calls).toEqual([
      'path:/Users/me/设计模板/未命名设计.fig',
      'save',
      'watch'
    ])
  })
})
