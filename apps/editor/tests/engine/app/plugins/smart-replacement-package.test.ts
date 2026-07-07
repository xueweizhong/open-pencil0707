import { describe, expect, test } from 'bun:test'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

const pluginRoot = join(process.cwd(), 'plugins', 'smart-replacement')

describe('smart replacement plugin package source', () => {
  test('has a valid local plugin manifest shape', async () => {
    const manifest = JSON.parse(await readFile(join(pluginRoot, 'plugin.json'), 'utf8')) as {
      id?: string
      entry?: { main?: string }
      capabilities?: string[]
    }

    expect(manifest.id).toBe('smart-replacement')
    expect(manifest.entry?.main).toBe('dist/index.html')
    expect(manifest.capabilities).toContain('document.replacementFields')
    expect(manifest.capabilities).toContain('document.write')
  })

  test('does not import host app modules from plugin source', async () => {
    const source = await readFile(join(pluginRoot, 'src', 'main.ts'), 'utf8')

    expect(source).not.toContain('@/app/')
    expect(source).not.toContain('@open-pencil/')
    expect(source).toContain('window.opener.postMessage')
    expect(source).toContain('gtw-plugin-native-request')
    expect(source).toContain('gtw-plugin-native-response')
  })

  test('build output contains plugin entry assets after build script runs', async () => {
    const outputRoot = join(process.cwd(), '..', '..', 'data', '插件', 'smart-replacement')

    await expect(readFile(join(outputRoot, 'plugin.json'), 'utf8')).resolves.toContain('smart-replacement')
    await expect(readFile(join(outputRoot, 'dist', 'index.html'), 'utf8')).resolves.toContain('assets/index.js')
    await expect(readFile(join(outputRoot, 'dist', 'assets', 'index.js'), 'utf8')).resolves.toContain('gaotuya.plugin.request')
  })
})
