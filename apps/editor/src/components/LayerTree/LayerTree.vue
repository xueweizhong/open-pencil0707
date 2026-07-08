<script setup lang="ts">
import { useAttrs, ref } from 'vue'
import {
  TreeItem,
  TreeVirtualizer,
  ContextMenuRoot,
  ContextMenuTrigger,
  ContextMenuPortal
} from 'reka-ui'

import { LayerTreeRoot, LayerTreeItem, useInlineRename } from '@open-pencil/vue'
import type { LayerDragInstruction, LayerNode } from '@open-pencil/vue'
import { useEditorStore } from '@/app/editor/active-store'
import CanvasMenu from '../canvas/CanvasMenu.vue'
import LayerTreeNodeRow from './LayerTreeNodeRow.vue'
import LayerTreeRenameRow from './LayerTreeRenameRow.vue'

interface LayerTreeRootActions {
  select: (id: string, additive: boolean) => void
  toggleExpand: (id: string) => void
}

interface LayerTreeSlotScope {
  actions: LayerTreeRootActions
  draggingId: string | null
  instruction: LayerDragInstruction | null
  instructionTargetId: string | null
}

defineOptions({ inheritAttrs: false })

const INDENT = 16
const attrs = useAttrs()
const store = useEditorStore()
const scrollEl = ref<HTMLElement | null>(null)
const rename = useInlineRename((id, name) => store.renameNode(id, name))
const renameControls = {
  commit: rename.commit,
  onKeydown: rename.onKeydown,
  focusInput: rename.focusInput
}

function onLayerRightClick(e: MouseEvent) {
  const row = (e.target as HTMLElement).closest<HTMLElement>('[data-node-id]')
  if (!row?.dataset.nodeId) return
  if (!store.state.selectedIds.has(row.dataset.nodeId)) store.select([row.dataset.nodeId])
}

function isAdditiveSelect(e: CustomEvent): boolean {
  const mouseEvent = e.detail?.originalEvent as MouseEvent | undefined
  return !!(mouseEvent?.shiftKey || mouseEvent?.metaKey || mouseEvent?.ctrlKey)
}

function onTreeSelect(e: CustomEvent, id: string, select: (id: string, additive: boolean) => void) {
  e.preventDefault()
  select(id, isAdditiveSelect(e))
}

function isLayerNode(value: unknown): value is LayerNode {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    'name' in value &&
    'type' in value &&
    'layoutMode' in value &&
    'visible' in value &&
    'locked' in value &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.type === 'string' &&
    typeof value.layoutMode === 'string' &&
    typeof value.visible === 'boolean' &&
    typeof value.locked === 'boolean'
  )
}

function toLayerNode(value: unknown): LayerNode {
  if (isLayerNode(value)) return value
  throw new Error('[open-pencil] Invalid layer tree item')
}

function layerTextContent(value: unknown): string {
  return toLayerNode(value).name
}

function chrome(scope: Omit<LayerTreeSlotScope, 'actions'>) {
  return {
    draggingId: scope.draggingId,
    instruction: scope.instruction,
    instructionTargetId: scope.instructionTargetId,
    indent: INDENT
  }
}

function reorderIndicatorStyle(scope: LayerTreeSlotScope) {
  if (!scope.instructionTargetId || !scope.instruction) return null
  if (scope.instruction.type !== 'reorder-above' && scope.instruction.type !== 'reorder-below') {
    return null
  }
  const scroller = scrollEl.value
  const row = scroller?.querySelector<HTMLElement>(
    `[data-node-id="${CSS.escape(scope.instructionTargetId)}"]`
  )
  if (!scroller || !row) return null

  const top =
    row.offsetTop + (scope.instruction.type === 'reorder-below' ? row.offsetHeight : 0)
  return {
    top: `${top}px`,
    left: '8px',
    right: '8px'
  }
}
</script>

<template>
  <LayerTreeRoot v-slot="scope" :indent-per-level="INDENT">
    <ContextMenuRoot :modal="false">
      <div v-bind="attrs" class="relative min-h-0 flex-1 overflow-hidden">
        <ContextMenuTrigger as-child @contextmenu="onLayerRightClick">
          <div
            ref="scrollEl"
            data-test-id="layers-scroll"
            class="scrollbar-thin relative h-full overflow-y-auto px-1"
          >
            <TreeVirtualizer v-slot="{ item }" :estimate-size="28" :text-content="layerTextContent">
              <TreeItem
                v-slot="{ isExpanded }"
                v-bind="item.bind"
                as-child
                @select="
                  (e: CustomEvent) =>
                    onTreeSelect(e, toLayerNode(item.value).id, scope.actions.select)
                "
                @toggle="
                  (e: CustomEvent) => {
                    if (e.detail.originalEvent?.type === 'click') e.preventDefault()
                  }
                "
              >
                <LayerTreeItem
                  v-slot="{ node, isSelected, padLeft, actions }"
                  :node="toLayerNode(item.value)"
                  :level="item.level"
                  :has-children="item.hasChildren"
                >
                  <LayerTreeRenameRow
                    v-if="rename.editingId.value === node.id"
                    :node="node"
                    :has-children="item.hasChildren"
                    :pad-left="padLeft"
                    :expanded="isExpanded"
                    :actions="actions"
                    :rename-controls="renameControls"
                  />

                  <LayerTreeNodeRow
                    v-else
                    :node="node"
                    :level="item.level"
                    :has-children="item.hasChildren"
                    :selected="isSelected"
                    :pad-left="padLeft"
                    :expanded="isExpanded"
                    :actions="actions"
                    :chrome="chrome(scope)"
                    @rename-start="rename.start"
                  />
                </LayerTreeItem>
              </TreeItem>
            </TreeVirtualizer>
            <div
              v-if="reorderIndicatorStyle(scope)"
              class="pointer-events-none absolute z-30 h-px bg-accent shadow-[0_0_0_1px_color-mix(in_srgb,var(--color-accent)_18%,transparent)]"
              :style="reorderIndicatorStyle(scope) ?? undefined"
            >
              <span
                class="absolute top-1/2 left-0 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent"
              />
            </div>
          </div>
        </ContextMenuTrigger>
      </div>
      <ContextMenuPortal>
        <CanvasMenu />
      </ContextMenuPortal>
    </ContextMenuRoot>
  </LayerTreeRoot>
</template>
