use crate::child_process_paths::normalize_child_process_path;
use reqwest::blocking::Client;
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::Mutex,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager};

const AI_STUDIO_PORT: u16 = 17372;

pub struct AiStudioServerProcess {
    child: Mutex<Option<Child>>,
}

impl AiStudioServerProcess {
    fn new(child: Option<Child>) -> Self {
        Self {
            child: Mutex::new(child),
        }
    }
}

pub fn start_ai_studio_server(app: &AppHandle) -> Result<AiStudioServerProcess, String> {
    let entry_path = find_ai_studio_server_entry(app)?;
    if is_reachable() {
        log_ai_studio_event(
            app,
            &format!(
                "17372 端口已有服务响应，先停止残留服务再启动内置 AI Studio：{}",
                entry_path.display()
            ),
        );
        stop_process_on_port(AI_STUDIO_PORT);
        std::thread::sleep(Duration::from_millis(500));
    }
    let child = spawn_ai_studio_server(app, &entry_path)?;
    wait_for_ai_studio_server(&child, Duration::from_secs(30))?;
    Ok(AiStudioServerProcess::new(Some(child)))
}

pub fn stop_ai_studio_server(process: &AiStudioServerProcess) {
    if let Ok(mut child) = process.child.lock() {
        if let Some(mut child) = child.take() {
            let _ = child.kill();
        }
    }
}

fn spawn_ai_studio_server(app: &AppHandle, entry_path: &Path) -> Result<Child, String> {
    let cwd = entry_path
        .parent()
        .ok_or_else(|| "AI Studio 服务入口路径无父目录。".to_string())?;
    let node_path = find_node_executable(entry_path)?;
    log_ai_studio_event(
        app,
        &format!(
            "启动 AI Studio 服务：node={} entry={} cwd={} port={AI_STUDIO_PORT}",
            node_path.display(),
            entry_path.display(),
            cwd.display()
        ),
    );
    Command::new(node_path)
        .arg(entry_path)
        .current_dir(cwd)
        .env("PORT", AI_STUDIO_PORT.to_string())
        .env("HOSTNAME", "127.0.0.1")
        .env("NODE_ENV", "production")
        .stdin(Stdio::null())
        .stdout(Stdio::inherit())
        .stderr(Stdio::inherit())
        .spawn()
        .map_err(|e| format!("启动 AI Studio 服务失败：{e}"))
}

fn wait_for_ai_studio_server(child: &Child, timeout: Duration) -> Result<(), String> {
    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        if is_reachable() {
            return Ok(());
        }
        if process_exited(child.id()) {
            return Err("AI Studio 服务启动后立即退出。".to_string());
        }
        std::thread::sleep(Duration::from_millis(300));
    }
    Err(format!(
        "AI Studio 服务启动超时：http://127.0.0.1:{AI_STUDIO_PORT}/canvas"
    ))
}

fn find_ai_studio_server_entry(app: &AppHandle) -> Result<PathBuf, String> {
    let mut candidates = Vec::new();
    if let Ok(resource_dir) = app.path().resource_dir() {
        candidates.push(resource_dir.join("ai-studio/server.js"));
        candidates.push(resource_dir.join("ai-studio/standalone/server.js"));
    }
    if let Ok(current_dir) = std::env::current_dir() {
        candidates.push(current_dir.join("../ai-studio/.next/standalone/server.js"));
        candidates.push(current_dir.join("../../apps/ai-studio/.next/standalone/server.js"));
        candidates.push(current_dir.join("apps/ai-studio/.next/standalone/server.js"));
    }
    candidates
        .into_iter()
        .map(normalize_path)
        .find(|path| path.is_file())
        .ok_or_else(|| "未找到内置 AI Studio 服务入口 server.js。".to_string())
}

fn find_node_executable(entry_path: &Path) -> Result<PathBuf, String> {
    let candidates = node_executable_candidates(entry_path);

    candidates
        .into_iter()
        .map(normalize_path)
        .find(|path| path.is_file() && node_executable_is_usable(path))
        .ok_or_else(|| "未找到可运行的 Node.js 运行时，无法启动 AI Studio 服务。".to_string())
}

fn node_executable_candidates(entry_path: &Path) -> Vec<PathBuf> {
    let resource_dir = entry_path
        .ancestors()
        .find(|path| path.join("bin").is_dir());
    let mut candidates = Vec::new();
    if let Some(resource_dir) = resource_dir {
        candidates.push(resource_dir.join("bin/node"));
        candidates.push(resource_dir.join("bin/node.exe"));
    }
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
}

fn node_executable_is_usable(path: &Path) -> bool {
    Command::new(path)
        .arg("--version")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|status| status.success())
        .unwrap_or(false)
}

fn normalize_path(path: PathBuf) -> PathBuf {
    normalize_child_process_path(path)
}

fn is_reachable() -> bool {
    let url = format!("http://127.0.0.1:{AI_STUDIO_PORT}/canvas");
    Client::builder()
        .timeout(Duration::from_secs(2))
        .build()
        .and_then(|client| client.get(url).send())
        .map(|response| response.status().is_success())
        .unwrap_or(false)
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
        match output {
            Ok(output) => !String::from_utf8_lossy(&output.stdout).contains(&pid.to_string()),
            Err(_) => true,
        }
    }
}

fn stop_process_on_port(port: u16) {
    #[cfg(target_family = "unix")]
    {
        if let Ok(output) = Command::new("lsof")
            .args(["-ti", &format!("tcp:{port}")])
            .output()
        {
            for pid in String::from_utf8_lossy(&output.stdout)
                .lines()
                .map(str::trim)
                .filter(|pid| !pid.is_empty())
            {
                let _ = Command::new("kill").arg("-TERM").arg(pid).status();
            }
        }
    }
    #[cfg(target_family = "windows")]
    {
        let _ = port;
    }
}

fn log_ai_studio_event(app: &AppHandle, message: &str) {
    let Ok(app_data_dir) = app.path().app_data_dir() else {
        eprintln!("[ai-studio] {message}");
        return;
    };
    let log_dir = app_data_dir.join("logs");
    let _ = fs::create_dir_all(&log_dir);
    let log_path = log_dir.join("ai-studio-server.log");
    if let Ok(mut file) = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(log_path)
    {
        let _ = writeln!(file, "{message}");
    }
    eprintln!("[ai-studio] {message}");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bundled_node_next_to_ai_studio_is_first_candidate() {
        let entry_path =
            PathBuf::from("/Applications/搞图鸭.app/Contents/Resources/ai-studio/server.js");

        let candidates = node_executable_candidates(&entry_path);

        assert_eq!(
            candidates.first(),
            Some(&PathBuf::from(
                "/Applications/搞图鸭.app/Contents/Resources/bin/node"
            ))
        );
    }
}
