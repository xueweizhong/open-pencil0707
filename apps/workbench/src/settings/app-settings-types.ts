export const appSettingsStorageKey = 'gaotuya-template-designer-v2-app-settings';

export type AppThemeMode = 'light' | 'dark' | 'auto';
export type AppResolvedTheme = 'light' | 'dark';
export type CloseWindowBehavior = 'hideToTray' | 'quitApp';
export type AppStorageRootKey = 'workspaceRoot';
export type AppDirectoryKey = 'designFiles' | 'logos' | 'aiStudio' | 'materials' | 'plugins';

export interface AppDirectorySetting {
  key: AppDirectoryKey;
  label: string;
  description: string;
  subdirectoryName: string;
  displayPath: string;
  provider: 'unset' | 'browser-file-system-access' | 'desktop-provider';
  updatedAt?: string;
}

export interface AppStorageRootSetting {
  key: AppStorageRootKey;
  label: string;
  description: string;
  displayPath: string;
  provider: 'unset' | 'browser-file-system-access' | 'desktop-provider';
  updatedAt?: string;
}

export interface AppSettings {
  version: 1;
  themeMode: AppThemeMode;
  closeWindowBehavior: CloseWindowBehavior;
  uiScalePercent: number;
  editor: {
    autosaveEnabled: boolean;
    ai: {
      providerID: string;
      apiKey: string;
      modelID: string;
      customBaseURL: string;
      customModelID: string;
      customAPIType: 'completions' | 'responses';
      maxOutputTokens: number;
    };
  };
  profile: {
    avatarDataUrl: string;
    fullName: string;
    department: string;
  };
  logo: {
    bridgeLogoDataUrl: string;
  };
  storageRoot: AppStorageRootSetting;
  directories: Record<AppDirectoryKey, AppDirectorySetting>;
}

export const profileStatusOptions = ['今天也要加油鸭', '专注创作中', '灵感加载中', '正在做设计', '先喝口水再画'] as const;
export const defaultProfileStatus = profileStatusOptions[0];
export const defaultUiScalePercent = 85;

export const appStorageRootDefinition = {
  key: 'workspaceRoot',
  label: '搞图鸭工作目录',
  description: '选择一次后，软件会在这个目录内自动管理设计文件、Logo、AI Studio 生图结果和我的素材。',
} satisfies Pick<AppStorageRootSetting, 'key' | 'label' | 'description'>;

export const appDirectoryDefinitions = [
  {
    key: 'designFiles',
    label: '设计文件',
    description: '保存 OpenPencil 文档、草稿和未来的 .gaotuya 项目包。',
    subdirectoryName: '设计模板',
  },
  {
    key: 'logos',
    label: 'Logo',
    description: '保存线上下载和用户导入的 Logo 资源。',
    subdirectoryName: 'Logo',
  },
  {
    key: 'aiStudio',
    label: 'AI Studio 生图结果',
    description: '保存 AI Studio 的文生图、图生图、局部重绘等生成结果。',
    subdirectoryName: 'AI Studio 生图结果',
  },
  {
    key: 'materials',
    label: '我的素材',
    description: '保存手动添加的图片、字体、贴纸和常用素材。',
    subdirectoryName: '我的素材',
  },
  {
    key: 'plugins',
    label: '插件',
    description: '保存本地插件包，插件更新后不需要重新打包主软件。',
    subdirectoryName: '插件',
  },
] satisfies Array<Pick<AppDirectorySetting, 'key' | 'label' | 'description' | 'subdirectoryName'>>;

export function createDirectorySettingsFromStorageRoot(
  storageRoot: Pick<AppStorageRootSetting, 'displayPath' | 'provider' | 'updatedAt'>,
): Record<AppDirectoryKey, AppDirectorySetting> {
  return Object.fromEntries(
    appDirectoryDefinitions.map((definition) => [
      definition.key,
      {
        ...definition,
        displayPath: storageRoot.displayPath ? `${storageRoot.displayPath}/${definition.subdirectoryName}` : '',
        provider: storageRoot.displayPath ? storageRoot.provider : 'unset',
        updatedAt: storageRoot.updatedAt,
      },
    ]),
  ) as Record<AppDirectoryKey, AppDirectorySetting>;
}

export function createDefaultAppSettings(themeMode: AppThemeMode = 'auto'): AppSettings {
  const storageRoot: AppStorageRootSetting = {
    ...appStorageRootDefinition,
    displayPath: '',
    provider: 'unset',
  };

  return {
    version: 1,
    themeMode,
    closeWindowBehavior: 'hideToTray',
    uiScalePercent: defaultUiScalePercent,
    editor: {
      autosaveEnabled: false,
      ai: {
        providerID: 'openrouter',
        apiKey: '',
        modelID: 'anthropic/claude-sonnet-4.6',
        customBaseURL: '',
        customModelID: '',
        customAPIType: 'completions',
        maxOutputTokens: 16384,
      },
    },
    profile: {
      avatarDataUrl: '',
      fullName: '搞图鸭',
      department: defaultProfileStatus,
    },
    logo: {
      bridgeLogoDataUrl: '',
    },
    storageRoot,
    directories: createDirectorySettingsFromStorageRoot(storageRoot),
  };
}
