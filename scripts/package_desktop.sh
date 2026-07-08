#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DESKTOP_DIR="$ROOT_DIR/apps/desktop"
WORKBENCH_DIR="$ROOT_DIR/apps/workbench"
ARTIFACT_DIR="$ROOT_DIR/build/releases"
LOG_DIR="$ROOT_DIR/build/logs"
LOG_FILE="$LOG_DIR/package-desktop-$(date +%Y%m%d-%H%M%S).log"

mkdir -p "$ARTIFACT_DIR" "$LOG_DIR"

exec > >(tee "$LOG_FILE") 2>&1

print_step() {
  printf '\n==== %s ====\n' "$1"
}

fail() {
  printf '\n打包失败：%s\n' "$1" >&2
  printf '日志：%s\n' "$LOG_FILE" >&2
  exit 1
}

require_command() {
  local name="$1"
  local install_hint="$2"
  if ! command -v "$name" >/dev/null 2>&1; then
    fail "未找到 $name。$install_hint"
  fi
}

copy_if_exists() {
  local source_glob="$1"
  local target_dir="$2"
  mkdir -p "$target_dir"
  shopt -s nullglob
  local files=( $source_glob )
  shopt -u nullglob
  if (( ${#files[@]} == 0 )); then
    return 0
  fi
  cp -R "${files[@]}" "$target_dir/"
}

build_macos() {
  print_step "打包 macOS 版本"
  (
    cd "$DESKTOP_DIR"
    cargo tauri build --ci
  )

  local bundle_dir="$DESKTOP_DIR/target/release/bundle"
  local out_dir="$ARTIFACT_DIR/mac"
  rm -rf "$out_dir"
  mkdir -p "$out_dir"
  copy_if_exists "$bundle_dir/macos/*.app" "$out_dir"
  copy_if_exists "$bundle_dir/dmg/*.dmg" "$out_dir"
  printf 'macOS 产物目录：%s\n' "$out_dir"
}

build_windows_on_windows() {
  print_step "打包 Windows 版本"
  (
    cd "$DESKTOP_DIR"
    cargo tauri build --ci
  )

  local bundle_dir="$DESKTOP_DIR/target/release/bundle"
  local out_dir="$ARTIFACT_DIR/windows"
  rm -rf "$out_dir"
  mkdir -p "$out_dir"
  copy_if_exists "$bundle_dir/nsis/*.exe" "$out_dir"
  copy_if_exists "$bundle_dir/msi/*.msi" "$out_dir"
  copy_if_exists "$bundle_dir/app/*.exe" "$out_dir"
  printf 'Windows 产物目录：%s\n' "$out_dir"
}

build_windows_from_macos_experimental() {
  print_step "尝试在 macOS 上交叉打包 Windows 版本"
  cat <<'EOF'
说明：Tauri 官方推荐在 Windows 上生成 Windows 安装包。
这里会走 macOS -> Windows GNU 的实验性交叉编译链路：
  - rust target: x86_64-pc-windows-gnu
  - linker: mingw-w64
  - installer: NSIS
如果某个 Rust/Tauri 依赖不支持交叉编译，本步骤会失败，请看日志定位。
EOF

  require_command rustup "请先安装 Rust 工具链：https://rustup.rs"
  require_command brew "请先安装 Homebrew，或手动安装 mingw-w64 和 makensis。"

  if ! rustup target list --installed | grep -qx 'x86_64-pc-windows-gnu'; then
    print_step "安装 Rust Windows GNU target"
    rustup target add x86_64-pc-windows-gnu
  fi

  if ! command -v x86_64-w64-mingw32-gcc >/dev/null 2>&1; then
    print_step "安装 mingw-w64"
    brew install mingw-w64
  fi

  if ! command -v makensis >/dev/null 2>&1; then
    print_step "安装 NSIS"
    brew install nsis
  fi

  print_step "执行 Windows 交叉打包"
  (
    cd "$DESKTOP_DIR"
    CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER="${CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER:-x86_64-w64-mingw32-gcc}" \
      CARGO_TARGET_X86_64_PC_WINDOWS_GNU_AR="${CARGO_TARGET_X86_64_PC_WINDOWS_GNU_AR:-x86_64-w64-mingw32-ar}" \
      cargo tauri build --ci --target x86_64-pc-windows-gnu --bundles nsis
  )

  local bundle_dir="$DESKTOP_DIR/target/x86_64-pc-windows-gnu/release/bundle"
  local out_dir="$ARTIFACT_DIR/windows"
  rm -rf "$out_dir"
  mkdir -p "$out_dir"
  copy_if_exists "$bundle_dir/nsis/*.exe" "$out_dir"
  copy_if_exists "$bundle_dir/msi/*.msi" "$out_dir"
  copy_if_exists "$bundle_dir/app/*.exe" "$out_dir"

  if ! find "$out_dir" -type f \( -name '*.exe' -o -name '*.msi' \) | grep -q .; then
    fail "Windows 交叉编译看似结束，但没有找到 .exe/.msi 产物。请查看 $bundle_dir"
  fi

  printf 'Windows 产物目录：%s\n' "$out_dir"
}

print_step "检查打包环境"
printf '项目目录：%s\n' "$ROOT_DIR"
printf '日志文件：%s\n' "$LOG_FILE"

require_command npm "请先安装 Node.js / npm。"
require_command cargo "请先安装 Rust 工具链：https://rustup.rs"

if ! cargo tauri --version >/dev/null 2>&1; then
  fail "未找到 Tauri CLI。请先执行：cargo install tauri-cli --version '^2'"
fi

print_step "安装/校验工作台依赖"
(
  cd "$WORKBENCH_DIR"
  if [[ -f package-lock.json ]]; then
    npm ci
  else
    npm install
  fi
)

case "$(uname -s)" in
  Darwin)
    build_macos
    build_windows_from_macos_experimental
    ;;
  MINGW*|MSYS*|CYGWIN*|Windows_NT)
    build_windows_on_windows
    ;;
  *)
    fail "当前系统暂不支持这个双击脚本打包：$(uname -s)"
    ;;
esac

print_step "完成"
printf '汇总产物目录：%s\n' "$ARTIFACT_DIR"
printf '日志：%s\n' "$LOG_FILE"

if command -v open >/dev/null 2>&1; then
  open "$ARTIFACT_DIR" || true
fi
