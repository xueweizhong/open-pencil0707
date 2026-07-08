#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

export CARGO_REGISTRIES_CRATES_IO_PROTOCOL="${CARGO_REGISTRIES_CRATES_IO_PROTOCOL:-sparse}"

node_is_usable() {
  local node_path="$1"
  [[ -x "$node_path" ]] && "$node_path" --version >/dev/null 2>&1
}

prepare_desktop_node_runtime() {
  local runtime_node="$ROOT_DIR/build/runtime/macos/node"
  local debug_node="$ROOT_DIR/apps/desktop/target/debug/bin/node"
  local host_node

  if ! command -v node >/dev/null 2>&1; then
    echo "未找到 node，请先安装 Node.js。"
    exit 1
  fi

  host_node="$(command -v node)"
  if ! node_is_usable "$runtime_node"; then
    echo "刷新 macOS 桌面内置 Node 运行时：$runtime_node"
    mkdir -p "$(dirname "$runtime_node")"
    cp "$host_node" "$runtime_node"
    chmod +x "$runtime_node"
  fi

  if [[ -f "$debug_node" ]] && ! node_is_usable "$debug_node"; then
    echo "清理不可运行的 Tauri 开发资源 Node：$debug_node"
    rm -f "$debug_node"
  fi
}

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
pkill -f "$ROOT_DIR/apps/desktop/target/debug/ai-studio/server.js" 2>/dev/null || true
pkill -f "$ROOT_DIR/apps/desktop/target/debug/gaotuya-desktop" 2>/dev/null || true
sleep 1

prepare_desktop_node_runtime

npm run dev:desktop
