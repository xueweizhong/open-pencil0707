<script setup lang="ts">
import type { LayerDragInstruction } from '@open-pencil/vue'

const { active, instruction, level, indent } = defineProps<{
  active: boolean
  instruction: LayerDragInstruction | null
  level: number
  indent: number
}>()
</script>

<template>
  <div
    v-if="active && instruction?.type === 'make-child'"
    class="pointer-events-none absolute inset-y-1 rounded border border-accent bg-accent/10"
    :style="{
      left: `${level * indent}px`,
      right: '4px'
    }"
  />

  <div
    v-else-if="active && instruction"
    class="pointer-events-none absolute z-10 h-px bg-accent"
    :class="{
      '-bottom-px': instruction.type === 'reorder-below',
      '-top-px': instruction.type === 'reorder-above'
    }"
    :style="{
      left: `${(level - 1) * indent}px`,
      width: `calc(100% - ${(level - 1) * indent}px)`
    }"
  >
    <span class="absolute top-1/2 left-0 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent" />
  </div>
</template>
