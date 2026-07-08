# Local Tools Plugin Logo QRCode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a real local tool/plugin extension path for OpenPencil inside 搞图鸭, with Logo and QR code as canvas drawing tools.

**Architecture:** OpenPencil core gets generic extension hooks for tool ids and custom draw handlers. 搞图鸭-specific Logo/QR semantics live under the app layer and use `pluginData` on ordinary scene nodes. Workbench remains the only owner of desktop plugin scanning and exposes it to the editor iframe through the existing host bridge.

**Tech Stack:** Vue 3 editor, TypeScript, OpenPencil scene graph, Tauri/Workbench desktop runtime, existing CanvasKit renderer, Vitest/Rust tests.

---

### Task 1: Generic Tool IDs and Custom Draw Handlers

**Files:**
- Modify: `apps/editor/packages/core/src/editor/types.ts`
- Modify: `apps/editor/packages/core/src/editor/tool-registry.ts`
- Modify: `apps/editor/packages/core/src/editor/shapes.ts`
- Modify: `apps/editor/packages/vue/src/shared/input/types.ts`
- Modify: `apps/editor/packages/vue/src/shared/input/draw.ts`
- Modify: `apps/editor/packages/vue/src/canvas/tool-input/use.ts`

- [ ] Extend `Tool` from a closed built-in union into `BuiltinTool | ExtensionToolId`.
- [ ] Keep built-in shortcuts unchanged in `TOOL_SHORTCUTS`.
- [ ] Add a core `registerToolDrawHandler(toolId, handler)` action that creates a node from drag bounds.
- [ ] Update `startShapeDraw` to call a custom draw handler before falling back to built-in `TOOL_TO_NODE`.
- [ ] Keep undo batching, selection, default click size, and switch-to-select behavior identical to built-in shape tools.
- [ ] Run `npm --workspace apps/editor test -- --run tests/engine/snap/basic.test.ts` as a smoke test.

### Task 2: 搞图鸭 Logo/QR Tool Package

**Files:**
- Create: `apps/editor/src/app/gaotuya-tools/metadata.ts`
- Create: `apps/editor/src/app/gaotuya-tools/logo-tool.ts`
- Create: `apps/editor/src/app/gaotuya-tools/qrcode-tool.ts`
- Create: `apps/editor/src/app/gaotuya-tools/register.ts`
- Modify: `apps/editor/src/app/editor/session/create.ts`

- [ ] Define `GAOTUYA_PLUGIN_ID = 'gaotuya'`, `GAOTUYA_LOGO_TOOL = 'gaotuya.logo'`, and `GAOTUYA_QRCODE_TOOL = 'gaotuya.qrcode'`.
- [ ] Add JSON-safe helpers to read/write semantic `pluginData` entries with keys `gaotuya/logo` and `gaotuya/qrcode`.
- [ ] Implement `createLogoNode(editor, bounds)` as a `FRAME` named `Logo`, empty fill, semantic defaults, and selection.
- [ ] Implement `createQRCodeNode(editor, bounds)` as a `RECTANGLE` named `QRCode`, near-black solid fill, semantic defaults, and selection.
- [ ] Register both handlers when the editor session is created.
- [ ] Add focused tests for metadata defaults and round-trip behavior.

### Task 3: Tool/Plugin Floating Entry

**Files:**
- Create: `apps/editor/src/app/plugins/local-plugin-types.ts`
- Create: `apps/editor/src/app/plugins/local-plugin-runtime.ts`
- Create: `apps/editor/src/components/Toolbar/ToolPluginPopover.vue`
- Modify: `apps/editor/src/components/Toolbar/Toolbar.vue`
- Modify: `apps/editor/src/components/Toolbar/DesktopToolbar.vue`
- Modify: `apps/editor/src/components/Toolbar/MobileToolbar.vue`
- Modify: `apps/editor/src/components/Toolbar/types.ts`
- Modify: `apps/editor/src/app/editor/icons.ts`

- [ ] Add local plugin scan types matching Workbench `PluginScanResult`.
- [ ] Add `listLocalPlugins()` and `revealLocalPluginDirectory()` using the editor desktop host bridge.
- [ ] Add a Figma-like toolbar icon button that opens a floating panel with search, tabs, Logo, QR code, local plugins, refresh, and open-directory.
- [ ] Activate `gaotuya.logo` and `gaotuya.qrcode` through `actions.setTool`.
- [ ] Render manifest errors in the panel.
- [ ] Keep the existing toolbar tools and flyouts untouched.

### Task 4: Workbench Host Bridge for Plugins

**Files:**
- Modify: `apps/editor/src/app/desktop-host/bridge.ts`
- Modify: `apps/workbench/src/Workbench.tsx`

- [ ] Extend `DesktopHostMethod` with `listPlugins` and `revealPluginDirectory`.
- [ ] Forward those methods in Workbench to `getDesktopRuntime().listPlugins()` and `revealPluginDirectory()`.
- [ ] Preserve trusted-origin checks and existing file bridge behavior.

### Task 5: Plugin Host RPC Window

**Files:**
- Create: `apps/editor/src/app/plugins/plugin-host.ts`
- Modify: `apps/editor/src/app/plugins/local-plugin-runtime.ts`
- Modify: `apps/editor/src/components/Toolbar/ToolPluginPopover.vue`

- [ ] Open local plugins through `devUrl` when present, otherwise through the safe entry path returned by scanner.
- [ ] Create a plugin window and install `postMessage` RPC handling for `gaotuya.plugin.request`.
- [ ] Enforce capability checks for `document.read`, `document.write`, `document.replacementFields`, `logoLibrary.read`, `assets.read`, `export.image`, and `notifications.show`.
- [ ] Implement initial methods: read document summary, scan replacement fields from Logo/QR metadata, and show notification.
- [ ] Return clear errors for unknown method, missing capability, and timeout.

### Task 6: QR Matrix Rendering

**Files:**
- Add dependency if missing: `apps/editor/package.json`
- Create: `apps/editor/src/app/gaotuya-tools/qrcode-matrix.ts`
- Create: `apps/editor/src/app/gaotuya-tools/render-qrcode.ts`
- Modify: `apps/editor/packages/core/src/canvas/renderer.ts` or closest shape-render hook discovered during implementation

- [ ] Use the `qrcode` package to create a stable module matrix.
- [ ] Detect QR semantic nodes by `pluginData`.
- [ ] Render QR dark modules from the node fill color, with module corner radius support.
- [ ] Keep selection/hit testing as the backing rectangle node.
- [ ] Add a unit test for matrix stability and empty value rejection.

### Task 7: Logo Rendering and Brand Bridge Data

**Files:**
- Create: `apps/editor/src/app/gaotuya-tools/brand-logo.ts`
- Modify: `apps/workbench/src/Workbench.tsx`
- Modify: `apps/editor/src/app/desktop-host/bridge.ts`
- Modify: Logo render hook discovered in Task 6

- [ ] Add a host method to read the app-level brand logo data URL from Workbench settings/profile source.
- [ ] Keep the brand logo out of scene graph serialization.
- [ ] Render the main logo fill normally and overlay the global bridge logo according to `bridgeLogo.visible`, `scale`, and `offset`.
- [ ] Handle empty or undecodable brand logo by skipping render with a visible warning path in the properties panel task.

### Task 8: Logo/QR Properties Panel

**Files:**
- Create: `apps/editor/src/components/properties/GaotuyaLogoSection.vue`
- Create: `apps/editor/src/components/properties/GaotuyaQRCodeSection.vue`
- Modify: `apps/editor/src/components/DesignPanel.vue` or current properties panel host

- [ ] Show Logo controls only when the selected node has Logo semantic metadata.
- [ ] Show QR controls only when the selected node has QR semantic metadata.
- [ ] Implement QR value and corner-radius editing.
- [ ] Implement Logo bridge visible, scale, offset, fit, align, and safe padding editing.
- [ ] Keep same-name Logo synchronization scoped to the same parent frame/page and unlocked nodes.

### Task 9: Export Consistency and Verification

**Files:**
- Modify: raster export path discovered in implementation, likely `apps/editor/packages/core/src/io/formats/raster/headless.ts`
- Test: `apps/editor/tests/engine/io/fig/export/`
- Test: new focused gaotuya tool tests under `apps/editor/tests/engine/gaotuya/`

- [ ] Ensure exported raster uses the same QR matrix and Logo bridge rendering semantics as canvas preview.
- [ ] Verify `.fig` export/import preserves Logo and QR `pluginData`.
- [ ] Run the editor typecheck/test target available in `apps/editor/package.json`.
- [ ] Run Rust plugin scanner tests if desktop files changed.
- [ ] Start the editor/workbench dev server if needed and manually verify: panel opens, Logo draws, QR draws, plugin list loads.
