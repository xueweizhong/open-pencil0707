use serde::{Deserialize, Serialize};
use std::{
    env, fs,
    path::{Path, PathBuf},
    process::Command,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoveBackgroundRequest {
    file_name: Option<String>,
    mime_type: Option<String>,
    bytes: Vec<u8>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoveBackgroundResult {
    bytes: Vec<u8>,
    width: u32,
    height: u32,
    mime_type: String,
    backend_id: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BackendJsonResult {
    width: Option<u32>,
    height: Option<u32>,
    backend_id: Option<String>,
}

#[tauri::command]
pub fn remove_image_background(
    app: AppHandle,
    request: RemoveBackgroundRequest,
) -> Result<RemoveBackgroundResult, String> {
    if request.bytes.is_empty() {
        return Err("源图片为空。".to_string());
    }

    let temp_dir = create_temp_dir()?;
    let input_path = temp_dir.join(build_input_name(
        request.file_name.as_deref().unwrap_or_default(),
        request.mime_type.as_deref().unwrap_or_default(),
    ));
    let output_path = temp_dir.join("output.png");

    let result = (|| {
        fs::write(&input_path, &request.bytes).map_err(|e| format!("写入抠图源图片失败：{e}"))?;
        let backend = run_birefnet_backend(&app, &input_path, &output_path)?;
        let output_bytes = fs::read(&output_path).map_err(|e| format!("读取抠图结果失败：{e}"))?;
        if output_bytes.is_empty() {
            return Err("抠图结果为空。".to_string());
        }
        Ok(RemoveBackgroundResult {
            bytes: output_bytes,
            width: backend.width.unwrap_or(0),
            height: backend.height.unwrap_or(0),
            mime_type: "image/png".to_string(),
            backend_id: backend.backend_id.unwrap_or_else(|| "birefnet".to_string()),
        })
    })();

    let _ = fs::remove_dir_all(&temp_dir);
    result
}

fn run_birefnet_backend(
    app: &AppHandle,
    input_path: &Path,
    output_path: &Path,
) -> Result<BackendJsonResult, String> {
    let script_path = resolve_script_path(app)?;
    let python = resolve_python_runtime(app)?;
    let cache_dir = resolve_model_cache_dir(app)?;
    let model = resolve_model_reference(app);
    let device = env::var("GAOTUYA_BIREFNET_DEVICE")
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| "auto".to_string());

    let output = Command::new(&python)
        .arg(&script_path)
        .arg("--input")
        .arg(input_path)
        .arg("--output")
        .arg(output_path)
        .arg("--model")
        .arg(&model)
        .arg("--cache-dir")
        .arg(&cache_dir)
        .arg("--device")
        .arg(device)
        .current_dir(script_path.parent().unwrap_or_else(|| Path::new(".")))
        .env("GAOTUYA_BIREFNET_MODEL", &model)
        .env("GAOTUYA_REMOVE_BACKGROUND_MODEL_CACHE_DIR", &cache_dir)
        .env("HF_HOME", &cache_dir)
        .env("HF_MODULES_CACHE", cache_dir.join("modules"))
        .env("TRANSFORMERS_CACHE", &cache_dir)
        .env("HUGGINGFACE_HUB_CACHE", cache_dir.join("hub"))
        .output()
        .map_err(|e| format!("启动 BeRefNet 后端失败：{e}"))?;

    if !output.status.success() {
        return Err(truncate_output(
            &[
                String::from_utf8_lossy(&output.stderr).to_string(),
                String::from_utf8_lossy(&output.stdout).to_string(),
            ]
            .into_iter()
            .filter(|value| !value.trim().is_empty())
            .collect::<Vec<_>>()
            .join("\n"),
        )
        .unwrap_or_else(|| format!("BeRefNet 后端退出码：{}", output.status)));
    }
    if !output_path.exists() {
        return Err("BeRefNet 后端没有写出结果图片。".to_string());
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let json_line = stdout
        .lines()
        .rev()
        .find(|line| line.trim_start().starts_with('{'))
        .ok_or_else(|| "BeRefNet 后端没有返回结果 JSON。".to_string())?;
    serde_json::from_str(json_line).map_err(|e| format!("解析 BeRefNet 结果失败：{e}"))
}

fn resolve_script_path(app: &AppHandle) -> Result<PathBuf, String> {
    let mut candidates = Vec::new();
    if let Ok(resource_dir) = app.path().resource_dir() {
        candidates.push(resource_dir.join("electron/ai-background-remove-birefnet.py"));
    }
    if let Ok(cwd) = env::current_dir() {
        candidates.push(cwd.join("resources/electron/ai-background-remove-birefnet.py"));
        candidates
            .push(cwd.join("apps/desktop/resources/electron/ai-background-remove-birefnet.py"));
    }
    candidates.push(PathBuf::from(
        "/Users/xueweizhong/Desktop/搞图鸭开发/搞图鸭-新模板设计器/electron/ai-background-remove-birefnet.py",
    ));
    candidates.push(PathBuf::from(
        "/Users/xueweizhong/Desktop/搞图鸭开发/搞图鸭-新模板设计器/搞图鸭-1.2.3-历史参考/electron/ai-background-remove-birefnet.py",
    ));

    candidates
        .into_iter()
        .find(|candidate| candidate.is_file())
        .ok_or_else(|| "BeRefNet 后端脚本缺失。".to_string())
}

fn resolve_python_runtime(app: &AppHandle) -> Result<PathBuf, String> {
    for key in [
        "GAOTUYA_BIREFNET_PYTHON",
        "GAOTUYA_REMOVE_BACKGROUND_PYTHON",
    ] {
        if let Ok(value) = env::var(key) {
            let trimmed = value.trim();
            if !trimmed.is_empty() {
                return Ok(PathBuf::from(trimmed));
            }
        }
    }

    let mut candidates = Vec::new();
    if let Ok(cwd) = env::current_dir() {
        candidates.push(cwd.join(".venv-birefnet/bin/python"));
        candidates.push(cwd.join("../../.venv-birefnet/bin/python"));
    }
    if let Ok(app_dir) = app.path().app_config_dir() {
        candidates.push(app_dir.join(".venv-birefnet/bin/python"));
    }
    candidates.push(PathBuf::from(
        "/Users/xueweizhong/Desktop/搞图鸭开发/搞图鸭-新模板设计器/.venv-birefnet/bin/python",
    ));
    candidates.push(PathBuf::from(
        "/Users/xueweizhong/Desktop/搞图鸭开发/搞图鸭-新模板设计器/搞图鸭-1.2.3-历史参考/.venv-birefnet/bin/python",
    ));

    candidates
        .into_iter()
        .find(|candidate| candidate.is_file())
        .or_else(|| find_on_path("python3"))
        .or_else(|| find_on_path("python"))
        .ok_or_else(|| "BeRefNet 后端未找到 Python 运行时。请先运行旧版安装脚本或设置 GAOTUYA_BIREFNET_PYTHON。".to_string())
}

fn resolve_model_cache_dir(app: &AppHandle) -> Result<PathBuf, String> {
    if let Ok(value) = env::var("GAOTUYA_REMOVE_BACKGROUND_MODEL_CACHE_DIR") {
        let trimmed = value.trim();
        if !trimmed.is_empty() {
            let path = PathBuf::from(trimmed);
            fs::create_dir_all(&path).map_err(|e| format!("创建抠图模型缓存目录失败：{e}"))?;
            return Ok(path);
        }
    }

    let path = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("读取应用数据目录失败：{e}"))?
        .join("AI-Studio/models/remove-background");
    fs::create_dir_all(&path).map_err(|e| format!("创建抠图模型缓存目录失败：{e}"))?;
    Ok(path)
}

fn resolve_model_reference(_app: &AppHandle) -> String {
    if let Ok(value) = env::var("GAOTUYA_BIREFNET_MODEL") {
        let trimmed = value.trim();
        if !trimmed.is_empty() {
            return trimmed.to_string();
        }
    }

    let mut candidates = Vec::new();
    if let Ok(cwd) = env::current_dir() {
        candidates.push(cwd.join("build/remove-background-models/birefnet"));
        candidates.push(cwd.join("../../build/remove-background-models/birefnet"));
    }
    candidates.push(PathBuf::from(
        "/Users/xueweizhong/Desktop/搞图鸭开发/搞图鸭-新模板设计器/build/remove-background-models/birefnet",
    ));
    candidates.push(PathBuf::from(
        "/Users/xueweizhong/Desktop/搞图鸭开发/搞图鸭-新模板设计器/搞图鸭-1.2.3-历史参考/build/remove-background-models/birefnet",
    ));

    candidates
        .into_iter()
        .find(|candidate| candidate.join("config.json").is_file())
        .map(|path| path.to_string_lossy().into_owned())
        .unwrap_or_else(|| "ZhengPeng7/BiRefNet".to_string())
}

fn build_input_name(file_name: &str, mime_type: &str) -> String {
    let extension = Path::new(file_name)
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| value.to_ascii_lowercase())
        .filter(|value| matches!(value.as_str(), "png" | "jpg" | "jpeg" | "webp"))
        .map(|value| format!(".{value}"))
        .unwrap_or_else(|| extension_from_mime_type(mime_type).to_string());
    format!("source{extension}")
}

fn extension_from_mime_type(mime_type: &str) -> &'static str {
    let normalized = mime_type.to_ascii_lowercase();
    if normalized.contains("jpeg") {
        ".jpg"
    } else if normalized.contains("webp") {
        ".webp"
    } else {
        ".png"
    }
}

fn create_temp_dir() -> Result<PathBuf, String> {
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| format!("读取系统时间失败：{e}"))?
        .as_nanos();
    let path = env::temp_dir().join(format!("gaotuya-remove-bg-{nonce}-{}", std::process::id()));
    fs::create_dir_all(&path).map_err(|e| format!("创建抠图临时目录失败：{e}"))?;
    Ok(path)
}

fn truncate_output(value: &str) -> Option<String> {
    let text = value.trim();
    if text.is_empty() {
        return None;
    }
    if text.len() > 1800 {
        Some(format!(
            "{}...",
            text.chars().take(1800).collect::<String>()
        ))
    } else {
        Some(text.to_string())
    }
}

fn find_on_path(binary: &str) -> Option<PathBuf> {
    env::var_os("PATH").and_then(|paths| {
        env::split_paths(&paths)
            .map(|path| path.join(binary))
            .find(|candidate| candidate.is_file())
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_safe_source_file_names() {
        assert_eq!(build_input_name("photo.jpeg", ""), "source.jpeg");
        assert_eq!(build_input_name("photo.gif", "image/webp"), "source.webp");
        assert_eq!(build_input_name("", "image/png"), "source.png");
    }
}
