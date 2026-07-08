import assert from "node:assert/strict";
import test from "node:test";

import { embeddedAppUrls } from "./embedded-app-urls.mjs";

test("embedded app urls keep development ports in browser development", () => {
  const urls = embeddedAppUrls({}, { DEV: true });

  assert.equal(urls.editorUrl, "http://127.0.0.1:1420/");
  assert.equal(urls.aiStudioUrl, "/ai-studio/canvas");
  assert.equal(urls.trustedAiStudioOrigin, "http://127.0.0.1:3000");
  assert.equal(urls.trustedEditorOrigin, "http://127.0.0.1:1420");
});

test("embedded app urls keep development ports inside Tauri development", () => {
  const urls = embeddedAppUrls({ __TAURI_INTERNALS__: {} }, { DEV: true });

  assert.equal(urls.editorUrl, "http://127.0.0.1:1420/");
  assert.equal(urls.aiStudioUrl, "/ai-studio/canvas");
  assert.equal(urls.trustedAiStudioOrigin, "http://127.0.0.1:3000");
  assert.equal(urls.trustedEditorOrigin, "http://127.0.0.1:1420");
  assert.equal(urls.editorMenuTargetOrigin, "http://127.0.0.1:1420");
});

test("embedded app urls use bundled desktop resources inside packaged Tauri", () => {
  const urls = embeddedAppUrls({ __TAURI_INTERNALS__: {} }, { DEV: false });

  assert.equal(urls.editorUrl, "gaotuya-editor://editor/");
  assert.equal(urls.aiStudioUrl, "http://127.0.0.1:17372/canvas");
  assert.equal(urls.trustedAiStudioOrigin, "http://127.0.0.1:17372");
  assert.equal(urls.trustedEditorOrigin, "null");
  assert.equal(urls.editorMenuTargetOrigin, "*");
});
