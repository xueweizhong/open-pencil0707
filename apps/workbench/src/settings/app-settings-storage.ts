import {
  appSettingsStorageKey,
  createDefaultAppSettings,
  createDirectorySettingsFromStorageRoot,
  defaultProfileStatus,
  type AppDirectoryKey,
  type AppDirectorySetting,
  type AppSettings,
  type AppStorageRootSetting,
} from './app-settings-types';

export const appSettingsChangedEventName = 'gaotuya-template-designer-v2-app-settings-changed';

function getBrowserStorage() {
  if (typeof window === 'undefined') return undefined;
  return window.localStorage;
}

function readAISettings(
  value: Partial<AppSettings>['editor'] | undefined,
  defaults: AppSettings['editor']['ai'],
): AppSettings['editor']['ai'] {
  const ai = value?.ai;
  return {
    providerID: typeof ai?.providerID === 'string' ? ai.providerID : defaults.providerID,
    apiKey: typeof ai?.apiKey === 'string' ? ai.apiKey : defaults.apiKey,
    modelID: typeof ai?.modelID === 'string' ? ai.modelID : defaults.modelID,
    customBaseURL: typeof ai?.customBaseURL === 'string' ? ai.customBaseURL : defaults.customBaseURL,
    customModelID: typeof ai?.customModelID === 'string' ? ai.customModelID : defaults.customModelID,
    customAPIType:
      ai?.customAPIType === 'completions' || ai?.customAPIType === 'responses'
        ? ai.customAPIType
        : defaults.customAPIType,
    maxOutputTokens:
      typeof ai?.maxOutputTokens === 'number' && Number.isFinite(ai.maxOutputTokens)
        ? Math.max(1024, Math.min(128000, Math.round(ai.maxOutputTokens)))
        : defaults.maxOutputTokens,
  };
}

function readProfileSettings(
  value: Partial<AppSettings>['profile'] | undefined,
  defaults: AppSettings['profile'],
): AppSettings['profile'] {
  const department = value?.department === 'OpenPencil 工作台' ? defaultProfileStatus : value?.department;
  return {
    ...defaults,
    ...value,
    department: typeof department === 'string' ? department : defaults.department,
  };
}

function readUiScalePercent(value: unknown, defaults: AppSettings): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return defaults.uiScalePercent;
  return Math.max(75, Math.min(150, Math.round(value)));
}

export function readAppSettings(storage = getBrowserStorage()): AppSettings {
  if (!storage) return createDefaultAppSettings();
  const raw = storage.getItem(appSettingsStorageKey);
  if (!raw) return createDefaultAppSettings();

  try {
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    if (parsed.version !== 1 || !parsed.directories) return createDefaultAppSettings();
    const defaults = createDefaultAppSettings(parsed.themeMode);
    const storageRoot = { ...defaults.storageRoot, ...parsed.storageRoot };
    const derivedDirectories = createDirectorySettingsFromStorageRoot(storageRoot);
    const directories = {
      ...derivedDirectories,
      ...Object.fromEntries(
        Object.entries(parsed.directories)
          .filter(([key]) => key in derivedDirectories)
          .map(([key, value]) => [
            key,
            {
              ...derivedDirectories[key as AppDirectoryKey],
              ...(value as Partial<AppDirectorySetting>),
            },
          ]),
      ),
    } as AppSettings['directories'];

    return {
      ...defaults,
      themeMode: parsed.themeMode ?? defaults.themeMode,
      closeWindowBehavior:
        parsed.closeWindowBehavior === 'hideToTray' || parsed.closeWindowBehavior === 'quitApp'
          ? parsed.closeWindowBehavior
          : defaults.closeWindowBehavior,
      uiScalePercent: readUiScalePercent(parsed.uiScalePercent, defaults),
      editor: {
        ...defaults.editor,
        ...parsed.editor,
        autosaveEnabled:
          typeof parsed.editor?.autosaveEnabled === 'boolean'
            ? parsed.editor.autosaveEnabled
            : defaults.editor.autosaveEnabled,
        ai: readAISettings(parsed.editor, defaults.editor.ai),
      },
      profile: readProfileSettings(parsed.profile, defaults.profile),
      logo: { ...defaults.logo, ...parsed.logo },
      storageRoot,
      directories,
    };
  } catch {
    return createDefaultAppSettings();
  }
}

export function writeAppSettings(settings: AppSettings, storage = getBrowserStorage()) {
  if (!storage) return;
  storage.setItem(appSettingsStorageKey, JSON.stringify(settings));
  if (storage === getBrowserStorage()) {
    window.dispatchEvent(new CustomEvent(appSettingsChangedEventName, { detail: settings }));
  }
}

export function updateAppStorageRootSetting(
  settings: AppSettings,
  patch: Partial<Omit<AppStorageRootSetting, 'key' | 'label' | 'description'>>,
): AppSettings {
  const storageRoot = { ...settings.storageRoot, ...patch };
  const derivedDirectories = createDirectorySettingsFromStorageRoot(storageRoot);
  const previousDerivedDirectories = createDirectorySettingsFromStorageRoot(settings.storageRoot);
  const previousPlugins = settings.directories.plugins;
  const hasCustomPluginsDirectory =
    Boolean(previousPlugins.displayPath) && previousPlugins.displayPath !== previousDerivedDirectories.plugins.displayPath;

  return {
    ...settings,
    storageRoot,
    directories: {
      ...derivedDirectories,
      plugins: hasCustomPluginsDirectory ? previousPlugins : derivedDirectories.plugins,
    },
  };
}

export function updateAppDirectorySetting(
  settings: AppSettings,
  key: AppDirectoryKey,
  patch: Partial<Omit<AppDirectorySetting, 'key' | 'label' | 'description' | 'subdirectoryName'>>,
): AppSettings {
  return {
    ...settings,
    directories: {
      ...settings.directories,
      [key]: {
        ...settings.directories[key],
        ...patch,
      },
    },
  };
}
