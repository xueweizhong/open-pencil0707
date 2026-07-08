import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Download } from 'lucide-react';
import { getDesktopRuntime, readBlobFileFromStoredDirectory } from '../settings/file-system-provider';
import type { GalleryCardItem } from './workspace-types';

type GalleryCoverLoadState = 'idle' | 'loading' | 'loaded' | 'error';

type GalleryImageCacheEntry = {
  url?: string;
  promise?: Promise<string | undefined>;
  error?: true;
};

const galleryImageUrlCache = new Map<string, GalleryImageCacheEntry>();
const galleryImageUrlCacheLimit = 120;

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
  const imageCacheKey = item.image ? getGalleryImageCacheKey(item.image) : undefined;
  const cachedImageUrl = imageCacheKey ? galleryImageUrlCache.get(imageCacheKey)?.url : undefined;
  const [imageUrl, setImageUrl] = useState<string | undefined>(cachedImageUrl);
  const [loadState, setLoadState] = useState<GalleryCoverLoadState>(
    item.image ? cachedImageUrl ? 'loaded' : 'idle' : 'loaded',
  );

  useEffect(() => {
    const image = item.image;
    const element = rootRef.current;
    if (!image || !element) {
      setImageUrl(undefined);
      setLoadState('loaded');
      return;
    }

    const cacheKey = getGalleryImageCacheKey(image);
    const cachedEntry = galleryImageUrlCache.get(cacheKey);
    if (cachedEntry?.url) {
      setImageUrl(cachedEntry.url);
      setLoadState('loaded');
      return;
    }
    if (cachedEntry?.error) {
      setImageUrl(undefined);
      setLoadState('error');
      return;
    }

    let cancelled = false;
    const loadPreview = async () => {
      try {
        setLoadState('loading');
        const url = await readGalleryImageUrlCached(image, cacheKey);
        if (!url) {
          if (!cancelled) {
            setLoadState('error');
          }
          return;
        }
        if (cancelled) {
          return;
        }
        setImageUrl(url);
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
    };
  }, [imageCacheKey, item.image]);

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

async function readGalleryImageUrlCached(
  image: NonNullable<GalleryCardItem['image']>,
  cacheKey: string,
) {
  const cachedEntry = galleryImageUrlCache.get(cacheKey);
  if (cachedEntry?.url) {
    return cachedEntry.url;
  }
  if (cachedEntry?.promise) {
    return cachedEntry.promise;
  }

  const promise = readGalleryImageBytes(image, getDesktopRuntime())
    .then((bytes) => {
      if (!bytes) {
        galleryImageUrlCache.set(cacheKey, { error: true });
        return undefined;
      }
      const url = URL.createObjectURL(new Blob([bytes], { type: getImageMimeType(getGalleryImagePath(image)) }));
      galleryImageUrlCache.set(cacheKey, { url });
      pruneGalleryImageUrlCache();
      return url;
    })
    .catch((error) => {
      galleryImageUrlCache.set(cacheKey, { error: true });
      throw error;
    });

  galleryImageUrlCache.set(cacheKey, { promise });
  return promise;
}

function pruneGalleryImageUrlCache() {
  while (galleryImageUrlCache.size > galleryImageUrlCacheLimit) {
    const oldestKey = galleryImageUrlCache.keys().next().value;
    if (!oldestKey) {
      return;
    }
    const oldestEntry = galleryImageUrlCache.get(oldestKey);
    if (oldestEntry?.url) {
      URL.revokeObjectURL(oldestEntry.url);
    }
    galleryImageUrlCache.delete(oldestKey);
  }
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

function getGalleryImageCacheKey(image: NonNullable<GalleryCardItem['image']>) {
  if (image.kind === 'remote-template-preview') {
    return `${image.kind}:${image.remoteDirPath}/${image.previewPath}`;
  }
  return `${image.kind}:${getGalleryImagePath(image)}`;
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
