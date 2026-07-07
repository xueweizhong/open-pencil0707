import {
  appSettingsStorageKey,
  createDefaultAppSettings,
  createDirectorySettingsFromStorageRoot,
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
      uiScalePercent:
        typeof parsed.uiScalePercent === 'number' && Number.isFinite(parsed.uiScalePercent)
          ? Math.max(75, Math.min(150, Math.round(parsed.uiScalePercent)))
          : defaults.uiScalePercent,
      profile: { ...defaults.profile, ...parsed.profile },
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
