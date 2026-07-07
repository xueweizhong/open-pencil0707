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
    let ai_studio_url = "http://127.0.0.1:1400/ai-studio/canvas";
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
    Command::new("node")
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
    let home = std::env::var_os("HOME")
        .map(PathBuf::from)
        .ok_or_else(|| "无法读取用户 HOME 目录。".to_string())?;
    Ok(home.join(".infinite-canvas").join("canvas-agent.json"))
}

fn find_canvas_agent_entry(app: &AppHandle) -> Result<PathBuf, String> {
    let current_dir = std::env::current_dir().map_err(|e| format!("读取当前目录失败：{e}"))?;
    let mut candidates = vec![
        current_dir.join("../../infinite-canvas/canvas-agent/dist/index.js"),
        current_dir.join("infinite-canvas/canvas-agent/dist/index.js"),
    ];
    if let Ok(resource_dir) = app.path().resource_dir() {
        candidates.push(resource_dir.join("infinite-canvas/canvas-agent/dist/index.js"));
        candidates.push(resource_dir.join("dist-ai-studio/canvas-agent/dist/index.js"));
    }
    candidates
        .into_iter()
        .map(normalize_path)
        .find(|path| path.exists())
        .ok_or_else(|| "未找到桌面版 Canvas Agent 运行文件。".to_string())
}

fn normalize_path(path: PathBuf) -> PathBuf {
    path.canonicalize().unwrap_or(path)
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
