import type { Component } from 'vue'

import type { BuiltinTool, Tool } from '@open-pencil/core/editor'

export interface ToolbarActionItem {
  icon: Component
  label: string
  action: () => void
}

export interface ToolbarUi {
  flyoutContent?: string
}

export type ToolLabels = Record<BuiltinTool, string> & Partial<Record<Tool, string>>
export type ToolIconMap = Record<BuiltinTool, Component> & Partial<Record<Tool, Component>>
