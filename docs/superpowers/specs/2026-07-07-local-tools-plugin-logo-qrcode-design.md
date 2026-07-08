# 本地工具插件系统与 Logo/二维码工具设计

日期：2026-07-07

## 背景

搞图鸭工作台当前已经迁入了部分本地插件基础设施：Tauri 桌面壳能扫描 `插件/` 目录并校验 `plugin.json`，工作台设置里也有插件目录。OpenPencil 编辑器侧仍然缺少真正的工具扩展点、插件入口、插件 Host 窗口和受控 RPC。

旧版“搞图鸭新模板设计器”的 Logo 和二维码不是普通按钮，也不是临时插件动作。它们是画布一等工具：工具栏选中后进入绘制模式，拖拽画布生成专门语义图层；Logo 图层还能和应用级品牌 Logo、Logo 库、同名联动、批量替换字段建立关系。新实现必须保留这个根设计，而不是只插一张图片或一个临时二维码。

目标是让 OpenPencil 保持可升级：OpenPencil 只承载通用扩展点，搞图鸭业务能力作为外部工具包和本地插件挂载。未来更新 OpenPencil 时，主要重接扩展点，而不是到处手改核心文件。

## 目标

1. 建立完整的本地工具插件系统，不依赖联网插件市场。
2. 编辑器工具栏出现类似 Figma 的工具/插件浮层入口。
3. 支持内置工具、搞图鸭扩展工具、本地插件同时显示。
4. Logo 和二维码作为真正画布工具接入，支持绘制、选择、编辑、渲染、导出。
5. Logo 支持应用级品牌 Logo 跟随显示，品牌 Logo 不写入单个设计文件。
6. 插件以本地 `plugin.json` 包描述，通过 Host 窗口和受控 RPC 调用编辑器能力。
7. 为后续“智能/批量替换”预留字段元数据和 RPC 边界，但本次不实现批量替换插件。

## 非目标

1. 不做联网插件市场。
2. 不做 WebDAV 插件下载和更新。
3. 不做批量替换业务插件。
4. 不运行远程第三方插件，只允许本地目录插件；`devUrl` 只允许本机开发服务。
5. 不把搞图鸭 Logo/二维码业务逻辑硬编码进 OpenPencil 核心的固定工具列表。
6. 不做完整 Figma Plugin API 沙箱复刻；本地插件只通过声明能力的 Host RPC 工作。

## 分层设计

### OpenPencil 基础扩展点

OpenPencil 侧只新增最小通用扩展点：

- 工具注册：允许宿主或扩展包注册工具定义。
- 工具栏分组：工具栏可以渲染内置工具、扩展工具和插件入口。
- 绘制工具生命周期：工具进入绘制态、拖拽生成 bounds、提交节点、切回选择工具。
- 命令执行：扩展工具通过统一 action/command 修改文档，保持 undo/redo、selection、render request 一致。
- 插件 Host 桥：本地插件通过消息请求宿主能力，不能直接访问 editor store。

这层不认识“学校 Logo”“品牌 Logo”“二维码业务规则”。它只认识扩展工具、插件入口和受控命令。

### 搞图鸭工具包

搞图鸭工具包注册两个真工具：

- `gaotuya.logo`
- `gaotuya.qrcode`

工具表现应接近旧版：

- 从工具浮层选择工具。
- 画布进入绘制模式。
- 拖出矩形区域后创建语义节点。
- 创建后选中新节点并切回选择工具。

工具包还提供 Logo/二维码的编辑面板、渲染辅助、导出辅助和元数据读写工具。业务代码集中在搞图鸭命名空间下，避免散落到 OpenPencil 核心。

### 本地插件运行时

本地插件包位于本地 `插件/<plugin-id>/` 目录。每个插件必须包含 `plugin.json`：

```json
{
  "id": "smart-replacement",
  "name": "智能替换",
  "version": "0.1.0",
  "description": "识别当前设计文件中的文本、Logo、二维码字段，并通过表格快速替换与批量导出。",
  "entry": {
    "main": "dist/index.html",
    "devUrl": "http://localhost:5173"
  },
  "ui": {
    "placement": "tool-market",
    "kind": "window",
    "icon": "replace",
    "window": {
      "width": 1280,
      "height": 860,
      "resizable": true
    }
  },
  "capabilities": [
    "document.read",
    "document.write",
    "document.replacementFields",
    "logoLibrary.read",
    "export.image",
    "notifications.show"
  ]
}
```

`entry.devUrl` 仅用于开发，必须是 localhost、127.0.0.1 或 ::1。生产运行使用本地插件协议或安全资源读取方式解析 `entry.main`。

## 工具浮层

工具栏新增一个工具/插件入口，视觉上对标 Figma 的工具市场按钮，但只展示本地能力。

浮层包含：

- 搜索框。
- 分类 Tab：全部、工具、插件。
- 内置工具区：添加 Logo、添加二维码。
- 本地插件区：扫描到的插件。
- 操作：刷新插件、打开插件目录。
- 错误区：展示 manifest 校验错误或插件目录读取错误。

点击行为：

- 点击 Logo：激活 `gaotuya.logo` 绘制工具。
- 点击二维码：激活 `gaotuya.qrcode` 绘制工具。
- 点击窗口型插件：打开插件 Host 窗口。
- 点击命令型插件：通过 Host RPC 或命令注册执行。

## Logo 工具设计

### 节点表示

OpenPencil 当前没有自定义节点类型。Logo 节点使用现有节点承载视觉，使用 `pluginData` 保存搞图鸭语义。

建议创建一个 FRAME 或 RECTANGLE 作为 Logo 容器，名称默认为 `Logo`。语义数据写入命名空间 `gaotuya`：

```ts
type GaotuyaLogoNodeData = {
  kind: 'logo';
  version: 1;
  asset?: {
    imageHash?: string;
    name?: string;
    width?: number;
    height?: number;
    mimeType?: string;
  };
  librarySource?: {
    kind: 'downloaded';
    relativePath: string;
    name?: string;
    width?: number;
    height?: number;
    mimeType?: string;
  };
  fit: 'contain' | 'fill';
  align: 'left' | 'center' | 'right';
  safePadding: number;
  bridgeLogo: {
    visible: boolean;
    scale: number;
    offset: number;
  };
};
```

主 Logo 图像仍使用 OpenPencil 的 `graph.images` 和 IMAGE fill 渲染，避免发明第二套图片存储。

### 创建流程

1. 用户从工具浮层选择 Logo。
2. 编辑器进入 Logo 绘制模式。
3. 用户拖拽画布生成 bounds。
4. 工具包创建 Logo 容器节点。
5. 如果当前文档已有可用 Logo 图片或工作台 Logo 库有默认选择，可填入主 Logo；否则显示空占位。
6. 写入 `GaotuyaLogoNodeData`。
7. 选中新节点，切回选择工具。

默认配置继承旧版：

- `fit: 'contain'`
- `align: 'center'`
- `safePadding: 12`
- `bridgeLogo: { visible: true, scale: 0.8, offset: 40 }`

### 品牌 Logo 联动

品牌 Logo 是应用级设置，不写入设计文件。工作台保存：

```ts
type AppLogoSettings = {
  bridgeLogoDataUrl: string;
};
```

编辑器通过宿主桥读取这个值，并订阅设置变化。Logo 节点只保存桥接配置：

- 是否显示品牌 Logo。
- 品牌 Logo 相对主 Logo 的高度比例。
- 品牌 Logo 与主 Logo 的水平间距。

渲染和导出时：

1. 先解析主 Logo 的可见内容区域。
2. 按主 Logo 可见高度乘以 `bridgeLogo.scale` 得到品牌 Logo 高度。
3. 按品牌 Logo 原始宽高比计算宽度。
4. 放到主 Logo 可见区域右侧，间距为 `bridgeLogo.offset`。
5. 如果全局品牌 Logo 为空或节点关闭 `visible`，不渲染。

旧版会在导出前把非 PNG 品牌 Logo 标准化成 PNG。新实现也应保留这个保护，避免桌面导出解码失败。

### Logo 编辑面板

选中 Logo 节点时显示 Logo 面板：

- 搜索 Logo。
- 选择当前文档内 Logo 图片。
- 选择本地 Logo 库资源。
- 上传 Logo 到当前文档。
- 主 Logo 对齐：左、中、右。
- 同名联动：同一画板内同名 Logo 节点同步换图。
- 品牌 Logo 开关。
- 品牌 Logo 大小。
- 品牌 Logo 间距。

“同名联动”按旧版逻辑：只影响同一画板中同名且未锁定的 Logo 节点，不跨页面全局乱改。

## 二维码工具设计

### 节点表示

二维码节点使用现有节点承载视觉，使用 `pluginData` 保存语义：

```ts
type GaotuyaQRCodeNodeData = {
  kind: 'qrcode';
  version: 1;
  value: string;
  sourceType: 'url' | 'text';
  errorCorrectionLevel: 'M';
  cornerRadius: number;
};
```

默认值继承旧版：

- `value: 'https://gaotuya.com'`
- `sourceType: 'url'`
- `errorCorrectionLevel: 'M'`
- `cornerRadius: 0`

### 创建流程

1. 用户从工具浮层选择二维码。
2. 编辑器进入二维码绘制模式。
3. 用户拖拽画布生成 bounds。
4. 工具包创建二维码语义节点。
5. 写入二维码元数据。
6. 选中新节点，切回选择工具。

### 渲染策略

二维码不应只生成一张一次性 PNG。旧版正确做法是使用 `qrcode` 库生成模块矩阵，再按模块绘制。

OpenPencil 新实现可以分两层：

- 交互渲染：根据矩阵生成可缓存的矢量/Canvas 绘制结果。
- 导出渲染：使用同一矩阵算法生成最终图形，确保导出和画布一致。

二维码应支持：

- 缩放不糊。
- 使用节点填充色作为二维码模块颜色，默认近黑色。
- 圆角作用到每个暗色模块。
- 修改 `value` 后立即重新生成。

## 插件 Host 与 RPC

插件窗口和宿主通过 `postMessage` 通信。消息格式沿用旧版思路：

```ts
type PluginRequestMessage = {
  kind: 'gaotuya.plugin.request';
  requestId: string;
  pluginId: string;
  method: string;
  payload: unknown;
};

type PluginResponseMessage =
  | {
      kind: 'gaotuya.plugin.response';
      requestId: string;
      pluginId: string;
      ok: true;
      payload: unknown;
    }
  | {
      kind: 'gaotuya.plugin.response';
      requestId: string;
      pluginId: string;
      ok: false;
      error: string;
    };
```

Host 负责：

- 校验消息来源。
- 校验 `pluginId`。
- 校验方法是否存在。
- 校验插件是否声明所需 capability。
- 调用宿主实现。
- 返回结果或错误。

初始能力表：

- `document.read`
- `document.write`
- `document.replacementFields`
- `logoLibrary.read`
- `assets.read`
- `export.image`
- `notifications.show`

本次只要求插件运行时完整可用，不实现批量替换插件业务。`document.replacementFields` 可以先暴露稳定类型和空实现或基础扫描能力，后续智能替换插件再补完整流程。

## 插件目录与资源加载

当前 Tauri 已有 `list_plugins` 和 `reveal_plugin_directory`。需要补齐编辑器侧可用链路：

1. 工作台读取 Tauri 插件扫描结果。
2. 编辑器 iframe 能通过宿主桥请求插件列表。
3. 插件入口 URL 解析为本地安全资源地址。
4. 插件窗口打开后只允许向宿主发受控 RPC。

本地资源解析必须防目录穿越：

- 插件 ID 只能是小写字母、数字、短横线。
- `entry.main` 必须是安全相对路径。
- 解析后的绝对路径必须仍在该插件目录内。
- `devUrl` 只允许本机开发地址。

## 数据保存策略

### 写入设计文件的数据

- Logo 节点本身。
- Logo 主图 IMAGE fill 或图片 hash。
- Logo 语义 `pluginData`。
- 二维码节点本身。
- 二维码语义 `pluginData`。
- 后续替换字段绑定信息。

### 不写入设计文件的数据

- 应用级品牌 Logo 图片。
- 本地插件安装目录。
- 工作台插件市场下载状态。
- 插件窗口临时 UI 状态。

## 后续插件市场路径

后续资源中心增加“插件市场”时，不改变运行时：

1. 资源中心从 WebDAV 读取插件索引。
2. 用户下载插件 zip。
3. 工作台校验插件包结构和 manifest。
4. 解压到本地 `插件/<plugin-id>/`。
5. 刷新本地插件列表。

插件市场只是分发渠道，不参与插件运行协议。

## 错误处理

- 插件 manifest 错误显示在工具浮层错误区。
- 插件窗口打不开时显示 toast。
- 插件 RPC 超时返回明确错误。
- 插件请求未声明 capability 的方法时拒绝。
- 品牌 Logo 解码失败时提示用户重新上传 PNG/JPEG。
- Logo 库资源缺失时保留节点并显示占位，不静默删除。
- 二维码 value 为空时不生成，属性面板提示必填。

## 测试策略

### 单元测试

- manifest 校验：合法、非法 ID、路径穿越、非法 devUrl、未知 capability。
- 插件扫描：合法插件、错误插件、排序、错误汇总。
- 插件 RPC：能力校验、未知方法、正常返回、错误返回。
- Logo 元数据读写：默认值、更新主 Logo、更新品牌 Logo 配置。
- 二维码矩阵：空值报错、稳定矩阵、模块读取边界。

### 引擎测试

- 创建 Logo 节点后 selection、undo、render request 正确。
- 创建二维码节点后 selection、undo、render request 正确。
- Logo 节点序列化/反序列化保留 `pluginData`。
- 二维码节点序列化/反序列化保留 `pluginData`。

### E2E 测试

- 工具浮层能打开并显示 Logo/二维码。
- 选择 Logo 工具后拖拽生成 Logo 节点。
- 选择二维码工具后拖拽生成二维码节点。
- 上传品牌 Logo 后，Logo 节点显示跟随品牌 Logo。
- 关闭品牌 Logo 开关后不显示跟随 Logo。
- 插件目录错误能展示。

### 视觉测试

- Logo 主图与品牌 Logo 的相对位置、缩放、间距。
- 二维码在不同尺寸下清晰且居中。
- 导出图和画布预览保持一致。

## 实施顺序

1. 抽出工具注册和工具浮层扩展点。
2. 打通编辑器到工作台的插件列表桥。
3. 完成本地插件 Host 和 RPC 框架。
4. 实现 Logo 工具创建、元数据、基础渲染。
5. 接入全局品牌 Logo 设置读取和跟随渲染。
6. 实现 Logo 面板与 Logo 库/上传/同名联动。
7. 实现二维码工具创建、元数据、矩阵渲染。
8. 补齐导出一致性。
9. 补齐测试。

## 验收标准

1. OpenPencil 原有内置工具仍正常工作。
2. 工具浮层可以显示内置工具、搞图鸭工具和本地插件。
3. Logo 和二维码是画布绘制工具，而不是普通弹窗动作。
4. Logo 节点能显示主 Logo，并按应用级品牌 Logo 设置显示跟随 Logo。
5. 品牌 Logo 不进入设计文件，换工作台设置后已有 Logo 节点预览随之更新。
6. 二维码节点由语义值生成，缩放和导出不糊。
7. 插件 manifest 错误可见，插件 RPC 受 capability 控制。
8. 当前设计不实现批量替换，但为后续智能替换保留字段和 RPC 边界。
