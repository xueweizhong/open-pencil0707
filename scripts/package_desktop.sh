#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DESKTOP_DIR="$ROOT_DIR/apps/desktop"
WORKBENCH_DIR="$ROOT_DIR/apps/workbench"
EDITOR_DIR="$ROOT_DIR/apps/editor"
AI_STUDIO_DIR="$ROOT_DIR/apps/ai-studio"
RUNTIME_DIR="$ROOT_DIR/build/runtime"
BUNDLED_DIR="$ROOT_DIR/build/bundled"
ARTIFACT_DIR="$ROOT_DIR/build/releases"
LOG_DIR="$ROOT_DIR/build/logs"
LOG_FILE="$LOG_DIR/package-desktop-$(date +%Y%m%d-%H%M%S).log"

mkdir -p "$ARTIFACT_DIR" "$LOG_DIR"

exec > >(tee "$LOG_FILE") 2>&1

export PATH="$HOME/.cargo/bin:$HOME/.bun/bin:$HOME/.npm-global/bin:/opt/homebrew/opt/lld/bin:/opt/homebrew/opt/llvm/bin:/opt/homebrew/bin:/opt/homebrew/sbin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"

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

setup_package_proxy() {
  if [[ -n "${GAOTUYA_PACKAGE_PROXY:-}" ]]; then
    export HTTP_PROXY="$GAOTUYA_PACKAGE_PROXY"
    export HTTPS_PROXY="$GAOTUYA_PACKAGE_PROXY"
    export ALL_PROXY="$GAOTUYA_PACKAGE_PROXY"
    printf '使用打包代理：%s\n' "$GAOTUYA_PACKAGE_PROXY"
    return 0
  fi

  if [[ -n "${HTTPS_PROXY:-}" || -n "${HTTP_PROXY:-}" || -n "${ALL_PROXY:-}" ]]; then
    printf '检测到已有代理环境变量，沿用当前代理配置。\n'
    return 0
  fi

  if ! command -v curl >/dev/null 2>&1; then
    return 0
  fi

  local proxy_port
  for proxy_port in 7897 7890 1087 1080 6152 8080; do
    if curl -fsSI --connect-timeout 2 --max-time 6 \
      --proxy "http://127.0.0.1:${proxy_port}" \
      https://static.rust-lang.org/dist/channel-rust-stable.toml >/dev/null 2>&1; then
      export HTTP_PROXY="http://127.0.0.1:${proxy_port}"
      export HTTPS_PROXY="http://127.0.0.1:${proxy_port}"
      export ALL_PROXY="http://127.0.0.1:${proxy_port}"
      printf '自动启用本机代理：%s\n' "$HTTPS_PROXY"
      return 0
    fi
  done
}

rustup_cargo() {
  if [[ -x "$HOME/.cargo/bin/cargo" ]]; then
    "$HOME/.cargo/bin/cargo" "$@"
    return $?
  fi
  cargo "$@"
}

rustup_rustc_path() {
  if [[ -x "$HOME/.cargo/bin/rustup" ]]; then
    "$HOME/.cargo/bin/rustup" which rustc
    return $?
  fi
  command -v rustc
}

ensure_cargo_xwin() {
  local expected_version="cargo-xwin 0.19.2"
  local current_version=""
  if command -v cargo-xwin >/dev/null 2>&1; then
    current_version="$(cargo-xwin --version || true)"
  fi
  if [[ "$current_version" == "$expected_version" ]]; then
    printf 'cargo-xwin：%s\n' "$current_version"
    return 0
  fi

  print_step "安装 cargo-xwin"
  rustup_cargo install --locked cargo-xwin --version 0.19.2 --force
  command -v cargo-xwin >/dev/null 2>&1 || fail "cargo-xwin 安装后仍不可用。"
  printf 'cargo-xwin：%s\n' "$(cargo-xwin --version)"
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

prepare_runtime_resources() {
  print_step "准备桌面运行时资源"
  require_command node "请先安装 Node.js，用于构建并提供 macOS 桌面包内运行时。"
  require_command curl "请先安装 curl，用于下载 Windows 桌面包内 Node.js 运行时。"
  require_command unzip "请先安装 unzip，用于解压 Windows Node.js 运行时。"

  local mac_runtime_dir="$RUNTIME_DIR/macos"
  local windows_runtime_dir="$RUNTIME_DIR/windows"
  mkdir -p "$mac_runtime_dir" "$windows_runtime_dir"

  local host_node
  host_node="$(command -v node)"
  cp "$host_node" "$mac_runtime_dir/node"
  chmod +x "$mac_runtime_dir/node"

  local node_version
  node_version="$(node -p 'process.version')"
  local node_zip="node-${node_version}-win-x64.zip"
  local node_url="https://nodejs.org/dist/${node_version}/${node_zip}"
  local node_cache="$RUNTIME_DIR/${node_zip}"
  local node_extract_dir="$RUNTIME_DIR/node-${node_version}-win-x64"

  if [[ ! -f "$windows_runtime_dir/node.exe" ]]; then
    if [[ ! -f "$node_cache" ]]; then
      printf '下载 Windows Node.js 运行时：%s\n' "$node_url"
      curl -fL "$node_url" -o "$node_cache"
    fi
    rm -rf "$node_extract_dir"
    unzip -q "$node_cache" -d "$RUNTIME_DIR"
    cp "$node_extract_dir/node.exe" "$windows_runtime_dir/node.exe"
  fi

  test -x "$mac_runtime_dir/node" || fail "macOS Node 运行时不可执行：$mac_runtime_dir/node"
  test -f "$windows_runtime_dir/node.exe" || fail "Windows Node 运行时不存在：$windows_runtime_dir/node.exe"
  printf 'macOS Node：%s\n' "$mac_runtime_dir/node"
  printf 'Windows Node：%s\n' "$windows_runtime_dir/node.exe"
}

build_bundled_desktop_apps() {
  print_step "构建并整理桌面内置应用资源"
  require_command bun "请先安装 Bun，用于构建编辑器。"

  (
    cd "$EDITOR_DIR"
    bun run build:packages
    bunx vite build
  )

  (
    cd "$AI_STUDIO_DIR"
    if [[ -f package-lock.json ]]; then
      npm ci
    else
      npm install
    fi
    npm run build
  )

  local editor_bundle="$BUNDLED_DIR/editor"
  local ai_studio_bundle="$BUNDLED_DIR/ai-studio"
  local webdav_bundle="$BUNDLED_DIR/webdav-config.json"
  rm -rf "$editor_bundle" "$ai_studio_bundle"
  mkdir -p "$BUNDLED_DIR"

  if [[ ! -f "$EDITOR_DIR/dist/index.html" ]]; then
    fail "编辑器构建产物不存在：$EDITOR_DIR/dist/index.html"
  fi
  cp -R "$EDITOR_DIR/dist" "$editor_bundle"

  if [[ ! -f "$AI_STUDIO_DIR/.next/standalone/server.js" ]]; then
    fail "AI Studio standalone 入口不存在：$AI_STUDIO_DIR/.next/standalone/server.js"
  fi
  cp -R "$AI_STUDIO_DIR/.next/standalone" "$ai_studio_bundle"
  mkdir -p "$ai_studio_bundle/.next"
  rm -rf "$ai_studio_bundle/.next/static"
  cp -R "$AI_STUDIO_DIR/.next/static" "$ai_studio_bundle/.next/static"
  if [[ -d "$AI_STUDIO_DIR/public" ]]; then
    cp -R "$AI_STUDIO_DIR/public" "$ai_studio_bundle/public"
  fi

  test -f "$editor_bundle/index.html" || fail "内置编辑器资源整理失败：$editor_bundle/index.html"
  test -f "$ai_studio_bundle/server.js" || fail "内置 AI Studio 资源整理失败：$ai_studio_bundle/server.js"
  copy_webdav_config "$webdav_bundle"
  printf '内置编辑器资源：%s\n' "$editor_bundle"
  printf '内置 AI Studio 资源：%s\n' "$ai_studio_bundle"
  printf '内置 WebDAV 配置：%s\n' "$webdav_bundle"
}

copy_webdav_config() {
  local target="$1"
  local candidates=()
  if [[ -n "${GAOTUYA_RESOURCE_ADMIN_CONFIG_PATH:-}" ]]; then
    candidates+=("$GAOTUYA_RESOURCE_ADMIN_CONFIG_PATH")
  fi
  if [[ -n "${GAOTUYA_WEBDAV_CONFIG_PATH:-}" ]]; then
    candidates+=("$GAOTUYA_WEBDAV_CONFIG_PATH")
  fi
  candidates+=(
    "$ROOT_DIR/apps/desktop/resources/webdav-config.json"
    "$ROOT_DIR/data/webdav-config.json"
    "$ROOT_DIR/../搞图鸭-资源管理后台/data/webdav-config.json"
    "$ROOT_DIR/../搞图鸭开发/搞图鸭-资源管理后台/data/webdav-config.json"
    "$HOME/Desktop/搞图鸭开发/搞图鸭-资源管理后台/data/webdav-config.json"
    "$HOME/Desktop/搞图鸭开发/搞图鸭-新模板设计器/data/webdav-config.json"
  )

  local source=""
  for candidate in "${candidates[@]}"; do
    if [[ -f "$candidate" ]]; then
      source="$candidate"
      break
    fi
  done
  if [[ -n "$source" ]]; then
    node -e '
    const fs = require("fs");
    const [source, target] = process.argv.slice(1);
    const parsed = JSON.parse(fs.readFileSync(source, "utf8"));
    const readerUsername = parsed.readerUsername || parsed.adminUsername;
    const readerPassword = parsed.readerPassword || parsed.adminPassword;
    if (!parsed.baseUrl || !readerUsername || !readerPassword) {
      throw new Error("WebDAV 配置必须包含 baseUrl，并包含 readerUsername/readerPassword 或 adminUsername/adminPassword。");
    }
    fs.mkdirSync(require("path").dirname(target), { recursive: true });
    fs.copyFileSync(source, target);
    ' "$source" "$target" || fail "WebDAV 配置校验失败：$source"
    validate_webdav_config "$target"
    return 0
  fi

  node -e '
    const fs = require("fs");
    const path = require("path");
    const os = require("os");
    const crypto = require("crypto");
    const { execFileSync } = require("child_process");
    const target = process.argv[1];

    function decryptMacSafeStorage(appName, encryptedBase64) {
      if (process.platform !== "darwin") {
        throw new Error("safeStorage WebDAV 密码只能在原 macOS 开发机上解密；请设置 GAOTUYA_WEBDAV_CONFIG_PATH 指向明文打包配置。");
      }
      const service = `${appName} Safe Storage`;
      let keychainPassword = "";
      try {
        keychainPassword = execFileSync("/usr/bin/security", ["find-generic-password", "-w", "-s", service], {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
        }).trimEnd();
      } catch (error) {
        throw new Error(`读取钥匙串 ${service} 失败，请允许 security 访问该钥匙串条目，或提供 GAOTUYA_WEBDAV_CONFIG_PATH。`);
      }
      const encrypted = Buffer.from(encryptedBase64, "base64");
      if (encrypted.subarray(0, 3).toString("utf8") !== "v10") {
        throw new Error(`${service} 的 WebDAV 密码不是 Chromium safeStorage v10 格式。`);
      }
      const key = crypto.pbkdf2Sync(keychainPassword, "saltysalt", 1003, 16, "sha1");
      const iv = Buffer.alloc(16, 0x20);
      try {
        const decipher = crypto.createDecipheriv("aes-128-cbc", key, iv);
        return Buffer.concat([decipher.update(encrypted.subarray(3)), decipher.final()]).toString("utf8");
      } catch (error) {
        throw new Error(`${service} 的 WebDAV 密码解密失败。`);
      }
    }

    function readPassword(appName, passwordValue) {
      if (typeof passwordValue === "string") {
        return passwordValue;
      }
      if (!passwordValue || typeof passwordValue !== "object") {
        return "";
      }
      if (passwordValue.scheme === "safeStorage" && typeof passwordValue.value === "string") {
        return decryptMacSafeStorage(appName, passwordValue.value);
      }
      if (typeof passwordValue.value === "string" && !passwordValue.scheme) {
        return passwordValue.value;
      }
      throw new Error(`不支持的 WebDAV 密码保护方式：${passwordValue.scheme || "unknown"}`);
    }

    const appDataNames = ["搞图鸭", "poster-generator"];
    for (const appName of appDataNames) {
      const appDataDir = path.join(os.homedir(), "Library", "Application Support", appName);
      const settingsPath = path.join(appDataDir, "settings.json");
      const secretsPath = path.join(appDataDir, "template-sync-secrets.json");
      if (!fs.existsSync(settingsPath) || !fs.existsSync(secretsPath)) continue;
      const settings = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
      const secrets = JSON.parse(fs.readFileSync(secretsPath, "utf8"));
      const sync = settings.templateSync || {};
      const readerPassword = readPassword(appName, secrets.webdavPassword);
      if (sync.provider !== "webdav" || !sync.baseUrl || !sync.username || !readerPassword) continue;
      const bundledRootPath = process.env.GAOTUYA_WEBDAV_ROOT_PATH ?? "";
      const output = {
        baseUrl: sync.baseUrl,
        rootPath: bundledRootPath,
        readerUsername: sync.username,
        readerPassword,
        adminUsername: sync.username,
        adminPassword: readerPassword,
      };
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, JSON.stringify(output, null, 2));
      console.log(`已从 ${settingsPath} 派生内置 WebDAV 配置，授权目录：${bundledRootPath || "(WebDAV 根目录)"}`);
      process.exit(0);
    }
    throw new Error("未找到开发版 WebDAV 配置。请放到 apps/desktop/resources/webdav-config.json，或设置 GAOTUYA_WEBDAV_CONFIG_PATH。");
  ' "$target" || fail "WebDAV 配置派生失败"
  validate_webdav_config "$target"
}

validate_webdav_config() {
  local config_path="$1"
  node -e '
    const fs = require("fs");
    const path = require("path");
    const configPath = process.argv[1];
    const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
    const username = config.readerUsername || config.adminUsername;
    const password = config.readerPassword || config.adminPassword;
    if (!config.baseUrl || !username || !password) {
      throw new Error("WebDAV 配置必须包含 baseUrl，并包含 readerUsername/readerPassword 或 adminUsername/adminPassword。");
    }
    const baseUrl = String(config.baseUrl).replace(/\/+$/, "");
    const rootPath = String(config.rootPath || "").replace(/^\/+|\/+$/g, "");
    const auth = Buffer.from(`${username}:${password}`).toString("base64");
    const checks = ["manifest.json", "libraries/logo-manifest.json"];

    function joinUrl(relativePath) {
      const parts = [baseUrl];
      if (rootPath) parts.push(...rootPath.split("/").map(encodeURIComponent));
      parts.push(...relativePath.split("/").map(encodeURIComponent));
      return parts.join("/");
    }

    async function main() {
      for (const relativePath of checks) {
        const response = await fetch(joinUrl(relativePath), {
          headers: { Authorization: `Basic ${auth}` },
        });
        if (!response.ok) {
          throw new Error(`WebDAV 远端校验失败：${relativePath} HTTP ${response.status}`);
        }
      }
      console.log(`WebDAV 远端校验通过：${checks.join(", ")}`);
    }

    main().catch((error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exit(1);
    });
  ' "$config_path" || fail "WebDAV 远端资源校验失败：$config_path"
}

build_macos() {
  print_step "打包 macOS 版本"
  require_command hdiutil "hdiutil 是 macOS 系统自带工具，请确认当前在 macOS 环境。"
  require_command codesign "codesign 是 Xcode Command Line Tools 的一部分，请先安装：xcode-select --install"

  (
    cd "$DESKTOP_DIR"
    RUSTC="$(rustup_rustc_path)" rustup_cargo tauri build --ci --bundles app
  )

  local bundle_dir="$DESKTOP_DIR/target/release/bundle"
  local out_dir="$ARTIFACT_DIR/mac"
  local dmg_stage="$DESKTOP_DIR/target/release/dmg-stage"
  rm -rf "$out_dir"
  mkdir -p "$out_dir"

  local app_path="$bundle_dir/macos/搞图鸭.app"
  if [[ ! -d "$app_path" ]]; then
    fail "macOS .app 未生成：$app_path"
  fi

  codesign --force --deep --sign - "$app_path"
  codesign --verify --deep --strict --verbose=2 "$app_path"

  rm -rf "$dmg_stage"
  mkdir -p "$dmg_stage"
  cp -R "$app_path" "$dmg_stage/"
  ln -s /Applications "$dmg_stage/Applications"

  local app_version
  app_version="$(node -e 'console.log(require(process.argv[1]).version)' "$DESKTOP_DIR/tauri.conf.json")"
  local dmg_path="$out_dir/搞图鸭_${app_version}_aarch64.dmg"
  hdiutil create -volname "搞图鸭" -srcfolder "$dmg_stage" -ov -format UDZO "$dmg_path"

  cp -R "$app_path" "$out_dir/"
  hdiutil verify "$dmg_path"
  printf 'macOS 产物目录：%s\n' "$out_dir"
}

build_windows_on_windows() {
  print_step "打包 Windows 版本"
  (
    cd "$DESKTOP_DIR"
    RUSTC="$(rustup_rustc_path)" rustup_cargo tauri build --ci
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
  print_step "尝试在 macOS 上交叉打包 Windows NSIS 安装包"
  cat <<'EOF'
说明：Tauri 官方推荐在 Windows 上生成 Windows 安装包；macOS 上可交叉生成 NSIS 的 -setup.exe。
这里走官方 macOS -> Windows MSVC + cargo-xwin + NSIS 链路：
  - rust target: x86_64-pc-windows-msvc
  - runner: cargo-xwin
  - installer: NSIS -setup.exe
  - output: target/x86_64-pc-windows-msvc/release/bundle/nsis/
如果只生成裸 .exe 而没有 NSIS 安装器，本步骤会失败。
EOF

  require_command rustup "请先安装 Rust 工具链：https://rustup.rs"
  require_command brew "请先安装 Homebrew，或手动安装 nsis 和 llvm。"
  setup_package_proxy

  if ! rustup target list --installed | grep -qx 'x86_64-pc-windows-msvc'; then
    print_step "安装 Rust Windows MSVC target"
    rustup target add x86_64-pc-windows-msvc
  fi

  if ! command -v makensis >/dev/null 2>&1; then
    print_step "安装 NSIS"
    brew install nsis
  fi

  if [[ ! -x /opt/homebrew/opt/llvm/bin/llvm-rc ]] && ! command -v llvm-rc >/dev/null 2>&1; then
    print_step "安装 LLVM"
    brew install llvm
  fi

  if ! command -v lld-link >/dev/null 2>&1 && [[ ! -x /opt/homebrew/opt/lld/bin/lld-link ]]; then
    print_step "安装 LLD 链接器"
    brew install lld
  fi

  require_command makensis "请先安装 NSIS，或让脚本通过 Homebrew 自动安装。"
  require_command llvm-rc "请先安装 LLVM，或让脚本通过 Homebrew 自动安装。"
  require_command lld-link "请先安装 LLD，或让脚本通过 Homebrew 自动安装。"
  ensure_cargo_xwin

  print_step "执行 Windows NSIS 交叉打包"
  (
    cd "$DESKTOP_DIR"
    PATH="/opt/homebrew/opt/lld/bin:/opt/homebrew/opt/llvm/bin:$PATH" \
      RUSTC="$(rustup_rustc_path)" \
      rustup_cargo tauri build \
        --ci \
        --runner cargo-xwin \
        --target x86_64-pc-windows-msvc \
        --config '{"bundle":{"targets":["nsis"]}}'
  )

  local bundle_dir="$DESKTOP_DIR/target/x86_64-pc-windows-msvc/release/bundle/nsis"
  local out_dir="$ARTIFACT_DIR/windows"
  rm -rf "$out_dir"
  mkdir -p "$out_dir"
  copy_if_exists "$bundle_dir/*-setup.exe" "$out_dir"

  if ! find "$out_dir" -type f -name '*-setup.exe' | grep -q .; then
    fail "Windows 交叉打包结束，但没有找到 NSIS 安装器。请查看 $bundle_dir"
  fi

  printf 'Windows 产物目录：%s\n' "$out_dir"
}

print_step "检查打包环境"
printf '项目目录：%s\n' "$ROOT_DIR"
printf '日志文件：%s\n' "$LOG_FILE"

require_command npm "请先安装 Node.js / npm。"
require_command cargo "请先安装 Rust 工具链：https://rustup.rs"

if ! rustup_cargo tauri --version >/dev/null 2>&1; then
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

prepare_runtime_resources
build_bundled_desktop_apps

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
