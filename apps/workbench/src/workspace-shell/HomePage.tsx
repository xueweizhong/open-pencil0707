import { useEffect, useMemo, useState } from 'react';
import { type RemoteResourceCenterData } from '../settings/file-system-provider';
import { GalleryMasonry } from './GalleryMasonry';
import {
  getCachedRemoteResourceCenterSnapshot,
  isRemoteResourceCenterCacheFresh,
  readRemoteResourceCenterCached,
} from './remote-resource-cache';
import { workspaceTaskCards } from './workspace-data';
import type { DesignProjectSummary, GalleryCardItem } from './workspace-types';
import {
  WorkspaceAiStudioIcon,
  WorkspaceEditorIcon,
} from './workspace-icons';

function getDayPeriodGreeting(date: Date) {
  const hour = date.getHours();
  if (hour < 6) {
    return '凌晨好';
  }
  if (hour < 12) {
    return '早上好';
  }
  if (hour < 14) {
    return '中午好';
  }
  if (hour < 18) {
    return '下午好';
  }
  return '晚上好';
}

const HOME_RECENT_RESOURCE_LIMIT = 15;

type HomeRecentResourceState =
  | { status: 'loading'; data?: RemoteResourceCenterData }
  | { status: 'loaded'; data: RemoteResourceCenterData }
  | { status: 'error'; data?: RemoteResourceCenterData };

export function HomePage({
  onOpenAiStudio,
  onOpenResources,
  onOpenEditor,
  searchValue,
  designProjects,
}: {
  onOpenAiStudio(): void;
  onOpenResources(): void;
  onOpenEditor(): void;
  searchValue: string;
  designProjects: readonly DesignProjectSummary[];
}) {
  const [recentResourceState, setRecentResourceState] = useState<HomeRecentResourceState>(() => {
    const cached = getCachedRemoteResourceCenterSnapshot();
    if (!cached) return { status: 'loading' };
    return { status: 'loaded', data: cached };
  });
  const recentResourceItems = useMemo(
    () => buildHomeRecentResourceItems(recentResourceState.data, designProjects),
    [designProjects, recentResourceState.data],
  );
  const normalizedQuery = searchValue.trim().toLowerCase();
  const filteredRecentResourceItems = normalizedQuery
    ? recentResourceItems.filter((item) =>
        `${item.title} ${item.subtitle} ${item.tag}`.toLowerCase().includes(normalizedQuery),
      )
    : recentResourceItems;
  const visibleRecentResourceItems = filteredRecentResourceItems.slice(0, HOME_RECENT_RESOURCE_LIMIT);
  const greeting = getDayPeriodGreeting(new Date());

  useEffect(() => {
    let cancelled = false;

    if (getCachedRemoteResourceCenterSnapshot() && isRemoteResourceCenterCacheFresh()) {
      return;
    }

    const loadRecentResources = async () => {
      try {
        const data = await readRemoteResourceCenterCached();
        if (cancelled) {
          return;
        }
        setRecentResourceState({
          status: 'loaded',
          data,
        });
      } catch {
        if (!cancelled) {
          setRecentResourceState({ status: 'error' });
        }
      }
    };

    void loadRecentResources();
    return () => {
      cancelled = true;
    };
  }, []);

  const renderTaskCardVisual = (taskKey: string) => {
    const imageSrc =
      taskKey === 'ai-studio'
        ? '/home-ai-studio-card.png'
        : '/home-start-design-card.png';
    const imageAlt = taskKey === 'ai-studio' ? 'AI Studio' : '开始设计';

    return (
      <div
        className={`gtw-task-card-visual gtw-task-card-visual--${taskKey}`}
        aria-hidden="true"
      >
        <img src={imageSrc} alt={imageAlt} draggable={false} />
      </div>
    );
  };

  return (
    <section className="gtw-home-page" aria-label="工作台首页">
      <div className="gtw-home-hero-row">
        <div className="gtw-home-hero-copy">
          <h1>今天从哪项任务开始？</h1>
          <p>{greeting}，一切就绪。继续开始你的工作吧。</p>
        </div>
      </div>

      <section className="gtw-home-entry-row" aria-label="主入口">
        <div className="gtw-task-grid">
          {workspaceTaskCards.map((task) => {
            const handleClick = task.key === 'start-design' ? onOpenEditor : onOpenAiStudio;
            const TaskIcon = task.key === 'ai-studio' ? WorkspaceAiStudioIcon : WorkspaceEditorIcon;
            return (
              <button
                key={task.key}
                type="button"
                className={`gtw-task-card gtw-task-card--${task.accent}`}
                onClick={handleClick}
              >
                {renderTaskCardVisual(task.key)}
                <div className="gtw-task-card-copy">
                  <div className="gtw-task-card-icon">
                    <TaskIcon size={20} strokeWidth={1.9} />
                  </div>
                  <h3>{task.title}</h3>
                  <h4>{task.scenario}</h4>
                  <p>{task.description}</p>
                </div>
              </button>
            );
          })}
        </div>

      </section>

      <section className="gtw-waterfall-section" aria-label="最近新增内容">
        <div className="gtw-waterfall-heading">
          <h2>最近新增</h2>
          <button type="button" className="gtw-secondary-pill gtw-secondary-pill--plain" onClick={onOpenResources}>
            查看更多
          </button>
        </div>
        <div className="gtw-home-gallery-scroll">
          {visibleRecentResourceItems.length > 0 ? (
            <GalleryMasonry
              items={visibleRecentResourceItems}
              columns={5}
              minColumnWidth={248}
              className="gtw-home-masonry"
              showPlaceholderActions={false}
            />
          ) : (
            <div className="gtw-home-resource-empty">
              {recentResourceState.status === 'loading'
                ? '正在同步最近新增资源'
                : recentResourceState.status === 'error'
                  ? '最近新增资源同步失败，请稍后在资源中心刷新'
                  : normalizedQuery
                    ? '没有找到匹配的最近新增资源'
                    : '上传 Logo、设计模板或保存本地设计文件后，这里会显示最近新增资源'}
            </div>
          )}
        </div>
      </section>
    </section>
  );
}

export function buildHomeRecentResourceItems(
  data: RemoteResourceCenterData | undefined,
  designProjects: readonly DesignProjectSummary[] = [],
): GalleryCardItem[] {
  const templateItems = (data?.templates ?? []).map((template, index) => ({
    id: `template:${template.id}`,
    title: template.name,
    subtitle: template.tags.length > 0 ? template.tags.join(' / ') : template.category,
    tag: '设计模板',
    palette: buildHomeResourcePalette(index, 'template'),
    aspectRatio: template.previewPath ? '4 / 5' : '3 / 4',
    image: template.previewPath
      ? {
          kind: 'remote-template-preview' as const,
          remoteDirPath: template.remoteDirPath,
          previewPath: template.previewPath,
        }
      : undefined,
    tone: index % 3 === 0 ? 'cool' as const : index % 3 === 1 ? 'warm' as const : 'soft' as const,
    updatedAt: template.updatedAt,
  }));
  const logoItems = (data?.logos ?? []).map((logo, index) => ({
    id: `logo:${logo.relativePath}`,
    title: logo.displayName || getFileNameFromPath(logo.relativePath),
    subtitle: buildLogoSubtitle(logo),
    tag: 'LOGO',
    palette: buildHomeResourcePalette(index, 'logo'),
    aspectRatio: '1 / 1',
    image: {
      kind: 'remote-logo-preview' as const,
      relativePath: logo.relativePath,
    },
    tone: index % 2 === 0 ? 'soft' as const : 'cool' as const,
    updatedAt: logo.updatedAt,
  }));
  const designItems = designProjects.map((project, index) => ({
    id: `design:${project.documentId}`,
    title: project.name,
    subtitle: buildDesignProjectSubtitle(project),
    tag: '设计文件',
    palette: buildHomeResourcePalette(index, 'template'),
    aspectRatio: project.previewRelativePath ? '4 / 3' : '3 / 4',
    image: project.previewRelativePath
      ? {
          kind: 'local-design-preview' as const,
          previewRelativePath: project.previewRelativePath,
        }
      : undefined,
    tone: index % 3 === 0 ? 'cool' as const : index % 3 === 1 ? 'warm' as const : 'soft' as const,
    updatedAt: project.updatedAt,
  }));

  return [...designItems, ...templateItems, ...logoItems]
    .sort((left, right) => getTimeValue(right.updatedAt) - getTimeValue(left.updatedAt))
    .slice(0, HOME_RECENT_RESOURCE_LIMIT)
    .map(({ updatedAt: _updatedAt, ...item }) => item);
}

function buildDesignProjectSubtitle(project: DesignProjectSummary) {
  const parts = [formatHomeResourceDate(project.updatedAt), getFileNameFromPath(project.documentRelativePath)].filter(Boolean);
  return parts.join(' · ');
}

function buildLogoSubtitle(logo: RemoteResourceCenterData['logos'][number]) {
  const parts = [formatHomeResourceDate(logo.updatedAt), formatHomeResourceSize(logo.size)].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : logo.relativePath;
}

function getTimeValue(value: string) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : 0;
}

function getFileNameFromPath(relativePath: string) {
  const segments = relativePath.split('/').filter(Boolean);
  return segments.at(-1) ?? relativePath;
}

function formatHomeResourceDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return `${date.getFullYear()}-${`${date.getMonth() + 1}`.padStart(2, '0')}-${`${date.getDate()}`.padStart(2, '0')}`;
}

function formatHomeResourceSize(size: number | undefined) {
  if (!size || size <= 0) {
    return '';
  }
  if (size < 1024) {
    return `${size} B`;
  }
  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KB`;
  }
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

function buildHomeResourcePalette(index: number, kind: 'template' | 'logo') {
  const templatePalettes = [
    'linear-gradient(180deg, #d8ecf4 0%, #abcfe3 54%, #26343a 100%)',
    'linear-gradient(180deg, #fff4df 0%, #ffd59c 50%, #5a3513 100%)',
    'linear-gradient(180deg, #f7efe9 0%, #f5d6cb 48%, #3f2922 100%)',
  ];
  if (kind === 'logo') {
    return 'var(--gtw-gallery-logo-bg)';
  }
  return templatePalettes[index % templatePalettes.length] ?? templatePalettes[0];
}
