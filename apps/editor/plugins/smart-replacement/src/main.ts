import { parseCsvRows, parseWorkbook, serializeWorkbook } from './workbook'
import {
  buildGenerationTasksFromRows,
  createGenerationTask,
  exportPathForImage,
  parsePastedGenerationTask,
  preflightGenerationTask,
  replacementFields as readReplacementFields,
  selectedBoardIds as readSelectedBoardIds,
  type FieldType,
  type GenerationTask,
  type LogoSummary,
  type ReplacementFieldDefinition,
  type ReplacementOutputBoard
} from './tasks'
import { emitTo, listen } from '@tauri-apps/api/event'
import { zipSync } from 'fflate'

type ReplacementFieldPreview = {
  fieldId: string
  nodeId: string
  pageName: string
  nodeName: string
  bounds: { x: number; y: number; width: number; height: number }
}

type ReplacementFieldScanResult = {
  fields: ReplacementFieldDefinition[]
  previews: ReplacementFieldPreview[]
  boards?: ReplacementOutputBoard[]
}

type TemplateSummary = { folderName: string; name: string }

type ExportedImageFile = {
  boardId: string
  boardName: string
  fileName: string
  mime: string
  base64: string
}

type PluginResponseMessage =
  | { kind: 'gaotuya.plugin.response'; requestId: string; pluginId: string; ok: true; payload: unknown }
  | { kind: 'gaotuya.plugin.response'; requestId: string; pluginId: string; ok: false; error?: string }

const pluginId = 'smart-replacement'
const pluginWindowLabel = new URLSearchParams(window.location.search).get('gtwPluginWindowLabel') || ''
let requestSequence = 0
const pendingRequests = new Map<string, {
  resolve(value: unknown): void
  reject(error: Error): void
  timeoutId: number
}>()

const state: {
  fields: ReplacementFieldDefinition[]
  previews: ReplacementFieldPreview[]
  boards: ReplacementOutputBoard[]
  templates: TemplateSummary[]
  logos: LogoSummary[]
  tasks: GenerationTask[]
  activeFieldId?: string
  hoveredFieldId?: string
  activeTaskId?: string
} = {
  fields: [],
  previews: [],
  boards: [],
  templates: [],
  logos: [],
  tasks: []
}

const els = {
  status: readElement('status'),
  boardCount: readElement('boardCount'),
  boardList: readElement('boardList'),
  fieldCount: readElement('fieldCount'),
  fieldList: readElement('fieldList'),
  previewInfo: readElement('previewInfo'),
  previewBoard: readElement('previewBoard'),
  renderPreviewList: readElement('renderPreviewList'),
  tasksTable: readElement('tasksTable') as HTMLTableElement,
  taskSummary: readElement('taskSummary'),
  fieldNameInput: readElement('fieldNameInput') as HTMLInputElement,
  fieldAliasesInput: readElement('fieldAliasesInput') as HTMLInputElement,
  fieldRequiredInput: readElement('fieldRequiredInput') as HTMLInputElement,
  saveFieldButton: readElement('saveFieldButton') as HTMLButtonElement,
  fieldOccurrenceList: readElement('fieldOccurrenceList'),
  templateSelect: readElement('templateSelect') as HTMLSelectElement,
  organizeByTaskInput: readElement('organizeByTaskInput') as HTMLInputElement,
  showAnnotationsInput: readElement('showAnnotationsInput') as HTMLInputElement,
  logoInfo: readElement('logoInfo'),
  preflightInfo: readElement('preflightInfo'),
  message: readElement('message'),
  refreshButton: readElement('refreshButton') as HTMLButtonElement,
  addTaskButton: readElement('addTaskButton') as HTMLButtonElement,
  pasteButton: readElement('pasteButton') as HTMLButtonElement,
  downloadButton: readElement('downloadButton') as HTMLButtonElement,
  importButton: readElement('importButton') as HTMLButtonElement,
  importInput: readElement('importInput') as HTMLInputElement,
  previewTaskButton: readElement('previewTaskButton') as HTMLButtonElement,
  applyButton: readElement('applyButton') as HTMLButtonElement,
  exportTaskButton: readElement('exportTaskButton') as HTMLButtonElement,
  exportAllButton: readElement('exportAllButton') as HTMLButtonElement
}

function readElement(id: string): HTMLElement {
  const element = document.getElementById(id)
  if (!element) throw new Error(`缺少插件元素：${id}`)
  return element
}

function request<T = unknown>(method: string, payload: unknown = {}): Promise<T> {
  requestSequence += 1
  const message = {
    kind: 'gaotuya.plugin.request',
    requestId: `plugin_req_${Date.now().toString(36)}_${requestSequence}`,
    pluginId,
    method,
    payload
  }
  return new Promise((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      pendingRequests.delete(message.requestId)
      reject(new Error(`插件请求超时：${method}`))
    }, 12000)
    pendingRequests.set(message.requestId, { resolve: resolve as (value: unknown) => void, reject, timeoutId })
    sendPluginRequest(message).catch((error) => {
      pendingRequests.delete(message.requestId)
      window.clearTimeout(timeoutId)
      reject(error instanceof Error ? error : new Error(String(error)))
    })
  })
}

window.addEventListener('message', (event: MessageEvent<PluginResponseMessage>) => {
  if (isNativePluginWindow()) return
  const response = event.data
  if (!response || response.kind !== 'gaotuya.plugin.response' || response.pluginId !== pluginId) return
  resolvePluginResponse(response)
})

if (isNativePluginWindow()) {
  listen<{ pluginId?: string; data?: PluginResponseMessage }>('gtw-plugin-native-response', (event) => {
    if (event.payload?.pluginId !== pluginId || !event.payload.data) return
    resolvePluginResponse(event.payload.data)
  }).catch(() => undefined)
}

async function sendPluginRequest(message: {
  kind: 'gaotuya.plugin.request'
  requestId: string
  pluginId: string
  method: string
  payload: unknown
}) {
  if (isNativePluginWindow()) {
    await emitTo('main', 'gtw-plugin-native-request', {
      pluginId,
      pluginWindowLabel,
      data: message
    })
    return
  }
  if (!window.opener) throw new Error('插件窗口没有可用的宿主连接。')
  window.opener.postMessage(message, '*')
}

function isNativePluginWindow() {
  return Boolean(pluginWindowLabel && typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window)
}

function resolvePluginResponse(response: PluginResponseMessage) {
  if (!response || response.kind !== 'gaotuya.plugin.response' || response.pluginId !== pluginId) return
  const pending = pendingRequests.get(response.requestId)
  if (!pending) return
  pendingRequests.delete(response.requestId)
  window.clearTimeout(pending.timeoutId)
  if (response.ok) pending.resolve(response.payload)
  else pending.reject(new Error(response.error || '插件请求失败。'))
}

function setMessage(message: string, error = false) {
  els.message.textContent = message
  els.message.classList.toggle('is-error', error)
}

function replacementFields() {
  return readReplacementFields(state.fields)
}

function selectedBoardIds() {
  return readSelectedBoardIds(state.boards)
}

function activeTask() {
  return state.tasks.find((item) => item.id === state.activeTaskId) || state.tasks[0]
}

function activeField() {
  return replacementFields().find((field) => field.id === state.activeFieldId) || replacementFields()[0]
}

function createTask(index: number) {
  return createGenerationTask(index, selectedBoardIds())
}

async function refreshAll() {
  els.status.textContent = '正在扫描字段...'
  const [scan, templates, logos] = await Promise.all([
    request<ReplacementFieldScanResult>('document.scanReplacementFields', {}),
    request<TemplateSummary[]>('templates.list', {}).catch(() => []),
    request<LogoSummary[]>('logoLibrary.list', {}).catch(() => [])
  ])
  state.fields = scan.fields || []
  state.previews = scan.previews || []
  state.boards = (scan.boards || []).map((board) => ({
    ...board,
    selected: state.boards.find((item) => item.id === board.id)?.selected ?? board.selected
  }))
  state.templates = Array.isArray(templates) ? templates : []
  state.logos = Array.isArray(logos) ? logos : []
  state.activeFieldId = state.activeFieldId || replacementFields()[0]?.id
  if (!state.tasks.length) state.tasks.push(createTask(1))
  state.activeTaskId = state.activeTaskId || state.tasks[0]?.id
  els.status.textContent = '已连接宿主'
  render()
  void renderTemplateThumbnails().catch((error) => setMessage(error instanceof Error ? error.message : '模板缩略图生成失败。', true))
}

function render() {
  renderBoards()
  renderFields()
  renderFieldSettings()
  renderPreview()
  renderTemplates()
  renderTasks()
  renderPreflight()
  els.logoInfo.textContent = `Logo 库：${state.logos.length}`
}

function renderBoards() {
  els.boardCount.textContent = String(state.boards.filter((board) => board.selected).length)
  els.boardList.innerHTML = state.boards.length
    ? state.boards.map((board) => `
      <label class="board-item">
        <input type="checkbox" data-board-id="${escapeAttr(board.id)}" ${board.selected ? 'checked' : ''} />
        <span class="board-copy">
          <span>${escapeHtml(board.name)}</span>
          <span class="muted">${Math.round(board.bounds.width)} x ${Math.round(board.bounds.height)}</span>
        </span>
      </label>
    `).join('')
    : '<div class="muted block-empty">当前文件没有可输出画板。</div>'
  els.boardList.querySelectorAll<HTMLInputElement>('[data-board-id]').forEach((input) => {
    input.addEventListener('change', () => {
      const board = state.boards.find((item) => item.id === input.dataset.boardId)
      if (!board) return
      board.selected = input.checked
      for (const task of state.tasks) {
        task.boardIds = selectedBoardIds()
      }
      render()
      void renderTemplateThumbnails().catch((error) => setMessage(error instanceof Error ? error.message : '模板缩略图生成失败。', true))
    })
  })
}

function renderFields() {
  const fields = replacementFields()
  els.fieldCount.textContent = String(fields.length)
  els.fieldList.innerHTML = fields.length
    ? fields.map((field) => `
      <button class="field-item ${field.id === state.activeFieldId ? 'is-active' : ''}" data-field-id="${escapeHtml(field.id)}" type="button">
        <span>${escapeHtml(field.name)}</span>
        <span class="pill">${typeLabel(field.type)}</span>
      </button>
    `).join('')
    : '<div class="muted">当前画布没有可替换字段。</div>'
  els.fieldList.querySelectorAll<HTMLButtonElement>('[data-field-id]').forEach((button) => {
    button.addEventListener('click', () => {
      state.activeFieldId = button.dataset.fieldId
      render()
    })
    button.addEventListener('mouseenter', () => {
      state.hoveredFieldId = button.dataset.fieldId
      renderPreview()
    })
    button.addEventListener('mouseleave', () => {
      state.hoveredFieldId = undefined
      renderPreview()
    })
  })
}

function renderFieldSettings() {
  const field = activeField()
  const disabled = !field
  els.fieldNameInput.disabled = disabled
  els.fieldAliasesInput.disabled = disabled
  els.fieldRequiredInput.disabled = disabled
  els.saveFieldButton.disabled = disabled
  els.fieldNameInput.value = field?.name ?? ''
  els.fieldAliasesInput.value = field?.replacement?.aliases?.join('，') ?? ''
  els.fieldRequiredInput.checked = field?.replacement?.required === true
  renderFieldOccurrences(field?.id)
}

function renderPreview() {
  const previews = state.previews
  els.previewInfo.textContent = `${previews.length} 个标注`
  els.previewBoard.innerHTML = ''
  els.previewBoard.classList.toggle('is-hidden', !els.showAnnotationsInput.checked)
  if (!previews.length) return
  const minX = Math.min(...previews.map((item) => item.bounds.x))
  const minY = Math.min(...previews.map((item) => item.bounds.y))
  const maxX = Math.max(...previews.map((item) => item.bounds.x + item.bounds.width))
  const maxY = Math.max(...previews.map((item) => item.bounds.y + item.bounds.height))
  const scale = Math.min(1, 760 / Math.max(maxX - minX, 1), 300 / Math.max(maxY - minY, 1))
  els.previewBoard.style.width = `${Math.max(360, (maxX - minX) * scale + 48)}px`
  els.previewBoard.style.height = `${Math.max(220, (maxY - minY) * scale + 48)}px`
  for (const item of previews) {
    const marker = document.createElement('div')
    marker.className = 'highlight'
    marker.classList.add(`highlight-${fieldType(item.fieldId)}`)
    marker.classList.toggle('is-active', item.fieldId === state.activeFieldId)
    marker.classList.toggle('is-hovered', item.fieldId === state.hoveredFieldId)
    marker.dataset.fieldId = item.fieldId
    marker.style.left = `${24 + (item.bounds.x - minX) * scale}px`
    marker.style.top = `${24 + (item.bounds.y - minY) * scale}px`
    marker.style.width = `${Math.max(8, item.bounds.width * scale)}px`
    marker.style.height = `${Math.max(8, item.bounds.height * scale)}px`
    marker.innerHTML = `<span>${escapeHtml(fieldName(item.fieldId))}</span>`
    marker.addEventListener('click', () => {
      state.activeFieldId = item.fieldId
      render()
    })
    els.previewBoard.appendChild(marker)
  }
}

function renderFieldOccurrences(fieldId: string | undefined) {
  const fieldOccurrences = fieldId
    ? state.previews.filter((preview) => preview.fieldId === fieldId)
    : []
  els.fieldOccurrenceList.innerHTML = fieldOccurrences.length
    ? fieldOccurrences.map((preview) => `
      <div class="occurrence-item">
        <span>${escapeHtml(preview.pageName)}</span>
        <span class="muted">${escapeHtml(preview.nodeName)} · ${Math.round(preview.bounds.width)} x ${Math.round(preview.bounds.height)}</span>
      </div>
    `).join('')
    : '<div class="muted">未找到字段位置。</div>'
}

function renderTemplates() {
  els.templateSelect.innerHTML = [
    '<option value="">当前文件</option>',
    ...state.templates.map((template) => `<option value="${escapeAttr(template.folderName)}">${escapeHtml(template.name || template.folderName)}</option>`)
  ].join('')
}

function renderTasks() {
  const fields = replacementFields()
  els.taskSummary.textContent = `${state.tasks.length} 个任务，${selectedBoardIds().length} 个输出画板`
  const headers = [
    '<th style="width:56px">序号</th>',
    '<th style="width:150px">任务名</th>',
    '<th style="width:160px">模板</th>',
    ...fields.map((field) => `<th>${escapeHtml(field.name)}</th>`)
  ]
  const body = state.tasks.map((task, index) => `
    <tr data-task-id="${escapeAttr(task.id)}" class="${task.id === state.activeTaskId ? 'is-active' : ''}">
      <td>${index + 1}</td>
      <td><input data-cell="name" value="${escapeAttr(task.name)}" /></td>
      <td><select data-cell="template">${templateOptions(task.template)}</select></td>
      ${fields.map((field) => `<td><input data-cell="${escapeAttr(field.id)}" value="${escapeAttr(task.values[field.id] || '')}" /></td>`).join('')}
    </tr>
  `).join('')
  els.tasksTable.innerHTML = `<thead><tr>${headers.join('')}</tr></thead><tbody>${body}</tbody>`
  els.tasksTable.querySelectorAll<HTMLTableRowElement>('tr[data-task-id]').forEach((tr) => {
    const task = state.tasks.find((item) => item.id === tr.dataset.taskId)
    if (!task) return
    tr.addEventListener('pointerdown', () => {
      state.activeTaskId = task.id
      renderTasks()
      renderPreflight()
    })
    tr.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select').forEach((input) => {
      input.addEventListener('input', () => {
        const cell = input.dataset.cell
        if (cell === 'name') task.name = input.value
        else if (cell === 'template') task.template = input.value
        else if (cell) task.values[cell] = input.value
        renderPreflight()
      })
    })
  })
}

function renderPreflight() {
  const task = state.tasks.find((item) => item.id === state.activeTaskId) || state.tasks[0]
  if (!task) {
    els.preflightInfo.textContent = '没有生成任务。'
    return
  }
  const preflight = preflightGenerationTask({
    task,
    fields: state.fields,
    boards: state.boards,
    previews: state.previews,
    logos: state.logos
  })
  const messages = [
    ...preflight.errors.map((message) => `错误：${message}`),
    ...preflight.warnings.map((message) => `警告：${message}`),
    ...preflight.hints.map((message) => `提示：${message}`)
  ]
  els.preflightInfo.textContent = messages.join('\n')
}

function taskHasBlockingErrors(task: GenerationTask): string | null {
  return preflightGenerationTask({
    task,
    fields: state.fields,
    boards: state.boards,
    previews: state.previews,
    logos: state.logos
  }).blockingError
}

function templateOptions(selected: string) {
  return [
    `<option value="" ${selected ? '' : 'selected'}>当前文件</option>`,
    ...state.templates.map((template) => {
      const value = escapeAttr(template.folderName)
      return `<option value="${value}" ${selected === template.folderName ? 'selected' : ''}>${escapeHtml(template.name || template.folderName)}</option>`
    })
  ].join('')
}

async function applyActiveRow() {
  const task = activeTask()
  if (!task) {
    setMessage('没有可应用的生成任务。', true)
    return
  }
  const blockingError = taskHasBlockingErrors(task)
  if (blockingError) {
    setMessage(blockingError, true)
    renderPreflight()
    return
  }
  try {
    await applyTaskToCanvas(task)
    render()
    setMessage('已应用到当前画布。')
  } catch (error) {
    setMessage(error instanceof Error ? error.message : '应用失败。', true)
  }
}

async function applyTaskToCanvas(task: GenerationTask) {
  const scan = await request<ReplacementFieldScanResult>('document.applyReplacementRow', { values: task.values })
  state.fields = scan.fields || state.fields
  state.previews = scan.previews || state.previews
  if (scan.boards) {
    state.boards = scan.boards.map((board) => ({
      ...board,
      selected: state.boards.find((item) => item.id === board.id)?.selected ?? board.selected
    }))
  }
}

async function exportTaskImages(task: GenerationTask): Promise<ExportedImageFile[]> {
  const blockingError = taskHasBlockingErrors(task)
  if (blockingError) throw new Error(blockingError)
  const boardIds = selectedBoardIds()
  if (!boardIds.length) throw new Error('请至少选择一个输出画板。')
  const formatSelect = document.getElementById('formatSelect') as HTMLSelectElement | null
  const format = formatSelect?.value === 'jpg' ? 'jpg' : 'png'
  const result = await request<{ files?: ExportedImageFile[] }>('export.imagesBatch', {
    boardIds,
    format,
    scale: 1,
    taskName: task.name,
    replacementValues: task.values
  })
  const files = Array.isArray(result.files) ? result.files : []
  if (!files.length) throw new Error('宿主没有返回可导出的图片。')
  return files
}

async function previewActiveTask() {
  const task = activeTask()
  if (!task) {
    setMessage('没有可预览的生成任务。', true)
    return
  }
  const blockingError = taskHasBlockingErrors(task)
  if (blockingError) {
    setMessage(blockingError, true)
    renderPreflight()
    return
  }
  try {
    const files = await exportTaskImages(task)
    renderExportedPreview(files, task.name)
    setMessage(`已生成 ${files.length} 张真实预览。`)
  } catch (error) {
    setMessage(error instanceof Error ? error.message : '预览失败。', true)
  }
}

async function exportActiveTask() {
  const task = activeTask()
  if (!task) {
    setMessage('没有可导出的生成任务。', true)
    return
  }
  const blockingError = taskHasBlockingErrors(task)
  if (blockingError) {
    setMessage(blockingError, true)
    renderPreflight()
    return
  }
  try {
    const files = await exportTaskImages(task)
    renderExportedPreview(files, task.name)
    downloadExportedFiles(files, task.name)
    setMessage(`已导出当前任务：${files.length} 张图片。`)
  } catch (error) {
    setMessage(error instanceof Error ? error.message : '导出失败。', true)
  }
}

async function exportAllTasks() {
  if (!state.tasks.length) {
    setMessage('没有可导出的生成任务。', true)
    return
  }
  try {
    let count = 0
    const allZipEntries: Record<string, Uint8Array> = {}
    for (const task of state.tasks) {
      const blockingError = taskHasBlockingErrors(task)
      if (blockingError) throw new Error(`${task.name}：${blockingError}`)
      const files = await exportTaskImages(task)
      if (els.organizeByTaskInput.checked) {
        for (const file of files) {
          allZipEntries[exportPathForImage({
            fileName: file.fileName,
            taskName: task.name,
            organizeByTask: true
          })] = base64ToBytes(file.base64)
        }
      } else {
        downloadExportedFiles(files, task.name)
      }
      count += files.length
    }
    if (els.organizeByTaskInput.checked) {
      downloadBlob(new Blob([zipSync(allZipEntries)], { type: 'application/zip' }), '智能替换批量导出.zip')
    }
    render()
    setMessage(`已导出全部任务：${count} 张图片。`)
  } catch (error) {
    setMessage(error instanceof Error ? error.message : '导出全部失败。', true)
  }
}

async function renderTemplateThumbnails() {
  if (!selectedBoardIds().length) {
    els.renderPreviewList.innerHTML = ''
    return
  }
  const files = await request<{ files?: ExportedImageFile[] }>('export.imagesBatch', {
    boardIds: selectedBoardIds(),
    format: 'png',
    scale: 0.5,
    taskName: '模板检查'
  })
  renderExportedPreview(Array.isArray(files.files) ? files.files : [], '模板检查')
}

function renderExportedPreview(files: ExportedImageFile[], taskName: string) {
  els.renderPreviewList.innerHTML = files.map((file) => `
    <figure class="render-preview">
      <img src="data:${escapeAttr(file.mime)};base64,${escapeAttr(file.base64)}" alt="${escapeAttr(file.boardName)}" />
      <figcaption>${escapeHtml(taskName)} / ${escapeHtml(file.boardName)}</figcaption>
    </figure>
  `).join('')
  els.previewBoard.classList.toggle('is-hidden', !els.showAnnotationsInput.checked)
}

function downloadExportedFiles(files: ExportedImageFile[], taskName: string) {
  if (!els.organizeByTaskInput.checked) {
    for (const file of files) {
      downloadBlob(base64ToBlob(file.base64, file.mime), file.fileName)
    }
    return
  }
  const entries: Record<string, Uint8Array> = {}
  for (const file of files) {
    entries[exportPathForImage({
      fileName: file.fileName,
      taskName,
      organizeByTask: true
    })] = base64ToBytes(file.base64)
  }
  const bytes = zipSync(entries)
  downloadBlob(new Blob([bytes], { type: 'application/zip' }), `${safeFileSegment(taskName || '任务')}.zip`)
}

function downloadWorkbook() {
  const fields = replacementFields()
  const rows = [['任务名', '模板', ...fields.map((field) => field.name)]]
  for (const task of state.tasks) {
    rows.push([task.name, task.template, ...fields.map((field) => task.values[field.id] || '')])
  }
  const bytes = serializeWorkbook(rows)
  downloadBlob(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), '智能替换任务模板.xlsx')
}

async function importRows(file: File) {
  const bytes = await file.arrayBuffer()
  const rows = file.name.toLowerCase().endsWith('.csv')
    ? parseCsvRows(new TextDecoder().decode(bytes))
    : parseWorkbook(bytes)
  state.tasks = buildGenerationTasksFromRows({
    rows,
    fields: state.fields,
    selectedBoardIds: selectedBoardIds()
  })
  state.activeTaskId = state.tasks[0]?.id
  render()
}

function pasteTaskFromText() {
  const text = window.prompt('粘贴严格键值对，例如：\n学校名称：XX大学\n活动时间：2026年7月20日')
  if (!text) return
  const task = parsePastedGenerationTask({
    text,
    fields: state.fields,
    selectedBoardIds: selectedBoardIds(),
    index: state.tasks.length + 1
  })
  state.tasks.push(task)
  state.activeTaskId = task.id
  render()
  setMessage('已从粘贴内容创建 1 个生成任务。')
}

async function saveActiveFieldSettings() {
  const field = activeField()
  if (!field) {
    setMessage('没有可保存的字段。', true)
    return
  }
  try {
    const aliases = els.fieldAliasesInput.value
      .split(/[，,]/)
      .map((value) => value.trim())
      .filter(Boolean)
    const scan = await request<ReplacementFieldScanResult>('document.updateReplacementField', {
      fieldId: field.id,
      name: els.fieldNameInput.value.trim() || field.name,
      aliases,
      required: els.fieldRequiredInput.checked
    })
    state.fields = scan.fields || state.fields
    state.previews = scan.previews || state.previews
    if (scan.boards) {
      state.boards = scan.boards.map((board) => ({
        ...board,
        selected: state.boards.find((item) => item.id === board.id)?.selected ?? board.selected
      }))
    }
    state.activeFieldId = field.id
    render()
    setMessage('字段设置已保存。')
  } catch (error) {
    setMessage(error instanceof Error ? error.message : '字段设置保存失败。', true)
  }
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

function base64ToBlob(base64: string, mime: string): Blob {
  return new Blob([base64ToBytes(base64)], { type: mime })
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index)
  return bytes
}

function typeLabel(type: FieldType) {
  if (type === 'text') return '文本'
  if (type === 'logo') return 'Logo'
  if (type === 'qrcode') return '二维码'
  return '图片'
}

function fieldName(fieldId: string) {
  return state.fields.find((field) => field.id === fieldId)?.name || fieldId
}

function fieldType(fieldId: string) {
  return state.fields.find((field) => field.id === fieldId)?.type || 'text'
}

function safeFileSegment(value: string): string {
  const normalized = value
    .replace(/[/\\]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
  return normalized || '导出'
}

function escapeHtml(value: unknown) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] || char)
}

function escapeAttr(value: unknown) {
  return escapeHtml(value)
}

els.refreshButton.addEventListener('click', () => void refreshAll().catch((error) => setMessage(error instanceof Error ? error.message : '刷新失败。', true)))
els.addTaskButton.addEventListener('click', () => {
  const task = createTask(state.tasks.length + 1)
  state.tasks.push(task)
  state.activeTaskId = task.id
  render()
})
els.pasteButton.addEventListener('click', pasteTaskFromText)
els.saveFieldButton.addEventListener('click', () => void saveActiveFieldSettings())
els.previewTaskButton.addEventListener('click', () => void previewActiveTask())
els.applyButton.addEventListener('click', () => void applyActiveRow())
els.exportTaskButton.addEventListener('click', () => void exportActiveTask())
els.exportAllButton.addEventListener('click', () => void exportAllTasks())
els.showAnnotationsInput.addEventListener('change', () => {
  els.previewBoard.classList.toggle('is-hidden', !els.showAnnotationsInput.checked)
})
els.downloadButton.addEventListener('click', downloadWorkbook)
els.importButton.addEventListener('click', () => els.importInput.click())
els.importInput.addEventListener('change', () => {
  const file = els.importInput.files?.[0]
  els.importInput.value = ''
  if (file) void importRows(file).catch((error) => setMessage(error instanceof Error ? error.message : '导入失败。', true))
})

void refreshAll().catch((error) => setMessage(error instanceof Error ? error.message : '插件初始化失败。', true))
