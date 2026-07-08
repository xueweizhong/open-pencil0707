import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Download, ImageIcon, Type } from 'lucide-react';
import { useAppMessages } from '../messages';
import { getDesktopRuntime, type RemoteResourceCenterData } from '../settings/file-system-provider';
import { GalleryMasonry } from './GalleryMasonry';
import { getCachedRemoteResourceCenterSnapshot, readRemoteResourceCenterCached } from './remote-resource-cache';
import type { RemoteResourceDownloadStatus, RemoteResourceDownloadStatusMap } from './resource-download-status';
import type { ResourceFilterOption, ResourceGalleryItem, ResourcePrimaryCategory } from './workspace-types';

type RemoteResourceState =
  | { status: 'idle' | 'loading'; data?: undefined; error?: undefined }
  | { status: 'loaded'; data: RemoteResourceCenterData; error?: undefined }
  | { status: 'error'; data?: undefined; error: string };

type ResourceGalleryDisplayItem = ResourceGalleryItem & { filterId?: string };
type RemoteLogoItem = RemoteResourceCenterData['logos'][number];
type RemoteFontItem = NonNullable<RemoteResourceCenterData['fonts']>[number];
type LibraryDownloadFilter = 'all' | RemoteResourceDownloadStatus;
type FontFamilyGroup = {
  family: string;
  displayName: string;
  items: RemoteFontItem[];
  downloadStatus: RemoteResourceDownloadStatus;
  selected: boolean;
  partiallySelected: boolean;
};

const remotePrimaryCategories: ResourcePrimaryCategory[] = [
  { id: 'templates', label: '设计模板' },
  { id: 'logos', label: 'LOGO' },
  { id: 'fonts', label: '字体' },
];

const libraryDownloadFilters: Array<{ value: LibraryDownloadFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'downloaded', label: '已下载' },
  { value: 'update-available', label: '有更新' },
  { value: 'not-downloaded', label: '未下载' },
];

const knownFontFamilyLabels: Record<string, string> = {
  'AlibabaPuHuiTi-3': '阿里巴巴普惠体 3',
  AlibabaPuHuiTi: '阿里巴巴普惠体',
};
const logoPageSize = 72;

export function ResourceCenterPage({ searchValue, onFontLibraryChanged }: { searchValue: string; onFontLibraryChanged?: () => void }) {
  const appMessages = useAppMessages();
  const [activePrimaryCategory, setActivePrimaryCategory] = useState('templates');
  const [activeFormatFilter, setActiveFormatFilter] = useState('all');
  const [remoteState, setRemoteState] = useState<RemoteResourceState>(() => {
    const cached = getCachedRemoteResourceCenterSnapshot();
    return cached ? { status: 'loaded', data: cached } : { status: 'idle' };
  });
  const [selectedLogoPaths, setSelectedLogoPaths] = useState<Set<string>>(() => new Set());
  const [selectedFontPaths, setSelectedFontPaths] = useState<Set<string>>(() => new Set());
  const [logoDownloadFilter, setLogoDownloadFilter] = useState<LibraryDownloadFilter>('all');
  const [fontDownloadFilter, setFontDownloadFilter] = useState<LibraryDownloadFilter>('all');
  const [logoDownloadStatuses, setLogoDownloadStatuses] = useState<RemoteResourceDownloadStatusMap>({});
  const [fontDownloadStatuses, setFontDownloadStatuses] = useState<RemoteResourceDownloadStatusMap>({});
  const [checkingDownloadedLogos, setCheckingDownloadedLogos] = useState(false);
  const [checkingDownloadedFonts, setCheckingDownloadedFonts] = useState(false);
  const [isDownloadingLogos, setIsDownloadingLogos] = useState(false);
  const [isDownloadingFonts, setIsDownloadingFonts] = useState(false);
  const [downloadingTemplateId, setDownloadingTemplateId] = useState<string>();
  const [visibleLogoCount, setVisibleLogoCount] = useState(logoPageSize);

  useEffect(() => {
    if (remoteState.status !== 'idle') {
      return;
    }

    let cancelled = false;
    setRemoteState({ status: 'loading' });
    readRemoteResourceCenterCached()
      .then((data) => {
        if (!cancelled) {
          setRemoteState({ status: 'loaded', data });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setRemoteState({ status: 'error', error: error instanceof Error ? error.message : '远端资源读取失败' });
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const remoteResourceModel = useMemo(() => {
    if (remoteState.status !== 'loaded') return undefined;
    return buildRemoteResourceModel(remoteState.data);
  }, [remoteState]);

  const primaryCategories = remoteResourceModel?.primaryCategories ?? remotePrimaryCategories;
  const formatFilters = remoteResourceModel?.filtersByPrimary[activePrimaryCategory] ?? [{ id: 'all', label: activePrimaryCategory === 'logos' ? '全部 LOGO' : '全部模板' }];
  const galleryItems = remoteResourceModel?.itemsByPrimary[activePrimaryCategory] ?? [];
  const normalizedQuery = searchValue.trim().toLowerCase();

  const visibleLogoItems = useMemo(() => {
    if (remoteState.status !== 'loaded') return [];
    return filterLogoItems(remoteState.data.logos, activeFormatFilter, normalizedQuery, logoDownloadFilter, logoDownloadStatuses);
  }, [activeFormatFilter, logoDownloadFilter, logoDownloadStatuses, normalizedQuery, remoteState]);
  const renderedLogoItems = useMemo(() => visibleLogoItems.slice(0, visibleLogoCount), [visibleLogoCount, visibleLogoItems]);
  const logoStatusCheckItems = useMemo(() => {
    if (remoteState.status !== 'loaded' || activePrimaryCategory !== 'logos') return [];
    return logoDownloadFilter === 'all' ? renderedLogoItems : remoteState.data.logos;
  }, [activePrimaryCategory, logoDownloadFilter, remoteState, renderedLogoItems]);

  const visibleLogoPathSet = useMemo(() => new Set(visibleLogoItems.map((item) => item.relativePath)), [visibleLogoItems]);
  const visibleFontItems = useMemo(() => {
    if (remoteState.status !== 'loaded') return [];
    return filterFontItems(remoteState.data.fonts ?? [], activeFormatFilter, normalizedQuery, fontDownloadFilter, fontDownloadStatuses);
  }, [activeFormatFilter, fontDownloadFilter, fontDownloadStatuses, normalizedQuery, remoteState]);
  const visibleFontPathSet = useMemo(() => new Set(visibleFontItems.map((item) => item.relativePath)), [visibleFontItems]);
  const visibleFontFamilyGroups = useMemo(
    () => groupFontItemsByFamily(visibleFontItems, fontDownloadStatuses, selectedFontPaths),
    [fontDownloadStatuses, selectedFontPaths, visibleFontItems],
  );

  useEffect(() => {
    if (!primaryCategories.some((category) => category.id === activePrimaryCategory)) {
      setActivePrimaryCategory(primaryCategories[0]?.id ?? 'templates');
    }
  }, [activePrimaryCategory, primaryCategories]);

  useEffect(() => {
    if (activePrimaryCategory === 'fonts' && activeFormatFilter !== 'all') {
      setActiveFormatFilter('all');
      return;
    }
    if (!formatFilters.some((filter) => filter.id === activeFormatFilter)) {
      setActiveFormatFilter(formatFilters[0]?.id ?? 'all');
    }
  }, [activeFormatFilter, activePrimaryCategory, formatFilters]);

  useEffect(() => {
    setVisibleLogoCount(logoPageSize);
  }, [activeFormatFilter, logoDownloadFilter, normalizedQuery]);

  useEffect(() => {
    setSelectedLogoPaths((current) => {
      const next = new Set([...current].filter((path) => visibleLogoPathSet.has(path)));
      return next.size === current.size ? current : next;
    });
  }, [visibleLogoPathSet]);

  useEffect(() => {
    setSelectedFontPaths((current) => {
      const next = new Set([...current].filter((path) => visibleFontPathSet.has(path)));
      return next.size === current.size ? current : next;
    });
  }, [visibleFontPathSet]);

  useEffect(() => {
    if (remoteState.status !== 'loaded') {
      setLogoDownloadStatuses((current) => (hasDownloadStatuses(current) ? {} : current));
      setFontDownloadStatuses((current) => (hasDownloadStatuses(current) ? {} : current));
      return;
    }
    const desktopRuntime = getDesktopRuntime();
    if (!desktopRuntime?.readRemoteLibraryDownloadStatuses) {
      if (activePrimaryCategory === 'logos') setLogoDownloadStatuses({});
      if (activePrimaryCategory === 'fonts') setFontDownloadStatuses({});
      return;
    }
    let cancelled = false;
    if (activePrimaryCategory === 'logos') {
      const missingLogoStatusItems = logoStatusCheckItems.filter((item) => !logoDownloadStatuses[item.relativePath]);
      if (missingLogoStatusItems.length === 0) {
        return;
      }
      setCheckingDownloadedLogos(true);
      desktopRuntime.readRemoteLibraryDownloadStatuses('logo', missingLogoStatusItems)
        .then((statuses) => {
          if (!cancelled) {
            setLogoDownloadStatuses((current) => mergeDownloadStatuses(current, statuses));
          }
        })
        .catch((error) => {
          console.warn('[workbench] 读取 LOGO 下载状态失败', error);
        })
        .finally(() => {
          if (!cancelled) setCheckingDownloadedLogos(false);
        });
    } else if (activePrimaryCategory === 'fonts') {
      setCheckingDownloadedFonts(true);
      desktopRuntime.readRemoteLibraryDownloadStatuses('font', remoteState.data.fonts ?? [])
        .then((statuses) => {
          if (!cancelled) setFontDownloadStatuses(statuses);
        })
        .finally(() => {
          if (!cancelled) setCheckingDownloadedFonts(false);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [activePrimaryCategory, logoStatusCheckItems, remoteState]);

  const categoryFilteredItems = !remoteResourceModel || activeFormatFilter === 'all'
    ? galleryItems
    : galleryItems.filter((item) => item.filterId === activeFormatFilter);
  const filteredGalleryItems = normalizedQuery
    ? categoryFilteredItems.filter((item) => `${item.title} ${item.subtitle} ${item.tag}`.toLowerCase().includes(normalizedQuery))
    : categoryFilteredItems;

  const toggleLogoSelection = useCallback((relativePath: string) => {
    setSelectedLogoPaths((current) => {
      const next = new Set(current);
      if (next.has(relativePath)) next.delete(relativePath);
      else next.add(relativePath);
      return next;
    });
  }, []);

  const selectAllVisibleLogos = useCallback(() => {
    setSelectedLogoPaths(new Set(visibleLogoItems.map((item) => item.relativePath)));
  }, [visibleLogoItems]);

  const clearLogoSelection = useCallback(() => setSelectedLogoPaths(new Set()), []);
  const toggleFontFamilySelection = useCallback((family: string, relativePaths: string[]) => {
    setSelectedFontPaths((current) => {
      const next = new Set(current);
      const allSelected = relativePaths.every((relativePath) => next.has(relativePath));
      for (const relativePath of relativePaths) {
        if (allSelected) next.delete(relativePath);
        else next.add(relativePath);
      }
      return next;
    });
  }, []);
  const selectAllVisibleFonts = useCallback(() => {
    setSelectedFontPaths(new Set(visibleFontItems.map((item) => item.relativePath)));
  }, [visibleFontItems]);
  const clearFontSelection = useCallback(() => setSelectedFontPaths(new Set()), []);

  const downloadSelectedLogos = useCallback(async () => {
    const desktopRuntime = getDesktopRuntime();
    if (!desktopRuntime?.downloadRemoteLibraryFile) {
      appMessages.error({ title: '当前环境不能下载线上素材', description: '内嵌资源运行时不可用。' });
      return;
    }

    const selectedItems = visibleLogoItems.filter((item) => selectedLogoPaths.has(item.relativePath));
    const downloadableItems = selectedItems.filter((item) => (logoDownloadStatuses[item.relativePath] ?? 'not-downloaded') !== 'downloaded');
    const skippedCount = selectedItems.length - downloadableItems.length;
    if (selectedItems.length === 0) {
      appMessages.warning({ title: '还没有选择 LOGO', description: '先勾选需要下载的线上素材。' });
      return;
    }
    if (downloadableItems.length === 0) {
      appMessages.success({ title: 'LOGO 已经下载过', description: `已选择的 ${selectedItems.length} 个 LOGO 都是本地最新版本。`, dedupeKey: 'resource-logo-download' });
      clearLogoSelection();
      return;
    }

    setIsDownloadingLogos(true);
    try {
      let completed = 0;
      const completedPaths: string[] = [];
      appMessages.info({
        title: '正在下载 LOGO',
        description: skippedCount > 0 ? `跳过 ${skippedCount} 个已下载 LOGO，准备下载 ${downloadableItems.length} 个。` : `准备下载 ${downloadableItems.length} 个 LOGO。`,
        dedupeKey: 'resource-logo-download',
        progressPercent: 0,
        durationMs: 60_000,
      });
      for (const item of downloadableItems) {
        await desktopRuntime.downloadRemoteLibraryFile('logo', item.relativePath, undefined, undefined, undefined, item);
        completed += 1;
        completedPaths.push(item.relativePath);
        appMessages.info({
          title: '正在下载 LOGO',
          description: `${completed}/${downloadableItems.length} · ${Math.round((completed / downloadableItems.length) * 100)}%`,
          dedupeKey: 'resource-logo-download',
          progressPercent: Math.round((completed / downloadableItems.length) * 100),
          durationMs: 60_000,
        });
      }
      setLogoDownloadStatuses((current) => {
        const next = { ...current };
        completedPaths.forEach((relativePath) => {
          next[relativePath] = 'downloaded';
        });
        return next;
      });
      appMessages.success({ title: 'LOGO 下载完成', description: `已保存 ${downloadableItems.length} 个文件到本地素材目录。`, dedupeKey: 'resource-logo-download' });
      clearLogoSelection();
    } catch (error) {
      appMessages.error({ title: 'LOGO 下载失败', description: error instanceof Error ? error.message : '请检查素材目录和网络连接。', dedupeKey: 'resource-logo-download', durationMs: 8000 });
    } finally {
      setIsDownloadingLogos(false);
    }
  }, [appMessages, clearLogoSelection, logoDownloadStatuses, selectedLogoPaths, visibleLogoItems]);

  const downloadSelectedFonts = useCallback(async () => {
    const desktopRuntime = getDesktopRuntime();
    if (!desktopRuntime?.downloadRemoteLibraryFile) {
      appMessages.error({ title: '当前环境不能下载字体', description: '内嵌资源运行时不可用。' });
      return;
    }

    const selectedItems = visibleFontItems.filter((item) => selectedFontPaths.has(item.relativePath));
    const downloadableItems = selectedItems.filter((item) => (fontDownloadStatuses[item.relativePath] ?? 'not-downloaded') !== 'downloaded');
    const skippedCount = selectedItems.length - downloadableItems.length;
    if (selectedItems.length === 0) {
      appMessages.warning({ title: '还没有选择字体', description: '先勾选需要下载的字体。' });
      return;
    }
    if (downloadableItems.length === 0) {
      appMessages.success({ title: '字体已经下载过', description: `已选择的 ${selectedItems.length} 个字体都是本地最新版本。`, dedupeKey: 'resource-font-download' });
      clearFontSelection();
      return;
    }

    setIsDownloadingFonts(true);
    try {
      let completed = 0;
      let installed = 0;
      const completedPaths: string[] = [];
      appMessages.info({
        title: '正在下载字体',
        description: skippedCount > 0 ? `跳过 ${skippedCount} 个已下载字体，准备下载 ${downloadableItems.length} 个。` : `准备下载 ${downloadableItems.length} 个字体。`,
        dedupeKey: 'resource-font-download',
        progressPercent: 0,
        durationMs: 60_000,
      });
      for (const item of downloadableItems) {
        const result = await desktopRuntime.downloadRemoteLibraryFile('font', item.relativePath, item.family, item.weight, item.style, item);
        completed += 1;
        if (result.installed) installed += 1;
        completedPaths.push(item.relativePath);
        appMessages.info({
          title: '正在下载字体',
          description: `${completed}/${downloadableItems.length} · ${Math.round((completed / downloadableItems.length) * 100)}%`,
          dedupeKey: 'resource-font-download',
          progressPercent: Math.round((completed / downloadableItems.length) * 100),
          durationMs: 60_000,
        });
      }
      setFontDownloadStatuses((current) => {
        const next = { ...current };
        completedPaths.forEach((relativePath) => {
          next[relativePath] = 'downloaded';
        });
        return next;
      });
      appMessages.success({
        title: '字体下载完成',
        description: `已保存 ${downloadableItems.length} 个字体到本地字体库，${installed} 个已安装到系统用户字体目录。`,
        dedupeKey: 'resource-font-download',
      });
      onFontLibraryChanged?.();
      clearFontSelection();
    } catch (error) {
      appMessages.error({ title: '字体下载失败', description: error instanceof Error ? error.message : '请检查字体资源和网络连接。', dedupeKey: 'resource-font-download', durationMs: 8000 });
    } finally {
      setIsDownloadingFonts(false);
    }
  }, [appMessages, clearFontSelection, fontDownloadStatuses, onFontLibraryChanged, selectedFontPaths, visibleFontItems]);

  const downloadTemplate = useCallback(async (item: ResourceGalleryItem) => {
    if (remoteState.status !== 'loaded') return;
    const templateId = item.id.replace(/^template:/, '');
    const template = remoteState.data.templates.find((entry) => entry.id === templateId);
    if (!template) {
      appMessages.error({ title: '模板不存在', description: '远端资源索引里没有找到这个模板。' });
      return;
    }
    const desktopRuntime = getDesktopRuntime();
    if (!desktopRuntime?.downloadRemoteTemplatePackage) {
      appMessages.error({ title: '当前环境不能下载模板', description: '内嵌资源运行时不可用。' });
      return;
    }
    setDownloadingTemplateId(template.id);
    appMessages.info({ title: '正在下载模板', description: template.name, dedupeKey: `resource-template-download:${template.id}`, durationMs: 60_000 });
    try {
      const result = await desktopRuntime.downloadRemoteTemplatePackage(template);
      appMessages.success({ title: '模板下载完成', description: `已解压 ${result.fileCount} 个文件到本地设计模板目录。`, dedupeKey: `resource-template-download:${template.id}` });
    } catch (error) {
      appMessages.error({ title: '模板下载失败', description: error instanceof Error ? error.message : '请检查网络连接和本地模板目录。', dedupeKey: `resource-template-download:${template.id}`, durationMs: 8000 });
    } finally {
      setDownloadingTemplateId(undefined);
    }
  }, [appMessages, remoteState]);

  const isLogoCategory = activePrimaryCategory === 'logos' && remoteState.status === 'loaded';
  const isFontCategory = activePrimaryCategory === 'fonts' && remoteState.status === 'loaded';
  const isTemplateCategory = activePrimaryCategory === 'templates';
  const isTemplateEmpty = isTemplateCategory && remoteState.status === 'loaded' && filteredGalleryItems.length === 0;

  return (
    <section className="gtw-resources-page" aria-label="资源中心">
      <header className="gtw-resources-header">
        <div>
          <h1>资源中心</h1>
          <p>{remoteState.status === 'loaded' ? '浏览线上模板、LOGO 和字体，按需下载到本地资源库。' : '正在连接线上资源，加载真实模板、LOGO 和字体。'}</p>
        </div>
      </header>

      <nav className="gtw-resource-primary-nav" aria-label="资源一级分类">
        {primaryCategories.map((category) => (
          <button key={category.id} type="button" className={category.id === activePrimaryCategory ? 'gtw-resource-primary-tab gtw-resource-primary-tab--active' : 'gtw-resource-primary-tab'} onClick={() => setActivePrimaryCategory(category.id)}>
            {category.label}
          </button>
        ))}
      </nav>

      <div className="gtw-resource-filter-row">
        {isFontCategory ? (
          <div className="gtw-gallery-toolbar" aria-hidden="true" />
        ) : (
          <div className="gtw-gallery-toolbar">
            {formatFilters.map((filter) => (
              <button key={filter.id} type="button" className={filter.id === activeFormatFilter ? 'gtw-filter-chip gtw-filter-chip--active' : 'gtw-filter-chip'} onClick={() => setActiveFormatFilter(filter.id)}>
                {filter.label}
              </button>
            ))}
          </div>
        )}
        {isLogoCategory ? (
          <div className="gtw-resource-manage-toolbar">
            <div className="gtw-resource-download-filter" aria-label="LOGO 下载状态筛选">
              {libraryDownloadFilters.map((filter) => (
                <button key={filter.value} type="button" className={logoDownloadFilter === filter.value ? 'active' : ''} onClick={() => setLogoDownloadFilter(filter.value)}>
                  {filter.label}
                </button>
              ))}
            </div>
            <button className="gtw-secondary-button" type="button" onClick={selectAllVisibleLogos} disabled={visibleLogoItems.length === 0 || checkingDownloadedLogos}>全选</button>
            <button className="gtw-secondary-button" type="button" onClick={clearLogoSelection} disabled={selectedLogoPaths.size === 0}>取消</button>
            <button className="gtw-primary-button" type="button" onClick={downloadSelectedLogos} disabled={selectedLogoPaths.size === 0 || isDownloadingLogos}>
              <Download size={16} aria-hidden="true" />
              下载 {selectedLogoPaths.size > 0 ? selectedLogoPaths.size : ''}
            </button>
          </div>
        ) : isFontCategory ? (
          <div className="gtw-resource-manage-toolbar">
            <div className="gtw-resource-download-filter" aria-label="字体下载状态筛选">
              {libraryDownloadFilters.map((filter) => (
                <button key={filter.value} type="button" className={fontDownloadFilter === filter.value ? 'active' : ''} onClick={() => setFontDownloadFilter(filter.value)}>
                  {filter.label}
                </button>
              ))}
            </div>
            <button className="gtw-secondary-button" type="button" onClick={selectAllVisibleFonts} disabled={visibleFontItems.length === 0 || checkingDownloadedFonts}>全选</button>
            <button className="gtw-secondary-button" type="button" onClick={clearFontSelection} disabled={selectedFontPaths.size === 0}>取消</button>
            <button className="gtw-primary-button" type="button" onClick={downloadSelectedFonts} disabled={selectedFontPaths.size === 0 || isDownloadingFonts}>
              <Download size={16} aria-hidden="true" />
              下载 {selectedFontPaths.size > 0 ? selectedFontPaths.size : ''}
            </button>
          </div>
        ) : null}
      </div>

      <section className={isTemplateEmpty ? 'gtw-gallery-panel gtw-gallery-panel--plain' : 'gtw-gallery-panel'}>
        {remoteState.status === 'loading' ? <div className="gtw-resource-status">正在同步线上资源...</div> : null}
        {remoteState.status === 'error' ? <div className="gtw-resource-status gtw-resource-status--error">{remoteState.error}</div> : null}
        {isLogoCategory ? (
          visibleLogoItems.length > 0 ? (
            <>
              <LogoResourceGrid items={renderedLogoItems} selectedPaths={selectedLogoPaths} onToggleSelection={toggleLogoSelection} downloadStatuses={logoDownloadStatuses} />
              {renderedLogoItems.length < visibleLogoItems.length ? (
                <button type="button" className="gtw-resource-load-more" onClick={() => setVisibleLogoCount((count) => count + logoPageSize)}>
                  加载更多 LOGO（{visibleLogoItems.length - renderedLogoItems.length}）
                </button>
              ) : null}
            </>
          ) : (
            <div className="gtw-resource-status">当前分类还没有 LOGO。</div>
          )
        ) : isFontCategory ? (
          visibleFontItems.length > 0 ? (
            <FontResourceGrid groups={visibleFontFamilyGroups} onToggleFamilySelection={toggleFontFamilySelection} />
          ) : (
            <div className="gtw-resource-status">{remoteState.data.fontsStatus?.ok === false ? `字体资源读取失败：${remoteState.data.fontsStatus.message}` : '当前分类还没有字体。'}</div>
          )
        ) : filteredGalleryItems.length > 0 ? (
          <GalleryMasonry items={filteredGalleryItems} columns={5} minColumnWidth={248} className="gtw-resource-masonry" onItemDownload={activePrimaryCategory === 'templates' && !downloadingTemplateId ? downloadTemplate : undefined} />
        ) : remoteState.status === 'loaded' ? (
          <div className={isTemplateEmpty ? 'gtw-resource-status gtw-resource-status--plain' : 'gtw-resource-status'}>当前分类还没有资源。</div>
        ) : null}
      </section>
    </section>
  );
}

function FontResourceGrid({
  groups,
  onToggleFamilySelection,
}: {
  groups: FontFamilyGroup[];
  onToggleFamilySelection(family: string, relativePaths: string[]): void;
}) {
  return (
    <div className="gtw-font-family-grid" aria-label="线上字体家族列表">
      {groups.map((group) => {
        const relativePaths = group.items.map((item) => item.relativePath);
        return (
          <article key={group.family} className={group.selected ? 'gtw-font-family-card gtw-font-family-card--selected' : 'gtw-font-family-card'}>
            <button
              type="button"
              className={group.partiallySelected ? 'gtw-logo-resource-select gtw-logo-resource-select--mixed' : 'gtw-logo-resource-select'}
              onClick={() => onToggleFamilySelection(group.family, relativePaths)}
              aria-label={`${group.selected ? '取消选择' : '选择'} ${group.displayName}`}
              aria-pressed={group.selected}
            >
              {group.selected || group.partiallySelected ? <Check size={15} aria-hidden="true" /> : null}
            </button>
            <div className="gtw-font-family-head">
              <div className="gtw-font-resource-icon" aria-hidden="true">
                <Type size={24} />
              </div>
              <div className="gtw-font-resource-meta">
                <span className={`gtw-logo-resource-download-badge gtw-logo-resource-download-badge--${group.downloadStatus}`}>{logoDownloadStatusLabel(group.downloadStatus)}</span>
                <strong title={group.displayName}>{group.displayName}</strong>
                <span>{group.items.length} 个样式 · {formatFamilySize(group.items)} · {formatDate(latestFontUpdatedAt(group.items))}</span>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

function LogoResourceGrid({
  items,
  selectedPaths,
  downloadStatuses,
  onToggleSelection,
}: {
  items: RemoteLogoItem[];
  selectedPaths: Set<string>;
  downloadStatuses: RemoteResourceDownloadStatusMap;
  onToggleSelection(relativePath: string): void;
}) {
  return (
    <div className="gtw-logo-resource-grid" aria-label="线上 LOGO 列表">
      {items.map((item) => {
        const selected = selectedPaths.has(item.relativePath);
        const downloadStatus = downloadStatuses[item.relativePath] ?? 'not-downloaded';
        return (
          <article key={item.relativePath} className={selected ? 'gtw-logo-resource-card gtw-logo-resource-card--selected' : 'gtw-logo-resource-card'}>
            <span className={`gtw-logo-resource-download-badge gtw-logo-resource-download-badge--${downloadStatus}`}>{logoDownloadStatusLabel(downloadStatus)}</span>
            <button type="button" className="gtw-logo-resource-select" onClick={() => onToggleSelection(item.relativePath)} aria-label={`${selected ? '取消选择' : '选择'} ${item.displayName}`} aria-pressed={selected}>
              {selected ? <Check size={15} aria-hidden="true" /> : null}
            </button>
            <button type="button" className="gtw-logo-resource-preview" onClick={() => onToggleSelection(item.relativePath)} aria-label={`选择 ${item.displayName}`}>
              <RemoteLogoThumbnail relativePath={item.relativePath} alt={item.displayName} />
            </button>
            <div className="gtw-logo-resource-meta">
              <strong title={item.displayName}>{item.displayName}</strong>
              <span>{formatFileSize(item.size)} · {formatDate(item.updatedAt)}</span>
            </div>
          </article>
        );
      })}
    </div>
  );
}

function RemoteLogoThumbnail({ relativePath, alt }: { relativePath: string; alt: string }) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [imageUrl, setImageUrl] = useState<string>();
  const [loadState, setLoadState] = useState<'idle' | 'loading' | 'loaded' | 'error'>('idle');

  useEffect(() => {
    const element = rootRef.current;
    if (!element) return;
    let cancelled = false;
    let objectUrl: string | undefined;

    const loadThumbnail = async () => {
      const desktopRuntime = getDesktopRuntime();
      if (!desktopRuntime?.readRemoteLibraryFile) {
        setLoadState('error');
        return;
      }
      setLoadState('loading');
      try {
        const bytes = await desktopRuntime.readRemoteLibraryFile('logo', relativePath);
        if (cancelled || !bytes) return;
        objectUrl = URL.createObjectURL(new Blob([bytes], { type: getImageMimeType(relativePath) }));
        setImageUrl(objectUrl);
        setLoadState('loaded');
      } catch {
        if (!cancelled) setLoadState('error');
      }
    };

    if (typeof IntersectionObserver === 'undefined') {
      void loadThumbnail();
      return () => {
        cancelled = true;
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      };
    }

    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        void loadThumbnail();
      }
    }, { rootMargin: '360px' });

    observer.observe(element);
    return () => {
      cancelled = true;
      observer.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [relativePath]);

  return (
    <div ref={rootRef} className="gtw-logo-resource-thumb">
      {imageUrl ? <img src={imageUrl} alt={alt} loading="lazy" /> : <ImageIcon size={28} aria-hidden="true" />}
      {loadState === 'loading' ? <span>加载中</span> : null}
      {loadState === 'error' ? <span>预览失败</span> : null}
    </div>
  );
}

export function buildRemoteResourceModel(data: RemoteResourceCenterData): {
  primaryCategories: ResourcePrimaryCategory[];
  filtersByPrimary: Record<string, ResourceFilterOption[]>;
  itemsByPrimary: Record<string, ResourceGalleryDisplayItem[]>;
} {
  return {
    primaryCategories: remotePrimaryCategories,
    filtersByPrimary: {
      templates: buildTemplateFilters(data),
      logos: buildLogoFilters(data),
      fonts: buildFontFilters(data),
    },
    itemsByPrimary: {
      templates: data.templates.map((template, index) => ({
        id: `template:${template.id}`,
        title: template.name,
        subtitle: template.tags.length > 0 ? template.tags.join(' / ') : template.category,
        tag: '设计模板',
        palette: buildResourcePalette(index, 'template'),
        aspectRatio: template.previewPath ? '4 / 5' : '3 / 4',
        image: template.previewPath ? { kind: 'remote-template-preview' as const, remoteDirPath: template.remoteDirPath, previewPath: template.previewPath } : undefined,
        tone: index % 3 === 0 ? 'cool' : index % 3 === 1 ? 'warm' : 'soft',
        filterId: getTemplateFilterId(template),
      })),
      logos: [],
      fonts: [],
    },
  };
}

function buildTemplateFilters(data: RemoteResourceCenterData): ResourceFilterOption[] {
  const tagNames = Array.from(new Set(data.templates.flatMap((template) => (template.tags.length > 0 ? template.tags : [template.category])).map((tag) => tag.trim()).filter(Boolean))).sort((left, right) => left.localeCompare(right, 'zh-Hans-CN'));
  return [{ id: 'all', label: '全部模板' }, ...tagNames.map((tag) => ({ id: `tag:${tag}`, label: tag }))];
}

function buildLogoFilters(data: RemoteResourceCenterData): ResourceFilterOption[] {
  const groupNames = Array.from(new Set(data.logos.map((logo) => logo.relativePath.split('/')[0]).filter(Boolean))).sort((left, right) => left.localeCompare(right, 'zh-Hans-CN'));
  return [{ id: 'all', label: '全部 LOGO' }, ...groupNames.map((group) => ({ id: `group:${group}`, label: group }))];
}

function buildFontFilters(data: RemoteResourceCenterData): ResourceFilterOption[] {
  const fontItems = data.fonts ?? [];
  const familyLabels = new Map<string, string>();
  for (const group of groupFontItemsByFamily(fontItems, {}, new Set())) {
    familyLabels.set(group.family, group.displayName);
  }
  const families = [...familyLabels.keys()].sort((left, right) => {
    return (familyLabels.get(left) ?? left).localeCompare(familyLabels.get(right) ?? right, 'zh-Hans-CN');
  });
  return [
    { id: 'all', label: '全部字体' },
    ...families.map((family) => ({ id: `family:${family}`, label: familyLabels.get(family) ?? family })),
  ];
}

function getTemplateFilterId(template: RemoteResourceCenterData['templates'][number]) {
  return `tag:${(template.tags[0] || template.category || '').trim()}`;
}

export function filterLogoItems(
  logos: RemoteLogoItem[],
  activeFormatFilter: string,
  normalizedQuery: string,
  downloadFilter: LibraryDownloadFilter,
  downloadStatuses: RemoteResourceDownloadStatusMap,
) {
  return logos
    .filter((item) => activeFormatFilter === 'all' || item.relativePath.startsWith(`${activeFormatFilter.replace(/^group:/, '')}/`))
    .filter((item) => !normalizedQuery || `${item.displayName} ${item.relativePath}`.toLowerCase().includes(normalizedQuery))
    .filter((item) => downloadFilter === 'all' || (downloadStatuses[item.relativePath] ?? 'not-downloaded') === downloadFilter)
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt) || left.displayName.localeCompare(right.displayName, 'zh-Hans-CN'));
}

export function filterFontItems(
  fonts: RemoteFontItem[],
  activeFormatFilter: string,
  normalizedQuery: string,
  downloadFilter: LibraryDownloadFilter,
  downloadStatuses: RemoteResourceDownloadStatusMap,
) {
  return fonts
    .filter((item) => activeFormatFilter === 'all' || fontFamilyGroupKey(item) === activeFormatFilter.replace(/^family:/, ''))
    .filter((item) => !normalizedQuery || `${item.displayName} ${item.familyDisplayName ?? ''} ${fontFamilyGroupKey(item)} ${item.style ?? ''} ${item.relativePath}`.toLowerCase().includes(normalizedQuery))
    .filter((item) => downloadFilter === 'all' || (downloadStatuses[item.relativePath] ?? 'not-downloaded') === downloadFilter)
    .sort((left, right) => fontDisplayTitle(left).localeCompare(fontDisplayTitle(right), 'zh-Hans-CN') || left.relativePath.localeCompare(right.relativePath));
}

function fontDisplayTitle(item: RemoteFontItem) {
  return item.displayName || item.family || fileBaseName(item.relativePath);
}

function fontFamilyGroupKey(item: RemoteFontItem) {
  return normalizeFontFamilyName(item.family || stripFontStyleSuffix(item.displayName) || fileBaseName(item.relativePath));
}

function groupFontItemsByFamily(
  items: RemoteFontItem[],
  downloadStatuses: RemoteResourceDownloadStatusMap,
  selectedPaths: Set<string>,
): FontFamilyGroup[] {
  const byFamily = new Map<string, RemoteFontItem[]>();
  for (const item of items) {
    const family = fontFamilyGroupKey(item);
    const familyItems = byFamily.get(family) ?? [];
    familyItems.push(item);
    byFamily.set(family, familyItems);
  }
  return [...byFamily.entries()]
    .map(([family, familyItems]) => {
      const sortedItems = [...familyItems].sort(compareFontStyles);
      const selectedCount = sortedItems.filter((item) => selectedPaths.has(item.relativePath)).length;
      return {
        family,
        displayName: fontFamilyDisplayName(sortedItems, family),
        items: sortedItems,
        downloadStatus: familyDownloadStatus(sortedItems, downloadStatuses),
        selected: selectedCount === sortedItems.length,
        partiallySelected: selectedCount > 0 && selectedCount < sortedItems.length,
      };
    })
    .sort((left, right) => left.displayName.localeCompare(right.displayName, 'zh-Hans-CN'));
}

function fontFamilyDisplayName(items: RemoteFontItem[], family: string) {
  const manifestDisplayName = items.find((item) => item.familyDisplayName?.trim())?.familyDisplayName?.trim();
  if (manifestDisplayName) return manifestDisplayName;
  if (knownFontFamilyLabels[family]) return knownFontFamilyLabels[family];
  const localized = items
    .map((item) => stripFontStyleSuffix(item.displayName))
    .find((name) => name && name !== family && /[\u3400-\u9fff]/.test(name));
  return localized || family;
}

function familyDownloadStatus(
  items: RemoteFontItem[],
  downloadStatuses: RemoteResourceDownloadStatusMap,
): RemoteResourceDownloadStatus {
  const statuses = items.map((item) => downloadStatuses[item.relativePath] ?? 'not-downloaded');
  if (statuses.some((status) => status === 'update-available')) return 'update-available';
  if (statuses.every((status) => status === 'downloaded')) return 'downloaded';
  return 'not-downloaded';
}

function fontStyleLabel(item: RemoteFontItem) {
  const parts = [item.style, item.weight ? String(item.weight) : undefined].filter(Boolean);
  return parts.length > 0 ? parts.join(' / ') : 'Regular';
}

function compareFontStyles(left: RemoteFontItem, right: RemoteFontItem) {
  return (left.weight ?? 400) - (right.weight ?? 400) || fontStyleLabel(left).localeCompare(fontStyleLabel(right), 'zh-Hans-CN');
}

function latestFontUpdatedAt(items: RemoteFontItem[]) {
  return items.map((item) => item.updatedAt).sort((left, right) => right.localeCompare(left))[0] ?? '';
}

function formatFamilySize(items: RemoteFontItem[]) {
  const total = items.reduce((sum, item) => sum + (item.size ?? 0), 0);
  return formatFileSize(total || undefined);
}

function stripFontStyleSuffix(value: string | undefined) {
  return (value ?? '')
    .replace(/\.(ttf|otf|ttc|otc|woff2?)$/i, '')
    .replace(/[-_]+(Thin|Extra\s*Light|Light|Regular|Medium|Semi\s*Bold|SemiBold|Bold|Extra\s*Bold|ExtraBold|Heavy|Black|Italic|\d{2,3})$/i, '')
    .replace(/\b(Thin|Extra\s*Light|Light|Regular|Medium|Semi\s*Bold|SemiBold|Bold|Extra\s*Bold|ExtraBold|Heavy|Black|Italic)\b/gi, '')
    .replace(/[-_\s]+$/g, '')
    .trim();
}

function normalizeFontFamilyName(value: string) {
  return stripFontStyleSuffix(value)
    .replace(/--+(Thin|Extra\s*Light|Light|Regular|Medium|Semi\s*Bold|SemiBold|Bold|Extra\s*Bold|ExtraBold|Heavy|Black|Italic|\d{2,3})$/i, '')
    .replace(/-(Thin|Extra\s*Light|Light|Regular|Medium|Semi\s*Bold|SemiBold|Bold|Extra\s*Bold|ExtraBold|Heavy|Black|Italic|\d{2,3})$/i, '')
    .replace(/[-_\s]+$/g, '')
    .trim();
}

function fileBaseName(relativePath: string) {
  return stripFontStyleSuffix(relativePath.split('/').at(-1));
}

function buildResourcePalette(index: number, kind: 'template' | 'logo') {
  const palettes = kind === 'template'
    ? ['linear-gradient(180deg, #d8ecf4 0%, #abcfe3 54%, #7ca6be 100%)', 'linear-gradient(180deg, #fff4df 0%, #ffd59c 50%, #f29231 100%)', 'linear-gradient(180deg, #f7efe9 0%, #f5d6cb 48%, #d9997b 100%)']
    : ['linear-gradient(180deg, #f8fafc 0%, #e2e8f0 100%)'];
  return palettes[index % palettes.length]!;
}

function logoDownloadStatusLabel(status: RemoteResourceDownloadStatus) {
  if (status === 'downloaded') return '已下载';
  if (status === 'update-available') return '有更新';
  return '未下载';
}

function hasDownloadStatuses(statuses: RemoteResourceDownloadStatusMap) {
  return Object.keys(statuses).length > 0;
}

function mergeDownloadStatuses(
  current: RemoteResourceDownloadStatusMap,
  incoming: RemoteResourceDownloadStatusMap,
) {
  let changed = false;
  const next = { ...current };
  for (const [relativePath, status] of Object.entries(incoming)) {
    if (next[relativePath] === status) continue;
    next[relativePath] = status;
    changed = true;
  }
  return changed ? next : current;
}

function formatFileSize(size: number | undefined) {
  if (!Number.isFinite(size || 0) || !size) return '-';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value || '-';
  return date.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' });
}

function getImageMimeType(relativePath: string) {
  const normalized = relativePath.toLowerCase();
  if (normalized.endsWith('.svg')) return 'image/svg+xml';
  if (normalized.endsWith('.jpg') || normalized.endsWith('.jpeg')) return 'image/jpeg';
  if (normalized.endsWith('.webp')) return 'image/webp';
  if (normalized.endsWith('.gif')) return 'image/gif';
  if (normalized.endsWith('.avif')) return 'image/avif';
  return 'image/png';
}
