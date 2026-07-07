"use client";

import { Download, FolderPlus, MoreHorizontal, RefreshCw, Search } from "lucide-react";
import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { App, Button, Dropdown, Empty, Input, Modal, Pagination, Spin, Tag, type MenuProps } from "antd";
import { saveAs } from "file-saver";

import { useCopyText } from "@/hooks/use-copy-text";
import { readImageGenerationLogs, resolveGeneratedImageUrl, syncMissingImageGenerationFiles, type GeneratedImage, type GenerationLog } from "@/services/image-generation-log-store";
import { persistMaterialImageAssetFile } from "@/services/material-asset-files";
import { useAssetStore } from "@/stores/use-asset-store";

const ALL_MODELS = "全部模型";

type GalleryItem = {
    id: string;
    logId: string;
    imageId: string;
    imageIndex: number;
    title: string;
    prompt: string;
    model: string;
    createdAt: number;
    time: string;
    size: string;
    quality: string;
    width: number;
    height: number;
    bytes: number;
    durationMs: number;
    storageKey?: string;
    localRelativePath?: string;
    mimeType?: string;
    src: string;
    image: GeneratedImage;
};

const GALLERY_PAGE_SIZE = 36;

export default function PromptsPage() {
    const { message } = App.useApp();
    const addAsset = useAssetStore((state) => state.addAsset);
    const copyText = useCopyText();
    const [logs, setLogs] = useState<GenerationLog[]>([]);
    const [loading, setLoading] = useState(true);
    const [keyword, setKeyword] = useState("");
    const [selectedModel, setSelectedModel] = useState(ALL_MODELS);
    const [page, setPage] = useState(1);
    const [selectedItem, setSelectedItem] = useState<GalleryItem | null>(null);

    useEffect(() => {
        void refreshGallery();
    }, []);

    const refreshGallery = async () => {
        setLoading(true);
        try {
            const syncResult = await syncMissingImageGenerationFiles();
            setLogs(await readImageGenerationLogs({ hydrateImages: false }));
            if (syncResult.removedImages > 0 || syncResult.removedLogs > 0) {
                message.info(`已同步清理 ${syncResult.removedImages} 张已删除的本地图片`);
            }
        } catch (error) {
            message.error(error instanceof Error ? error.message : "读取图片库失败");
        } finally {
            setLoading(false);
        }
    };

    const allItems = useMemo(() => logs.flatMap((log) => flattenLogImages(log)), [logs]);
    const modelOptions = [ALL_MODELS, ...Array.from(new Set(allItems.map((item) => item.model).filter(Boolean)))];
    const normalizedKeyword = keyword.trim().toLowerCase();
    const filteredItems = useMemo(() => allItems.filter((item) => {
        if (selectedModel !== ALL_MODELS && item.model !== selectedModel) return false;
        if (!normalizedKeyword) return true;
        return [item.title, item.prompt, item.model, item.size, item.quality].some((field) => field.toLowerCase().includes(normalizedKeyword));
    }), [allItems, normalizedKeyword, selectedModel]);
    const visibleItems = useMemo(() => filteredItems.slice((page - 1) * GALLERY_PAGE_SIZE, page * GALLERY_PAGE_SIZE), [filteredItems, page]);

    useEffect(() => {
        const maxPage = Math.max(1, Math.ceil(filteredItems.length / GALLERY_PAGE_SIZE));
        setPage((value) => Math.min(value, maxPage));
    }, [filteredItems.length]);

    const saveGalleryAsset = async (item: GalleryItem) => {
        try {
            const src = await resolveGeneratedImageUrl(item.image);
            if (!src) throw new Error("图片文件已删除，请刷新画廊同步记录。");
            const localRelativePath = await persistMaterialImageAssetFile({ title: item.title, dataUrl: src, storageKey: item.storageKey, mimeType: item.mimeType });
            addAsset({
                kind: "image",
                title: item.title,
                coverUrl: src,
                tags: [item.model, item.size, item.quality].filter(Boolean),
                source: "AI Studio 图片库",
                data: {
                    dataUrl: src,
                    storageKey: item.storageKey,
                    width: item.width,
                    height: item.height,
                    bytes: item.bytes,
                    mimeType: item.mimeType || "image/png",
                },
                metadata: {
                    source: "ai-studio-gallery",
                    logId: item.logId,
                    imageId: item.imageId,
                    prompt: item.prompt,
                    localRelativePath,
                },
            });
            message.success("已加入我的素材");
        } catch (error) {
            message.error(error instanceof Error ? error.message : "保存素材图片失败");
        }
    };

    const downloadImage = async (item: GalleryItem) => {
        const src = await resolveGeneratedImageUrl(item.image);
        if (!src) {
            message.error("图片文件已删除，请刷新画廊同步记录。");
            return;
        }
        saveAs(src, `${item.title || "项目"}-${item.imageIndex + 1}.png`);
    };

    return (
        <div className="flex h-full flex-col overflow-hidden bg-background text-stone-900 dark:text-stone-100">
            <main className="ai-studio-page-surface min-h-0 flex-1 overflow-y-auto px-6 py-8">
                <div className="mx-auto max-w-[1680px]">
                    <div className="flex flex-col gap-6">
                        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
                            <div>
                                <h1 className="app-type-page-title text-stone-950 dark:text-stone-100">画廊</h1>
                                <p className="app-type-body mt-2 text-stone-600 dark:text-stone-300">这里直接展示 AI Studio 里已经生成过的图片，作为你的本地结果画廊。</p>
                            </div>
                            <div className="app-type-body flex flex-wrap items-center gap-3 text-stone-600 dark:text-stone-300">
                                <span>{allItems.length} 张图片</span>
                                <span>{logs.length} 条生成记录</span>
                                <Button icon={<RefreshCw className="size-4" />} onClick={() => void refreshGallery()}>
                                    刷新
                                </Button>
                            </div>
                        </div>

                        <div className="flex flex-col gap-4">
                            <Input size="large" className="w-full" prefix={<Search className="size-4 text-stone-400" />} value={keyword} placeholder="按提示词、模型、尺寸搜索图片" onChange={(event) => { setPage(1); setKeyword(event.target.value); }} />
                            <div className="flex flex-wrap gap-2">
                                {modelOptions.map((model) => (
                                    <Tag.CheckableTag key={model} checked={selectedModel === model} className={selectedModel === model ? "prompt-filter-tag is-active" : "prompt-filter-tag"} onChange={() => { setPage(1); setSelectedModel(model); }}>
                                        {model}
                                    </Tag.CheckableTag>
                                ))}
                            </div>
                        </div>

                        {loading ? (
                            <div className="flex h-80 items-center justify-center">
                                <Spin />
                            </div>
                        ) : filteredItems.length ? (
                            <div className="space-y-5">
                                <div className="columns-1 gap-4 sm:columns-2 md:columns-3 xl:columns-4 2xl:columns-5">
                                    {visibleItems.map((item) => (
                                        <GalleryCard key={item.id} item={item} onOpen={() => setSelectedItem(item)} onSaveAsset={() => void saveGalleryAsset(item)} onDownload={() => void downloadImage(item)} />
                                    ))}
                                </div>
                                {filteredItems.length > GALLERY_PAGE_SIZE ? (
                                    <div className="flex justify-center">
                                        <Pagination current={page} pageSize={GALLERY_PAGE_SIZE} total={filteredItems.length} onChange={setPage} showSizeChanger={false} />
                                    </div>
                                ) : null}
                            </div>
                        ) : (
                            <div className="ai-studio-empty flex min-h-[420px] items-center justify-center rounded-2xl">
                                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={logs.length ? "没有找到匹配的图片" : "还没有生成记录，先去 AI Studio 生成一些图片吧"} />
                            </div>
                        )}
                    </div>
                </div>
            </main>

            <Modal
                title={selectedItem?.title || "图片详情"}
                open={Boolean(selectedItem)}
                width={980}
                footer={
                    selectedItem
                        ? [
                              <Button key="copy" onClick={() => copyText(selectedItem.prompt, "提示词已复制")}>
                                  复制提示词
                              </Button>,
                              <Button key="asset" onClick={() => void saveGalleryAsset(selectedItem)}>
                                  加入我的素材
                              </Button>,
                              <Button key="download" type="primary" icon={<Download className="size-4" />} onClick={() => void downloadImage(selectedItem)}>
                                  下载图片
                              </Button>,
                          ]
                        : null
                }
                onCancel={() => setSelectedItem(null)}
            >
                {selectedItem ? (
                    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
                        <div className="overflow-hidden rounded-2xl border border-stone-200 bg-stone-50 dark:border-stone-800 dark:bg-stone-900">
                            <GalleryImage item={selectedItem} className="block w-full" />
                        </div>
                        <div className="space-y-4">
                            <div className="flex flex-wrap gap-2">
                                {selectedItem.model ? <Tag>{selectedItem.model}</Tag> : null}
                                {selectedItem.size ? <Tag>{selectedItem.size}</Tag> : null}
                                {selectedItem.quality ? <Tag>{selectedItem.quality}</Tag> : null}
                            </div>
                            <div className="app-type-body rounded-2xl border border-stone-200 bg-stone-50 p-4 text-stone-700 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-200">{selectedItem.prompt || "这条记录没有保存提示词。"}</div>
                            <div className="app-type-body space-y-2 text-stone-500 dark:text-stone-400">
                                <div>生成时间：{selectedItem.time}</div>
                                <div>
                                    尺寸：{selectedItem.width} x {selectedItem.height}
                                </div>
                                <div>耗时：{formatDuration(selectedItem.durationMs)}</div>
                            </div>
                        </div>
                    </div>
                ) : null}
            </Modal>
        </div>
    );
}

function GalleryCard({ item, onOpen, onSaveAsset, onDownload }: { item: GalleryItem; onOpen: () => void; onSaveAsset: () => void; onDownload: () => void }) {
    const aspectRatio = item.width > 0 && item.height > 0 ? `${item.width} / ${item.height}` : "4 / 5";
    const metaLabel = [item.width > 0 && item.height > 0 ? `${item.width} x ${item.height}` : item.size, formatGalleryTime(item.createdAt || item.time)].filter(Boolean).join(" · ");
    const menuItems: MenuProps["items"] = [
        {
            key: "save",
            icon: <FolderPlus className="size-3.5" />,
            label: "加入素材",
        },
        {
            key: "download",
            icon: <Download className="size-3.5" />,
            label: "下载图片",
        },
    ];

    const handleMenuClick: MenuProps["onClick"] = ({ key, domEvent }) => {
        domEvent.stopPropagation();
        if (key === "save") {
            onSaveAsset();
            return;
        }
        if (key === "download") onDownload();
    };
    const handleCardKeyDown = (event: KeyboardEvent<HTMLElement>) => {
        if (event.target !== event.currentTarget) return;
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onOpen();
    };

    return (
        <article
            className="group relative mb-6 block w-full cursor-pointer overflow-hidden bg-stone-100 text-left text-white shadow-none outline-none transition-transform duration-200 ease-out [break-inside:avoid] [clip-path:inset(0_round_28px)] hover:-translate-y-0.5 focus-visible:ring-4 focus-visible:ring-blue-500/20 dark:bg-stone-900"
            style={{ aspectRatio, borderRadius: 28 }}
            role="button"
            tabIndex={0}
            aria-label={`打开 ${item.title} 预览`}
            onClick={onOpen}
            onKeyDown={handleCardKeyDown}
        >
            <GalleryImage item={item} className="absolute inset-0 block h-full w-full object-cover transition-transform duration-200 ease-out group-hover:scale-[1.025]" />
            <div className="pointer-events-none absolute -inset-3 bg-[linear-gradient(180deg,rgba(0,0,0,0)_34%,rgba(0,0,0,0.28)_62%,rgba(0,0,0,0.88)_100%),linear-gradient(0deg,rgba(0,0,0,0.42),rgba(0,0,0,0)_42%)]" />
            <div className="pointer-events-none absolute inset-x-[18px] bottom-[18px] grid gap-1">
                <span className="text-[11px] font-bold leading-none text-white/70">{metaLabel || "final asset"}</span>
                <strong className="truncate text-[13px] font-extrabold leading-snug text-white">{item.title}</strong>
                <p className="m-0 max-h-0 overflow-hidden text-xs leading-relaxed text-white/80 opacity-0 transition-all duration-200 group-hover:max-h-[92px] group-hover:opacity-100">
                    {item.prompt || "这张图片没有保存提示词"}
                </p>
            </div>
            <div className="absolute right-4 top-4 z-10 flex items-center gap-1.5 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100">
                <Dropdown menu={{ items: menuItems, onClick: handleMenuClick }} trigger={["click"]} placement="bottomRight">
                    <button
                        type="button"
                        aria-label="更多"
                        className="inline-flex size-[34px] items-center justify-center rounded-full border-0 bg-slate-950/55 p-0 text-white/90 backdrop-blur-md transition hover:bg-slate-950/70 hover:text-white"
                        onClick={(event) => event.stopPropagation()}
                    >
                        <MoreHorizontal className="size-4" />
                    </button>
                </Dropdown>
            </div>
        </article>
    );
}

function GalleryImage({ item, className }: { item: GalleryItem; className: string }) {
    const [src, setSrc] = useState(item.src);
    const [missing, setMissing] = useState(false);

    useEffect(() => {
        let cancelled = false;
        setSrc(item.src);
        setMissing(false);
        if (item.src) return undefined;
        void resolveGeneratedImageUrl(item.image).then((nextSrc) => {
            if (cancelled) return;
            setSrc(nextSrc);
            setMissing(!nextSrc);
        });
        return () => {
            cancelled = true;
        };
    }, [item]);

    return src ? (
        <img src={src} alt={item.title} className={className} loading="lazy" />
    ) : (
        <div className={`${className} flex items-center justify-center bg-stone-100 text-sm text-stone-500 dark:bg-stone-900 dark:text-stone-400`}>
            {missing ? "文件已删除" : "加载中"}
        </div>
    );
}

function flattenLogImages(log: GenerationLog): GalleryItem[] {
    return log.images.filter((image) => Boolean(image.dataUrl || image.storageKey || image.localRelativePath)).map((image, index) => buildGalleryItem(log, image, index));
}

function buildGalleryItem(log: GenerationLog, image: GeneratedImage, index: number): GalleryItem {
    return {
        id: `${log.id}-${image.id || index}`,
        logId: log.id,
        imageId: image.id || `${index}`,
        imageIndex: index,
        title: buildGalleryTitle(log, index),
        prompt: log.prompt || "",
        model: log.model || log.config.imageModel || log.config.model || "",
        createdAt: log.createdAt || 0,
        time: log.time || new Date(log.createdAt || Date.now()).toLocaleString("zh-CN", { hour12: false }),
        size: log.size || log.config.size || "",
        quality: log.quality || log.config.quality || "",
        width: image.width || 0,
        height: image.height || 0,
        bytes: image.bytes || 0,
        durationMs: image.durationMs || log.durationMs || 0,
        storageKey: image.storageKey,
        localRelativePath: image.localRelativePath,
        mimeType: image.mimeType,
        src: image.dataUrl,
        image,
    };
}

function buildGalleryTitle(log: GenerationLog, index: number) {
    const base = log.title?.trim() || log.prompt?.trim().slice(0, 18) || "项目";
    const total = log.images.length;
    return total > 1 ? `${base} ${index + 1}` : base;
}

function formatDuration(durationMs: number) {
    if (!durationMs) return "未记录";
    if (durationMs < 1000) return `${Math.round(durationMs)}ms`;
    if (durationMs < 60_000) return `${(durationMs / 1000).toFixed(1)}s`;
    const minutes = Math.floor(durationMs / 60_000);
    const seconds = Math.round((durationMs % 60_000) / 1000);
    return `${minutes}m ${seconds}s`;
}

function formatGalleryTime(value: number | string) {
    if (typeof value === "number") {
        if (!value) return "";
        return new Date(value).toLocaleString("zh-CN", {
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
        }).replace(/\//g, "/");
    }
    return value;
}
