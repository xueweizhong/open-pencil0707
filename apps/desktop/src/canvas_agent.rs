use crate::child_process_paths::normalize_child_process_path;
use reqwest::blocking::Client;
use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::Mutex,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager};

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CanvasAgentConfig {
    url: String,
    token: String,
    pid: Option<u32>,
    version: Option<String>,
    managed_by: Option<String>,
    runtime_id: Option<String>,
    canvas_url: Option<String>,
    entry_path: Option<String>,
    started_at: Option<String>,
}

pub struct CanvasAgentProcess {
    child: Mutex<Option<Child>>,
}

impl CanvasAgentProcess {
    fn new(child: Option<Child>) -> Self {
        Self {
            child: Mutex::new(child),
        }
    }
}

#[tauri::command]
pub fn read_canvas_agent_config() -> Result<Option<CanvasAgentConfig>, String> {
    read_config()
}

pub fn start_canvas_agent(app: &AppHandle) -> Result<CanvasAgentProcess, String> {
    let ai_studio_url = "http://127.0.0.1:17372/canvas";
    let runtime_id = format!("{}-{}", app.package_info().version, std::process::id());
    let entry_path = find_canvas_agent_entry(app)?;

    if let Some(existing) = read_config()? {
        if is_reachable(&existing.url)
            && can_reuse(&existing, ai_studio_url, &runtime_id, &entry_path)
        {
            return Ok(CanvasAgentProcess::new(None));
        }
        if is_reachable(&existing.url) && existing.managed_by.as_deref() == Some("gaotuya-desktop")
        {
            stop_process(existing.pid);
        }
    }

    let child = spawn_canvas_agent(&entry_path, ai_studio_url, &runtime_id)?;
    let config = wait_for_canvas_agent(&child, Duration::from_secs(20))?;
    if !is_reachable(&config.url) {
        return Err(format!("Canvas Agent 启动后不可访问：{}", config.url));
    }
    Ok(CanvasAgentProcess::new(Some(child)))
}

pub fn stop_canvas_agent(process: &CanvasAgentProcess) {
    if let Ok(mut child) = process.child.lock() {
        if let Some(mut child) = child.take() {
            let _ = child.kill();
        }
    }
}

fn spawn_canvas_agent(
    entry_path: &Path,
    ai_studio_url: &str,
    runtime_id: &str,
) -> Result<Child, String> {
    let cwd = entry_path
        .parent()
        .ok_or_else(|| "Canvas Agent 入口路径无父目录。".to_string())?;
    let node_path = find_node_executable(entry_path)?;
    Command::new(node_path)
        .arg(entry_path)
        .current_dir(cwd)
        .env("CANVAS_URL", ai_studio_url)
        .env("CANVAS_AGENT_MANAGED_BY", "gaotuya-desktop")
        .env("CANVAS_AGENT_RUNTIME_ID", runtime_id)
        .env("NODE_ENV", "production")
        .stdin(Stdio::null())
        .stdout(Stdio::inherit())
        .stderr(Stdio::inherit())
        .spawn()
        .map_err(|e| format!("启动 Canvas Agent 失败：{e}"))
}

fn wait_for_canvas_agent(child: &Child, timeout: Duration) -> Result<CanvasAgentConfig, String> {
    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        if let Some(config) = read_config()? {
            if is_reachable(&config.url) {
                return Ok(config);
            }
        }
        if process_exited(child.id()) {
            return Err("Canvas Agent 启动后立即退出。".to_string());
        }
        std::thread::sleep(Duration::from_millis(300));
    }
    Err("Canvas Agent 启动超时。".to_string())
}

fn read_config() -> Result<Option<CanvasAgentConfig>, String> {
    let path = canvas_agent_config_path()?;
    match fs::read_to_string(&path) {
        Ok(raw) => {
            let config: CanvasAgentConfig = serde_json::from_str(&raw)
                .map_err(|e| format!("Canvas Agent 配置格式错误：{e}"))?;
            if config.url.trim().is_empty() || config.token.trim().is_empty() {
                Ok(None)
            } else {
                Ok(Some(config))
            }
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(format!("读取 Canvas Agent 配置失败：{error}")),
    }
}

fn canvas_agent_config_path() -> Result<PathBuf, String> {
    let home = dirs::home_dir().ok_or_else(|| "无法读取用户主目录。".to_string())?;
    Ok(canvas_agent_config_path_for_home(&home))
}

fn canvas_agent_config_path_for_home(home: &Path) -> PathBuf {
    home.join(".infinite-canvas").join("canvas-agent.json")
}

fn find_canvas_agent_entry(app: &AppHandle) -> Result<PathBuf, String> {
    let current_dir = std::env::current_dir().map_err(|e| format!("读取当前目录失败：{e}"))?;
    let resource_dir = app.path().resource_dir().ok();
    let candidates = canvas_agent_entry_candidates(&current_dir, resource_dir.as_deref());
    candidates
        .into_iter()
        .map(normalize_path)
        .find(|path| path.exists())
        .ok_or_else(|| "未找到桌面版 Canvas Agent 运行文件。".to_string())
}

fn canvas_agent_entry_candidates(current_dir: &Path, resource_dir: Option<&Path>) -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    if let Some(resource_dir) = resource_dir {
        candidates.push(resource_dir.join("canvas-agent/dist/index.js"));
        candidates.push(resource_dir.join("infinite-canvas/canvas-agent/dist/index.js"));
        candidates.push(resource_dir.join("dist-ai-studio/canvas-agent/dist/index.js"));
    }
    candidates.push(current_dir.join("../../infinite-canvas/canvas-agent/dist/index.js"));
    candidates.push(current_dir.join("infinite-canvas/canvas-agent/dist/index.js"));
    candidates
}

fn find_node_executable(entry_path: &Path) -> Result<PathBuf, String> {
    let mut candidates = node_executable_candidates(entry_path);
    if let Some(path) = std::env::var_os("PATH") {
        candidates.extend(std::env::split_paths(&path).map(|dir| dir.join("node")));
    }
    candidates.extend([
        PathBuf::from("/usr/local/bin/node"),
        PathBuf::from("/opt/homebrew/bin/node"),
        PathBuf::from("/usr/bin/node"),
    ]);
    #[cfg(target_os = "windows")]
    {
        candidates.extend([
            PathBuf::from(r"C:\Program Files\nodejs\node.exe"),
            PathBuf::from(r"C:\Program Files (x86)\nodejs\node.exe"),
        ]);
    }

    candidates
        .into_iter()
        .map(normalize_path)
        .find(|path| path.is_file())
        .ok_or_else(|| "未找到 Node.js 运行时，无法启动 Canvas Agent。".to_string())
}

fn node_executable_candidates(entry_path: &Path) -> Vec<PathBuf> {
    let resource_dir = entry_path
        .ancestors()
        .find(|path| path.join("bin").is_dir())
        .map(Path::to_path_buf)
        .or_else(|| {
            entry_path
                .ancestors()
                .find(|path| path.ends_with("Resources"))
                .map(Path::to_path_buf)
        });
    let mut candidates = Vec::new();
    if let Some(resource_dir) = resource_dir {
        candidates.push(resource_dir.join("bin/node"));
        candidates.push(resource_dir.join("bin/node.exe"));
    }
    candidates
}

fn normalize_path(path: PathBuf) -> PathBuf {
    normalize_child_process_path(path)
}

fn can_reuse(
    config: &CanvasAgentConfig,
    ai_studio_url: &str,
    runtime_id: &str,
    entry_path: &Path,
) -> bool {
    config.managed_by.as_deref() == Some("gaotuya-desktop")
        && config.runtime_id.as_deref() == Some(runtime_id)
        && normalize_url(config.canvas_url.as_deref().unwrap_or_default())
            == normalize_url(ai_studio_url)
        && config
            .entry_path
            .as_deref()
            .map(|path| {
                normalize_path(PathBuf::from(path)) == normalize_path(entry_path.to_path_buf())
            })
            .unwrap_or(false)
}

fn normalize_url(value: &str) -> String {
    value.trim_end_matches('/').to_string()
}

fn is_reachable(url: &str) -> bool {
    let health_url = format!("{}/health", normalize_url(url));
    Client::builder()
        .timeout(Duration::from_secs(2))
        .build()
        .and_then(|client| client.get(health_url).send())
        .map(|response| response.status().is_success())
        .unwrap_or(false)
}

fn stop_process(pid: Option<u32>) {
    let Some(pid) = pid else {
        return;
    };
    #[cfg(target_family = "unix")]
    {
        let _ = Command::new("kill")
            .arg("-TERM")
            .arg(pid.to_string())
            .status();
    }
    #[cfg(target_family = "windows")]
    {
        let _ = Command::new("taskkill")
            .args(["/PID", &pid.to_string(), "/T", "/F"])
            .status();
    }
}

fn process_exited(pid: u32) -> bool {
    #[cfg(target_family = "unix")]
    {
        Command::new("kill")
            .arg("-0")
            .arg(pid.to_string())
            .status()
            .map(|status| !status.success())
            .unwrap_or(true)
    }
    #[cfg(target_family = "windows")]
    {
        let output = Command::new("tasklist")
            .args(["/FI", &format!("PID eq {pid}")])
            .output();
        output
            .map(|output| !String::from_utf8_lossy(&output.stdout).contains(&pid.to_string()))
            .unwrap_or(true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn packaged_canvas_agent_entry_is_preferred_over_development_paths() {
        let current_dir = PathBuf::from("/repo/apps/desktop");
        let resource_dir = PathBuf::from("/Applications/搞图鸭.app/Contents/Resources");

        let candidates = canvas_agent_entry_candidates(&current_dir, Some(&resource_dir));

        assert_eq!(
            candidates.first(),
            Some(&resource_dir.join("canvas-agent/dist/index.js"))
        );
    }

    #[test]
    fn bundled_node_next_to_resources_is_preferred_for_canvas_agent() {
        let entry_path =
            PathBuf::from("/Applications/搞图鸭.app/Contents/Resources/canvas-agent/dist/index.js");

        let candidates = node_executable_candidates(&entry_path);

        assert_eq!(
            candidates.first(),
            Some(&PathBuf::from(
                "/Applications/搞图鸭.app/Contents/Resources/bin/node"
            ))
        );
    }

    #[test]
    fn canvas_agent_config_is_stored_under_user_home() {
        let path = canvas_agent_config_path_for_home(Path::new(r"C:\Users\designer"));

        assert_eq!(
            path,
            PathBuf::from(r"C:\Users\designer")
                .join(".infinite-canvas")
                .join("canvas-agent.json")
        );
    }
}
