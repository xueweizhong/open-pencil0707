import { copyFile, mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import { build } from 'esbuild'

const editorRoot = process.cwd()
const repoRoot = resolve(editorRoot, '..', '..')
const sourceDir = join(editorRoot, 'plugins', 'smart-replacement')
const outputDir = join(repoRoot, 'data', '插件', 'smart-replacement')
const distDir = join(outputDir, 'dist')
const assetsDir = join(distDir, 'assets')

await mkdir(assetsDir, { recursive: true })

await build({
  entryPoints: [join(sourceDir, 'src', 'main.ts')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  outfile: join(assetsDir, 'index.js'),
  sourcemap: false,
  minify: false,
  logLevel: 'silent'
})

await Promise.all([
  copyFile(join(sourceDir, 'plugin.json'), join(outputDir, 'plugin.json')),
  copyFile(join(sourceDir, 'src', 'index.html'), join(distDir, 'index.html')),
  copyFile(join(sourceDir, 'src', 'styles.css'), join(assetsDir, 'styles.css'))
])

console.log(`智能替换插件已构建：${outputDir}`)
