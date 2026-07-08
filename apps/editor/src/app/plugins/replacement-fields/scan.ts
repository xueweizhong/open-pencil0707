import { readLogoData, readQRCodeData } from '@/app/gaotuya-tools/metadata'

import { readReplacementBinding } from './metadata'

import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import type {
  ReplacementFieldBindingTarget,
  ReplacementFieldDefinition,
  ReplacementOutputBoard,
  ReplacementFieldPreview,
  ReplacementFieldScanResult,
  ReplacementFieldType
} from './types'

interface ScanCandidate {
  node: SceneNode
  type: ReplacementFieldType
  target: ReplacementFieldBindingTarget
  defaultName: string
}

export function scanReplacementFields(graph: SceneGraph): ReplacementFieldScanResult {
  const fields: ReplacementFieldDefinition[] = []
  const bindings: ReplacementFieldScanResult['bindings'] = []
  const previews: ReplacementFieldPreview[] = []
  const fieldsByKey = new Map<string, ReplacementFieldDefinition>()

  for (const node of graph.getAllNodes()) {
    const candidate = replacementCandidateForNode(node)
    if (!candidate) continue
    const existingBinding = readReplacementBinding(node)
    if ((!node.visible || node.locked) && !existingBinding) continue

    const name = normalizeDisplayName(
      existingBinding?.name ?? candidate.defaultName,
      candidate.type,
      fields.length + 1
    )
    const fieldKey = `${candidate.type}:${normalizeFieldName(name)}`
    let field = existingBinding
      ? fields.find((item) => item.id === existingBinding.fieldId)
      : fieldsByKey.get(fieldKey)
    if (!field) {
      field = createFieldDefinition(
        existingBinding?.fieldId ?? createFieldId(candidate.type, name, fields.length + 1),
        name,
        candidate.type,
        existingBinding
      )
      fields.push(field)
      fieldsByKey.set(fieldKey, field)
    } else if (existingBinding) {
      applyBindingSettings(field, existingBinding)
    }

    bindings.push({
      nodeId: node.id,
      fieldId: field.id,
      target: existingBinding?.target ?? candidate.target
    })
    previews.push(createFieldPreview(graph, node, field.id, existingBinding?.target ?? candidate.target))
  }

  return { fields, bindings, previews, boards: collectOutputBoards(graph) }
}

function replacementCandidateForNode(node: SceneNode): ScanCandidate | null {
  if (node.type === 'TEXT') {
    return {
      node,
      type: 'text',
      target: 'text.characters',
      defaultName: node.name || node.text || ''
    }
  }
  if (readLogoData(node)) {
    return {
      node,
      type: 'logo',
      target: 'logo.asset',
      defaultName: node.name || 'Logo'
    }
  }
  if (readQRCodeData(node)) {
    return {
      node,
      type: 'qrcode',
      target: 'qrcode.value',
      defaultName: node.name || '二维码'
    }
  }
  return null
}

function createFieldDefinition(
  id: string,
  name: string,
  type: ReplacementFieldType,
  binding?: ReturnType<typeof readReplacementBinding>
): ReplacementFieldDefinition {
  const field: ReplacementFieldDefinition = {
    id,
    name,
    type,
    replacement: {
      enabled: true,
      aliases: binding?.aliases ?? [],
      required: binding?.required,
      textFillMode: type === 'text' ? 'fixed-size-auto-font' : undefined,
      logoMatchMode: type === 'logo' ? 'auto-by-name' : undefined,
      qrcodeKind: type === 'qrcode' ? 'url' : undefined
    }
  }
  applyBindingSettings(field, binding)
  return field
}

function applyBindingSettings(
  field: ReplacementFieldDefinition,
  binding?: ReturnType<typeof readReplacementBinding>
) {
  if (!binding) return
  if (binding.name) field.name = binding.name
  if (binding.aliases) field.replacement.aliases = binding.aliases
  if (typeof binding.required === 'boolean') field.replacement.required = binding.required
}

function createFieldPreview(
  graph: SceneGraph,
  node: SceneNode,
  fieldId: string,
  target: ReplacementFieldBindingTarget
): ReplacementFieldPreview {
  const position = graph.getAbsolutePosition(node.id)
  const page = findPageForNode(graph, node)
  return {
    fieldId,
    nodeId: node.id,
    pageId: page?.id ?? null,
    pageName: page?.name ?? '',
    nodeName: node.name,
    target,
    visible: node.visible,
    locked: node.locked,
    bounds: {
      x: position.x,
      y: position.y,
      width: node.width,
      height: node.height
    }
  }
}

function findPageForNode(graph: SceneGraph, node: SceneNode): SceneNode | null {
  let current: SceneNode | undefined = node
  while (current) {
    if (current.type === 'CANVAS') return current
    current = current.parentId ? graph.getNode(current.parentId) : undefined
  }
  return null
}

function collectOutputBoards(graph: SceneGraph): ReplacementOutputBoard[] {
  const boards: ReplacementOutputBoard[] = []
  for (const page of graph.getPages()) {
    for (const child of graph.getChildren(page.id)) {
      if ((child.type !== 'FRAME' && child.type !== 'SECTION') || !child.visible) continue
      const position = graph.getAbsolutePosition(child.id)
      boards.push({
        id: child.id,
        pageId: page.id,
        name: child.name || page.name,
        selected: true,
        bounds: {
          x: position.x,
          y: position.y,
          width: child.width,
          height: child.height
        }
      })
    }
    if (boards.some((board) => board.pageId === page.id)) continue
    boards.push({
      id: page.id,
      pageId: page.id,
      name: page.name,
      selected: true,
      bounds: {
        x: page.x,
        y: page.y,
        width: page.width,
        height: page.height
      }
    })
  }
  return boards
}

function normalizeDisplayName(name: string, type: ReplacementFieldType, index: number): string {
  const trimmed = name.trim()
  if (trimmed) return trimmed
  if (type === 'logo') return `Logo_${index}`
  if (type === 'qrcode') return `二维码_${index}`
  return `文本_${index}`
}

function createFieldId(type: ReplacementFieldType, name: string, index: number): string {
  return `replacement:${type}:${normalizeFieldName(name)}:${index}`
}

function normalizeFieldName(name: string): string {
  const normalized = name
    .trim()
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return normalized || 'field'
}
