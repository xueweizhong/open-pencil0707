# Smart Replacement Local Plugin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the OpenPencil/Tauri local plugin runtime to the same stage as the new template designer, and ship Smart Replacement as the first real local plugin.

**Architecture:** Keep plugin discovery and safe asset serving in Tauri/Workbench, but keep plugin business APIs in the editor. Split plugin runtime into RPC types, window handling, message handling, runtime API, and client SDK. Smart Replacement is a local plugin package that talks to the editor only through capability-checked RPC; old PIXI implementation details are not portable and must be remapped to OpenPencil SceneGraph, editor commands, and CanvasKit/export pipelines.

**Tech Stack:** Vue 3 editor app, TypeScript, OpenPencil SceneGraph, Tauri v2, Workbench iframe host, `postMessage` RPC, local `plugin.json`, `fflate` workbook parsing.

---

### Task 0: Tool Market Anchor and Plugin Isolation Boundary

**Files:**
- Modify: `apps/editor/src/components/Toolbar/DesktopToolbar.vue`
- Modify: `apps/editor/src/components/Toolbar/ToolPluginPopover.vue`
- Modify: `docs/superpowers/specs/2026-07-08-smart-replacement-local-plugin-design.md`

- [x] Anchor the tool/plugin popover to the whole desktop toolbar DOM element, not the plugin icon trigger.
- [x] Make the popover slightly wider than a narrow button menu while constraining it to the viewport.
- [x] Document that plugin packages must not import main app source, access Vue stores, or mutate SceneGraph directly.
- [x] Run `cd apps/editor && bun run check:vue`.

### Task 1: Split Plugin RPC and Window Runtime

**Files:**
- Create: `apps/editor/src/app/plugins/plugin-rpc.ts`
- Create: `apps/editor/src/app/plugins/plugin-host-messages.ts`
- Create: `apps/editor/src/app/plugins/plugin-window.ts`
- Modify: `apps/editor/src/app/plugins/plugin-host.ts`
- Test: `apps/editor/tests/engine/app/plugins/plugin-rpc.test.ts`
- Test: `apps/editor/tests/engine/app/plugins/plugin-host-messages.test.ts`

- [x] Add failing tests for request/response guards in `plugin-rpc.test.ts`.

```ts
import { describe, expect, test } from 'bun:test'

import {
  createPluginRequest,
  isPluginRequestMessage,
  isPluginResponseForRequest
} from '@/app/plugins/plugin-rpc'

describe('plugin rpc', () => {
  test('creates and recognizes plugin requests', () => {
    const request = createPluginRequest('smart-replacement', 'ping', {})

    expect(request.kind).toBe('gaotuya.plugin.request')
    expect(request.pluginId).toBe('smart-replacement')
    expect(request.requestId).toStartWith('plugin_req_')
    expect(isPluginRequestMessage(request)).toBe(true)
    expect(isPluginRequestMessage({ ...request, method: 12 })).toBe(false)
  })

  test('matches responses to requests', () => {
    const request = createPluginRequest('smart-replacement', 'ping', {})

    expect(
      isPluginResponseForRequest(request, {
        kind: 'gaotuya.plugin.response',
        requestId: request.requestId,
        pluginId: 'smart-replacement',
        ok: true,
        payload: { ok: true }
      })
    ).toBe(true)
    expect(
      isPluginResponseForRequest(request, {
        kind: 'gaotuya.plugin.response',
        requestId: request.requestId,
        pluginId: 'other-plugin',
        ok: true
      })
    ).toBe(false)
  })
})
```

- [x] Run the tests and confirm they fail because `plugin-rpc.ts` does not exist.

```sh
cd apps/editor
bun test tests/engine/app/plugins/plugin-rpc.test.ts
```

- [x] Implement `plugin-rpc.ts` with stable request IDs and no `Math.random()`.

```ts
export interface PluginRequestMessage {
  kind: 'gaotuya.plugin.request'
  requestId: string
  pluginId: string
  method: string
  payload: unknown
}

export interface PluginResponseMessage {
  kind: 'gaotuya.plugin.response'
  requestId: string
  pluginId: string
  ok: boolean
  payload?: unknown
  error?: string
}

let requestSequence = 0

export function createPluginRequest(
  pluginId: string,
  method: string,
  payload: unknown
): PluginRequestMessage {
  requestSequence += 1
  return {
    kind: 'gaotuya.plugin.request',
    requestId: `plugin_req_${Date.now().toString(36)}_${requestSequence}`,
    pluginId,
    method,
    payload
  }
}

export function isPluginRequestMessage(value: unknown): value is PluginRequestMessage {
  if (typeof value !== 'object' || value === null) return false
  const message = value as Partial<PluginRequestMessage>
  return (
    message.kind === 'gaotuya.plugin.request' &&
    typeof message.requestId === 'string' &&
    typeof message.pluginId === 'string' &&
    typeof message.method === 'string'
  )
}

export function isPluginResponseForRequest(
  request: PluginRequestMessage,
  response: unknown
): response is PluginResponseMessage {
  if (typeof response !== 'object' || response === null) return false
  const message = response as Partial<PluginResponseMessage>
  return (
    message.kind === 'gaotuya.plugin.response' &&
    message.requestId === request.requestId &&
    message.pluginId === request.pluginId
  )
}
```

- [x] Add failing tests for host message handling.

```ts
import { describe, expect, test } from 'bun:test'

import { createPluginHostMessageHandler } from '@/app/plugins/plugin-host-messages'
import type { PluginRequestMessage } from '@/app/plugins/plugin-rpc'
import type { LocalPluginSummary } from '@/app/plugins/local-plugin-types'

function createPlugin(): LocalPluginSummary {
  return {
    id: 'smart-replacement',
    name: '智能替换',
    version: '0.1.0',
    entryUrlPath: 'dist/index.html',
    capabilities: ['document.read'],
    window: { width: 1280, height: 860, resizable: true }
  }
}

describe('plugin host messages', () => {
  test('invokes runtime api and posts response to plugin window', async () => {
    const responses: Array<{ message: unknown; origin: string }> = []
    const pluginWindow = {
      postMessage(message: unknown, origin: string) {
        responses.push({ message, origin })
      }
    }
    const request: PluginRequestMessage = {
      kind: 'gaotuya.plugin.request',
      requestId: 'req-1',
      pluginId: 'smart-replacement',
      method: 'document.getCurrent',
      payload: {}
    }
    const handler = createPluginHostMessageHandler({
      plugin: createPlugin(),
      runtimeApi: { invoke: async () => ({ name: 'demo' }) },
      getPluginWindow: () => pluginWindow
    })

    await handler({ source: pluginWindow, origin: 'gaotuya-plugin://localhost', data: request })

    expect(responses).toHaveLength(1)
    expect(responses[0]?.message).toMatchObject({
      kind: 'gaotuya.plugin.response',
      requestId: 'req-1',
      pluginId: 'smart-replacement',
      ok: true,
      payload: { name: 'demo' }
    })
  })
})
```

- [x] Implement `plugin-host-messages.ts` and `plugin-window.ts`, then reduce `plugin-host.ts` to orchestration.
- [x] Run `bun test tests/engine/app/plugins/plugin-rpc.test.ts tests/engine/app/plugins/plugin-host-messages.test.ts`.

### Task 2: Implement Capability-Checked Runtime API

**Files:**
- Create: `apps/editor/src/app/plugins/plugin-runtime-api.ts`
- Modify: `apps/editor/src/app/plugins/plugin-host.ts`
- Test: `apps/editor/tests/engine/app/plugins/plugin-runtime-api.test.ts`

- [x] Add tests for capability checks and unknown methods.

```ts
import { describe, expect, test } from 'bun:test'

import { createPluginRuntimeApi } from '@/app/plugins/plugin-runtime-api'
import type { LocalPluginSummary } from '@/app/plugins/local-plugin-types'

function plugin(capabilities: string[]): LocalPluginSummary {
  return {
    id: 'smart-replacement',
    name: '智能替换',
    version: '0.1.0',
    entryUrlPath: 'dist/index.html',
    capabilities,
    window: { width: 1280, height: 860, resizable: true }
  }
}

describe('plugin runtime api', () => {
  test('allows ping without capabilities', async () => {
    const api = createPluginRuntimeApi({ plugin: plugin([]), getDocumentSummary: () => ({ nodeCount: 0 }) })

    await expect(api.invoke('ping', {})).resolves.toEqual({ ok: true })
  })

  test('rejects missing capability', async () => {
    const api = createPluginRuntimeApi({ plugin: plugin([]), getDocumentSummary: () => ({ nodeCount: 0 }) })

    await expect(api.invoke('document.summary', {})).rejects.toThrow('插件缺少能力：document.read')
  })

  test('rejects unknown methods', async () => {
    const api = createPluginRuntimeApi({ plugin: plugin(['document.read']), getDocumentSummary: () => ({ nodeCount: 0 }) })

    await expect(api.invoke('document.deleteEverything', {})).rejects.toThrow('未知插件方法')
  })
})
```

- [x] Implement method-to-capability mapping:

```ts
const methodCapabilities: Record<string, string | undefined> = {
  ping: undefined,
  'document.summary': 'document.read',
  'document.getCurrent': 'document.read',
  'document.scanReplacementFields': 'document.replacementFields',
  'document.renameReplacementField': 'document.replacementFields',
  'document.setReplacementFieldFillMode': 'document.replacementFields',
  'document.applyReplacementRow': 'document.write',
  'logoLibrary.list': 'logoLibrary.read',
  'logoLibrary.read': 'assets.read',
  'templates.list': 'templates.read',
  'templates.readDocument': 'templates.read',
  'export.imagesBatch': 'export.image',
  'notifications.success': 'notifications.show',
  'notifications.error': 'notifications.show',
  'notifications.warning': 'notifications.show',
  'notifications.info': 'notifications.show'
}
```

- [x] Implement `createPluginRuntimeApi(context)` with small context callbacks instead of importing Vue components or Workbench.
- [x] Wire `openLocalPlugin()` to instantiate runtime API and pass it to message handling.
- [x] Run `bun test tests/engine/app/plugins/plugin-runtime-api.test.ts`.

### Task 3: Add Replacement Field Metadata and Scanning

**Files:**
- Create: `apps/editor/src/app/plugins/replacement-fields/types.ts`
- Create: `apps/editor/src/app/plugins/replacement-fields/metadata.ts`
- Create: `apps/editor/src/app/plugins/replacement-fields/scan.ts`
- Test: `apps/editor/tests/engine/app/plugins/replacement-fields.test.ts`

- [x] Add tests that scan text, Logo, and QR nodes into stable fields.
- [x] Define `ReplacementFieldDefinition`, `ReplacementFieldBinding`, `ReplacementFieldType`, and text fill mode unions in `types.ts`.
- [x] Store node bindings under `pluginData` with plugin ID `gaotuya` and key `gaotuya/replacement-binding`.
- [x] Implement field IDs as `replacement:<type>:<normalized-name>:<index>` and keep existing IDs from node bindings when present.
- [x] Implement scanner:
  - Text nodes become `text` fields.
  - Nodes with `readLogoData(node)` become `logo` fields.
  - Nodes with `readQRCodeData(node)` become `qrcode` fields.
  - Same name and same type aggregate.
  - Hidden or locked nodes are skipped unless already bound.
- [x] Return preview DTOs computed from OpenPencil SceneGraph bounds and page/parent transforms; do not reuse new-template-designer PIXI layer objects.
- [x] Run `bun test tests/engine/app/plugins/replacement-fields.test.ts`.

### Task 4: Implement Replacement Row Application

**Files:**
- Create: `apps/editor/src/app/plugins/replacement-fields/apply.ts`
- Modify: `apps/editor/src/app/plugins/plugin-runtime-api.ts`
- Test: `apps/editor/tests/engine/app/plugins/replacement-apply.test.ts`

- [x] Add tests for text writeback, QR writeback, and Logo writeback using a fake Logo library entry.
- [x] Implement `applyReplacementRow(store, values, logoLibrary)`:
  - For `text.characters`, update text content through graph update APIs used by existing text operations.
  - For `qrcode.value`, update `gaotuya/qrcode` metadata and preserve QR config.
  - For `logo.asset`, resolve the value against the Logo library, read asset bytes through host callback, create/update image fill, and update `gaotuya/logo` metadata.
- [x] Do not mutate graph nodes directly; use the editor/store command path that records undo.
- [x] Do not port old PIXI command or document mutation code; map every write to the current OpenPencil SceneGraph and undo model.
- [x] Return a fresh scan result after applying the row.
- [x] Run `bun test tests/engine/app/plugins/replacement-apply.test.ts`.

### Task 5: Expose Logo Library and Template APIs

**Files:**
- Modify: `apps/editor/src/app/plugins/plugin-runtime-api.ts`
- Modify: `apps/editor/src/app/gaotuya-tools/logo-library.ts`
- Modify: `apps/editor/src/app/desktop-host/bridge.ts`
- Test: `apps/editor/tests/engine/app/plugins/plugin-runtime-api.test.ts`

- [x] Add runtime context callbacks for `listLogoLibrary`, `readLogoAsset`, `listTemplates`, and `readTemplateDocument`.
- [x] Map `logoLibrary.list` to existing `listLocalLogoAssets()`.
- [x] Map `logoLibrary.read` to existing `readLocalLogoAsset(relativePath)`.
- [x] Map `templates.list` to Workbench design project listing if available; otherwise return an empty array with no error.
- [x] Leave `templates.readDocument` behind a clear host capability error until current document I/O has a stable safe reader.
- [x] Run plugin runtime API tests.

### Task 6: Package Smart Replacement Plugin Source

**Files:**
- Create: `apps/editor/plugins/smart-replacement/src/index.html`
- Create: `apps/editor/plugins/smart-replacement/src/main.ts`
- Create: `apps/editor/plugins/smart-replacement/src/styles.css`
- Create: `apps/editor/plugins/smart-replacement/src/workbook.ts`
- Create: `apps/editor/plugins/smart-replacement/plugin.json`
- Create: `apps/editor/tools/build-smart-replacement-plugin.ts`
- Modify: `apps/editor/package.json`
- Test: `apps/editor/tests/engine/app/plugins/smart-replacement-workbook.test.ts`
- Test: `apps/editor/tests/engine/app/plugins/smart-replacement-package.test.ts`

- [x] Use the new template designer Smart Replacement plugin only as workflow reference; do not copy PIXI preview, old `DesignerDocument`, old export job, or old command assumptions.
- [x] Keep plugin UI framework-free in first pass: HTML/CSS/TypeScript bundled with esbuild or existing editor build tooling.
- [x] Implement field preview as DOM-only board boxes and highlight rectangles from the host preview DTO.
- [x] Keep workbook parsing in the plugin package using `fflate`.
- [x] Add script `build:plugin:smart-replacement` in `apps/editor/package.json`.
- [x] Build output into the local seed package folder expected by the Workbench plugin scanner.
- [x] Add package tests checking `plugin.json`, `dist/index.html`, and `dist/assets/index.js`.
- [x] Run `bun run build:plugin:smart-replacement`.

### Task 7: Seed Bundled Local Plugin Without Overwriting User Plugins

**Files:**
- Create: `apps/desktop/src/plugin_seed.rs`
- Modify: `apps/desktop/src/lib.rs`
- Test: `apps/desktop/src/plugin_seed.rs`

- [ ] Add Rust tests for copying a bundled `smart-replacement` plugin into the configured plugins directory when missing.
- [ ] Add Rust tests proving existing user plugin folders are not overwritten.
- [ ] Implement seed copy during Tauri setup after directories are resolved.
- [ ] Keep seed source read-only and inside app resources or dev workspace.
- [ ] Run the desktop Rust tests for plugin scanner, manifest, and seed modules.

### Task 8: Replace Workbench Popup Bridge With Generic Plugin Window Relay

**Files:**
- Modify: `apps/workbench/src/Workbench.tsx`
- Modify: `apps/editor/src/app/plugins/plugin-window.ts`
- Test: `apps/editor/tests/engine/app/plugins/plugin-window.test.ts`

- [ ] Rename message types away from old compatibility wording and keep them generic:
  - `gtw-plugin-window-open-request`
  - `gtw-plugin-window-open-response`
  - `gtw-plugin-window-relay`
  - `gtw-plugin-window-closed`
- [ ] Ensure the editor calls the relay only from the user click flow in `openLocalPlugin()`.
- [ ] Ensure Workbench only opens the child window and relays messages; it must not inspect plugin methods.
- [ ] Remove Smart Replacement or old Electron-specific assumptions from the relay.
- [ ] Verify the error shown to the user is actionable if the browser still blocks the popup.

### Task 9: Wire Tool Market to Real Plugin Open Flow

**Files:**
- Modify: `apps/editor/src/components/Toolbar/ToolPluginPopover.vue`
- Modify: `apps/editor/src/app/plugins/local-plugin-runtime.ts`
- Modify: `apps/editor/src/app/plugins/plugin-host.ts`

- [ ] Keep Logo and QR code as built-in tools in the same popover.
- [ ] For plugins, use scanner results only; no hard-coded Smart Replacement entry.
- [ ] Open the selected plugin through the new `openLocalPlugin(plugin, store)` flow.
- [ ] Show manifest scan errors and runtime open errors in the popover.
- [ ] After successful open, close the popover.

### Task 10: Verification

**Files:**
- No new files unless tests expose a focused gap.

- [ ] Run editor plugin tests:

```sh
cd apps/editor
bun test tests/engine/app/plugins
```

- [ ] Run existing Logo/QR tests:

```sh
cd apps/editor
bun test tests/engine/gaotuya
```

- [ ] Run Vue typecheck:

```sh
cd apps/editor
bun run check:vue
```

- [ ] Run Workbench build:

```sh
cd apps/workbench
npm run build
```

- [ ] Run desktop Rust checks for plugin modules:

```sh
cd apps/desktop
cargo test plugin
```

- [ ] Manual desktop smoke:
  - Start the Workbench/editor dev app.
  - Open the tool/plugin popover.
  - Confirm Smart Replacement appears from local plugin scan.
  - Click it and confirm an independent window opens.
  - Confirm plugin `ping` and field scan succeed.
  - Draw a Logo and QR code, then rescan fields.
  - Apply one replacement row and confirm the canvas updates.
  - Confirm the plugin preview is a DOM snapshot overlay, while the actual canvas remains the OpenPencil CanvasKit renderer.

## Self-Review

- Spec coverage: The plan covers plugin protocol, window relay, runtime API, field metadata, Smart Replacement plugin packaging, plugin seeding, Workbench relay, UI wiring, and verification.
- Placeholder scan: No task uses an open-ended placeholder as the only instruction; each has concrete files, behavior, and commands.
- Type consistency: RPC message names, capability names, and method names match the spec.
