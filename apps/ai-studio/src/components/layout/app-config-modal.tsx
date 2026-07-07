"use client";

import { App, Button, Checkbox, Form, Input, Modal, Select, Switch, Tabs } from "antd";
import { Brush, Camera, ChevronDown, CircleAlert, Copy, Download, FileText, FolderPlus, Grid2x2, Hand, Image as ImageIcon, Info, KeyRound, Link2, Lock, Maximize2, MessageSquare, Music2, Palette, PlugZap, Plus, RefreshCw, Redo2, Scissors, Settings2, Sparkles, Trash2, Type, Undo2, Upload, Video, ZoomIn } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { ModelPicker } from "@/components/model-picker";
import { fetchChannelModels } from "@/services/api/image";
import { audioFormatOptions, audioVoiceOptions, normalizeAudioSpeedValue } from "@/lib/audio-generation";
import { createModelChannel, defaultBaseUrlForApiFormat, filterModelsByCapability, modelOptionLabel, modelOptionsFromChannels, normalizeModelOptionValue, useConfigStore, type AiConfig, type ApiCallFormat, type ModelCapability, type ModelChannel } from "@/stores/use-config-store";
import { ImageToolbarSettingsPanel, type ImageToolbarSettingsTool } from "@/app/(user)/canvas/components/canvas-image-toolbar-settings-modal";
import { IMAGE_QUICK_TOOLS_STORAGE_KEY, defaultImageQuickToolIds, readImageQuickToolsConfig, type ImageQuickToolId } from "@/app/(user)/canvas/components/canvas-image-toolbar-tools";
import { CANVAS_TOOLBAR_CONFIG_EVENT, CANVAS_TOOLBAR_CONFIG_STORAGE_KEY, readCanvasToolbarConfig, type CanvasToolbarOptionalToolId } from "@/app/(user)/canvas/components/canvas-toolbar-tools";
import { useCanvasAgentStore } from "@/app/(user)/canvas/stores/use-canvas-agent-store";
import { emitHostAppMessage } from "@/lib/host-app-message";
import { readCanvasAgentConfigFromDesktop } from "@/services/desktop-runtime";

type ModelGroup = {
    capability: ModelCapability;
    modelKey: "imageModel" | "videoModel" | "textModel" | "audioModel";
    modelsKey: "imageModels" | "videoModels" | "textModels" | "audioModels";
    defaultLabel: string;
    optionsLabel: string;
};

const modelGroups: ModelGroup[] = [
    { capability: "image", modelKey: "imageModel", modelsKey: "imageModels", defaultLabel: "默认生图模型", optionsLabel: "生图模型可选项" },
    { capability: "video", modelKey: "videoModel", modelsKey: "videoModels", defaultLabel: "默认视频模型", optionsLabel: "视频模型可选项" },
    { capability: "text", modelKey: "textModel", modelsKey: "textModels", defaultLabel: "默认文本模型", optionsLabel: "文本模型可选项" },
    { capability: "audio", modelKey: "audioModel", modelsKey: "audioModels", defaultLabel: "默认音频模型", optionsLabel: "音频模型可选项" },
];

const apiFormatOptions: Array<{ label: string; value: ApiCallFormat }> = [
    { label: "OpenAI", value: "openai" },
    { label: "Gemini", value: "gemini" },
];

const imageToolbarTools: ImageToolbarSettingsTool[] = [
    { id: "info", title: "查看节点信息", label: "信息", icon: <Info className="size-4" /> },
    { id: "delete", title: "移除节点", label: "删除", icon: <Trash2 className="size-4" />, danger: true },
    { id: "saveAsset", title: "加入我的素材", label: "存素材", icon: <FolderPlus className="size-4" /> },
    { id: "download", title: "下载图片", label: "下载", icon: <Download className="size-4" /> },
    { id: "edit", title: "编辑", label: "编辑", icon: <MessageSquare className="size-4" /> },
    { id: "copyPrompt", title: "复制生成该图片的提示词", label: "复制提示词", icon: <Copy className="size-4" /> },
    { id: "reversePrompt", title: "创建反推提示词的文本和配置节点", label: "反推提示词", icon: <FileText className="size-4" /> },
    { id: "replace", title: "替换图片", label: "替换图片", icon: <Upload className="size-4" /> },
    { id: "resize", title: "切换缩放比例模式", label: "锁比例", icon: <Lock className="size-4" /> },
    { id: "maskEdit", title: "添加蒙版遮罩后局部修改", label: "局部编辑", icon: <Brush className="size-4" /> },
    { id: "crop", title: "裁剪并生成新节点", label: "裁剪", icon: <Scissors className="size-4" /> },
    { id: "split", title: "按行列切分图片", label: "切图", icon: <Grid2x2 className="size-4" /> },
    { id: "upscale", title: "放大图片分辨率", label: "放大", icon: <ZoomIn className="size-4" /> },
    { id: "superResolve", title: "AI 超分", label: "超分", icon: <Sparkles className="size-4" /> },
    { id: "angle", title: "生成角度", label: "多角度", icon: <Camera className="size-4" /> },
    { id: "view", title: "查看图片详情", label: "查看大图", icon: <Maximize2 className="size-4" /> },
];

const canvasToolbarTools: Array<{ id: CanvasToolbarOptionalToolId; label: string; icon: ReactNode }> = [
    { id: "tool-hand", label: "抓手 / 移动", icon: <Hand className="size-4" /> },
    { id: "tool-undo", label: "撤销", icon: <Undo2 className="size-4" /> },
    { id: "tool-redo", label: "重做", icon: <Redo2 className="size-4" /> },
    { id: "tool-text", label: "文本", icon: <Type className="size-4" /> },
    { id: "tool-image", label: "图片", icon: <ImageIcon className="size-4" /> },
    { id: "tool-video", label: "视频", icon: <Video className="size-4" /> },
    { id: "tool-audio", label: "音频", icon: <Music2 className="size-4" /> },
    { id: "tool-config", label: "生成配置", icon: <Settings2 className="size-4" /> },
    { id: "tool-upload", label: "上传素材", icon: <Upload className="size-4" /> },
    { id: "tool-assets", label: "我的素材", icon: <FolderPlus className="size-4" /> },
    { id: "tool-style", label: "画布外观", icon: <Palette className="size-4" /> },
];

export function AppConfigModal() {
    const { message } = App.useApp();
    const [activeTab, setActiveTab] = useState("channels");
    const [loadingChannelId, setLoadingChannelId] = useState("");
    const [agentDiscoveryLoading, setAgentDiscoveryLoading] = useState(false);
    const [imageQuickToolIds, setImageQuickToolIds] = useState<ImageQuickToolId[]>(defaultImageQuickToolIds);
    const [showImageToolLabels, setShowImageToolLabels] = useState(true);
    const [canvasToolbarToolIds, setCanvasToolbarToolIds] = useState<CanvasToolbarOptionalToolId[]>(() => readCanvasToolbarConfig(null, useConfigStore.getState().config).ids);
    const [collapsedChannelIds, setCollapsedChannelIds] = useState<string[]>([]);
    const config = useConfigStore((state) => state.config);
    const updateConfig = useConfigStore((state) => state.updateConfig);
    const isConfigOpen = useConfigStore((state) => state.isConfigOpen);
    const configDialogTab = useConfigStore((state) => state.configDialogTab);
    const shouldPromptContinue = useConfigStore((state) => state.shouldPromptContinue);
    const setConfigDialogOpen = useConfigStore((state) => state.setConfigDialogOpen);
    const clearPromptContinue = useConfigStore((state) => state.clearPromptContinue);
    const agentMode = useCanvasAgentStore((state) => state.agentMode);
    const setAgentMode = useCanvasAgentStore((state) => state.setAgentMode);
    const confirmTools = useCanvasAgentStore((state) => state.confirmTools);
    const setConfirmTools = useCanvasAgentStore((state) => state.setConfirmTools);
    const agentUrl = useCanvasAgentStore((state) => state.url);
    const agentToken = useCanvasAgentStore((state) => state.token);
    const agentEnabled = useCanvasAgentStore((state) => state.enabled);
    const agentConnected = useCanvasAgentStore((state) => state.connected);
    const agentActivity = useCanvasAgentStore((state) => state.activity);
    const agentConnectError = useCanvasAgentStore((state) => state.connectError);
    const setAgentEndpointConfig = useCanvasAgentStore((state) => state.setAgentEndpointConfig);
    const setAgentState = useCanvasAgentStore((state) => state.setAgentState);
    const modelOptions = config.models.map((model) => ({ label: modelOptionLabel(config, model), value: model }));

    useEffect(() => {
        if (!isConfigOpen) return;
        setActiveTab(configDialogTab);
    }, [configDialogTab, isConfigOpen]);

    useEffect(() => {
        if (!isConfigOpen || typeof window === "undefined") return;
        const currentConfig = useConfigStore.getState().config;
        try {
            const raw = window.localStorage.getItem(IMAGE_QUICK_TOOLS_STORAGE_KEY);
            const settings = readImageQuickToolsConfig(raw ? JSON.parse(raw) : null);
            setImageQuickToolIds(settings.ids);
            setShowImageToolLabels(settings.showLabels);
            const canvasToolbarRaw = window.localStorage.getItem(CANVAS_TOOLBAR_CONFIG_STORAGE_KEY);
            const toolbarSettings = readCanvasToolbarConfig(canvasToolbarRaw ? JSON.parse(canvasToolbarRaw) : null, currentConfig);
            setCanvasToolbarToolIds(toolbarSettings.ids);
        } catch {
            window.localStorage.removeItem(IMAGE_QUICK_TOOLS_STORAGE_KEY);
            window.localStorage.removeItem(CANVAS_TOOLBAR_CONFIG_STORAGE_KEY);
            setImageQuickToolIds(defaultImageQuickToolIds);
            setShowImageToolLabels(true);
            setCanvasToolbarToolIds(readCanvasToolbarConfig(null, currentConfig).ids);
        }
    }, [isConfigOpen]);

    const saveConfig = (nextConfig: AiConfig) => {
        (Object.keys(nextConfig) as Array<keyof AiConfig>).forEach((key) => updateConfig(key, nextConfig[key]));
    };

    const finishConfig = () => {
        const ready = config.channels.some((channel) => channel.baseUrl.trim() && channel.apiKey.trim() && channel.models.length);
        window.localStorage.setItem(IMAGE_QUICK_TOOLS_STORAGE_KEY, JSON.stringify({ ids: imageQuickToolIds, showLabels: showImageToolLabels }));
        window.localStorage.setItem(CANVAS_TOOLBAR_CONFIG_STORAGE_KEY, JSON.stringify({ ids: canvasToolbarToolIds }));
        window.dispatchEvent(new CustomEvent("canvas-image-quick-tools-changed"));
        window.dispatchEvent(new CustomEvent(CANVAS_TOOLBAR_CONFIG_EVENT));
        setConfigDialogOpen(false);
        if (!ready) return;
        const savedTitle = shouldPromptContinue ? "配置已保存，请继续刚才的请求" : "配置已保存";
        if (!emitHostAppMessage("success", savedTitle)) {
            message.success(savedTitle);
        }
        clearPromptContinue();
    };

    const updateChannels = (channels: ModelChannel[]) => {
        const nextConfig = withChannels(config, channels);
        saveConfig(nextConfig);
    };

    const updateChannel = (id: string, patch: Partial<ModelChannel>) => {
        updateChannels(config.channels.map((channel) => (channel.id === id ? { ...channel, ...patch, models: patch.models ? uniqueModels(patch.models) : channel.models } : channel)));
    };

    const updateChannelApiFormat = (channel: ModelChannel, apiFormat: ApiCallFormat) => {
        const baseUrl = !channel.baseUrl.trim() || channel.baseUrl.trim() === defaultBaseUrlForApiFormat(channel.apiFormat) ? defaultBaseUrlForApiFormat(apiFormat) : channel.baseUrl;
        updateChannel(channel.id, { apiFormat, baseUrl });
    };

    const addChannel = () => {
        updateChannels([...config.channels, createModelChannel({ name: `渠道 ${config.channels.length + 1}` })]);
    };

    const deleteChannel = (id: string) => {
        if (config.channels.length <= 1) {
            message.warning("至少保留一个渠道");
            return;
        }
        updateChannels(config.channels.filter((channel) => channel.id !== id));
        setCollapsedChannelIds((current) => current.filter((item) => item !== id));
    };

    const toggleChannelCollapsed = (id: string) => {
        setCollapsedChannelIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
    };

    const refreshChannelModels = async (channel: ModelChannel) => {
        if (!channel.baseUrl.trim() || !channel.apiKey.trim()) {
            message.error("请先填写该渠道的 Base URL 和 API Key");
            return;
        }
        setLoadingChannelId(channel.id);
        try {
            const models = await fetchChannelModels(channel);
            updateChannels(config.channels.map((item) => (item.id === channel.id ? { ...item, models } : item)));
            message.success(`${channel.name} 模型列表已更新`);
        } catch (error) {
            message.error(error instanceof Error ? error.message : "读取模型失败");
        } finally {
            setLoadingChannelId("");
        }
    };

    const refreshAllModels = async () => {
        const runnable = config.channels.filter((channel) => channel.baseUrl.trim() && channel.apiKey.trim());
        if (!runnable.length) {
            message.error("请先填写至少一个渠道的 Base URL 和 API Key");
            return;
        }
        setLoadingChannelId("all");
        try {
            const entries = await Promise.all(runnable.map(async (channel) => [channel.id, await fetchChannelModels(channel)] as const));
            const modelMap = new Map(entries);
            updateChannels(config.channels.map((channel) => (modelMap.has(channel.id) ? { ...channel, models: modelMap.get(channel.id) || [] } : channel)));
            message.success("模型列表已更新");
        } catch (error) {
            message.error(error instanceof Error ? error.message : "读取模型失败");
        } finally {
            setLoadingChannelId("");
        }
    };

    const updateCapabilityModels = (group: ModelGroup, models: string[]) => {
        const next = uniqueModels(models.map((model) => normalizeModelOptionValue(model, config.channels)).filter(Boolean));
        updateConfig(group.modelsKey, next);
        if (!next.includes(config[group.modelKey])) updateConfig(group.modelKey, next[0] || "");
    };

    const setImageToolVisible = (id: ImageQuickToolId, visible: boolean) => {
        setImageQuickToolIds((current) => {
            const selected = new Set(current);
            if (visible) selected.add(id);
            else selected.delete(id);
            return imageToolbarTools.filter((tool) => selected.has(tool.id)).map((tool) => tool.id);
        });
    };

    const setCanvasToolbarToolVisible = (id: CanvasToolbarOptionalToolId, visible: boolean) => {
        setCanvasToolbarToolIds((current) => {
            const selected = new Set(current);
            if (visible) selected.add(id);
            else selected.delete(id);
            return canvasToolbarTools.filter((tool) => selected.has(tool.id)).map((tool) => tool.id);
        });
    };

    const autoDiscoverLocalAgent = async () => {
        setAgentDiscoveryLoading(true);
        try {
            const endpoint = agentUrl.trim() || "http://127.0.0.1:17371";
            const discovered = await discoverAgentConfig(endpoint);
            if (!discovered?.token) throw new Error("没有发现本地 Agent，请先在 Codex 启动插件或手动启动 Agent");
            setAgentEndpointConfig({ url: discovered.url || endpoint, token: discovered.token });
            setAgentState({ enabled: true, connectError: "", activity: "连接中" });
            message.success("已读取本地 Agent 配置");
        } catch (error) {
            const text = error instanceof Error ? error.message : "读取本地 Agent 配置失败";
            setAgentState({ enabled: false, connected: false, connectError: text });
            message.error(text);
        } finally {
            setAgentDiscoveryLoading(false);
        }
    };

    return (
        <Modal
            title={
                <div>
                    <div className="app-type-panel-title">配置与用户偏好</div>
                    <div className="app-type-body-small mt-1 text-stone-500">渠道聚合、模型选择和画布偏好</div>
                </div>
            }
            open={isConfigOpen}
            width={980}
            centered
            onCancel={() => setConfigDialogOpen(false)}
            styles={{ body: { maxHeight: "72vh", overflowY: "auto", paddingRight: 12 } }}
            footer={
                <Button type="primary" onClick={finishConfig}>
                    完成
                </Button>
            }
        >
            <Tabs
                activeKey={activeTab}
                onChange={setActiveTab}
                items={[
                    {
                        key: "channels",
                        label: "渠道",
                        children: (
                            <Form layout="vertical" requiredMark={false}>
                                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-stone-100/80 p-3.5 dark:bg-stone-900/65">
                                    <div className="min-w-0 flex-1">
                                        <div className="app-type-body-small flex w-fit max-w-full flex-wrap items-center gap-1.5 rounded-xl bg-amber-50 px-2.5 py-1.5 text-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
                                            <CircleAlert className="size-3.5 shrink-0" />
                                            <span className="app-type-label font-semibold">重要：</span>
                                            <span>新增或拉取模型后，需要到“模型”Tab 选择可选项才会显示。</span>
                                            <Button type="link" size="small" className="app-type-label h-auto p-0 font-semibold text-amber-900 dark:text-amber-100" onClick={() => setActiveTab("models")}>
                                                去模型设置
                                            </Button>
                                        </div>
                                    </div>
                                    <div className="flex shrink-0 gap-2">
                                        <Button icon={<RefreshCw className="size-4" />} loading={Boolean(loadingChannelId)} onClick={() => void refreshAllModels()}>
                                            拉取全部
                                        </Button>
                                        <Button type="primary" icon={<Plus className="size-4" />} onClick={addChannel}>
                                            新增渠道
                                        </Button>
                                    </div>
                                </div>
                                <div className="space-y-3">
                                    {config.channels.map((channel) => {
                                        const collapsed = collapsedChannelIds.includes(channel.id);
                                        return (
                                        <section key={channel.id} className="rounded-2xl bg-stone-100/80 p-3.5 dark:bg-stone-900/65">
                                            <div className="flex items-center justify-between gap-3">
                                                <div className="min-w-0">
                                                    <button
                                                        type="button"
                                                        className="flex min-w-0 items-center gap-2 text-left"
                                                        onClick={() => toggleChannelCollapsed(channel.id)}
                                                        aria-expanded={!collapsed}
                                                        aria-label={`${collapsed ? "展开" : "收起"}渠道 ${channel.name || "未命名渠道"}`}
                                                    >
                                                        <ChevronDown className={`size-4 shrink-0 text-stone-500 transition-transform dark:text-stone-400 ${collapsed ? "-rotate-90" : ""}`} />
                                                        <span className="app-type-card-title truncate">{channel.name || "未命名渠道"}</span>
                                                    </button>
                                                    <div className="app-type-body-small mt-1 text-stone-500">
                                                        {apiFormatLabel(channel.apiFormat)} · 已保存 {channel.models.length} 个模型
                                                    </div>
                                                </div>
                                                <div className="flex shrink-0 gap-2">
                                                    <Button size="small" loading={loadingChannelId === channel.id} onClick={() => void refreshChannelModels(channel)}>
                                                        拉取模型
                                                    </Button>
                                                    <Button size="small" danger icon={<Trash2 className="size-3.5" />} onClick={() => deleteChannel(channel.id)} />
                                                </div>
                                            </div>
                                            {!collapsed ? <div className="mt-4 grid gap-4 md:grid-cols-2">
                                                <Form.Item label="渠道名称" className="mb-0">
                                                    <Input value={channel.name} onChange={(event) => updateChannel(channel.id, { name: event.target.value })} />
                                                </Form.Item>
                                                <Form.Item label="调用格式" className="mb-0">
                                                    <Select value={channel.apiFormat} options={apiFormatOptions} onChange={(value: ApiCallFormat) => updateChannelApiFormat(channel, value)} />
                                                </Form.Item>
                                                <Form.Item label="Base URL" className="mb-0">
                                                    <Input value={channel.baseUrl} onChange={(event) => updateChannel(channel.id, { baseUrl: event.target.value })} />
                                                </Form.Item>
                                                <Form.Item label="API Key" className="mb-0">
                                                    <Input.Password value={channel.apiKey} onChange={(event) => updateChannel(channel.id, { apiKey: event.target.value })} />
                                                </Form.Item>
                                                <Form.Item label="模型列表" className="mb-0 md:col-span-2">
                                                    <Select mode="tags" showSearch allowClear maxTagCount="responsive" placeholder="输入模型名，或点击拉取模型" value={channel.models} onChange={(models) => updateChannel(channel.id, { models })} />
                                                </Form.Item>
                                            </div> : null}
                                        </section>
                                    )})}
                                </div>
                            </Form>
                        ),
                    },
                    {
                        key: "models",
                        label: "模型",
                        children: (
                            <Form layout="vertical" requiredMark={false}>
                                <div className="mb-4 rounded-2xl bg-stone-100/80 p-3.5 dark:bg-stone-900/65">
                                    <div className="app-type-card-title">默认模型和可选项</div>
                                    <div className="app-type-body-small mt-1 text-stone-500">可选项决定各处下拉框展示哪些模型；同名模型会以括号里的渠道名区分。</div>
                                </div>
                                <div className="grid gap-4 md:grid-cols-2">
                                    {modelGroups.map((group) => (
                                        <Form.Item key={group.modelsKey} label={group.optionsLabel} className="mb-0">
                                            <Select
                                                mode="tags"
                                                showSearch
                                                allowClear
                                                maxTagCount="responsive"
                                                placeholder={config.models.length ? `请选择或输入${group.optionsLabel}` : "先到渠道里填写或拉取模型"}
                                                value={config[group.modelsKey]}
                                                options={modelOptions}
                                                onChange={(models) => updateCapabilityModels(group, models)}
                                            />
                                        </Form.Item>
                                    ))}
                                </div>
                                <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                                    {modelGroups.map((group) => (
                                        <Form.Item key={group.modelKey} label={group.defaultLabel} className="mb-0">
                                            <ModelPicker config={config} value={config[group.modelKey]} onChange={(model) => updateConfig(group.modelKey, model)} capability={group.capability} fullWidth />
                                        </Form.Item>
                                    ))}
                                </div>
                            </Form>
                        ),
                    },
                    {
                        key: "preferences",
                        label: "生成偏好",
                        children: (
                            <Form layout="vertical" requiredMark={false}>
                                <div className="grid gap-4 md:grid-cols-4">
                                    <Form.Item label="画布默认生图张数" extra="新建画布生图和配置节点默认使用，单个节点仍可单独覆盖。" className="mb-4">
                                        <Input
                                            type="number"
                                            min={1}
                                            max={15}
                                            value={config.canvasImageCount}
                                            onChange={(event) => updateConfig("canvasImageCount", event.target.value)}
                                            onBlur={(event) => updateConfig("canvasImageCount", normalizeImageCount(event.target.value))}
                                        />
                                    </Form.Item>
                                    <Form.Item label="默认音频声音" className="mb-4">
                                        <Select value={config.audioVoice} options={audioVoiceOptions} onChange={(value) => updateConfig("audioVoice", value)} />
                                    </Form.Item>
                                    <Form.Item label="默认音频格式" className="mb-4">
                                        <Select value={config.audioFormat} options={audioFormatOptions} onChange={(value) => updateConfig("audioFormat", value)} />
                                    </Form.Item>
                                    <Form.Item label="默认音频语速" className="mb-4">
                                        <Input
                                            type="number"
                                            min={0.25}
                                            max={4}
                                            step={0.05}
                                            value={config.audioSpeed}
                                            onChange={(event) => updateConfig("audioSpeed", event.target.value)}
                                            onBlur={(event) => updateConfig("audioSpeed", normalizeAudioSpeedValue(event.target.value))}
                                        />
                                    </Form.Item>
                                </div>
                                <Form.Item label="默认音频指令" className="mb-4">
                                    <Input.TextArea rows={2} value={config.audioInstructions} placeholder="例如：自然、温暖、适合旁白。" onChange={(event) => updateConfig("audioInstructions", event.target.value)} />
                                </Form.Item>
                                <Form.Item label="系统提示词" className="mb-0">
                                    <Input.TextArea rows={4} value={config.systemPrompt} placeholder="例如：你是一位擅长电影感写实摄影的视觉导演。" onChange={(event) => updateConfig("systemPrompt", event.target.value)} />
                                </Form.Item>
                            </Form>
                        ),
                    },
                    {
                        key: "canvas-tools",
                        label: "画布工具",
                        children: (
                            <Form layout="vertical" requiredMark={false}>
                                <section className="rounded-2xl bg-stone-100/80 p-3.5 dark:bg-stone-900/65">
                                    <div className="mb-4">
                                        <div className="app-type-card-title">左侧边栏工具</div>
                                        <div className="app-type-body-small mt-1 text-stone-500">控制左侧竖向工具栏显示哪些入口。视频和音频未配置时默认会隐藏，但你也可以在这里手动打开。</div>
                                    </div>
                                    <div className="mb-6 overflow-hidden rounded-2xl bg-white/85 dark:bg-stone-950/70">
                                        <div className="flex min-h-[220px] items-center justify-center bg-stone-50/70 py-6 dark:bg-stone-950/30">
                                            <div className="flex w-14 flex-col items-center gap-1 rounded-xl bg-white px-2 py-2 shadow-sm dark:bg-stone-950">
                                                <PreviewRailIcon icon={<Hand className="size-4" />} label="移动/选择" />
                                                <PreviewRailIcon icon={<Undo2 className="size-4" />} label="撤销" />
                                                <PreviewRailIcon icon={<Redo2 className="size-4" />} label="重做" />
                                                <PreviewDivider />
                                                {canvasToolbarTools.filter((tool) => canvasToolbarToolIds.includes(tool.id)).map((tool) => (
                                                    <PreviewRailIcon key={tool.id} icon={tool.icon} label={tool.label} />
                                                ))}
                                                <PreviewDivider />
                                                <PreviewRailIcon icon={<Trash2 className="size-4" />} label="清空画布" danger />
                                            </div>
                                        </div>
                                    </div>
                                    <Checkbox.Group value={canvasToolbarToolIds} className="grid w-full gap-3 md:grid-cols-3" onChange={(values) => {
                                        const next = new Set(values as CanvasToolbarOptionalToolId[]);
                                        canvasToolbarTools.forEach((tool) => {
                                            setCanvasToolbarToolVisible(tool.id, next.has(tool.id));
                                        });
                                    }}>
                                        {canvasToolbarTools.map((tool) => (
                                            <Checkbox key={tool.id} value={tool.id} className="m-0">
                                                <span className="inline-flex items-center gap-2">
                                                    {tool.icon}
                                                    {tool.label}
                                                </span>
                                            </Checkbox>
                                        ))}
                                    </Checkbox.Group>
                                </section>
                                <section className="mt-4 rounded-2xl bg-stone-100/80 p-3.5 dark:bg-stone-900/65">
                                    <div className="mb-4">
                                        <div className="app-type-card-title">图片节点快捷工具</div>
                                        <div className="app-type-body-small mt-1 text-stone-500">统一控制图片节点悬浮工具栏显示哪些操作，以及是否显示按钮文字。</div>
                                    </div>
                                    <ImageToolbarSettingsPanel
                                        tools={imageToolbarTools}
                                        selectedIds={imageQuickToolIds}
                                        showLabels={showImageToolLabels}
                                        onToggle={setImageToolVisible}
                                        onShowLabelsChange={setShowImageToolLabels}
                                    />
                                </section>
                            </Form>
                        ),
                    },
                    {
                        key: "agent",
                        label: "Agent连接配置",
                        children: (
                            <Form layout="vertical" requiredMark={false}>
                                <section className="rounded-2xl bg-stone-100/80 p-3.5 dark:bg-stone-900/65">
                                    <div className="mb-4">
                                        <div className="app-type-card-title">Agent 工作方式</div>
                                        <div className="app-type-body-small mt-1 text-stone-500">统一控制画布助手使用网站 Agent 还是本地 Agent，并决定是否在执行画布工具前先确认。</div>
                                    </div>
                                    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
                                        <div className="min-w-0">
                                            <div className="mb-2 text-sm font-medium">Agent 模式</div>
                                            <div className="inline-flex rounded-xl bg-white p-1 dark:bg-stone-950/80">
                                                {([
                                                    { value: "online", label: "网站" },
                                                    { value: "local", label: "本机" },
                                                ] as const).map((item) => (
                                                    <button
                                                        key={item.value}
                                                        type="button"
                                                        className={`rounded-lg px-4 py-2 text-sm transition ${agentMode === item.value ? "bg-stone-200 text-stone-950 dark:bg-stone-800 dark:text-stone-100" : "text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800"}`}
                                                        onClick={() => setAgentMode(item.value)}
                                                    >
                                                        {item.label}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                        <div className="min-w-0 justify-self-start md:justify-self-end">
                                            <div className="mb-2 text-sm font-medium">工具确认</div>
                                            <label className="flex items-center gap-2 text-sm text-stone-600 dark:text-stone-300">
                                                <Switch checked={confirmTools} onChange={setConfirmTools} />
                                                <span>{confirmTools ? "执行前先确认" : "自动执行"}</span>
                                            </label>
                                        </div>
                                    </div>
                                </section>

                                <section className="mt-4 rounded-2xl bg-stone-100/80 p-3.5 dark:bg-stone-900/65">
                                    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <div className="app-type-card-title">本地 Agent 连接</div>
                                            <div className="app-type-body-small mt-1 text-stone-500">这里统一管理本机 Agent 的地址、Token 和连接状态。右侧对话面板不再单独提供重复入口。</div>
                                        </div>
                                        <span
                                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
                                                agentConnectError
                                                    ? "border-red-200 bg-red-50 text-red-600 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
                                                    : agentConnected
                                                      ? "border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                                                      : agentEnabled
                                                        ? "border-amber-200 bg-amber-50 text-amber-600 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
                                                        : "border-stone-200 bg-white text-stone-500 dark:border-stone-700 dark:bg-stone-950/80 dark:text-stone-300"
                                            }`}
                                        >
                                            <span className="size-1.5 rounded-full bg-current" />
                                            {agentConnectError ? "连接失败" : agentConnected ? agentActivity : agentEnabled ? "连接中" : "未连接"}
                                        </span>
                                    </div>

                                    <div className="grid gap-4 md:grid-cols-2">
                                        <Form.Item label="本地地址" className="mb-0">
                                            <Input
                                                prefix={<Link2 className="size-4 text-stone-400" />}
                                                value={agentUrl}
                                                onChange={(event) => setAgentEndpointConfig({ url: event.target.value })}
                                                placeholder="例如 http://127.0.0.1:17371"
                                            />
                                        </Form.Item>
                                        <Form.Item label="连接 Token" className="mb-0">
                                            <Input.Password
                                                prefix={<KeyRound className="size-4 text-stone-400" />}
                                                value={agentToken}
                                                onChange={(event) => setAgentEndpointConfig({ token: event.target.value })}
                                                placeholder="自动发现，或手动填入 Connect token"
                                            />
                                        </Form.Item>
                                    </div>

                                    {agentConnectError ? <div className="app-type-body-small mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-600 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">{agentConnectError}</div> : null}

                                    <div className="mt-4 flex flex-wrap gap-2">
                                        <Button icon={<RefreshCw className="size-4" />} loading={agentDiscoveryLoading} onClick={() => void autoDiscoverLocalAgent()}>
                                            自动发现并连接
                                        </Button>
                                        <Button
                                            type={agentEnabled ? "default" : "primary"}
                                            icon={<PlugZap className="size-4" />}
                                            onClick={() =>
                                                setAgentState({
                                                    enabled: !agentEnabled,
                                                    connected: agentEnabled ? false : agentConnected,
                                                    connectError: "",
                                                    activity: agentEnabled ? "离线" : "连接中",
                                                })
                                            }
                                        >
                                            {agentEnabled ? "断开连接" : "启用连接"}
                                        </Button>
                                    </div>

                                    <div className="app-type-body-small mt-3 text-stone-500">
                                        网站 Agent 直接使用当前网页里配置的文本模型；本机 Agent 会读取这里保存的地址和 Token。
                                    </div>
                                </section>
                            </Form>
                        ),
                    },
                ]}
            />
        </Modal>
    );
}

function withChannels(config: AiConfig, channels: ModelChannel[]): AiConfig {
    const models = modelOptionsFromChannels(channels);
    const imageModels = keepOrSuggest(config.imageModels, filterModelsByCapability(models, "image"), models);
    const videoModels = keepOrSuggest(config.videoModels, filterModelsByCapability(models, "video"), models);
    const textModels = keepOrSuggest(config.textModels, filterModelsByCapability(models, "text"), models);
    const audioModels = keepOrSuggest(config.audioModels, filterModelsByCapability(models, "audio"), models);
    return {
        ...config,
        channels,
        models,
        baseUrl: channels[0]?.baseUrl || config.baseUrl,
        apiKey: channels[0]?.apiKey || config.apiKey,
        apiFormat: channels[0]?.apiFormat || config.apiFormat,
        imageModels,
        videoModels,
        textModels,
        audioModels,
        imageModel: normalizeDefaultModel(config.imageModel, imageModels),
        videoModel: normalizeDefaultModel(config.videoModel, videoModels),
        textModel: normalizeDefaultModel(config.textModel, textModels),
        audioModel: normalizeDefaultModel(config.audioModel, audioModels),
    };
}

function keepOrSuggest(current: string[], suggested: string[], allModels: string[]) {
    const available = new Set(allModels);
    const kept = uniqueModels(current).filter((model) => available.has(model));
    return kept.length ? kept : suggested;
}

function normalizeDefaultModel(value: string, options: string[]) {
    if (options.includes(value)) return value;
    return options[0] || value;
}

function normalizeImageCount(value: string) {
    return String(Math.max(1, Math.min(15, Math.floor(Math.abs(Number(value)) || 3))));
}

function uniqueModels(models: string[]) {
    return Array.from(new Set(models.map((model) => model.trim()).filter(Boolean)));
}

function apiFormatLabel(apiFormat: ApiCallFormat) {
    return apiFormat === "gemini" ? "Gemini" : "OpenAI";
}

function PreviewRailIcon({ icon, label, danger = false }: { icon: ReactNode; label: string; danger?: boolean }) {
    return (
        <span className="inline-flex size-8 items-center justify-center rounded-md" title={label} style={{ color: danger ? "#f87171" : undefined }}>
            {icon}
        </span>
    );
}

function PreviewDivider() {
    return <span className="my-1 h-px w-6 bg-stone-200 dark:bg-stone-700" />;
}

async function discoverAgentConfig(endpoint: string) {
    const desktopConfig = await readCanvasAgentConfigFromDesktop();
    if (desktopConfig) return desktopConfig;
    const trimmed = endpoint.trim().replace(/\/$/, "") || "http://127.0.0.1:17371";
    const res = await fetch(`${trimmed}/config`);
    if (!res.ok) throw new Error("没有找到本地 Agent 配置接口");
    const data = (await res.json()) as { ok?: boolean; url?: string; token?: string };
    if (!data.ok || !data.token?.trim()) throw new Error("本地 Agent 尚未准备好");
    return { url: data.url?.trim().replace(/\/$/, "") || trimmed, token: data.token.trim() };
}
