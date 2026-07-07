import { useEffect, useMemo, useRef, useState, type CSSProperties, type ChangeEvent } from 'react';
import {
  ChevronDown,
  FolderOpen,
  HardDrive,
  Laptop,
  MessageCircleMore,
  Moon,
  Palette,
  Power,
  RefreshCw,
  ShieldMinus,
  SunMedium,
  Upload,
  UserCircle,
} from 'lucide-react';
import appPackage from '../../package.json';
import {
  appDirectoryDefinitions,
  createDirectorySettingsFromStorageRoot,
  type AppDirectoryKey,
  type AppSettings,
  type AppThemeMode,
  type CloseWindowBehavior,
} from './app-settings-types';
import {
  updateAppDirectorySetting,
  updateAppStorageRootSetting,
} from './app-settings-storage';
import { getDesktopRuntime } from './file-system-provider';

type SettingsSectionKey = 'profile' | 'storage-location' | 'appearance' | 'advanced';

const settingsSections = [
  { key: 'profile', label: '个人资料', icon: UserCircle },
  { key: 'storage-location', label: '存储位置', icon: HardDrive },
  { key: 'appearance', label: '外观', icon: Palette },
  { key: 'advanced', label: '高级', icon: RefreshCw },
] satisfies Array<{ key: SettingsSectionKey; label: string; icon: typeof UserCircle }>;

const themeOptions = [
  { value: 'light', label: '亮色模式', description: '适合白天和高亮环境', icon: SunMedium },
  { value: 'dark', label: '暗色模式', description: '适合夜间和低亮环境', icon: Moon },
  { value: 'auto', label: '跟随系统', description: '自动跟随系统主题切换', icon: Laptop },
] satisfies Array<{ value: AppThemeMode; label: string; description: string; icon: typeof Laptop }>;

const uiScalePresets = [90, 100, 110, 125];
const closeWindowOptions = [
  { value: 'hideToTray', label: '隐藏到后台', description: '点关闭后保留进程，可从托盘或 Dock 重新打开。', icon: ShieldMinus },
  { value: 'quitApp', label: '直接退出应用', description: '点关闭后结束应用和本地后台能力。', icon: Power },
] satisfies Array<{ value: CloseWindowBehavior; label: string; description: string; icon: typeof ShieldMinus }>;
const profileStatusOptions = ['今天也要加油鸭', '专注创作中', '灵感加载中', '正在做设计', '先喝口水再画'];
const feedbackUrl = 'https://alidocs.dingtalk.com/i/nodes/YQBnd5ExVEGealgmf0pEoM038yeZqMmz?utm_scene=team_space&iframeQuery=viewId%3DqvGDAH2%26sheetId%3DhERWDMS';

const releaseNotes = [
  {
    version: appPackage.version,
    date: '2026-07-07',
    items: [
      'OpenPencil 已接入为新的设计编辑器底座。',
      '工作台入口恢复旧版首页结构，并接入 AI Studio 子应用。',
      '全局设置恢复个人资料、存储位置、外观和高级设置。',
    ],
  },
  {
    version: '0.0.0-beta',
    date: '2026-07-05',
    items: [
      '全局设置页补齐个人资料、外观和版本信息结构。',
      '应用主题与 UI 缩放支持全局同步。',
    ],
  },
];

function defaultProfileAvatarAlt(name: string) {
  return name.trim() ? `${name.trim()}的头像` : '搞图鸭默认头像';
}

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function SettingsPage({
  settings,
  themeMode,
  onThemeModeChange,
  onSettingsChange,
}: {
  settings: AppSettings;
  themeMode: AppThemeMode;
  onThemeModeChange(nextMode: AppThemeMode): void;
  onSettingsChange(nextSettings: AppSettings): void;
}) {
  const [activeSection, setActiveSection] = useState<SettingsSectionKey>('profile');
  const [pickingKey, setPickingKey] = useState<'workspaceRoot' | AppDirectoryKey | null>(null);
  const [uiScaleDraftPercent, setUiScaleDraftPercent] = useState(settings.uiScalePercent);
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const bridgeLogoInputRef = useRef<HTMLInputElement | null>(null);
  const statusFieldRef = useRef<HTMLLabelElement | null>(null);
  const desktopRuntime = getDesktopRuntime();
  const canPickDirectory = Boolean(desktopRuntime?.pickDirectory);

  const configuredCount = useMemo(
    () => appDirectoryDefinitions.filter((definition) => settings.directories[definition.key].displayPath).length,
    [settings.directories],
  );

  useEffect(() => {
    setUiScaleDraftPercent(settings.uiScalePercent);
  }, [settings.uiScalePercent]);

  useEffect(() => {
    if (!statusMenuOpen) return;
    const closeStatusMenu = (event: MouseEvent) => {
      if (event.target instanceof Node && statusFieldRef.current?.contains(event.target)) return;
      setStatusMenuOpen(false);
    };
    document.addEventListener('mousedown', closeStatusMenu);
    return () => document.removeEventListener('mousedown', closeStatusMenu);
  }, [statusMenuOpen]);

  const persistSettings = (nextSettings: AppSettings) => {
    onSettingsChange(nextSettings);
  };

  const chooseDirectory = async (key: 'workspaceRoot' | AppDirectoryKey) => {
    if (!desktopRuntime?.pickDirectory) return;
    setPickingKey(key);
    try {
      const pickedDirectory = await desktopRuntime.pickDirectory(key);
      const now = new Date().toISOString();
      if (key === 'workspaceRoot') {
        persistSettings(
          updateAppStorageRootSetting(settings, {
            displayPath: pickedDirectory.displayPath,
            provider: pickedDirectory.provider,
            updatedAt: now,
          }),
        );
        return;
      }
      persistSettings(
        updateAppDirectorySetting(settings, key, {
          displayPath: pickedDirectory.displayPath,
          provider: pickedDirectory.provider,
          updatedAt: now,
        }),
      );
    } finally {
      setPickingKey(null);
    }
  };

  const clearStorageRoot = () => {
    persistSettings(
      updateAppStorageRootSetting(settings, {
        displayPath: '',
        provider: 'unset',
        updatedAt: undefined,
      }),
    );
  };

  const resetAppDirectoryToWorkspaceDefault = (key: AppDirectoryKey) => {
    const derivedDirectory = createDirectorySettingsFromStorageRoot(settings.storageRoot)[key];
    persistSettings(
      updateAppDirectorySetting(settings, key, {
        displayPath: derivedDirectory.displayPath,
        provider: derivedDirectory.provider,
        updatedAt: derivedDirectory.updatedAt,
      }),
    );
  };

  const updateThemeMode = (nextMode: AppThemeMode) => {
    onThemeModeChange(nextMode);
    persistSettings({ ...settings, themeMode: nextMode });
  };

  const updateUiScalePercent = (nextScale: number) => {
    persistSettings({
      ...settings,
      uiScalePercent: Math.max(75, Math.min(150, Math.round(nextScale))),
    });
  };

  const updateCloseWindowBehavior = (closeWindowBehavior: CloseWindowBehavior) => {
    persistSettings({
      ...settings,
      closeWindowBehavior,
    });
  };

  const commitUiScaleDraft = () => {
    updateUiScalePercent(uiScaleDraftPercent);
  };

  const updateProfileField = (field: 'fullName' | 'department', value: string) => {
    persistSettings({
      ...settings,
      profile: {
        ...settings.profile,
        [field]: value,
      },
    });
  };

  const selectProfileStatus = (status: string) => {
    updateProfileField('department', status);
    setStatusMenuOpen(false);
  };

  const handleAvatarChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const dataUrl = await readFileAsDataUrl(file);
    persistSettings({
      ...settings,
      profile: {
        ...settings.profile,
        avatarDataUrl: dataUrl,
      },
    });
    event.target.value = '';
  };

  const handleBridgeLogoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const dataUrl = await readFileAsDataUrl(file);
    persistSettings({
      ...settings,
      logo: {
        ...settings.logo,
        bridgeLogoDataUrl: dataUrl,
      },
    });
    event.target.value = '';
  };

  const resetBridgeLogo = () => {
    persistSettings({
      ...settings,
      logo: {
        ...settings.logo,
        bridgeLogoDataUrl: '',
      },
    });
  };

  const renderProfileSection = () => (
    <section className="gtw-settings-section" aria-label="个人资料设置">
      <div className="gtw-settings-section-head">
        <div>
          <h2>个人资料</h2>
          <p>用于工作台展示和后续数据归因。未填写时会按本机匿名设备统计。</p>
        </div>
      </div>

      <div className="gtw-settings-profile-card">
        <label className="gtw-settings-field gtw-settings-avatar-field">
          <span>头像</span>
          <div className="gtw-settings-profile-avatar-block">
            <div className="gtw-settings-profile-avatar-frame">
              <img
                className="gtw-settings-profile-avatar"
                alt={defaultProfileAvatarAlt(settings.profile.fullName)}
                src={settings.profile.avatarDataUrl || '/gaotuya-trimmed.png'}
              />
            </div>
            <button type="button" className="gtw-settings-secondary-button" onClick={() => avatarInputRef.current?.click()}>
              <Upload size={14} strokeWidth={2} />
              <span>上传头像</span>
            </button>
          </div>
          <input ref={avatarInputRef} type="file" accept="image/*" hidden onChange={(event) => void handleAvatarChange(event)} />
        </label>

        <div className="gtw-settings-profile-fields">
          <label className="gtw-settings-field">
            <span>姓名</span>
            <input
              type="text"
              value={settings.profile.fullName}
              placeholder="请输入姓名"
              onChange={(event) => updateProfileField('fullName', event.currentTarget.value)}
            />
          </label>
          <label className="gtw-settings-field gtw-settings-status-field" ref={statusFieldRef}>
            <span>状态</span>
            <div className="gtw-settings-status-control">
              <input
                type="text"
                value={settings.profile.department}
                placeholder="选择或输入当前状态"
                onChange={(event) => updateProfileField('department', event.currentTarget.value)}
                onFocus={() => setStatusMenuOpen(true)}
              />
              <button
                type="button"
                className="gtw-settings-status-menu-button"
                aria-label="展开状态选项"
                aria-expanded={statusMenuOpen}
                onClick={() => setStatusMenuOpen((open) => !open)}
              >
                <ChevronDown size={16} strokeWidth={2} />
              </button>
              {statusMenuOpen ? (
                <div className="gtw-settings-status-menu" role="listbox">
                  {profileStatusOptions.map((option) => (
                    <button
                      type="button"
                      key={option}
                      role="option"
                      aria-selected={settings.profile.department === option}
                      className={settings.profile.department === option ? 'active' : ''}
                      onMouseDown={(event) => {
                        event.preventDefault();
                        selectProfileStatus(option);
                      }}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </label>
        </div>
      </div>
    </section>
  );

  const renderStorageLocationSection = () => (
    <>
      <section className="gtw-settings-section" aria-label="工作目录设置">
        <div className="gtw-settings-section-head">
          <div>
            <h2>存储位置</h2>
            <p>统一绑定一个工作目录，后续 OpenPencil 文档、Logo、AI Studio 结果和素材都会分开放好。</p>
          </div>
          <span className="gtw-settings-status">{configuredCount}/{appDirectoryDefinitions.length} 已设置</span>
        </div>

        <article className="gtw-settings-directory-row gtw-settings-directory-row--root">
          <div className="gtw-settings-directory-icon">
            <HardDrive size={18} strokeWidth={1.9} />
          </div>
          <div className="gtw-settings-directory-copy">
            <strong>{settings.storageRoot.label}</strong>
            <span>{settings.storageRoot.displayPath ? '当前已绑定的工作目录' : '先选定一个统一的工作目录，后续内容都会自动归档到这里。'}</span>
            <code>{settings.storageRoot.displayPath || '尚未选择工作目录'}</code>
          </div>
          <div className="gtw-settings-directory-meta">
            <span>{settings.storageRoot.displayPath ? '已绑定' : '未设置'}</span>
            <div className="gtw-settings-directory-actions">
              <button type="button" className="gtw-settings-secondary-button" disabled={!canPickDirectory || pickingKey === 'workspaceRoot'} onClick={() => void chooseDirectory('workspaceRoot')}>
                {pickingKey === 'workspaceRoot' ? '选择中' : '选择工作目录'}
              </button>
              <button type="button" className="gtw-settings-ghost-button" disabled={!settings.storageRoot.displayPath} onClick={clearStorageRoot}>
                清除
              </button>
            </div>
          </div>
        </article>
      </section>

      <section className="gtw-settings-section" aria-label="自动拆分目录">
        <div className="gtw-settings-section-head">
          <div>
            <h2>自动拆分目录</h2>
            <p>工作目录确定后，下面这些内容会自动分类到对应文件夹里。</p>
          </div>
        </div>

        <div className="gtw-settings-directory-list gtw-settings-directory-list--compact">
          {appDirectoryDefinitions.map((definition) => {
            const directory = settings.directories[definition.key];
            return (
              <article className={['gtw-settings-directory-row', 'gtw-settings-directory-row--compact', definition.key === 'plugins' ? 'gtw-settings-directory-row--with-actions' : ''].filter(Boolean).join(' ')} key={definition.key}>
                <div className="gtw-settings-directory-icon">
                  <FolderOpen size={18} strokeWidth={1.9} />
                </div>
                <div className="gtw-settings-directory-copy">
                  <strong>{directory.label}</strong>
                  <span>{directory.description}</span>
                </div>
                <div className="gtw-settings-directory-meta">
                  <code>{directory.displayPath || directory.subdirectoryName}</code>
                </div>
                {definition.key === 'plugins' ? (
                  <div className="gtw-settings-directory-actions">
                    <button type="button" className="gtw-settings-secondary-button" disabled={!canPickDirectory || pickingKey === 'plugins'} onClick={() => void chooseDirectory('plugins')}>
                      {pickingKey === 'plugins' ? '选择中' : '单独选择'}
                    </button>
                    <button type="button" className="gtw-settings-ghost-button" disabled={!settings.storageRoot.displayPath} onClick={() => resetAppDirectoryToWorkspaceDefault('plugins')}>
                      跟随工作目录
                    </button>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>

        {!canPickDirectory ? (
          <p className="gtw-settings-warning">当前浏览器不支持目录选择。正式桌面版会通过桌面文件系统能力选择和打开真实本地路径。</p>
        ) : null}
      </section>

      <section className="gtw-settings-section" aria-label="品牌 Logo 设置">
        <div className="gtw-settings-section-head">
          <div>
            <h2>品牌 Logo</h2>
            <p>上传一次后会保存在本机设置里，后续 Logo 工具和画布能力可以复用。</p>
          </div>
        </div>
        <article className="gtw-settings-directory-row gtw-settings-brand-logo-row">
          <div className="gtw-settings-directory-copy">
            <strong>{settings.logo.bridgeLogoDataUrl ? '已上传品牌 Logo' : '尚未上传品牌 Logo'}</strong>
            <span>这个资源是应用级设置，不写入单个设计文件。</span>
          </div>
          <div className={settings.logo.bridgeLogoDataUrl ? 'gtw-settings-brand-logo-preview' : 'gtw-settings-brand-logo-preview gtw-settings-brand-logo-preview--empty'}>
            {settings.logo.bridgeLogoDataUrl ? <img alt="品牌 Logo" src={settings.logo.bridgeLogoDataUrl} /> : <span>未上传</span>}
          </div>
          <div className="gtw-settings-directory-actions">
            <button type="button" className="gtw-settings-secondary-button" onClick={() => bridgeLogoInputRef.current?.click()}>
              <Upload size={14} strokeWidth={2} />
              <span>{settings.logo.bridgeLogoDataUrl ? '替换' : '上传'}</span>
            </button>
            <button type="button" className="gtw-settings-ghost-button" disabled={!settings.logo.bridgeLogoDataUrl} onClick={resetBridgeLogo}>
              清除
            </button>
          </div>
          <input ref={bridgeLogoInputRef} type="file" accept="image/*" hidden onChange={(event) => void handleBridgeLogoChange(event)} />
        </article>
      </section>
    </>
  );

  const renderAppearanceSection = () => (
    <>
      <section className="gtw-settings-section" aria-label="主题设置">
        <div className="gtw-settings-section-head">
          <div>
            <h2>外观</h2>
            <p>主题和 UI 缩放都属于应用级设置，不会写入设计文件。</p>
          </div>
        </div>

        <div className="gtw-settings-theme-grid">
          {themeOptions.map((option) => {
            const Icon = option.icon;
            const active = themeMode === option.value;
            return (
              <button key={option.value} type="button" className={active ? 'gtw-settings-theme-card gtw-settings-theme-card--active' : 'gtw-settings-theme-card'} onClick={() => updateThemeMode(option.value)}>
                <span className="gtw-settings-theme-card-icon">
                  <Icon size={18} strokeWidth={2} />
                </span>
                <strong>{option.label}</strong>
                <span>{option.description}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="gtw-settings-section" aria-label="界面缩放">
        <div className="gtw-settings-section-head">
          <div>
            <h2>UI 缩放</h2>
            <p>调整整个工作台的显示比例，适合大屏或高分屏环境快速微调。</p>
          </div>
          <span className="gtw-settings-status">{uiScaleDraftPercent}%</span>
        </div>

        <div className="gtw-settings-scale-panel">
          <label
            className="gtw-settings-scale-slider-row"
            style={
              {
                '--gtw-settings-scale-progress': `${((uiScaleDraftPercent - 75) / (150 - 75)) * 100}%`,
                '--gtw-settings-scale-progress-number': String(((uiScaleDraftPercent - 75) / (150 - 75)) * 100),
              } as CSSProperties
            }
          >
            <span className="gtw-settings-scale-slider-shell">
              <span className="gtw-settings-scale-slider-fill" aria-hidden="true" />
              <input
                className="gtw-settings-scale-slider"
                type="range"
                min="75"
                max="150"
                step="5"
                value={uiScaleDraftPercent}
                onChange={(event) => setUiScaleDraftPercent(Number(event.currentTarget.value))}
                onPointerUp={commitUiScaleDraft}
                onBlur={commitUiScaleDraft}
              />
            </span>
          </label>
          <div className="gtw-settings-scale-presets">
            {uiScalePresets.map((scale) => (
              <button
                key={scale}
                type="button"
                className={uiScaleDraftPercent === scale ? 'gtw-settings-scale-chip gtw-settings-scale-chip--active' : 'gtw-settings-scale-chip'}
                onClick={() => {
                  setUiScaleDraftPercent(scale);
                  updateUiScalePercent(scale);
                }}
              >
                {scale}%
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="gtw-settings-section" aria-label="窗口关闭行为">
        <div className="gtw-settings-section-head">
          <div>
            <h2>关闭窗口</h2>
            <p>控制点击窗口关闭按钮后的行为。Windows 会保留托盘入口，macOS 可从 Dock 重新打开。</p>
          </div>
        </div>

        <div className="gtw-settings-theme-grid gtw-settings-choice-grid--two">
          {closeWindowOptions.map((option) => {
            const Icon = option.icon;
            const active = settings.closeWindowBehavior === option.value;
            return (
              <button key={option.value} type="button" className={active ? 'gtw-settings-theme-card gtw-settings-theme-card--active' : 'gtw-settings-theme-card'} onClick={() => updateCloseWindowBehavior(option.value)}>
                <span className="gtw-settings-theme-card-icon">
                  <Icon size={18} strokeWidth={2} />
                </span>
                <strong>{option.label}</strong>
                <span>{option.description}</span>
              </button>
            );
          })}
        </div>
      </section>
    </>
  );

  const renderAdvancedSection = () => (
    <>
      <section className="gtw-settings-section" aria-label="版本信息">
        <div className="gtw-settings-section-head">
          <div>
            <h2>版本信息</h2>
            <p>集中查看当前版本和最近几次重要更新。</p>
          </div>
        </div>

        <div className="gtw-settings-release-hero">
          <div>
            <span className="gtw-settings-kicker">当前版本</span>
            <strong>v{appPackage.version}</strong>
          </div>
          <span className="gtw-settings-release-tag">OpenPencil Workspace</span>
        </div>

        <div className="gtw-settings-release-list">
          {releaseNotes.map((release) => (
            <article className="gtw-settings-release-card" key={`${release.version}-${release.date}`}>
              <div className="gtw-settings-release-head">
                <strong>v{release.version}</strong>
                <span>{release.date}</span>
              </div>
              <div className="gtw-settings-release-items">
                {release.items.map((item) => (
                  <p key={item}>{item}</p>
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="gtw-settings-section" aria-label="支持与反馈">
        <div className="gtw-settings-section-head">
          <div>
            <h2>支持与反馈</h2>
            <p>保留旧项目反馈入口，后续再统一账号和反馈渠道。</p>
          </div>
        </div>

        <article className="gtw-settings-feedback-row">
          <div className="gtw-settings-feedback-copy">
            <strong>问题反馈</strong>
            <span>提交 BUG、体验问题或需求建议。</span>
          </div>
          <button type="button" className="gtw-settings-secondary-button" onClick={() => window.open(feedbackUrl, '_blank', 'noopener,noreferrer')}>
            <MessageCircleMore size={14} strokeWidth={2} />
            <span>打开反馈入口</span>
          </button>
        </article>
      </section>
    </>
  );

  const settingsContent =
    activeSection === 'profile'
      ? renderProfileSection()
      : activeSection === 'storage-location'
        ? renderStorageLocationSection()
        : activeSection === 'appearance'
          ? renderAppearanceSection()
          : renderAdvancedSection();

  return (
    <section className="gtw-settings-page" aria-label="全局设置">
      <div className="gtw-settings-heading">
        <h1>全局设置</h1>
        <p>统一管理个人资料、工作目录、外观与版本信息。</p>
      </div>

      <div className="gtw-settings-layout">
        <nav className="gtw-settings-menu" aria-label="设置分类">
          {settingsSections.map((section) => {
            const Icon = section.icon;
            const active = activeSection === section.key;
            return (
              <button key={section.key} type="button" className={active ? 'gtw-settings-menu-item gtw-settings-menu-item--active' : 'gtw-settings-menu-item'} onClick={() => setActiveSection(section.key)}>
                <Icon size={17} strokeWidth={1.9} />
                <span>{section.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="gtw-settings-content">{settingsContent}</div>
      </div>
    </section>
  );
}
