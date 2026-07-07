import { parseCsvRows, parseWorkbook, serializeWorkbook } from './workbook'
import { emitTo, listen } from '@tauri-apps/api/event'

type FieldType = 'text' | 'logo' | 'qrcode' | 'image'

type ReplacementFieldDefinition = {
  id: string
  name: string
  type: FieldType
  replacement?: { enabled?: boolean }
}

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
}

type TemplateSummary = { folderName: string; name: string }
type LogoSummary = { relativePath: string; displayName: string }
type ReplacementRow = { id: string; name: string; template: string; values: Record<string, string> }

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
  templates: TemplateSummary[]
  logos: LogoSummary[]
  rows: ReplacementRow[]
  activeFieldId?: string
  activeRowId?: string
} = {
  fields: [],
  previews: [],
  templates: [],
  logos: [],
  rows: []
}

const els = {
  status: readElement('status'),
  fieldCount: readElement('fieldCount'),
  fieldList: readElement('fieldList'),
  previewInfo: readElement('previewInfo'),
  previewBoard: readElement('previewBoard'),
  rowsTable: readElement('rowsTable') as HTMLTableElement,
  templateSelect: readElement('templateSelect') as HTMLSelectElement,
  logoInfo: readElement('logoInfo'),
  message: readElement('message'),
  refreshButton: readElement('refreshButton') as HTMLButtonElement,
  addRowButton: readElement('addRowButton') as HTMLButtonElement,
  downloadButton: readElement('downloadButton') as HTMLButtonElement,
  importButton: readElement('importButton') as HTMLButtonElement,
  importInput: readElement('importInput') as HTMLInputElement,
  applyButton: readElement('applyButton') as HTMLButtonElement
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
  return state.fields.filter((field) => field.replacement?.enabled !== false)
}

function createRow(index: number): ReplacementRow {
  return {
    id: `row-${Date.now().toString(36)}-${index}`,
    name: `第 ${index} 行`,
    template: '',
    values: {}
  }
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
  state.templates = Array.isArray(templates) ? templates : []
  state.logos = Array.isArray(logos) ? logos : []
  state.activeFieldId = state.activeFieldId || replacementFields()[0]?.id
  if (!state.rows.length) state.rows.push(createRow(1))
  els.status.textContent = '已连接宿主'
  render()
}

function render() {
  renderFields()
  renderPreview()
  renderTemplates()
  renderRows()
  els.logoInfo.textContent = `Logo 库：${state.logos.length}`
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
  })
}

function renderPreview() {
  const previews = state.activeFieldId
    ? state.previews.filter((preview) => preview.fieldId === state.activeFieldId)
    : state.previews
  els.previewInfo.textContent = `${previews.length} 个标注`
  els.previewBoard.innerHTML = ''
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
    marker.style.left = `${24 + (item.bounds.x - minX) * scale}px`
    marker.style.top = `${24 + (item.bounds.y - minY) * scale}px`
    marker.style.width = `${Math.max(8, item.bounds.width * scale)}px`
    marker.style.height = `${Math.max(8, item.bounds.height * scale)}px`
    marker.innerHTML = `<span>${escapeHtml(fieldName(item.fieldId))}</span>`
    els.previewBoard.appendChild(marker)
  }
}

function renderTemplates() {
  els.templateSelect.innerHTML = [
    '<option value="">当前文件</option>',
    ...state.templates.map((template) => `<option value="${escapeAttr(template.folderName)}">${escapeHtml(template.name || template.folderName)}</option>`)
  ].join('')
}

function renderRows() {
  const fields = replacementFields()
  const headers = [
    '<th style="width:56px">序号</th>',
    '<th style="width:150px">页面名称</th>',
    '<th style="width:160px">模板</th>',
    ...fields.map((field) => `<th>${escapeHtml(field.name)}</th>`)
  ]
  const body = state.rows.map((row, index) => `
    <tr data-row-id="${escapeAttr(row.id)}" class="${row.id === state.activeRowId ? 'is-active' : ''}">
      <td>${index + 1}</td>
      <td><input data-cell="name" value="${escapeAttr(row.name)}" /></td>
      <td><select data-cell="template">${templateOptions(row.template)}</select></td>
      ${fields.map((field) => `<td><input data-cell="${escapeAttr(field.id)}" value="${escapeAttr(row.values[field.id] || '')}" /></td>`).join('')}
    </tr>
  `).join('')
  els.rowsTable.innerHTML = `<thead><tr>${headers.join('')}</tr></thead><tbody>${body}</tbody>`
  els.rowsTable.querySelectorAll<HTMLTableRowElement>('tr[data-row-id]').forEach((tr) => {
    const row = state.rows.find((item) => item.id === tr.dataset.rowId)
    if (!row) return
    tr.addEventListener('pointerdown', () => {
      state.activeRowId = row.id
      renderRows()
    })
    tr.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select').forEach((input) => {
      input.addEventListener('input', () => {
        const cell = input.dataset.cell
        if (cell === 'name') row.name = input.value
        else if (cell === 'template') row.template = input.value
        else if (cell) row.values[cell] = input.value
      })
    })
  })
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
  const row = state.rows.find((item) => item.id === state.activeRowId) || state.rows[0]
  if (!row) {
    setMessage('没有可应用的替换行。', true)
    return
  }
  try {
    const scan = await request<ReplacementFieldScanResult>('document.applyReplacementRow', { values: row.values })
    state.fields = scan.fields || state.fields
    state.previews = scan.previews || state.previews
    render()
    setMessage('已应用到当前画布。')
  } catch (error) {
    setMessage(error instanceof Error ? error.message : '应用失败。', true)
  }
}

function downloadWorkbook() {
  const fields = replacementFields()
  const rows = [['页面名称', '模板', ...fields.map((field) => field.name)]]
  for (const row of state.rows) {
    rows.push([row.name, row.template, ...fields.map((field) => row.values[field.id] || '')])
  }
  const bytes = serializeWorkbook(rows)
  downloadBlob(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), '智能替换.xlsx')
}

async function importRows(file: File) {
  const bytes = await file.arrayBuffer()
  const rows = file.name.toLowerCase().endsWith('.csv')
    ? parseCsvRows(new TextDecoder().decode(bytes))
    : parseWorkbook(bytes)
  const [header = [], ...body] = rows
  const fields = replacementFields()
  const fieldByName = new Map(fields.map((field) => [field.name, field]))
  state.rows = body.map((cells, index) => {
    const row = createRow(index + 1)
    row.name = cells[0] || row.name
    row.template = cells[1] || ''
    header.forEach((name, columnIndex) => {
      const field = fieldByName.get(name)
      if (field) row.values[field.id] = cells[columnIndex] || ''
    })
    return row
  })
  renderRows()
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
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

function escapeHtml(value: unknown) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] || char)
}

function escapeAttr(value: unknown) {
  return escapeHtml(value)
}

els.refreshButton.addEventListener('click', () => void refreshAll().catch((error) => setMessage(error instanceof Error ? error.message : '刷新失败。', true)))
els.addRowButton.addEventListener('click', () => {
  state.rows.push(createRow(state.rows.length + 1))
  renderRows()
})
els.applyButton.addEventListener('click', () => void applyActiveRow())
els.downloadButton.addEventListener('click', downloadWorkbook)
els.importButton.addEventListener('click', () => els.importInput.click())
els.importInput.addEventListener('change', () => {
  const file = els.importInput.files?.[0]
  els.importInput.value = ''
  if (file) void importRows(file).catch((error) => setMessage(error instanceof Error ? error.message : '导入失败。', true))
})

void refreshAll().catch((error) => setMessage(error instanceof Error ? error.message : '插件初始化失败。', true))
