import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Download, ImageIcon } from 'lucide-react';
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
type LogoDownloadFilter = 'all' | RemoteResourceDownloadStatus;

const remotePrimaryCategories: ResourcePrimaryCategory[] = [
  { id: 'templates', label: '设计模板' },
  { id: 'logos', label: 'LOGO' },
];

const logoDownloadFilters: Array<{ value: LogoDownloadFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'downloaded', label: '已下载' },
  { value: 'update-available', label: '有更新' },
  { value: 'not-downloaded', label: '未下载' },
];

export function ResourceCenterPage({ searchValue }: { searchValue: string }) {
  const appMessages = useAppMessages();
  const [activePrimaryCategory, setActivePrimaryCategory] = useState('templates');
  const [activeFormatFilter, setActiveFormatFilter] = useState('all');
  const [remoteState, setRemoteState] = useState<RemoteResourceState>(() => {
    const cached = getCachedRemoteResourceCenterSnapshot();
    return cached ? { status: 'loaded', data: cached } : { status: 'idle' };
  });
  const [selectedLogoPaths, setSelectedLogoPaths] = useState<Set<string>>(() => new Set());
  const [logoDownloadFilter, setLogoDownloadFilter] = useState<LogoDownloadFilter>('all');
  const [logoDownloadStatuses, setLogoDownloadStatuses] = useState<RemoteResourceDownloadStatusMap>({});
  const [checkingDownloadedLogos, setCheckingDownloadedLogos] = useState(false);
  const [isDownloadingLogos, setIsDownloadingLogos] = useState(false);
  const [downloadingTemplateId, setDownloadingTemplateId] = useState<string>();

  useEffect(() => {
    if (remoteState.status === 'loaded') {
      return;
    }

    let cancelled = false;
    setRemoteState({ status: 'loading' });
    readRemoteResourceCenterCached()
      .then((data) => {
        if (!cancelled) {
          setRemoteState({ status: 'loaded', data });
          setActivePrimaryCategory('templates');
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
  }, [remoteState.status]);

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

  const visibleLogoPathSet = useMemo(() => new Set(visibleLogoItems.map((item) => item.relativePath)), [visibleLogoItems]);

  useEffect(() => {
    if (!primaryCategories.some((category) => category.id === activePrimaryCategory)) {
      setActivePrimaryCategory(primaryCategories[0]?.id ?? 'templates');
    }
  }, [activePrimaryCategory, primaryCategories]);

  useEffect(() => {
    if (!formatFilters.some((filter) => filter.id === activeFormatFilter)) {
      setActiveFormatFilter(formatFilters[0]?.id ?? 'all');
    }
  }, [activeFormatFilter, formatFilters]);

  useEffect(() => {
    setSelectedLogoPaths((current) => {
      const next = new Set([...current].filter((path) => visibleLogoPathSet.has(path)));
      return next.size === current.size ? current : next;
    });
  }, [visibleLogoPathSet]);

  useEffect(() => {
    if (remoteState.status !== 'loaded') {
      setLogoDownloadStatuses({});
      return;
    }
    const desktopRuntime = getDesktopRuntime();
    if (!desktopRuntime?.readRemoteLibraryDownloadStatuses) {
      setLogoDownloadStatuses({});
      return;
    }
    let cancelled = false;
    setCheckingDownloadedLogos(true);
    desktopRuntime.readRemoteLibraryDownloadStatuses('logo', remoteState.data.logos)
      .then((statuses) => {
        if (!cancelled) setLogoDownloadStatuses(statuses);
      })
      .finally(() => {
        if (!cancelled) setCheckingDownloadedLogos(false);
      });
    return () => {
      cancelled = true;
    };
  }, [remoteState]);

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

  return (
    <section className="gtw-resources-page" aria-label="资源中心">
      <header className="gtw-resources-header">
        <div>
          <h1>资源中心</h1>
          <p>{remoteState.status === 'loaded' ? '浏览线上模板和 LOGO，按需下载到本地素材库。' : '正在连接线上资源，加载真实模板和 LOGO。'}</p>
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
        <div className="gtw-gallery-toolbar">
          {formatFilters.map((filter) => (
            <button key={filter.id} type="button" className={filter.id === activeFormatFilter ? 'gtw-filter-chip gtw-filter-chip--active' : 'gtw-filter-chip'} onClick={() => setActiveFormatFilter(filter.id)}>
              {filter.label}
            </button>
          ))}
        </div>
        {isLogoCategory ? (
          <div className="gtw-resource-manage-toolbar">
            <div className="gtw-resource-download-filter" aria-label="LOGO 下载状态筛选">
              {logoDownloadFilters.map((filter) => (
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
        ) : null}
      </div>

      <section className="gtw-gallery-panel">
        {remoteState.status === 'loading' ? <div className="gtw-resource-status">正在同步线上资源...</div> : null}
        {remoteState.status === 'error' ? <div className="gtw-resource-status gtw-resource-status--error">{remoteState.error}</div> : null}
        {isLogoCategory ? (
          visibleLogoItems.length > 0 ? (
            <LogoResourceGrid items={visibleLogoItems} selectedPaths={selectedLogoPaths} onToggleSelection={toggleLogoSelection} downloadStatuses={logoDownloadStatuses} />
          ) : (
            <div className="gtw-resource-status">当前分类还没有 LOGO。</div>
          )
        ) : filteredGalleryItems.length > 0 ? (
          <GalleryMasonry items={filteredGalleryItems} columns={5} minColumnWidth={248} className="gtw-resource-masonry" onItemDownload={activePrimaryCategory === 'templates' && !downloadingTemplateId ? downloadTemplate : undefined} />
        ) : remoteState.status === 'loaded' ? (
          <div className="gtw-resource-status">当前分类还没有资源。</div>
        ) : null}
      </section>
    </section>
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

function getTemplateFilterId(template: RemoteResourceCenterData['templates'][number]) {
  return `tag:${(template.tags[0] || template.category || '').trim()}`;
}

export function filterLogoItems(
  logos: RemoteLogoItem[],
  activeFormatFilter: string,
  normalizedQuery: string,
  downloadFilter: LogoDownloadFilter,
  downloadStatuses: RemoteResourceDownloadStatusMap,
) {
  return logos
    .filter((item) => activeFormatFilter === 'all' || item.relativePath.startsWith(`${activeFormatFilter.replace(/^group:/, '')}/`))
    .filter((item) => !normalizedQuery || `${item.displayName} ${item.relativePath}`.toLowerCase().includes(normalizedQuery))
    .filter((item) => downloadFilter === 'all' || (downloadStatuses[item.relativePath] ?? 'not-downloaded') === downloadFilter)
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt) || left.displayName.localeCompare(right.displayName, 'zh-Hans-CN'));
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
