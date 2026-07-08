import { DEFAULT_FONT_FAMILY } from '@open-pencil/core/constants'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'

const LEGACY_DEFAULT_FONT_FAMILIES = new Set(['Inter'])

function clearDerivedTextCache(node: SceneNode): void {
  node.textPicture = null
  node.figmaDerivedTextGlyphs = null
  node.figmaDerivedLayout = null
  delete node.source.fig.rawNodeFields.derivedTextData
}

export function migrateLegacyDefaultFonts(graph: SceneGraph): boolean {
  let changed = false
  for (const [, node] of graph.nodes) {
    if (node.type !== 'TEXT') continue
    if (LEGACY_DEFAULT_FONT_FAMILIES.has(node.fontFamily)) {
      node.fontFamily = DEFAULT_FONT_FAMILY
      clearDerivedTextCache(node)
      changed = true
    }
    for (const run of node.styleRuns) {
      if (!run.style.fontFamily || !LEGACY_DEFAULT_FONT_FAMILIES.has(run.style.fontFamily)) {
        continue
      }
      run.style.fontFamily = DEFAULT_FONT_FAMILY
      clearDerivedTextCache(node)
      changed = true
    }
  }
  return changed
}
