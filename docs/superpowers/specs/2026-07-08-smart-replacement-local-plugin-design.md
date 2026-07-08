# 智能替换本地插件系统设计

日期：2026-07-08

## 背景

OpenPencil 工作台现在已经具备一部分本地插件基础：Tauri 能扫描 `插件/` 目录、校验 `plugin.json`，编辑器工具栏也已经有工具/插件入口，Logo 和二维码已经作为搞图鸭语义工具接入画布。但当前插件宿主仍然停留在很薄的一层：只支持打开插件窗口、读取少量字段和通知。它还混入了 Workbench 弹窗桥接逻辑，用来处理 iframe 里 `window.open` 被浏览器拦截的问题。

这不是用户想要的最终方向。用户明确要求的是：按当前 OpenPencil/Tauri/Workbench 自己的协议做真实本地插件，旧智能替换插件只作为参考，不直接兼容 Electron/旧宿主。第一阶段应对齐“搞图鸭新模板设计器”里已经推进到的本地插件阶段，而不是只做一个工具市场按钮或临时弹窗。

## 目标

1. 建立 OpenPencil 版真实本地插件协议：本地插件包、manifest、独立窗口、受控 RPC、能力校验和插件客户端 SDK。
2. 插件窗口必须是独立弹窗，适合承载智能替换这种复杂工作流。
3. 消除“旧 Electron 插件兼容”思路，不把旧插件的内部宿主假设带入当前项目。
4. 智能替换作为第一个真实插件运行，可从本地插件目录扫描、打开、初始化并调用宿主能力。
5. 第一阶段复刻新模板设计器智能替换插件阶段的能力：字段扫描、字段设置、表格替换、Excel/CSV 导入导出、当前画布应用、基础导出入口。
6. 宿主 API 覆盖当前 OpenPencil 文档里的文本、Logo、二维码替换字段，不让插件直接访问 editor store 或 SceneGraph 内部对象。
7. Logo 和二维码继续保留为内置真工具；智能替换通过公开插件 API 读取和写回它们的语义数据。

## 非目标

1. 不做联网插件市场。
2. 不做 WebDAV 插件下载、插件审核、签名和自动更新。
3. 不复刻旧 Electron preload 或旧插件宿主能力。
4. 不把智能替换 UI 嵌入右侧属性面板。
5. 不在本阶段实现搞图鸭 1.2.3 的完整批量任务中心、失败重试中心、任务历史和复杂导出报告。
6. 不在本阶段实现单图生成的完整智能填充；仅把它作为下一阶段参考。

## 参考结论

### 新模板设计器

新模板设计器的本地插件文档已经指出：静态 registry、React Portal 弹窗和宿主内部 store 暴露都不是真插件。正确方向是：

- 主应用扫描本地 `插件/<plugin-id>/plugin.json`。
- 开发模式使用 `entry.devUrl`，正式模式加载插件包内 `dist/index.html`。
- 插件运行在独立窗口。
- 插件通过 `postMessage` RPC 调用宿主能力。
- manifest 声明能力，宿主按方法校验能力。
- 智能替换迁移为第一个真实插件。

当前 OpenPencil 已经实现了扫描和资源协议的一部分，但缺少清晰拆分后的 RPC 类型、Host message handler、Runtime API、Client SDK 和智能替换插件包。

需要特别注意：新模板设计器的底层画布和导出实现基于 PIXI，这和当前 OpenPencil 的底层架构不一致。它只能作为插件协议、业务流程和 UI 工作流参考，不能复制 PIXI 的节点模型、预览渲染、坐标计算、导出任务结构或内部 command 实现。OpenPencil 版必须映射到当前架构：

- 文档读写走 OpenPencil SceneGraph 和 editor command/undo 管线。
- 字段位置来自 SceneGraph 节点 bounds、页面/父级变换和当前布局数据。
- 画布预览不嵌入旧 PixiCanvas；第一阶段插件内只显示轻量字段框预览，真实渲染仍以主编辑器 CanvasKit 画布为准。
- 导出走 OpenPencil 现有 raster/headless export 管线，不搬旧 PIXI 导出 job。
- Logo/二维码写回走当前 `gaotuya-tools` 的 `pluginData`、图片 fill 和二维码矩阵渲染，不搬旧模板设计器的图层结构。

### 搞图鸭 1.2.3

1.2.3 的批量生成和单图智能填充是后续功能的更完整业务参考。第一阶段只吸收它们的方向，不直接实现完整任务流：

- 批量生成：选择模板、导入数据、检查素材、抽样预览、任务导出。
- 单图智能填充：识别 `字段名：内容`、字段别名、多行合并、二维码 URL 提取。

这些能力应在第一阶段插件协议稳定后，再作为智能替换插件的第二阶段功能迭代。

## 插件包协议

本地插件位于搞图鸭工作目录的 `插件/<plugin-id>/`。插件必须包含 `plugin.json`：

```json
{
  "id": "smart-replacement",
  "name": "智能替换",
  "version": "0.1.0",
  "description": "识别当前设计文件中的文本、Logo、二维码字段，并通过表格快速替换。",
  "entry": {
    "main": "dist/index.html",
    "devUrl": "http://localhost:5173"
  },
  "ui": {
    "kind": "window",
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
    "templates.read",
    "logoLibrary.read",
    "assets.read",
    "export.image",
    "notifications.show"
  ]
}
```

`entry.devUrl` 只允许本机地址。正式插件资源通过当前 Tauri `gaotuya-plugin://` 协议或 Workbench 开发服务器的 `__gaotuya/plugins` 路由读取。插件 ID 必须是小写字母、数字和短横线组成，并且等于目录名。

## 插件宿主架构

插件宿主拆成五层，避免现在 `plugin-host.ts` 继续膨胀：

1. `plugin-rpc.ts`：定义 `gaotuya.plugin.request`、`gaotuya.plugin.response`、请求 ID、类型守卫。
2. `plugin-runtime-api.ts`：把插件方法映射到当前编辑器能力，并做 payload 校验。
3. `plugin-host-messages.ts`：只处理窗口消息来源、目标 origin 和 response 回传。
4. `plugin-window.ts`：只负责打开独立窗口、清理窗口和监听关闭。
5. `plugin-client-sdk.ts`：给本地插件包使用，封装 `window.opener.postMessage`、超时和 response 匹配。

Workbench 可以继续作为桌面壳和 iframe 外层窗口，但不应承载插件业务 API。它只负责必要的窗口中继和桌面文件能力转发。智能替换的文档读写、Logo 库、模板和导出逻辑都在编辑器插件 Runtime API 中实现。

插件隔离是这个架构成立的前提。插件包不能 import 主程序源码、不能拿到 Vue store、不能直接调用 SceneGraph、不能复用主程序组件树，也不能把异常传播到主编辑器运行时。插件只拥有自己的窗口、自己的 JS/CSS、自己的临时 UI 状态，以及 manifest 声明后由宿主授予的 RPC 能力。主程序可以关闭插件窗口、拒绝未知能力，并把所有写操作收敛到 editor command/undo 管线。

## 工具集浮窗定位

工具/插件入口视觉上属于整条底部工具栏，而不是某一个按钮。浮窗打开时应以整个 toolbar 的中心线为锚点；浮窗宽度可以比 toolbar 略宽，左右各伸出一点，但必须受视口 collision padding 约束，避免窄屏溢出。这样工具市场会像 Figma 的工具集面板，而不是像某个按钮的普通菜单。

## 插件 Runtime API

第一阶段支持这些方法：

| 方法 | 能力 | 说明 |
| --- | --- | --- |
| `ping` | 无 | 插件启动探测宿主连接 |
| `document.getCurrent` | `document.read` | 返回当前文档快照 |
| `document.scanReplacementFields` | `document.replacementFields` | 扫描并返回文本、Logo、二维码字段 |
| `document.renameReplacementField` | `document.replacementFields` | 重命名字段，可同步重命名绑定图层 |
| `document.setReplacementFieldFillMode` | `document.replacementFields` | 设置文本字段填充方式 |
| `document.applyReplacementRow` | `document.write` + `document.replacementFields` | 把一行替换数据应用到当前文档 |
| `logoLibrary.list` | `logoLibrary.read` | 返回本地 Logo 库摘要 |
| `logoLibrary.read` | `logoLibrary.read` + `assets.read` | 读取某个 Logo 文件内容 |
| `templates.list` | `templates.read` | 返回本地设计模板列表 |
| `templates.readDocument` | `templates.read` | 读取某个本地模板文档快照 |
| `export.imagesBatch` | `export.image` | 批量导出图片，第一阶段可先接当前已有导出能力 |
| `notifications.success/error/warning/info` | `notifications.show` | 向宿主发通知 |

所有方法必须先检查 manifest 能力，再校验 payload。未知方法、缺少能力、payload 错误和宿主暂不支持都返回结构化错误，不吞错。

Runtime API 的实现不得引用或移植新模板设计器的 PIXI 类型。API 返回给插件的是稳定快照 DTO，不是 OpenPencil 内部可变对象，也不是旧项目的 `DesignerDocument` 原样结构。字段预览需要的数据应由宿主从 SceneGraph 计算后返回，例如节点 ID、字段 ID、页面名、绝对 bounds、可见状态和锁定状态。

## 替换字段模型

当前 OpenPencil 没有新模板设计器里的 `DesignerDocument.fields`。第一阶段在搞图鸭命名空间内建立文档级和节点级元数据，不直接污染 OpenPencil 核心模型。

文档级字段配置保存在文档元数据中：

```ts
type ReplacementFieldDefinition = {
  id: string;
  name: string;
  type: 'text' | 'logo' | 'qrcode' | 'image';
  replacement: {
    enabled: boolean;
    aliases: string[];
    textFillMode?: 'auto-height' | 'auto-width' | 'fixed-size' | 'fixed-size-auto-font';
    logoMatchMode?: 'auto-by-name' | 'manual';
    qrcodeKind?: 'url' | 'text';
  };
};
```

节点级绑定保存在节点 `pluginData`：

```ts
type ReplacementFieldBinding = {
  fieldId: string;
  target: 'text.characters' | 'logo.asset' | 'qrcode.value';
};
```

字段 ID 不能直接使用显示名称。它应由类型、归一化名称和稳定序号生成，并在字段改名后保持不变。字段扫描默认按同名同类型聚合；不同类型即使同名也不能合并。

## 字段扫描规则

### 文本

扫描可见、未锁定文本节点。字段名默认来自图层名；空名称使用 `文本_序号`。写回时更新文本内容，并按字段填充模式处理固定尺寸、自动高度、自动宽度或自动字号。

### Logo

扫描带 `gaotuya/logo` 语义数据的节点。字段名默认来自节点名。写回时可根据表格值匹配本地 Logo 库：

1. 精确匹配资源 ID 或相对路径。
2. 精确匹配文件名或显示名。
3. 归一化匹配学校/机构名称。
4. 找不到时返回可解释错误，不静默替换为空。

品牌 Logo 是全局设置，不作为替换字段值写入表格。智能替换只替换主 Logo 资源。

### 二维码

扫描带 `gaotuya/qrcode` 语义数据的节点。写回时更新 `value` 和必要的 `sourceType`。如果字段配置为 URL，应校验 URL 格式；普通文本允许任意非空字符串。

## 智能替换插件 UI

第一阶段复刻新模板设计器插件的工作流，但用当前协议重写：

- 顶部：刷新、添加行、下载 Excel、导入 Excel、导出当前、导出全部。
- 左侧：替换字段列表，显示字段名、字段类型和数量。
- 中间：字段位置预览和替换表格。
- 右侧：字段属性、默认模板、导出格式、导出倍率、Logo 库状态和消息。

插件 UI 可以继续使用原生 HTML/CSS/TypeScript 打包成轻量插件，也可以后续升级为 Vue。第一阶段优先稳定协议和业务闭环，不引入宿主组件依赖。

插件 UI 里的“字段位置预览”不能使用旧项目的 PixiCanvas。它只消费宿主提供的字段 bounds 快照，用 DOM 画板框和绝对定位的高亮框表达字段位置。这样预览只是辅助定位，真实画布仍由 OpenPencil 主编辑器负责渲染和交互。

## Excel/CSV

沿用新模板设计器插件的轻量 `fflate` workbook 实现：

- 下载 Excel 时按当前字段生成表头。
- 导入 `.xlsx` 和 `.csv`。
- 第一列保留页面名称，模板列保留模板选择。
- 字段列按字段 ID 优先匹配，字段名作为展示和兼容匹配。

解析逻辑必须在插件包内，不写进编辑器宿主。

## 弹窗拦截处理

根因不是让旧 Electron 插件兼容当前项目，而是让当前项目有自己的窗口协议。

在桌面 Workbench iframe 场景下，编辑器直接 `window.open` 可能被浏览器拦截。解决方式是：工具栏点击插件时仍然在用户手势链路中请求打开窗口；如果编辑器运行在 Workbench iframe 内，由 Workbench 只做窗口打开中继，随后消息在插件窗口和编辑器宿主之间转发。Workbench 不解释插件业务方法。

这层应被命名为通用插件窗口中继，而不是智能替换或旧插件兼容桥。

## 测试策略

1. Rust/Tauri：manifest 校验、插件目录扫描、协议路径逃逸。
2. 编辑器单测：RPC 类型守卫、能力校验、未知方法错误、payload 校验。
3. 编辑器单测：字段扫描聚合、文本/Logo/二维码写回、Logo 库匹配。
4. 插件包单测：workbook round-trip、CSV 解析、插件 SDK request/timeout。
5. UI 冒烟：工具市场能扫描插件、打开智能替换窗口、插件 ping 成功、字段列表显示、应用一行数据后画布更新。

## 交付边界

第一阶段完成后，用户应能：

1. 在工具/插件入口看到本地智能替换插件。
2. 点击插件后打开独立窗口，不再出现“插件窗口被浏览器拦截”的错误。
3. 插件能扫描当前画布的文本、Logo、二维码字段。
4. 插件能编辑字段名和文本填充方式。
5. 插件能下载/导入 Excel 或 CSV。
6. 插件能把一行数据应用回当前画布。
7. 插件能读取本地 Logo 库并用表格值替换主 Logo。
8. 插件能更新二维码内容。

批量任务中心、完整多模板导出、1.2.3 单图智能填充作为下一阶段，不混进这次根因修复。
