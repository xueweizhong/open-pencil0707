export interface LocalPluginSummary {
  id: string
  name: string
  version: string
  description?: string
  entryUrlPath: string
  devUrl?: string
  icon?: string
  capabilities: string[]
  window: {
    width: number
    height: number
    resizable: boolean
  }
}

export interface LocalPluginScanError {
  folderName: string
  message: string
}

export interface LocalPluginScanResult {
  plugins: LocalPluginSummary[]
  errors: LocalPluginScanError[]
}
