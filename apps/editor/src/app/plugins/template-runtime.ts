import { requestDesktopHost } from '@/app/desktop-host/bridge'

export interface LocalTemplateSummary {
  folderName: string
  name: string
}

export async function listLocalTemplates(): Promise<LocalTemplateSummary[]> {
  try {
    return await requestDesktopHost<LocalTemplateSummary[]>('listDesignProjects')
  } catch {
    return []
  }
}
