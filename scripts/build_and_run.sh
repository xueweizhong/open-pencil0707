#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

export CARGO_REGISTRIES_CRATES_IO_PROTOCOL="${CARGO_REGISTRIES_CRATES_IO_PROTOCOL:-sparse}"

if ! command -v cargo >/dev/null 2>&1; then
  echo "未找到 cargo，请先安装 Rust 工具链。"
  exit 1
fi

if ! cargo tauri --version >/dev/null 2>&1; then
  echo "未找到 Tauri CLI，请先安装：cargo install tauri-cli --version '^2'"
  exit 1
fi

echo "启动搞图鸭桌面开发版..."
echo "项目目录：$ROOT_DIR"
echo "工作台端口：http://127.0.0.1:1400"
if [[ -n "${HTTP_PROXY:-}${HTTPS_PROXY:-}${ALL_PROXY:-}" ]]; then
  echo "代理：使用当前环境变量中的代理配置。"
else
  echo "代理：未在脚本中设置，交给系统、Cargo 或当前 shell 配置决定。"
fi

echo "清理本项目残留开发进程..."
pkill -f "$ROOT_DIR/apps/workbench/node_modules/.bin/vite" 2>/dev/null || true
pkill -f "$ROOT_DIR/apps/editor/node_modules/.bin/vite" 2>/dev/null || true
pkill -f "$ROOT_DIR/apps/ai-studio/node_modules/.bin/next dev" 2>/dev/null || true
pkill -f "$ROOT_DIR/apps/desktop/target/debug/gaotuya-desktop" 2>/dev/null || true
sleep 1

npm run dev:desktop
