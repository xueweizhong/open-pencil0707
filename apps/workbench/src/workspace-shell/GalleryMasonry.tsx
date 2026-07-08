import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Download } from 'lucide-react';
import { getDesktopRuntime, readBlobFileFromStoredDirectory } from '../settings/file-system-provider';
import type { GalleryCardItem } from './workspace-types';

type GalleryCoverLoadState = 'idle' | 'loading' | 'loaded' | 'error';

function estimateCardHeight(aspectRatio: string) {
  const matched = aspectRatio.match(/^\s*([\d.]+)\s*\/\s*([\d.]+)\s*$/);
  if (!matched) {
    return 1;
  }

  const width = Number(matched[1]);
  const height = Number(matched[2]);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return 1;
  }

  return height / width;
}

function buildColumns(items: readonly GalleryCardItem[], count: number) {
  const columnCount = Math.max(1, Math.trunc(count) || 1);
  const columns: GalleryCardItem[][] = Array.from({ length: columnCount }, () => []);
  const columnHeights = Array.from({ length: columnCount }, () => 0);

  items.forEach((item) => {
    let targetColumnIndex = 0;
    for (let index = 1; index < columnHeights.length; index += 1) {
      if (columnHeights[index] < columnHeights[targetColumnIndex]) {
        targetColumnIndex = index;
      }
    }

    columns[targetColumnIndex]?.push(item);
    columnHeights[targetColumnIndex] += estimateCardHeight(item.aspectRatio);
  });
  return columns;
}

export function GalleryMasonry({
  items,
  columns = 3,
  className = '',
  minColumnWidth = 220,
  onItemDownload,
  showPlaceholderActions = true,
}: {
  items: readonly GalleryCardItem[];
  columns?: number;
  className?: string;
  minColumnWidth?: number;
  onItemDownload?(item: GalleryCardItem): void;
  showPlaceholderActions?: boolean;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [resolvedColumns, setResolvedColumns] = useState(() => Math.max(1, Math.trunc(columns) || 1));

  useEffect(() => {
    const element = rootRef.current;
    if (!element || typeof ResizeObserver === 'undefined') {
      setResolvedColumns(Math.max(1, Math.trunc(columns) || 1));
      return;
    }

    const maxColumns = Math.max(1, Math.trunc(columns) || 1);
    const safeMinColumnWidth = Math.max(120, Math.round(minColumnWidth) || 220);

    const updateColumns = (width: number) => {
      const nextColumns = Math.max(1, Math.min(maxColumns, Math.floor(width / safeMinColumnWidth) || 1));
      setResolvedColumns(nextColumns);
    };

    updateColumns(element.clientWidth);

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) {
        return;
      }
      updateColumns(entry.contentRect.width);
    });

    observer.observe(element);
    return () => observer.disconnect();
  }, [columns, minColumnWidth]);

  const galleryColumns = buildColumns(items, resolvedColumns);

  return (
    <div
      ref={rootRef}
      className={`gtw-masonry ${className}`.trim()}
      style={{ '--gtw-masonry-columns': resolvedColumns } as CSSProperties}
      aria-label="模板画廊"
    >
      {galleryColumns.map((column, columnIndex) => (
        <div key={`column-${columnIndex}`} className="gtw-masonry__column">
          {column.map((item) => (
            <article
              key={item.id}
              className={[
                'gtw-gallery-card',
                `gtw-gallery-card--${item.tone ?? 'warm'}`,
                item.image?.kind === 'remote-logo-preview' ? 'gtw-gallery-card--logo' : '',
              ].filter(Boolean).join(' ')}
              style={{ '--gtw-gallery-ratio': item.aspectRatio } as CSSProperties}
            >
              <GalleryCardCover item={item} />
              <div className="gtw-gallery-shade" aria-hidden="true" />
              {onItemDownload ? (
                <div className="gtw-gallery-actions">
                  <button type="button" onClick={() => onItemDownload(item)} aria-label={`下载 ${item.title}`}>
                    <Download size={15} aria-hidden="true" />
                  </button>
                </div>
              ) : showPlaceholderActions ? (
                <div className="gtw-gallery-actions" aria-hidden="true">
                  <span>♡</span>
                  <span>⋯</span>
                </div>
              ) : null}
              <div className="gtw-gallery-overlay">
                <span>{item.tag}</span>
                <strong>{item.title}</strong>
                <p>{item.subtitle}</p>
              </div>
            </article>
          ))}
        </div>
      ))}
    </div>
  );
}

function GalleryCardCover({ item }: { item: GalleryCardItem }) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [imageUrl, setImageUrl] = useState<string>();
  const [loadState, setLoadState] = useState<GalleryCoverLoadState>(item.image ? 'idle' : 'loaded');

  useEffect(() => {
    const image = item.image;
    const element = rootRef.current;
    if (!image || !element) {
      setImageUrl(undefined);
      setLoadState('loaded');
      return;
    }

    let cancelled = false;
    let objectUrl: string | undefined;
    const loadPreview = async () => {
      const desktopRuntime = getDesktopRuntime();
      try {
        setLoadState('loading');
        const bytes = await readGalleryImageBytes(image, desktopRuntime);
        if (!bytes) {
          if (!cancelled) {
            setLoadState('error');
          }
          return;
        }
        if (cancelled) {
          return;
        }
        objectUrl = URL.createObjectURL(new Blob([bytes], { type: getImageMimeType(getGalleryImagePath(image)) }));
        setImageUrl(objectUrl);
      } catch {
        if (!cancelled) {
          setImageUrl(undefined);
          setLoadState('error');
        }
      }
    };

    if (typeof IntersectionObserver === 'undefined') {
      void loadPreview();
      return () => {
        cancelled = true;
        if (objectUrl) {
          URL.revokeObjectURL(objectUrl);
        }
      };
    }

    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        void loadPreview();
      }
    }, { rootMargin: '360px' });

    observer.observe(element);
    return () => {
      cancelled = true;
      observer.disconnect();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [item.image]);

  const showSkeleton = Boolean(item.image) && loadState !== 'loaded';

  return (
    <div
      ref={rootRef}
      className={[
        'gtw-gallery-cover',
        item.image?.kind === 'remote-logo-preview' ? 'gtw-gallery-cover--logo' : '',
        showSkeleton ? 'gtw-gallery-cover--loading' : '',
      ].filter(Boolean).join(' ')}
      style={{ background: item.image?.kind === 'remote-logo-preview' ? 'var(--gtw-gallery-logo-bg)' : item.palette }}
    >
      {showSkeleton ? <div className="gtw-gallery-cover-skeleton" aria-hidden="true" /> : null}
      {imageUrl ? (
        <img
          className={loadState === 'loaded' ? 'gtw-gallery-cover-image gtw-gallery-cover-image--loaded' : 'gtw-gallery-cover-image'}
          src={imageUrl}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={() => setLoadState('loaded')}
          onError={() => {
            setImageUrl(undefined);
            setLoadState('error');
          }}
        />
      ) : null}
    </div>
  );
}

async function readGalleryImageBytes(
  image: GalleryCardItem['image'],
  desktopRuntime: ReturnType<typeof getDesktopRuntime>,
) {
  if (!image) {
    return undefined;
  }
  if (image.kind === 'remote-template-preview') {
    if (!desktopRuntime?.readRemoteTemplateFile) {
      return undefined;
    }
    return desktopRuntime.readRemoteTemplateFile(image.remoteDirPath, image.previewPath);
  }
  if (image.kind === 'local-design-preview') {
    const blob = await readBlobFileFromStoredDirectory('designFiles', image.previewRelativePath);
    return blob ? blob.arrayBuffer() : undefined;
  }
  if (!desktopRuntime?.readRemoteLibraryFile) {
    return undefined;
  }
  return desktopRuntime.readRemoteLibraryFile('logo', image.relativePath);
}

function getGalleryImagePath(image: NonNullable<GalleryCardItem['image']>) {
  if (image.kind === 'remote-template-preview') {
    return image.previewPath;
  }
  if (image.kind === 'local-design-preview') {
    return image.previewRelativePath;
  }
  return image.relativePath;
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
