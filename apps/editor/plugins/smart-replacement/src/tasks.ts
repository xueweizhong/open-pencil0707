export type FieldType = 'text' | 'logo' | 'qrcode' | 'image'

export type ReplacementFieldDefinition = {
  id: string
  name: string
  type: FieldType
  replacement?: {
    enabled?: boolean
    aliases?: string[]
    required?: boolean
    qrcodeKind?: 'url' | 'text'
  }
}

export type ReplacementOutputBoard = {
  id: string
  pageId: string
  name: string
  selected: boolean
  bounds: { x: number; y: number; width: number; height: number }
}

export type ReplacementFieldPreview = {
  fieldId: string
  nodeId: string
  pageName: string
  nodeName: string
  bounds: { x: number; y: number; width: number; height: number }
}

export type LogoSummary = { relativePath: string; displayName: string }

export type GenerationTask = {
  id: string
  name: string
  template: string
  boardIds: string[]
  values: Record<string, string>
  unmatchedInputs: string[]
}

export type PreflightResult = {
  errors: string[]
  warnings: string[]
  hints: string[]
  blockingError: string | null
}

export function replacementFields(fields: ReplacementFieldDefinition[]) {
  return fields.filter((field) => field.replacement?.enabled !== false)
}

export function selectedBoardIds(boards: ReplacementOutputBoard[]) {
  return boards.filter((board) => board.selected).map((board) => board.id)
}

export function createGenerationTask(index: number, boardIds: string[]): GenerationTask {
  return {
    id: `task-${Date.now().toString(36)}-${index}`,
    name: `任务 ${index}`,
    template: '',
    boardIds,
    values: {},
    unmatchedInputs: []
  }
}

export function buildGenerationTasksFromRows(input: {
  rows: string[][]
  fields: ReplacementFieldDefinition[]
  selectedBoardIds: string[]
}) {
  const [header = [], ...body] = input.rows
  const matcher = createFieldMatcher(input.fields)
  const unmatchedHeaders = header
    .slice(2)
    .filter((name) => name.trim() && !matcher.has(normalizeName(name)))

  return body.map((cells, index) => {
    const task = createGenerationTask(index + 1, input.selectedBoardIds)
    task.name = cells[0] || task.name
    task.template = cells[1] || ''
    task.unmatchedInputs = unmatchedHeaders
    header.forEach((name, columnIndex) => {
      const field = matcher.get(normalizeName(name))
      if (field) task.values[field.id] = cells[columnIndex] || ''
    })
    return task
  })
}

export function parsePastedGenerationTask(input: {
  text: string
  fields: ReplacementFieldDefinition[]
  selectedBoardIds: string[]
  index: number
}) {
  const matcher = createFieldMatcher(input.fields)
  const task = createGenerationTask(input.index, input.selectedBoardIds)
  const unmatchedInputs: string[] = []
  let currentField: ReplacementFieldDefinition | undefined

  for (const rawLine of input.text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue
    const separatorIndex = line.search(/[:：]/)
    if (separatorIndex >= 0) {
      const key = line.slice(0, separatorIndex).trim()
      const value = line.slice(separatorIndex + 1).trim()
      const field = matcher.get(normalizeName(key))
      if (field) {
        task.values[field.id] = value
        currentField = field
      } else {
        unmatchedInputs.push(key)
        currentField = undefined
      }
      continue
    }
    if (currentField) {
      task.values[currentField.id] = `${task.values[currentField.id] || ''}\n${line}`.trim()
    } else {
      unmatchedInputs.push(line)
    }
  }

  task.unmatchedInputs = unmatchedInputs
  return task
}

export function preflightGenerationTask(input: {
  task: GenerationTask
  fields: ReplacementFieldDefinition[]
  boards: ReplacementOutputBoard[]
  previews?: ReplacementFieldPreview[]
  logos: LogoSummary[]
}): PreflightResult {
  const fields = replacementFields(input.fields)
  const selectedBoards = selectedBoardIds(input.boards)
  const errors: string[] = []
  const warnings: string[] = []
  const hints: string[] = []

  if (!selectedBoards.length) errors.push('没有选择输出画板')

  const missingRequired = fields.filter(
    (field) => field.replacement?.required === true && !input.task.values[field.id]?.trim()
  )
  if (missingRequired.length) {
    errors.push(`缺失必填字段：${missingRequired.map((field) => field.name).join('、')}`)
  }

  for (const field of fields) {
    const value = input.task.values[field.id]?.trim() ?? ''
    if (!value) continue
    if (field.type === 'logo' && !logoValueMatches(input.logos, value)) {
      errors.push(`Logo 未匹配：${field.name}`)
    }
    if (field.type === 'qrcode' && field.replacement?.qrcodeKind !== 'text' && !isValidUrl(value)) {
      errors.push(`二维码格式异常：${field.name}`)
    }
    if (field.type === 'text' && textMayOverflow(value, input.previews?.filter((preview) => preview.fieldId === field.id) ?? [])) {
      warnings.push(`文本可能溢出：${field.name}`)
    }
  }

  const emptyOptional = fields.filter(
    (field) => field.replacement?.required !== true && !input.task.values[field.id]?.trim()
  )
  if (emptyOptional.length) hints.push(`${emptyOptional.length} 个非必填字段为空`)
  if (input.task.unmatchedInputs.length) warnings.push(`未匹配内容：${input.task.unmatchedInputs.join('、')}`)
  if (!missingRequired.length && !emptyOptional.length) hints.push('字段值已填写')
  if (selectedBoards.length) hints.unshift(`输出范围：${selectedBoards.length} 个画板`)

  return {
    errors,
    warnings,
    hints,
    blockingError: errors[0] ?? null
  }
}

export function exportPathForImage(input: {
  fileName: string
  taskName: string
  organizeByTask: boolean
}) {
  if (!input.organizeByTask) return input.fileName
  return `${safeFileSegment(input.taskName || '任务')}/${safeFileSegment(input.fileName || '导出.png')}`
}

export function createFieldMatcher(fields: ReplacementFieldDefinition[]) {
  const matcher = new Map<string, ReplacementFieldDefinition>()
  for (const field of replacementFields(fields)) {
    matcher.set(normalizeName(field.id), field)
    matcher.set(normalizeName(field.name), field)
    for (const alias of field.replacement?.aliases ?? []) {
      matcher.set(normalizeName(alias), field)
    }
  }
  return matcher
}

export function normalizeName(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, '')
}

function logoValueMatches(logos: LogoSummary[], value: string) {
  const normalizedValue = normalizeLogoName(value)
  return logos.some((logo) => {
    const relativePath = normalizeLogoName(logo.relativePath)
    const displayName = normalizeLogoName(logo.displayName)
    const fileName = normalizeLogoName(logo.relativePath.split(/[\\/]/).pop() || '')
    return normalizedValue === relativePath ||
      normalizedValue === displayName ||
      normalizedValue === fileName ||
      normalizedValue === fileName.replace(/\.[^.]+$/, '')
  })
}

function normalizeLogoName(value: string) {
  return value.trim().toLowerCase().replace(/\.[^.]+$/, '').replace(/[\s_-]+/g, '')
}

function isValidUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

function textMayOverflow(value: string, previews: ReplacementFieldPreview[]) {
  if (!value.trim() || !previews.length) return false
  const longestLine = value.split(/\r?\n/).reduce((max, line) => Math.max(max, line.length), 0)
  return previews.some((preview) => {
    const estimatedCapacity = Math.max(1, Math.floor(preview.bounds.width / 8))
    const lineCount = Math.max(1, value.split(/\r?\n/).length)
    const estimatedLines = Math.ceil(longestLine / estimatedCapacity)
    const boxLines = Math.max(1, Math.floor(preview.bounds.height / 16))
    return estimatedLines > boxLines || lineCount > boxLines
  })
}

function safeFileSegment(value: string): string {
  const normalized = value
    .replace(/[/\\]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
  return normalized || '导出'
}
