import { useEffect, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  readBlobFileFromStoredDirectory,
  type RemoteResourceCenterData,
} from '../settings/file-system-provider';
import { GalleryMasonry } from './GalleryMasonry';
import {
  getCachedRemoteResourceCenterSnapshot,
  isRemoteResourceCenterCacheFresh,
  readRemoteResourceCenterCached,
} from './remote-resource-cache';
import { workspaceTaskCards } from './workspace-data';
import type { GalleryCardItem, RecentDesignSummary } from './workspace-types';
import {
  WorkspaceAiStudioIcon,
  WorkspaceArrowRightIcon,
  WorkspaceEditorIcon,
  WorkspacePlayIcon,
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

function formatRecentDesignMeta(summary: RecentDesignSummary) {
  const date = new Date(summary.updatedAt);
  const timeLabel = Number.isNaN(date.getTime())
    ? '刚刚更新'
    : `${date.getFullYear()}-${`${date.getMonth() + 1}`.padStart(2, '0')}-${`${date.getDate()}`.padStart(2, '0')} ${`${date.getHours()}`.padStart(2, '0')}:${`${date.getMinutes()}`.padStart(2, '0')}`;
  return `${timeLabel} · ${summary.boardCount} 个画板 · ${summary.assetCount} 个素材`;
}

function formatRecentOpenedAt(summary: RecentDesignSummary) {
  const date = new Date(summary.openedAt);
  if (Number.isNaN(date.getTime())) {
    return '最近打开';
  }
  return `最近打开 · ${`${date.getMonth() + 1}`.padStart(2, '0')}-${`${date.getDate()}`.padStart(2, '0')} ${`${date.getHours()}`.padStart(2, '0')}:${`${date.getMinutes()}`.padStart(2, '0')}`;
}

function updateTaskCardTilt(event: ReactPointerEvent<HTMLButtonElement>) {
  const card = event.currentTarget;
  const rect = card.getBoundingClientRect();
  const offsetX = event.clientX - rect.left;
  const offsetY = event.clientY - rect.top;
  const ratioX = offsetX / rect.width - 0.5;
  const ratioY = offsetY / rect.height - 0.5;
  const rotateY = ratioX * 10;
  const rotateX = ratioY * -10;
  const shineX = `${((offsetX / rect.width) * 100).toFixed(2)}%`;
  const shineY = `${((offsetY / rect.height) * 100).toFixed(2)}%`;

  card.style.setProperty('--gtw-task-card-rotate-x', `${rotateX.toFixed(2)}deg`);
  card.style.setProperty('--gtw-task-card-rotate-y', `${rotateY.toFixed(2)}deg`);
  card.style.setProperty('--gtw-task-card-shine-x', shineX);
  card.style.setProperty('--gtw-task-card-shine-y', shineY);
}

function resetTaskCardTilt(event: ReactPointerEvent<HTMLButtonElement>) {
  const card = event.currentTarget;
  card.style.setProperty('--gtw-task-card-rotate-x', '0deg');
  card.style.setProperty('--gtw-task-card-rotate-y', '0deg');
  card.style.setProperty('--gtw-task-card-shine-x', '50%');
  card.style.setProperty('--gtw-task-card-shine-y', '0%');
}

const HOME_RECENT_RESOURCE_LIMIT = 15;

type HomeRecentResourceState =
  | { status: 'loading'; items: GalleryCardItem[]; totalCount: number }
  | { status: 'loaded'; items: GalleryCardItem[]; totalCount: number }
  | { status: 'error'; items: GalleryCardItem[]; totalCount: number };

export function HomePage({
  onOpenAiStudio,
  onOpenResources,
  onOpenEditor,
  onOpenRecentDesign,
  recentDesignHistory,
  searchValue,
}: {
  onOpenAiStudio(): void;
  onOpenResources(): void;
  onOpenEditor(): void;
  onOpenRecentDesign(summary: RecentDesignSummary): void;
  recentDesignHistory: readonly RecentDesignSummary[];
  searchValue: string;
}) {
  const [recentResourceState, setRecentResourceState] = useState<HomeRecentResourceState>(() => {
    const cached = getCachedRemoteResourceCenterSnapshot();
    if (!cached) return { status: 'loading', items: [], totalCount: 0 };
    return {
      status: 'loaded',
      items: buildHomeRecentResourceItems(cached),
      totalCount: cached.templates.length + cached.logos.length,
    };
  });
  const normalizedQuery = searchValue.trim().toLowerCase();
  const filteredRecentResourceItems = normalizedQuery
    ? recentResourceState.items.filter((item) =>
        `${item.title} ${item.subtitle} ${item.tag}`.toLowerCase().includes(normalizedQuery),
      )
    : recentResourceState.items;
  const visibleRecentResourceItems = filteredRecentResourceItems.slice(0, HOME_RECENT_RESOURCE_LIMIT);
  const greeting = getDayPeriodGreeting(new Date());
  const hasRecentDesignHistory = recentDesignHistory.length > 0;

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
        const items = buildHomeRecentResourceItems(data);
        setRecentResourceState({
          status: 'loaded',
          items,
          totalCount: data.templates.length + data.logos.length,
        });
      } catch {
        if (!cancelled) {
          setRecentResourceState({ status: 'error', items: [], totalCount: 0 });
        }
      }
    };

    void loadRecentResources();
    return () => {
      cancelled = true;
    };
  }, []);

  const renderTaskCardVisual = (taskKey: string) => {
    if (taskKey === 'ai-studio') {
      return (
        <div className="gtw-task-card-visual gtw-task-card-visual--ai-studio" aria-hidden="true">
          <div className="gtw-task-card-prompt">
            <p>
              构图更完整的
              <span className="gtw-task-card-highlight"> 电商海报主视觉 </span>
              ，补充角色、光感与场景细节，适合做高点击封面。
            </p>
          </div>
          <div className="gtw-task-card-pill">
            <span className="gtw-task-card-pill-icon">
              <WorkspaceAiStudioIcon size={14} strokeWidth={2} />
            </span>
            <strong>补充更多细节</strong>
          </div>
          <div className="gtw-task-card-cursor">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 2L20 11L11 13L9 22L4 2Z" />
            </svg>
          </div>
        </div>
      );
    }

    return (
      <div className="gtw-task-card-visual gtw-task-card-visual--start-design" aria-hidden="true">
        <div className="gtw-task-card-grid">
          <span />
          <span />
          <span />
          <span />
        </div>
        <div className="gtw-task-card-surface">
          <div className="gtw-task-card-surface-bar">
            <span />
            <span />
            <span />
          </div>
          <div className="gtw-task-card-layout">
            <div className="gtw-task-card-layout-title" />
            <div className="gtw-task-card-layout-row" />
            <div className="gtw-task-card-layout-row gtw-task-card-layout-row--short" />
          </div>
        </div>
        <div className="gtw-task-card-chip">快速进入画布</div>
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
                onPointerMove={updateTaskCardTilt}
                onPointerLeave={resetTaskCardTilt}
                onPointerCancel={resetTaskCardTilt}
              >
                <div className="gtw-task-card-topline">
                  <span className="gtw-task-card-badge">{task.key === 'ai-studio' ? 'AI Studio' : 'Start Design'}</span>
                  <div className="gtw-task-card-play">
                    <WorkspacePlayIcon size={18} strokeWidth={2.1} />
                  </div>
                </div>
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

        <div className="gtw-home-continue-card">
          <div className="gtw-home-continue-head">
            <h3>继续上次工作</h3>
            <span>{hasRecentDesignHistory ? `最近 ${recentDesignHistory.length} 个项目` : '暂无最近项目'}</span>
          </div>
          {hasRecentDesignHistory ? (
            <div className="gtw-home-continue-list">
              {recentDesignHistory.map((summary) => (
                <button
                  key={`${summary.documentId}:${summary.openedAt}`}
                  type="button"
                  className="gtw-home-continue-item"
                  onClick={() => onOpenRecentDesign(summary)}
                >
                  <RecentDesignThumbnail summary={summary} />
                  <div className="gtw-home-continue-copy">
                    <span className="gtw-home-continue-tag">{formatRecentOpenedAt(summary)}</span>
                    <strong>{summary.name}</strong>
                    <span className="gtw-home-continue-meta">{formatRecentDesignMeta(summary)}</span>
                  </div>
                  <span className="gtw-home-play" aria-hidden="true">
                    <WorkspaceArrowRightIcon size={18} strokeWidth={2.2} />
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="gtw-home-continue-empty">
              <p>当前还没有最近项目，进入编辑器后会从当前文件继续，保存后这里会展示真实缩略图。</p>
              <button type="button" className="gtw-home-continue-primary" onClick={onOpenEditor}>
                进入开始设计
              </button>
            </div>
          )}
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
            <GalleryMasonry items={visibleRecentResourceItems} columns={5} minColumnWidth={248} className="gtw-home-masonry" />
          ) : (
            <div className="gtw-home-resource-empty">
              {recentResourceState.status === 'loading'
                ? '正在同步最近新增资源'
                : recentResourceState.status === 'error'
                  ? '最近新增资源同步失败，请稍后在资源中心刷新'
                  : normalizedQuery
                    ? '没有找到匹配的最近新增资源'
                    : '上传 Logo 或设计模板后，这里会显示最近新增资源'}
            </div>
          )}
        </div>
      </section>
    </section>
  );
}

export function buildHomeRecentResourceItems(data: RemoteResourceCenterData): GalleryCardItem[] {
  const templateItems = data.templates.map((template, index) => ({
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
  const logoItems = data.logos.map((logo, index) => ({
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

  return [...templateItems, ...logoItems]
    .sort((left, right) => getTimeValue(right.updatedAt) - getTimeValue(left.updatedAt))
    .slice(0, HOME_RECENT_RESOURCE_LIMIT)
    .map(({ updatedAt: _updatedAt, ...item }) => item);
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

function RecentDesignThumbnail({ summary }: { summary: RecentDesignSummary }) {
  const [imageUrl, setImageUrl] = useState<string>();

  useEffect(() => {
    if (!summary.folderName || !summary.previewRelativePath) {
      setImageUrl(undefined);
      return;
    }

    let cancelled = false;
    let objectUrl: string | undefined;

    const loadPreview = async () => {
      try {
        const blob = await readBlobFileFromStoredDirectory(
          'designFiles',
          `${summary.folderName}/${summary.previewRelativePath}`,
        );
        if (!blob || cancelled) {
          return;
        }
        objectUrl = URL.createObjectURL(blob);
        setImageUrl(objectUrl);
      } catch {
        if (!cancelled) {
          setImageUrl(undefined);
        }
      }
    };

    void loadPreview();
    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [summary.folderName, summary.previewRelativePath]);

  return (
    <div className={`gtw-home-continue-thumb${imageUrl ? ' gtw-home-continue-thumb--image' : ''}`} aria-hidden="true">
      {imageUrl ? <img src={imageUrl} alt="" loading="lazy" /> : <span>{summary.boardCount} 画板</span>}
    </div>
  );
}
