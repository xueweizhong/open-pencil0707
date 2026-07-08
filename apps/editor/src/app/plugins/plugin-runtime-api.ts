import type { LocalPluginSummary } from './local-plugin-types'
import type { PluginRuntimeApi } from './plugin-host-messages'

export interface PluginRuntimeApiContext {
  plugin: LocalPluginSummary
  getDocumentSummary?: () => unknown
  getCurrentDocument?: () => unknown
  scanReplacementFields?: () => unknown
  updateReplacementField?: (settings: PluginReplacementFieldSettings) => unknown
  applyReplacementRow?: (values: Record<string, string>) => unknown
  exportImagesBatch?: (request: PluginImageBatchExportRequest) => unknown
  listLogoLibrary?: () => unknown
  readLogoAsset?: (relativePath: string) => unknown
  listTemplates?: () => unknown
  readTemplateDocument?: (folderName: string) => unknown
  notify?: (kind: PluginNotificationKind, payload: Record<string, unknown>) => void
}

export interface PluginImageBatchExportRequest {
  boardIds: string[]
  format: 'png' | 'jpg'
  scale: number
  taskName?: string
  replacementValues?: Record<string, string>
}

export interface PluginReplacementFieldSettings {
  fieldId: string
  name?: string
  aliases?: string[]
  required?: boolean
}

type PluginNotificationKind = 'success' | 'error' | 'warning' | 'info'
type UnknownRecord = { [key: string]: unknown }
type PluginMethodHandler = (payload: unknown) => unknown

const methodCapabilities: Record<string, string | undefined> = {
  ping: undefined,
  'document.summary': 'document.read',
  'document.getCurrent': 'document.read',
  'document.replacementFields': 'document.replacementFields',
  'document.scanReplacementFields': 'document.replacementFields',
  'document.updateReplacementField': 'document.replacementFields',
  'document.applyReplacementRow': 'document.write',
  'logoLibrary.list': 'logoLibrary.read',
  'logoLibrary.read': 'assets.read',
  'templates.list': 'templates.read',
  'templates.readDocument': 'templates.read',
  'export.imagesBatch': 'export.image',
  'notifications.show': 'notifications.show',
  'notifications.success': 'notifications.show',
  'notifications.error': 'notifications.show',
  'notifications.warning': 'notifications.show',
  'notifications.info': 'notifications.show'
}

export function createPluginRuntimeApi(context: PluginRuntimeApiContext): PluginRuntimeApi {
  const capabilitySet = new Set(context.plugin.capabilities)
  const handlers: Partial<Record<string, PluginMethodHandler>> = {
    ping: () => ({ ok: true }),
    'document.summary': () => callRequired(context.getDocumentSummary, '当前宿主不支持读取文档摘要。'),
    'document.getCurrent': () => callRequired(context.getCurrentDocument, '当前宿主不支持读取当前文档。'),
    'document.replacementFields': () =>
      callRequired(context.scanReplacementFields, '当前宿主不支持扫描替换字段。'),
    'document.scanReplacementFields': () =>
      callRequired(context.scanReplacementFields, '当前宿主不支持扫描替换字段。'),
    'document.updateReplacementField': (payload) =>
      callRequiredWithInput(
        context.updateReplacementField,
        readReplacementFieldSettings(payload),
        '当前宿主不支持更新替换字段。'
      ),
    'document.applyReplacementRow': (payload) =>
      callRequiredWithInput(
        context.applyReplacementRow,
        readApplyReplacementRowValues(payload),
        '当前宿主不支持应用替换行。'
      ),
    'logoLibrary.list': () => callRequired(context.listLogoLibrary, '当前宿主不支持读取 Logo 库。'),
    'logoLibrary.read': (payload) =>
      callRequiredWithInput(
        context.readLogoAsset,
        readLogoRelativePath(payload),
        '当前宿主不支持读取 Logo 资源。'
      ),
    'templates.list': () => (context.listTemplates ? context.listTemplates() : []),
    'templates.readDocument': (payload) =>
      callRequiredWithInput(
        context.readTemplateDocument,
        readTemplateFolderName(payload),
        '当前宿主暂不支持读取本地模板文档。'
      ),
    'export.imagesBatch': (payload) =>
      callRequiredWithInput(
        context.exportImagesBatch,
        readImageBatchExportRequest(payload),
        '当前宿主暂不支持批量导出图片。'
      ),
    'notifications.show': (payload) => {
      context.notify?.('info', readNotificationPayload(payload, false))
      return { ok: true }
    },
    'notifications.success': (payload) => notifyWithMethod(context, 'notifications.success', payload),
    'notifications.error': (payload) => notifyWithMethod(context, 'notifications.error', payload),
    'notifications.warning': (payload) => notifyWithMethod(context, 'notifications.warning', payload),
    'notifications.info': (payload) => notifyWithMethod(context, 'notifications.info', payload)
  }

  return {
    async invoke(method, payload) {
      const handler = handlers[method]
      const requiredCapability = methodCapabilities[method]
      if (!(method in methodCapabilities) || !handler) {
        throw new Error(`未知插件方法：${method}`)
      }
      if (requiredCapability && !capabilitySet.has(requiredCapability)) {
        throw new Error(`插件缺少能力：${requiredCapability}`)
      }

      return handler(payload)
    }
  }
}

function notifyWithMethod(
  context: PluginRuntimeApiContext,
  method: string,
  payload: unknown
): { ok: true } {
  context.notify?.(readNotificationKind(method), readNotificationPayload(payload, true))
  return { ok: true }
}

function callRequired(callback: (() => unknown) | undefined, message: string) {
  if (!callback) throw new Error(message)
  return callback()
}

function callRequiredWithInput<T>(
  callback: ((input: T) => unknown) | undefined,
  input: T,
  message: string
) {
  if (!callback) throw new Error(message)
  return callback(input)
}

function readApplyReplacementRowValues(payload: unknown): Record<string, string> {
  const input = readPayloadRecord(payload, '替换行参数必须是对象。')
  const values = input.values
  if (typeof values !== 'object' || values === null || Array.isArray(values)) {
    throw new Error('values 必须是字段 ID 到内容的对象。')
  }
  return Object.fromEntries(
    Object.entries(values).map(([fieldId, value]) => [fieldId, typeof value === 'string' ? value : String(value ?? '')])
  )
}

function readReplacementFieldSettings(payload: unknown): PluginReplacementFieldSettings {
  const input = readPayloadRecord(payload, '字段设置参数必须是对象。')
  if (typeof input.fieldId !== 'string' || !input.fieldId.trim()) {
    throw new Error('fieldId 不能为空。')
  }
  return {
    fieldId: input.fieldId,
    name: typeof input.name === 'string' && input.name.trim() ? input.name.trim() : undefined,
    aliases: Array.isArray(input.aliases)
      ? input.aliases.filter((alias): alias is string => typeof alias === 'string' && alias.trim().length > 0)
      : undefined,
    required: typeof input.required === 'boolean' ? input.required : undefined
  }
}

function readLogoRelativePath(payload: unknown): string {
  const input = readPayloadRecord(payload, '读取 Logo 参数必须是对象。')
  if (typeof input.relativePath !== 'string' || !input.relativePath.trim()) {
    throw new Error('relativePath 不能为空。')
  }
  return input.relativePath
}

function readTemplateFolderName(payload: unknown): string {
  const input = readPayloadRecord(payload, '读取模板参数必须是对象。')
  if (typeof input.folderName !== 'string' || !input.folderName.trim()) {
    throw new Error('folderName 不能为空。')
  }
  return input.folderName
}

function readImageBatchExportRequest(payload: unknown): PluginImageBatchExportRequest {
  const input = readPayloadRecord(payload, '批量导出参数必须是对象。')
  if (!Array.isArray(input.boardIds) || input.boardIds.some((id) => typeof id !== 'string' || !id.trim())) {
    throw new Error('boardIds 必须是非空字符串数组。')
  }
  const format = input.format === 'jpg' ? 'jpg' : 'png'
  const scale = typeof input.scale === 'number' && Number.isFinite(input.scale)
    ? Math.max(0.1, Math.min(8, input.scale))
    : 1
  return {
    boardIds: input.boardIds,
    format,
    scale,
    taskName: typeof input.taskName === 'string' && input.taskName.trim() ? input.taskName : undefined,
    replacementValues: isUnknownRecord(input.replacementValues)
      ? Object.fromEntries(
        Object.entries(input.replacementValues).map(([fieldId, value]) => [
          fieldId,
          typeof value === 'string' ? value : String(value ?? '')
        ])
      )
      : undefined
  }
}

function isUnknownRecord(payload: unknown): payload is UnknownRecord {
  return typeof payload === 'object' && payload !== null && !Array.isArray(payload)
}

function readPayloadRecord(payload: unknown, errorMessage: string): UnknownRecord {
  if (!isUnknownRecord(payload)) {
    throw new Error(errorMessage)
  }
  return payload
}

function readNotificationKind(method: string): PluginNotificationKind {
  const kind = method.split('.')[1]
  if (kind === 'success' || kind === 'error' || kind === 'warning' || kind === 'info') return kind
  throw new Error(`未知通知类型：${kind}`)
}

function readNotificationPayload(payload: unknown, requireTitle: boolean): UnknownRecord {
  if (!isUnknownRecord(payload)) {
    throw new Error('通知参数必须是对象。')
  }
  if (requireTitle && (typeof payload.title !== 'string' || !payload.title.trim())) {
    throw new Error('通知 title 不能为空。')
  }
  return payload
}
