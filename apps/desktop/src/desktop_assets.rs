use percent_encoding::percent_decode_str;
use std::{
    fs,
    path::{Path, PathBuf},
};
use tauri::{
    http::{header, Request, Response, StatusCode},
    Manager,
};

pub fn editor_asset_response(
    app: &tauri::AppHandle,
    request: Request<Vec<u8>>,
) -> Response<Vec<u8>> {
    match read_editor_asset(app, request.uri().path()) {
        Ok((bytes, content_type)) => Response::builder()
            .status(StatusCode::OK)
            .header(header::CONTENT_TYPE, content_type)
            .body(bytes)
            .unwrap_or_else(|_| {
                text_response(StatusCode::INTERNAL_SERVER_ERROR, "编辑器资源响应失败。")
            }),
        Err((status, message)) => text_response(status, &message),
    }
}

fn read_editor_asset(
    app: &tauri::AppHandle,
    request_path: &str,
) -> Result<(Vec<u8>, &'static str), (StatusCode, String)> {
    let relative_path = decode_asset_path(request_path)?;
    let editor_root = find_editor_root(app).map_err(|message| {
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            format!("未找到内置编辑器资源：{message}"),
        )
    })?;
    let asset_path = resolve_asset_path(&editor_root, &relative_path)?;
    let bytes = fs::read(&asset_path).map_err(|error| {
        if error.kind() == std::io::ErrorKind::NotFound {
            (StatusCode::NOT_FOUND, "编辑器资源不存在。".to_string())
        } else {
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                format!("读取编辑器资源失败：{error}"),
            )
        }
    })?;
    Ok((bytes, content_type_for_path(&relative_path)))
}

fn decode_asset_path(request_path: &str) -> Result<String, (StatusCode, String)> {
    let decoded = percent_decode_str(request_path.trim_start_matches('/'))
        .decode_utf8()
        .map_err(|_| (StatusCode::BAD_REQUEST, "编辑器资源路径非法。".to_string()))?;
    let path = decoded.trim();
    if path.is_empty() {
        Ok("index.html".to_string())
    } else {
        Ok(path.to_string())
    }
}

fn find_editor_root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let mut candidates = Vec::new();
    if let Ok(resource_dir) = app.path().resource_dir() {
        candidates.push(resource_dir.join("editor"));
    }
    if let Ok(current_dir) = std::env::current_dir() {
        candidates.push(current_dir.join("../editor/dist"));
        candidates.push(current_dir.join("../../apps/editor/dist"));
        candidates.push(current_dir.join("apps/editor/dist"));
    }
    candidates
        .into_iter()
        .map(normalize_path)
        .find(|path| path.join("index.html").is_file())
        .ok_or_else(|| "Resources/editor/index.html 不存在。".to_string())
}

fn resolve_asset_path(root: &Path, relative_path: &str) -> Result<PathBuf, (StatusCode, String)> {
    let segments = relative_path.split('/').collect::<Vec<_>>();
    if segments.iter().any(|segment| {
        segment.is_empty() || *segment == "." || *segment == ".." || segment.contains('\\')
    }) {
        return Err((StatusCode::BAD_REQUEST, "编辑器资源路径非法。".to_string()));
    }
    Ok(root.join(relative_path))
}

fn normalize_path(path: PathBuf) -> PathBuf {
    path.canonicalize().unwrap_or(path)
}

fn content_type_for_path(path: &str) -> &'static str {
    if path.ends_with(".html") {
        "text/html; charset=utf-8"
    } else if path.ends_with(".js") || path.ends_with(".mjs") {
        "text/javascript; charset=utf-8"
    } else if path.ends_with(".css") {
        "text/css; charset=utf-8"
    } else if path.ends_with(".json") {
        "application/json"
    } else if path.ends_with(".svg") {
        "image/svg+xml; charset=utf-8"
    } else if path.ends_with(".png") {
        "image/png"
    } else if path.ends_with(".jpg") || path.ends_with(".jpeg") {
        "image/jpeg"
    } else if path.ends_with(".webp") {
        "image/webp"
    } else if path.ends_with(".wasm") {
        "application/wasm"
    } else if path.ends_with(".woff2") {
        "font/woff2"
    } else {
        "application/octet-stream"
    }
}

fn text_response(status: StatusCode, message: &str) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, "text/plain; charset=utf-8")
        .body(message.as_bytes().to_vec())
        .unwrap()
}
