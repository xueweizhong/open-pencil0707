@echo off
setlocal

cd /d "%~dp0"

echo ==== 检查打包环境 ====
where npm >nul 2>nul
if errorlevel 1 (
  echo 未找到 npm，请先安装 Node.js。
  pause
  exit /b 1
)

where cargo >nul 2>nul
if errorlevel 1 (
  echo 未找到 cargo，请先安装 Rust 工具链：https://rustup.rs
  pause
  exit /b 1
)

cargo tauri --version >nul 2>nul
if errorlevel 1 (
  echo 未找到 Tauri CLI，请先执行：
  echo cargo install tauri-cli --version "^2"
  pause
  exit /b 1
)

if not exist build\releases mkdir build\releases
if not exist build\logs mkdir build\logs

echo ==== 安装/校验工作台依赖 ====
pushd apps\workbench
if exist package-lock.json (
  call npm ci
) else (
  call npm install
)
if errorlevel 1 (
  popd
  echo 工作台依赖安装失败。
  pause
  exit /b 1
)
popd

echo ==== 打包 Windows 版本 ====
pushd apps\desktop
cargo tauri build --ci
if errorlevel 1 (
  popd
  echo Windows 打包失败。
  pause
  exit /b 1
)
popd

if exist build\releases\windows rmdir /s /q build\releases\windows
mkdir build\releases\windows

if exist apps\desktop\target\release\bundle\nsis copy apps\desktop\target\release\bundle\nsis\*.exe build\releases\windows\ >nul 2>nul
if exist apps\desktop\target\release\bundle\msi copy apps\desktop\target\release\bundle\msi\*.msi build\releases\windows\ >nul 2>nul
if exist apps\desktop\target\release\bundle\app copy apps\desktop\target\release\bundle\app\*.exe build\releases\windows\ >nul 2>nul

echo ==== 完成 ====
echo Windows 产物目录：%CD%\build\releases\windows
start "" "%CD%\build\releases\windows"
pause
