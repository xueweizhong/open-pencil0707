<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch, type Component } from 'vue'
import {
  AUTO_LAYOUT_PADDING_EDITOR_OFFSET_X,
  AUTO_LAYOUT_PADDING_EDITOR_OFFSET_Y
} from '@open-pencil/core/constants'
import type { Vector } from '@open-pencil/scene-graph/primitives'
import {
  ContextMenuPortal,
  ContextMenuRoot,
  ContextMenuTrigger,
  PopoverContent,
  PopoverPortal,
  PopoverRoot
} from 'reka-ui'

import {
  toolCursor,
  useCanvas,
  useCanvasDrop,
  useCanvasInput,
  useCanvasVirtualReference,
  useTextEdit
} from '@open-pencil/vue'
import { useCollabInjected } from '@/app/collab/use'
import { useEditorStore } from '@/app/editor/active-store'
import { useCanvasCollaborationAwareness } from '@/app/editor/canvas/collaboration-awareness'
import { createCanvasContextSelection } from '@/app/editor/canvas/context-selection'
import { fadeOutGlobalLoader } from '@/app/editor/canvas/loader-overlay'
import IconLucidePanelBottom from '~icons/lucide/panel-bottom'
import IconLucidePanelLeft from '~icons/lucide/panel-left'
import IconLucidePanelRight from '~icons/lucide/panel-right'
import IconLucidePanelTop from '~icons/lucide/panel-top'
import CanvasMenu from './canvas/CanvasMenu.vue'
import GaotuyaLogoCanvasPopover from './canvas/GaotuyaLogoCanvasPopover.vue'
import ScrubInput from './inputs/ScrubInput.vue'
import { readLogoData } from '@/app/gaotuya-tools/metadata'

const store = useEditorStore()
const collab = useCollabInjected()
const sceneCanvasRef = ref<HTMLCanvasElement | null>(null)
const canvasRef = ref<HTMLCanvasElement | null>(null)

const { updateCursor } = useCanvasCollaborationAwareness(store, collab)
const { selectAtContextPoint } = createCanvasContextSelection(canvasRef, store)

useCanvas(sceneCanvasRef, store, {
  layer: 'scene',
  showRulers: false,
  onReady: fadeOutGlobalLoader
})
const { hitTestSectionTitle, hitTestComponentLabel, hitTestFrameTitle } = useCanvas(
  canvasRef,
  store,
  {
    layer: 'overlays',
    showRulers: () => store.state.showRulers
  }
)
const {
  drag: canvasInputDrag,
  cursorOverride,
  autoLayoutPaddingEdit,
  updateAutoLayoutPaddingEdit,
  commitAutoLayoutPaddingEdit,
  cancelAutoLayoutPaddingEdit
} = useCanvasInput(
  canvasRef,
  store,
  hitTestSectionTitle,
  hitTestComponentLabel,
  hitTestFrameTitle,
  updateCursor
)

useTextEdit(canvasRef, store)
const { isDraggingOver } = useCanvasDrop(canvasRef, store)

const paddingSideIcons = {
  top: IconLucidePanelTop,
  right: IconLucidePanelRight,
  bottom: IconLucidePanelBottom,
  left: IconLucidePanelLeft
} satisfies Record<'top' | 'right' | 'bottom' | 'left', Component>

const paddingEditorAnchor = computed(() => {
  const edit = autoLayoutPaddingEdit.value
  if (!edit) return null
  const node = store.graph.getNode(edit.nodeId)
  if (!node) return null
  const abs = store.graph.getAbsolutePosition(node.id)
  if (edit.side === 'top') return { x: abs.x + node.width / 2, y: abs.y + node.paddingTop / 2 }
  if (edit.side === 'bottom') {
    return { x: abs.x + node.width / 2, y: abs.y + node.height - node.paddingBottom / 2 }
  }
  if (edit.side === 'left') return { x: abs.x + node.paddingLeft / 2, y: abs.y + node.height / 2 }
  return { x: abs.x + node.width - node.paddingRight / 2, y: abs.y + node.height / 2 }
})
const paddingEditorReference = useCanvasVirtualReference(canvasRef, store, paddingEditorAnchor)
const selectedLogoId = computed(() => {
  if (store.state.selectedIds.size !== 1) return null
  const id = [...store.state.selectedIds][0]
  const node = store.graph.getNode(id)
  if (!node || !readLogoData(node)) return null
  return id
})
const logoPanelPosition = ref<Vector | null>(null)
const logoPanelRef = ref<HTMLElement | null>(null)
let logoPanelDrag:
  | {
      pointerId: number
      startX: number
      startY: number
      panelX: number
      panelY: number
    }
  | null = null
const paddingEditorIcon = computed(() => {
  const edit = autoLayoutPaddingEdit.value
  return edit ? paddingSideIcons[edit.side] : IconLucidePanelTop
})

const cursor = computed(() => toolCursor(store.state.activeTool, cursorOverride.value))

function clampLogoPanelPosition(x: number, y: number) {
  const area = canvasRef.value?.parentElement
  if (!area) return { x, y }
  const panel = logoPanelRef.value
  const maxX = Math.max(8, area.clientWidth - (panel?.offsetWidth ?? 320) - 8)
  const maxY = Math.max(8, area.clientHeight - (panel?.offsetHeight ?? 240) - 8)
  return {
    x: Math.min(Math.max(8, x), maxX),
    y: Math.min(Math.max(8, y), maxY)
  }
}

function placeLogoPanelForSelection() {
  const id = selectedLogoId.value
  const canvas = canvasRef.value
  const area = canvas?.parentElement
  if (!id || !canvas || !area) {
    logoPanelPosition.value = null
    return
  }
  const node = store.graph.getNode(id)
  if (!node) {
    logoPanelPosition.value = null
    return
  }
  const abs = store.graph.getAbsolutePosition(id)
  const canvasRect = canvas.getBoundingClientRect()
  const areaRect = area.getBoundingClientRect()
  const screenX = canvasRect.left - areaRect.left + (abs.x + node.width / 2) * store.state.zoom + store.state.panX
  const screenY = canvasRect.top - areaRect.top + (abs.y + node.height) * store.state.zoom + store.state.panY + 10
  const position = clampLogoPanelPosition(screenX - 160, screenY)
  logoPanelPosition.value = position
}

watch(
  selectedLogoId,
  async (id, previousId) => {
    if (!id || id !== previousId) {
      logoPanelDrag = null
    }
    if (!id || autoLayoutPaddingEdit.value || canvasInputDrag.value) {
      logoPanelPosition.value = null
      return
    }
    await nextTick()
    placeLogoPanelForSelection()
  },
  { immediate: true }
)

watch(autoLayoutPaddingEdit, (edit) => {
  if (edit) logoPanelPosition.value = null
  else if (selectedLogoId.value && !logoPanelPosition.value) void nextTick(placeLogoPanelForSelection)
})

watch(canvasInputDrag, async (drag, previousDrag) => {
  if (drag) {
    logoPanelPosition.value = null
    return
  }
  if (!previousDrag || !selectedLogoId.value || autoLayoutPaddingEdit.value) return
  await nextTick()
  placeLogoPanelForSelection()
})

function startLogoPanelDrag(event: PointerEvent) {
  const position = logoPanelPosition.value
  if (!position) return
  event.preventDefault()
  event.stopPropagation()
  logoPanelDrag = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    panelX: position.x,
    panelY: position.y
  }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function dragLogoPanel(event: PointerEvent) {
  if (!logoPanelDrag || event.pointerId !== logoPanelDrag.pointerId) return
  event.preventDefault()
  event.stopPropagation()
  logoPanelPosition.value = clampLogoPanelPosition(
    logoPanelDrag.panelX + event.clientX - logoPanelDrag.startX,
    logoPanelDrag.panelY + event.clientY - logoPanelDrag.startY
  )
}

function endLogoPanelDrag(event: PointerEvent) {
  if (!logoPanelDrag || event.pointerId !== logoPanelDrag.pointerId) return
  event.preventDefault()
  event.stopPropagation()
  ;(event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId)
  logoPanelDrag = null
}

onBeforeUnmount(() => {
  logoPanelDrag = null
})
</script>

<template>
  <ContextMenuRoot :modal="false">
    <ContextMenuTrigger as-child @contextmenu="selectAtContextPoint">
      <div
        data-test-id="canvas-area"
        class="canvas-area relative min-h-0 min-w-0 flex-1 overflow-hidden"
      >
        <canvas
          ref="sceneCanvasRef"
          data-test-id="scene-canvas-element"
          aria-hidden="true"
          class="pointer-events-none absolute inset-0 size-full outline-none"
        />
        <canvas
          ref="canvasRef"
          data-test-id="canvas-element"
          tabindex="-1"
          :style="{ cursor }"
          class="absolute inset-0 block size-full touch-none outline-none"
        />
        <Transition
          enter-active-class="transition-opacity duration-150"
          enter-from-class="opacity-0"
          leave-active-class="transition-opacity duration-150"
          leave-to-class="opacity-0"
        >
          <div
            v-if="isDraggingOver"
            class="pointer-events-none absolute inset-0 z-40 border-2 border-dashed border-accent/60 bg-accent/5"
          />
        </Transition>
        <PopoverRoot :open="!!autoLayoutPaddingEdit">
          <PopoverPortal>
            <PopoverContent
              v-if="autoLayoutPaddingEdit && paddingEditorReference"
              :reference="paddingEditorReference"
              side="top"
              align="center"
              :side-offset="AUTO_LAYOUT_PADDING_EDITOR_OFFSET_Y"
              :align-offset="AUTO_LAYOUT_PADDING_EDITOR_OFFSET_X"
              :collision-padding="8"
              class="z-50 w-20 rounded-md bg-panel p-1 shadow-lg"
              data-test-id="auto-layout-padding-editor"
              @keydown.escape.prevent="cancelAutoLayoutPaddingEdit"
              @open-auto-focus.prevent
            >
              <ScrubInput
                :model-value="autoLayoutPaddingEdit.value"
                :min="0"
                :step="1"
                data-test-id="auto-layout-padding-input"
                @update:model-value="updateAutoLayoutPaddingEdit"
                @commit="(value: number) => commitAutoLayoutPaddingEdit(value)"
                @editing-change="
                  (editing: boolean) =>
                    !editing &&
                    autoLayoutPaddingEdit &&
                    commitAutoLayoutPaddingEdit(autoLayoutPaddingEdit.value)
                "
              >
                <template #icon>
                  <component :is="paddingEditorIcon" class="size-3.5" />
                </template>
              </ScrubInput>
            </PopoverContent>
          </PopoverPortal>
        </PopoverRoot>
        <div
          v-if="selectedLogoId && logoPanelPosition && !autoLayoutPaddingEdit && !canvasInputDrag"
          ref="logoPanelRef"
          class="absolute z-50"
          data-test-id="gaotuya-logo-canvas-popover"
          :style="{ left: `${logoPanelPosition.x}px`, top: `${logoPanelPosition.y}px` }"
          @pointerdown.stop
          @click.stop
        >
          <div
            class="cursor-grab rounded-t-md border border-b-0 border-border bg-panel px-2 py-1 text-[10px] font-medium text-muted active:cursor-grabbing"
            data-test-id="gaotuya-logo-canvas-popover-drag-handle"
            @pointerdown="startLogoPanelDrag"
            @pointermove="dragLogoPanel"
            @pointerup="endLogoPanelDrag"
            @pointercancel="endLogoPanelDrag"
          >
            Logo 库
          </div>
          <GaotuyaLogoCanvasPopover class="rounded-t-none" />
        </div>
        <Transition leave-active-class="transition-opacity duration-300" leave-to-class="opacity-0">
          <div
            v-if="store.state.loading"
            data-test-id="canvas-loading"
            class="absolute inset-0 z-50 flex items-center justify-center bg-canvas"
          >
            <icon-lucide-pencil-line class="size-8 text-surface opacity-45" />
            <div
              class="absolute bottom-1/2 left-1/2 h-0.5 w-25 -translate-x-1/2 translate-y-10 overflow-hidden rounded-full bg-surface/8"
            >
              <div
                class="h-full w-2/5 animate-[slide_1s_ease-in-out_infinite] rounded-full bg-surface/25"
              />
            </div>
          </div>
        </Transition>
      </div>
    </ContextMenuTrigger>

    <ContextMenuPortal>
      <CanvasMenu />
    </ContextMenuPortal>
  </ContextMenuRoot>
</template>
