import type {
  ResourceCategory,
  ResourceFilterOption,
  ResourceGalleryItem,
  ResourcePrimaryCategory,
  TemplatePreviewItem,
  WorkspaceEntryCard,
  WorkspaceNavItem,
  WorkspaceTaskCard,
} from './workspace-types';
import {
  WorkspaceAiStudioIcon,
  WorkspaceEditorIcon,
  WorkspaceHomeIcon,
  WorkspaceMessagesIcon,
  WorkspaceSettingsIcon,
} from './workspace-icons';

export const workspaceNavItems: WorkspaceNavItem[] = [
  { key: 'home', label: '工作台', icon: WorkspaceHomeIcon },
  { key: 'ai-studio', label: 'AI Studio', icon: WorkspaceAiStudioIcon },
  { key: 'editor', label: '开始设计', icon: WorkspaceEditorIcon },
];

export const workspaceSidebarUtilityItems = [
  { key: 'messages', label: '消息', icon: WorkspaceMessagesIcon },
  { key: 'settings', label: '全局设置', icon: WorkspaceSettingsIcon },
] as const;

export const workspaceEntryCards: WorkspaceEntryCard[] = [
  {
    key: 'ai-studio',
    title: 'AI Studio',
    description: '从灵感、提示词和无限画布开始生成。',
    meta: '适合 AI 生图、参考图、重绘与创意探索',
    accent: 'orange',
  },
  {
    key: 'start-design',
    title: '开始设计',
    description: '直接进入创作画布，继续排版和编辑。',
    meta: '适合模板细修、结构搭建与内容排版',
    accent: 'soft',
  },
];

export const workspaceTaskCards: WorkspaceTaskCard[] = [
  {
    key: 'ai-studio',
    title: 'AI Studio',
    scenario: '适合文生图、参考图与无限画布创作',
    description: '统一管理生成、参考、迭代与画布编排。',
    accent: 'lilac',
  },
  {
    key: 'start-design',
    title: '开始设计',
    scenario: '适合快速进入画布继续排版与编辑',
    description: '直接打开新模板设计器，继续细修内容。',
    accent: 'blue',
  },
];

export const templatePreviewItems: TemplatePreviewItem[] = [
  {
    id: 'tpl-1',
    title: '康老师-新版蓝橙',
    subtitle: '海报模板 · 教培招生',
    tag: '热门模板',
    palette: 'linear-gradient(180deg, #8ec5ff 0%, #f8f3ea 48%, #ffb15e 100%)',
    aspectRatio: '3 / 4',
    tone: 'cool',
  },
  {
    id: 'tpl-2',
    title: '秋季课程上新',
    subtitle: '活动海报 · 社群传播',
    tag: '推荐专题',
    palette: 'linear-gradient(180deg, #f7efe6 0%, #d8b18a 42%, #7e4b2c 100%)',
    aspectRatio: '9 / 16',
    tone: 'warm',
  },
  {
    id: 'tpl-3',
    title: '科技蓝封面 02',
    subtitle: '封面模板 · 课程资料',
    tag: '最近更新',
    palette: 'linear-gradient(180deg, #d8eefb 0%, #93c5fd 44%, #345f95 100%)',
    aspectRatio: '16 / 9',
    tone: 'cool',
  },
  {
    id: 'tpl-4',
    title: '门店促销长图',
    subtitle: '电商模板 · 拉新促销',
    tag: '高转化',
    palette: 'linear-gradient(180deg, #fff2e2 0%, #ffcc8a 46%, #ef7e1f 100%)',
    aspectRatio: '4 / 3',
    tone: 'warm',
  },
  {
    id: 'tpl-5',
    title: '社媒口播封面',
    subtitle: '视频封面 · 小红书',
    tag: '新媒体',
    palette: 'linear-gradient(180deg, #ffe6d8 0%, #ffc9b0 46%, #ff8f6b 100%)',
    aspectRatio: '1 / 1',
    tone: 'warm',
  },
  {
    id: 'tpl-6',
    title: '极简课程卡片',
    subtitle: '图文模板 · 品牌内容',
    tag: '轻质风格',
    palette: 'linear-gradient(180deg, #f6f4ef 0%, #ece4d6 55%, #b8a58b 100%)',
    aspectRatio: '16 / 10',
    tone: 'soft',
  },
  {
    id: 'tpl-7',
    title: '暑期班招生页',
    subtitle: '教培模板 · 报名转化',
    tag: '本周精选',
    palette: 'linear-gradient(180deg, #fff6df 0%, #ffd79b 48%, #eb8a28 100%)',
    aspectRatio: '2 / 3',
    tone: 'warm',
  },
  {
    id: 'tpl-8',
    title: '知识卡片合集',
    subtitle: '图文模板 · 系列内容',
    tag: '系列模板',
    palette: 'linear-gradient(180deg, #edf5ff 0%, #cadeff 50%, #80a7df 100%)',
    aspectRatio: '4 / 5',
    tone: 'cool',
  },
  {
    id: 'tpl-9',
    title: '门店海报 3.0',
    subtitle: '活动模板 · 门店促销',
    tag: '高频使用',
    palette: 'linear-gradient(180deg, #fff1e7 0%, #ffc48d 44%, #d56a26 100%)',
    aspectRatio: '3 / 2',
    tone: 'warm',
  },
];

export const resourceCategories: ResourceCategory[] = [
  { id: 'all', label: '全部模板', count: 126 },
  { id: 'education', label: '教培招生', count: 34 },
  { id: 'ecommerce', label: '电商海报', count: 28 },
  { id: 'social', label: '新媒体封面', count: 22 },
  { id: 'brand', label: '品牌内容', count: 19 },
  { id: 'poster', label: '线下物料', count: 23 },
];

export const resourcePrimaryCategories: ResourcePrimaryCategory[] = [
  { id: 'recommended', label: '模板推荐' },
  { id: 'material', label: '素材' },
  { id: 'seasonal', label: '节日热点' },
  { id: 'social', label: '小红书' },
  { id: 'wechat', label: '公众号' },
  { id: 'ecommerce', label: '电商' },
  { id: 'education', label: '教育培训' },
  { id: 'business', label: '企业行政' },
];

export const resourceFormatFilters: ResourceFilterOption[] = [
  { id: 'image', label: '图片模板' },
  { id: 'ppt', label: 'PPT 模板' },
  { id: 'video', label: '视频模板' },
  { id: 'h5', label: 'H5 模板' },
];

export const resourceGalleryItems: ResourceGalleryItem[] = [
  {
    id: 'res-1',
    title: '电商海报',
    subtitle: '暖白留白 + 橙色主标题，适合促销首图。',
    tag: '电商促销',
    palette: 'linear-gradient(180deg, #fff4df 0%, #ffd59c 50%, #f29231 100%)',
    aspectRatio: '9 / 16',
    tone: 'warm',
  },
  {
    id: 'res-2',
    title: '品牌极简封面',
    subtitle: '轻雾感背景和大留白，适合高级感传播。',
    tag: '品牌内容',
    palette: 'linear-gradient(180deg, #d8ecf4 0%, #abcfe3 54%, #7ca6be 100%)',
    aspectRatio: '16 / 9',
    tone: 'cool',
  },
  {
    id: 'res-3',
    title: '活动邀约主视觉',
    subtitle: '浅粉与暖灰搭配，适合报名和节日活动。',
    tag: '活动模板',
    palette: 'linear-gradient(180deg, #f7efe9 0%, #f5d6cb 48%, #d9997b 100%)',
    aspectRatio: '3 / 4',
    tone: 'soft',
  },
  {
    id: 'res-4',
    title: '课程资料封面',
    subtitle: '蓝灰低饱和色调，适合文档和学习资料。',
    tag: '课程封面',
    palette: 'linear-gradient(180deg, #eef4f7 0%, #cedfe9 52%, #7d97a6 100%)',
    aspectRatio: '4 / 3',
    tone: 'cool',
  },
  {
    id: 'res-5',
    title: '人物海报模板',
    subtitle: '适合教师、达人、门店主理人宣传。',
    tag: '人物宣传',
    palette: 'linear-gradient(180deg, #f7eadf 0%, #edc4a8 50%, #9f6d4a 100%)',
    aspectRatio: '1 / 1',
    tone: 'warm',
  },
  {
    id: 'res-6',
    title: '极简图文模块',
    subtitle: '适合资讯卡片、案例页和多屏延展。',
    tag: '图文排版',
    palette: 'linear-gradient(180deg, #faf7f1 0%, #ece5d9 48%, #c8b7a1 100%)',
    aspectRatio: '16 / 10',
    tone: 'soft',
  },
  {
    id: 'res-7',
    title: '蓝橙招生长图',
    subtitle: '适合课程转化页和长图延展。',
    tag: '教培招生',
    palette: 'linear-gradient(180deg, #e5f0ff 0%, #9cc4ff 44%, #ffb35a 100%)',
    aspectRatio: '2 / 3',
    tone: 'cool',
  },
  {
    id: 'res-8',
    title: '店庆活动封面',
    subtitle: '适合节点活动和折扣宣传。',
    tag: '门店活动',
    palette: 'linear-gradient(180deg, #fff2e8 0%, #ffc98f 48%, #ef7a1f 100%)',
    aspectRatio: '3 / 2',
    tone: 'warm',
  },
];
