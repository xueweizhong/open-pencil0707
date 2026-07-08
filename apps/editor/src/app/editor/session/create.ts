import { shallowReactive } from 'vue'

import { createEditor } from '@open-pencil/core/editor'
import { BUILTIN_IO_FORMATS, IORegistry } from '@open-pencil/core/io'
import { SceneGraph } from '@open-pencil/scene-graph'

import { migrateLegacyDefaultFonts } from '@/app/document/io/font-migration'
import {
  getActiveEditorStore,
  setActiveEditorStore,
  useEditorStore
} from '@/app/editor/active-store'
import { loadFont } from '@/app/editor/fonts'
import {
  createEditorComputedRefs,
  createEditorStoreModules,
  defineEditorStoreAccessors
} from '@/app/editor/session/modules'
import { createInitialAppEditorState, type AppEditorState } from '@/app/editor/session/types'
import { installGaotuyaLogoAutoMatching } from '@/app/gaotuya-tools/logo-auto-match'
import { registerGaotuyaTools } from '@/app/gaotuya-tools/register'
import {
  installHostAppContextListener,
  syncHostEditorPreferencesToStore
} from '@/app/shell/host-profile'

export { EDITOR_TOOLS as TOOLS, TOOL_SHORTCUTS } from '@open-pencil/core/editor'
export type { BuiltinTool, EditorToolDef as ToolDef, Tool } from '@open-pencil/core/editor'

export function createEditorStore(initialGraph?: SceneGraph) {
  const graph = initialGraph ?? new SceneGraph()
  migrateLegacyDefaultFonts(graph)

  const state = shallowReactive<AppEditorState>(createInitialAppEditorState(graph.getPages()[0].id))

  const viewportSize = { width: 0, height: 0 }
  const editor = createEditor({
    graph,
    state,
    loadFont,
    skipInitialGraphSetup: !!initialGraph,
    getViewportSize: () =>
      viewportSize.width > 0 && viewportSize.height > 0
        ? viewportSize
        : { width: window.innerWidth, height: window.innerHeight }
  })
  registerGaotuyaTools(editor)
  installHostAppContextListener()
  const io = new IORegistry(BUILTIN_IO_FORMATS)

  if (initialGraph) {
    editor.subscribeToGraph()
  }

  const { selectedNodes, selectedNode, layerTree } = createEditorComputedRefs(editor, state)

  const modules = createEditorStoreModules(editor, graph, state, io, viewportSize)

  // ─── Public API ───────────────────────────────────────────────
  // Spread all core Editor methods, then override getters and add app-specific.

  const store = {
    ...editor,
    replaceGraph(newGraph: SceneGraph) {
      migrateLegacyDefaultFonts(newGraph)
      editor.replaceGraph(newGraph)
    },
    state,
    selectedNodes,
    selectedNode,
    layerTree,

    // App-specific overrides and additions
    ...modules
  }

  defineEditorStoreAccessors(store, editor)
  syncHostEditorPreferencesToStore(store)
  installGaotuyaLogoAutoMatching(store)

  return store
}

export type EditorStore = ReturnType<typeof createEditorStore>

export { getActiveEditorStore, setActiveEditorStore, useEditorStore }
