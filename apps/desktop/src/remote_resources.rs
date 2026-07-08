use crate::desktop_runtime::{
    configured_directory, resolve_directory_inside_directory, resolve_inside_directory,
    DirectoryKey,
};
use base64::Engine;
use flate2::read::GzDecoder;
use percent_encoding::{utf8_percent_encode, AsciiSet, CONTROLS};
use reqwest::header;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::Read,
    path::{Path, PathBuf},
    sync::OnceLock,
};
use tokio::sync::Mutex;

const ENCODE_URI_COMPONENT_SET: &AsciiSet = &CONTROLS
    .add(b' ')
    .add(b'"')
    .add(b'#')
    .add(b'%')
    .add(b'&')
    .add(b'+')
    .add(b',')
    .add(b'/')
    .add(b':')
    .add(b';')
    .add(b'<')
    .add(b'=')
    .add(b'>')
    .add(b'?')
    .add(b'@')
    .add(b'[')
    .add(b'\\')
    .add(b']')
    .add(b'^')
    .add(b'`')
    .add(b'{')
    .add(b'|')
    .add(b'}');

static WEBDAV_REQUEST_QUEUE: OnceLock<Mutex<()>> = OnceLock::new();

#[derive(Clone, Debug)]
pub struct WebDavRuntimeConfig {
    pub base_url: String,
    pub root_path: String,
    pub admin_username: String,
    pub admin_password: String,
    pub reader_username: String,
    pub reader_password: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteTemplate {
    pub id: String,
    pub name: String,
    pub category: String,
    pub tags: Vec<String>,
    pub remote_dir_path: String,
    pub file_paths: Vec<String>,
    pub preview_path: Option<String>,
    pub package_path: Option<String>,
    pub package_hash: Option<String>,
    pub package_size: Option<u64>,
    pub updated_at: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteLogo {
    pub relative_path: String,
    pub display_name: String,
    pub updated_at: String,
    pub size: Option<u64>,
    pub hash: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteFont {
    pub relative_path: String,
    pub display_name: String,
    pub updated_at: String,
    pub size: Option<u64>,
    pub family: Option<String>,
    pub family_display_name: Option<String>,
    pub weight: Option<u16>,
    pub style: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteResourceCenterData {
    pub loaded_at: String,
    pub templates: Vec<RemoteTemplate>,
    pub logos: Vec<RemoteLogo>,
    pub fonts: Vec<RemoteFont>,
    pub fonts_status: RemoteFontsStatus,
}

#[derive(Clone, Debug, Serialize)]
pub struct RemoteFontsStatus {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    message: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteResourceDescriptor {
    pub relative_path: String,
    pub updated_at: Option<String>,
    pub size: Option<u64>,
    pub hash: Option<String>,
    pub display_name: Option<String>,
    pub family: Option<String>,
    pub family_display_name: Option<String>,
    pub weight: Option<u16>,
    pub style: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteLibraryDownloadResult {
    pub kind: RemoteLibraryKind,
    pub relative_path: String,
    pub local_relative_path: String,
    pub bytes: usize,
    pub installed: bool,
    pub install_message: Option<String>,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum RemoteLibraryKind {
    Logo,
    Font,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteTemplateDownloadResult {
    pub template_id: String,
    pub local_relative_path: String,
    pub bytes: usize,
    pub file_count: usize,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum RemoteResourceDownloadStatus {
    NotDownloaded,
    Downloaded,
    UpdateAvailable,
}

#[derive(Deserialize)]
struct TemplatePackage {
    kind: String,
    version: u8,
    files: Vec<TemplatePackageFile>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TemplatePackageFile {
    relative_path: String,
    data_base64: String,
}

pub fn normalize_webdav_path(path: &str) -> String {
    path.trim()
        .replace('\\', "/")
        .split('/')
        .map(str::trim)
        .filter(|segment| !segment.is_empty())
        .collect::<Vec<_>>()
        .join("/")
}

pub fn build_webdav_url(
    config: &WebDavRuntimeConfig,
    relative_path: &str,
) -> Result<String, String> {
    let mut base = reqwest::Url::parse(&config.base_url).map_err(|e| e.to_string())?;
    base.set_query(None);
    base.set_fragment(None);
    let base_path = normalize_webdav_path(base.path());
    let root_path = normalize_webdav_path(&config.root_path);
    let resource_path = normalize_webdav_path(relative_path);
    let encoded_path = [
        base_path.as_str(),
        root_path.as_str(),
        resource_path.as_str(),
    ]
    .into_iter()
    .filter(|segment| !segment.is_empty())
    .flat_map(|path| path.split('/'))
    .map(|segment| utf8_percent_encode(segment, ENCODE_URI_COMPONENT_SET).to_string())
    .collect::<Vec<_>>()
    .join("/");
    base.set_path(&format!("/{encoded_path}"));
    Ok(base.to_string())
}

pub fn normalize_remote_templates(manifest: Value) -> Result<Vec<RemoteTemplate>, String> {
    let templates = manifest
        .get("templates")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let mut result = templates
        .iter()
        .filter_map(|template| {
            let id = read_string(template.get("id"))?;
            let name = read_string(template.get("name")).unwrap_or_else(|| id.clone());
            let remote_dir_path =
                read_string(template.get("remoteDirPath")).unwrap_or_else(|| id.clone());
            Some(RemoteTemplate {
                id,
                name,
                category: read_string(template.get("category"))
                    .unwrap_or_else(|| "设计模板".to_string()),
                tags: template
                    .get("tags")
                    .and_then(Value::as_array)
                    .map(|tags| {
                        tags.iter()
                            .filter_map(|tag| read_string(Some(tag)))
                            .collect()
                    })
                    .unwrap_or_default(),
                remote_dir_path,
                file_paths: template
                    .get("filePaths")
                    .and_then(Value::as_array)
                    .map(|paths| {
                        paths
                            .iter()
                            .filter_map(|path| read_string(Some(path)))
                            .collect()
                    })
                    .unwrap_or_default(),
                preview_path: read_string(template.get("previewPath")),
                package_path: read_string(template.get("packagePath")),
                package_hash: read_string(template.get("packageHash")),
                package_size: template.get("packageSize").and_then(Value::as_u64),
                updated_at: read_string(template.get("updatedAt")).unwrap_or_default(),
            })
        })
        .collect::<Vec<_>>();
    result.sort_by(|left, right| left.name.cmp(&right.name));
    Ok(result)
}

pub fn normalize_remote_logos(manifest: Value) -> Result<Vec<RemoteLogo>, String> {
    let files = manifest
        .get("files")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let mut result = files
        .iter()
        .filter_map(|file| {
            let relative_path = read_string(file.get("relativePath"))?;
            Some(RemoteLogo {
                display_name: read_string(file.get("displayName"))
                    .unwrap_or_else(|| file_name(&relative_path)),
                updated_at: read_string(file.get("updatedAt")).unwrap_or_default(),
                size: file.get("size").and_then(Value::as_u64),
                hash: read_string(file.get("hash")),
                relative_path,
            })
        })
        .collect::<Vec<_>>();
    result.sort_by(|left, right| left.relative_path.cmp(&right.relative_path));
    Ok(result)
}

pub fn normalize_remote_fonts(manifest: Value) -> Result<Vec<RemoteFont>, String> {
    let files = manifest
        .get("files")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let mut result = files
        .iter()
        .filter_map(|file| {
            let relative_path = read_string(file.get("relativePath"))?;
            if !relative_path.to_ascii_lowercase().ends_with(".ttf")
                && !relative_path.to_ascii_lowercase().ends_with(".otf")
                && !relative_path.to_ascii_lowercase().ends_with(".woff")
                && !relative_path.to_ascii_lowercase().ends_with(".woff2")
            {
                return None;
            }
            Some(RemoteFont {
                display_name: read_string(file.get("displayName"))
                    .unwrap_or_else(|| file_name(&relative_path)),
                updated_at: read_string(file.get("updatedAt")).unwrap_or_default(),
                size: file.get("size").and_then(Value::as_u64),
                family: read_string(file.get("family")),
                family_display_name: read_font_family_display_name(file),
                weight: file
                    .get("weight")
                    .and_then(Value::as_u64)
                    .and_then(|value| u16::try_from(value).ok()),
                style: read_string(file.get("style")),
                relative_path,
            })
        })
        .collect::<Vec<_>>();
    result.sort_by(|left, right| left.relative_path.cmp(&right.relative_path));
    Ok(result)
}

pub fn webdav_config_candidates() -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(path) = std::env::var("GAOTUYA_RESOURCE_ADMIN_CONFIG_PATH") {
        candidates.push(PathBuf::from(path));
    }
    if let Ok(path) = std::env::var("GAOTUYA_WEBDAV_CONFIG_PATH") {
        candidates.push(PathBuf::from(path));
    }
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            candidates.push(exe_dir.join("../Resources/webdav-config.json"));
            candidates.push(exe_dir.join("resources/webdav-config.json"));
            candidates.push(exe_dir.join("webdav-config.json"));
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        candidates.push(cwd.join("Resources/webdav-config.json"));
        candidates.push(cwd.join("../搞图鸭-资源管理后台/data/webdav-config.json"));
        candidates.push(cwd.join("data/webdav-config.json"));
        candidates.push(cwd.join("../../data/webdav-config.json"));
        candidates.push(cwd.join("../../搞图鸭开发/搞图鸭-资源管理后台/data/webdav-config.json"));
        candidates
            .push(cwd.join("../../../搞图鸭开发/搞图鸭-资源管理后台/data/webdav-config.json"));
    }
    candidates
}

pub fn read_webdav_runtime_config() -> Result<WebDavRuntimeConfig, String> {
    for config_path in webdav_config_candidates() {
        let raw = match fs::read_to_string(&config_path) {
            Ok(raw) => raw,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => continue,
            Err(error) => return Err(format!("读取 WebDAV 配置失败：{error}")),
        };
        let parsed: Value =
            serde_json::from_str(&raw).map_err(|e| format!("WebDAV 配置格式错误：{e}"))?;
        let Some(base_url) = read_string(parsed.get("baseUrl")) else {
            continue;
        };
        let reader_username = read_string(parsed.get("readerUsername"))
            .or_else(|| read_string(parsed.get("adminUsername")));
        let reader_password = read_string(parsed.get("readerPassword"))
            .or_else(|| read_string(parsed.get("adminPassword")));
        let Some(reader_username) = reader_username else {
            continue;
        };
        let Some(reader_password) = reader_password else {
            continue;
        };
        return Ok(WebDavRuntimeConfig {
            base_url,
            root_path: read_string(parsed.get("rootPath")).unwrap_or_default(),
            admin_username: read_string(parsed.get("adminUsername"))
                .unwrap_or_else(|| reader_username.clone()),
            admin_password: read_string(parsed.get("adminPassword"))
                .unwrap_or_else(|| reader_password.clone()),
            reader_username,
            reader_password,
        });
    }
    Err(
        "尚未找到内置 WebDAV 客户端配置：请确认打包资源 webdav-config.json 已随软件内置。"
            .to_string(),
    )
}

async fn fetch_webdav_bytes(
    config: &WebDavRuntimeConfig,
    relative_path: &str,
) -> Result<Vec<u8>, String> {
    let _request_slot = WEBDAV_REQUEST_QUEUE
        .get_or_init(|| Mutex::new(()))
        .lock()
        .await;
    let client = reqwest::Client::new();
    let auth = base64::engine::general_purpose::STANDARD.encode(format!(
        "{}:{}",
        config.reader_username, config.reader_password
    ));
    let response = client
        .get(build_webdav_url(config, relative_path)?)
        .header(header::AUTHORIZATION, format!("Basic {auth}"))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err(format!(
            "读取远端资源失败：{relative_path} ({})",
            response.status()
        ));
    }
    response
        .bytes()
        .await
        .map(|bytes| bytes.to_vec())
        .map_err(|e| e.to_string())
}

async fn fetch_webdav_json(
    config: &WebDavRuntimeConfig,
    relative_path: &str,
) -> Result<Value, String> {
    let bytes = fetch_webdav_bytes(config, relative_path).await?;
    serde_json::from_slice(&bytes).map_err(|e| format!("远端资源 JSON 格式错误：{e}"))
}

#[tauri::command]
pub async fn read_remote_resource_center() -> Result<RemoteResourceCenterData, String> {
    let config = read_webdav_runtime_config()?;
    let template_manifest = fetch_webdav_json(&config, "manifest.json").await?;
    let logo_manifest = fetch_webdav_json(&config, "libraries/logo-manifest.json").await?;
    let font_manifest = fetch_webdav_json(&config, "libraries/font-manifest.json").await;
    let (fonts, fonts_status) = match font_manifest {
        Ok(manifest) => (
            normalize_remote_fonts(manifest)?,
            RemoteFontsStatus {
                ok: true,
                message: None,
            },
        ),
        Err(error) => (
            Vec::new(),
            RemoteFontsStatus {
                ok: false,
                message: Some(error),
            },
        ),
    };
    Ok(RemoteResourceCenterData {
        loaded_at: chrono::Utc::now().to_rfc3339(),
        templates: normalize_remote_templates(template_manifest)?,
        logos: normalize_remote_logos(logo_manifest)?,
        fonts,
        fonts_status,
    })
}

#[tauri::command]
pub async fn read_remote_template_file(
    remote_dir_path: String,
    relative_path: String,
) -> Result<Vec<u8>, String> {
    crate::desktop_runtime::resolve_inside_directory(Path::new("/"), &remote_dir_path)?;
    crate::desktop_runtime::resolve_inside_directory(Path::new("/"), &relative_path)?;
    let config = read_webdav_runtime_config()?;
    fetch_webdav_bytes(
        &config,
        &format!("templates/{remote_dir_path}/{relative_path}"),
    )
    .await
}

#[tauri::command]
pub async fn read_remote_library_file(
    kind: RemoteLibraryKind,
    relative_path: String,
) -> Result<Vec<u8>, String> {
    crate::desktop_runtime::resolve_inside_directory(Path::new("/"), &relative_path)?;
    let config = read_webdav_runtime_config()?;
    fetch_webdav_bytes(&config, &remote_library_file_path(kind, &relative_path)).await
}

#[tauri::command]
pub async fn download_remote_library_file(
    app: tauri::AppHandle,
    kind: RemoteLibraryKind,
    relative_path: String,
    metadata: Option<RemoteResourceDescriptor>,
) -> Result<RemoteLibraryDownloadResult, String> {
    let bytes = read_remote_library_file(kind, relative_path.clone()).await?;
    let local_relative_path = remote_library_local_relative_path(kind, &relative_path)?;
    let root = configured_directory(&app, remote_library_storage_key(kind))?;
    let output_path = resolve_inside_directory(&root, &local_relative_path)?;
    if let Some(parent) = output_path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建素材目录失败：{e}"))?;
    }
    fs::write(&output_path, &bytes).map_err(|e| format!("写入素材失败：{e}"))?;
    let (installed, install_message) = if kind == RemoteLibraryKind::Font {
        match install_font_for_current_user(&output_path) {
            Ok(()) => (true, None),
            Err(error) => (false, Some(error)),
        }
    } else {
        (false, None)
    };
    write_library_download_index(
        &root,
        kind,
        metadata.unwrap_or(RemoteResourceDescriptor {
            relative_path: relative_path.clone(),
            updated_at: None,
            size: Some(bytes.len() as u64),
            hash: None,
            display_name: None,
            family: None,
            family_display_name: None,
            weight: None,
            style: None,
        }),
    )?;
    if kind == RemoteLibraryKind::Font {
        crate::fonts::clear_font_runtime_cache();
    }
    Ok(RemoteLibraryDownloadResult {
        kind,
        relative_path,
        local_relative_path,
        bytes: bytes.len(),
        installed,
        install_message,
    })
}

#[tauri::command]
pub fn read_remote_library_download_statuses(
    app: tauri::AppHandle,
    kind: RemoteLibraryKind,
    resources: Vec<RemoteResourceDescriptor>,
) -> Result<std::collections::HashMap<String, RemoteResourceDownloadStatus>, String> {
    let root = configured_directory(&app, remote_library_storage_key(kind))?;
    let index = read_library_download_index(&root, kind);
    let mut statuses = std::collections::HashMap::new();
    for resource in resources {
        let local_relative_path =
            remote_library_local_relative_path(kind, &resource.relative_path)?;
        let local_path = resolve_inside_directory(&root, &local_relative_path)?;
        let exists = local_path.is_file();
        let indexed = index
            .get("files")
            .and_then(|files| files.get(&resource.relative_path));
        let status = if !exists {
            RemoteResourceDownloadStatus::NotDownloaded
        } else if let Some(expected_hash) = resource.hash.as_deref() {
            if sha256_file(&local_path).ok().as_deref() == Some(expected_hash) {
                RemoteResourceDownloadStatus::Downloaded
            } else {
                RemoteResourceDownloadStatus::UpdateAvailable
            }
        } else if let Some(expected_size) = resource.size {
            if local_path.metadata().map(|metadata| metadata.len()).ok() == Some(expected_size) {
                RemoteResourceDownloadStatus::Downloaded
            } else {
                RemoteResourceDownloadStatus::UpdateAvailable
            }
        } else if indexed.is_some() {
            RemoteResourceDownloadStatus::Downloaded
        } else {
            RemoteResourceDownloadStatus::Downloaded
        };
        statuses.insert(resource.relative_path, status);
    }
    Ok(statuses)
}

#[tauri::command]
pub async fn download_remote_template_package(
    app: tauri::AppHandle,
    template: RemoteTemplate,
) -> Result<RemoteTemplateDownloadResult, String> {
    let remote_dir_path = if template.remote_dir_path.trim().is_empty() {
        template.id.clone()
    } else {
        template.remote_dir_path.clone()
    };
    crate::desktop_runtime::resolve_inside_directory(Path::new("/"), &remote_dir_path)?;
    let config = read_webdav_runtime_config()?;
    if let Some(package_path) = template.package_path.as_deref() {
        crate::desktop_runtime::resolve_inside_directory(Path::new("/"), package_path)?;
        let package_bytes = fetch_webdav_bytes(
            &config,
            &format!("templates/{remote_dir_path}/{package_path}"),
        )
        .await?;
        if let Some(expected_hash) = template.package_hash.as_deref() {
            if sha256_hex(&package_bytes) != expected_hash {
                return Err(format!("模板包校验失败：{}", template.name));
            }
        }
        if is_design_file_package_path(package_path) {
            return write_design_template_file(&app, &template, package_path, &package_bytes);
        }
        return write_template_package(
            &app,
            &template,
            &remote_dir_path,
            package_path,
            &package_bytes,
        );
    }
    download_legacy_template_files(&app, &config, &template, &remote_dir_path).await
}

fn is_design_file_package_path(package_path: &str) -> bool {
    package_path
        .rsplit('.')
        .next()
        .map(|extension| {
            extension.eq_ignore_ascii_case("fig") || extension.eq_ignore_ascii_case("pen")
        })
        .unwrap_or(false)
}

fn write_design_template_file(
    app: &tauri::AppHandle,
    template: &RemoteTemplate,
    package_path: &str,
    package_bytes: &[u8],
) -> Result<RemoteTemplateDownloadResult, String> {
    let design_root = configured_directory(app, DirectoryKey::DesignFiles)?;
    let extension = Path::new(package_path)
        .extension()
        .and_then(|extension| extension.to_str())
        .unwrap_or("fig");
    let local_relative_path = format!("online/{}.{}", template.id, extension);
    let output_path = resolve_inside_directory(&design_root, &local_relative_path)?;
    if let Some(parent) = output_path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建模板文件目录失败：{e}"))?;
    }
    fs::write(output_path, package_bytes).map_err(|e| format!("写入模板文件失败：{e}"))?;
    Ok(RemoteTemplateDownloadResult {
        template_id: template.id.clone(),
        local_relative_path,
        bytes: package_bytes.len(),
        file_count: 1,
    })
}

async fn download_legacy_template_files(
    app: &tauri::AppHandle,
    config: &WebDavRuntimeConfig,
    template: &RemoteTemplate,
    remote_dir_path: &str,
) -> Result<RemoteTemplateDownloadResult, String> {
    if template.file_paths.is_empty() {
        return Err(format!("模板缺少可下载文件：{}", template.name));
    }
    let design_root = configured_directory(app, DirectoryKey::DesignFiles)?;
    let local_relative_path = format!("online/{}", template.id);
    let target_dir = resolve_directory_inside_directory(&design_root, &local_relative_path)?;
    fs::remove_dir_all(&target_dir).or_else(|error| {
        if error.kind() == std::io::ErrorKind::NotFound {
            Ok(())
        } else {
            Err(format!("清理模板目录失败：{error}"))
        }
    })?;
    fs::create_dir_all(&target_dir).map_err(|e| format!("创建模板目录失败：{e}"))?;
    let mut total_bytes = 0usize;
    for file_path in &template.file_paths {
        crate::desktop_runtime::resolve_inside_directory(Path::new("/"), file_path)?;
        let bytes =
            fetch_webdav_bytes(config, &format!("templates/{remote_dir_path}/{file_path}")).await?;
        let output_path = resolve_inside_directory(&target_dir, file_path)?;
        if let Some(parent) = output_path.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("创建模板文件目录失败：{e}"))?;
        }
        fs::write(output_path, &bytes).map_err(|e| format!("写入模板文件失败：{e}"))?;
        total_bytes += bytes.len();
    }
    Ok(RemoteTemplateDownloadResult {
        template_id: template.id.clone(),
        local_relative_path,
        bytes: total_bytes,
        file_count: template.file_paths.len(),
    })
}

fn write_template_package(
    app: &tauri::AppHandle,
    template: &RemoteTemplate,
    remote_dir_path: &str,
    package_path: &str,
    package_bytes: &[u8],
) -> Result<RemoteTemplateDownloadResult, String> {
    let package = parse_template_package(package_bytes)?;
    let design_root = configured_directory(app, DirectoryKey::DesignFiles)?;
    let local_relative_path = format!("online/{}", template.id);
    let target_dir = resolve_directory_inside_directory(&design_root, &local_relative_path)?;
    fs::remove_dir_all(&target_dir).or_else(|error| {
        if error.kind() == std::io::ErrorKind::NotFound {
            Ok(())
        } else {
            Err(format!("清理模板目录失败：{error}"))
        }
    })?;
    fs::create_dir_all(&target_dir).map_err(|e| format!("创建模板目录失败：{e}"))?;
    for file in &package.files {
        crate::desktop_runtime::resolve_inside_directory(Path::new("/"), &file.relative_path)?;
        let output_path = resolve_inside_directory(&target_dir, &file.relative_path)?;
        if let Some(parent) = output_path.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("创建模板文件目录失败：{e}"))?;
        }
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(&file.data_base64)
            .map_err(|e| format!("模板包文件 base64 解码失败：{e}"))?;
        fs::write(output_path, bytes).map_err(|e| format!("写入模板文件失败：{e}"))?;
    }
    fs::write(
        resolve_inside_directory(&target_dir, ".gaotuya-remote-template.json")?,
        serde_json::to_vec_pretty(&serde_json::json!({
            "id": template.id,
            "name": template.name,
            "remoteDirPath": remote_dir_path,
            "packagePath": package_path,
            "packageHash": template.package_hash,
            "packageSize": template.package_size.unwrap_or(package_bytes.len() as u64),
            "updatedAt": template.updated_at,
            "downloadedAt": chrono::Utc::now().to_rfc3339(),
        }))
        .map_err(|e| format!("序列化模板元数据失败：{e}"))?,
    )
    .map_err(|e| format!("写入模板元数据失败：{e}"))?;
    Ok(RemoteTemplateDownloadResult {
        template_id: template.id.clone(),
        local_relative_path,
        bytes: package_bytes.len(),
        file_count: package.files.len(),
    })
}

fn parse_template_package(bytes: &[u8]) -> Result<TemplatePackage, String> {
    let mut decoder = GzDecoder::new(bytes);
    let mut raw = String::new();
    decoder
        .read_to_string(&mut raw)
        .map_err(|e| format!("模板包解压失败：{e}"))?;
    let package: TemplatePackage =
        serde_json::from_str(&raw).map_err(|e| format!("模板包格式不正确：{e}"))?;
    if package.kind != "gaotuya.template.package"
        || package.version != 1
        || !package.files.iter().any(|file| {
            file.relative_path.ends_with("document.json")
                || file.relative_path.ends_with("template.json")
        })
    {
        return Err("模板包格式不正确".to_string());
    }
    Ok(package)
}

fn remote_library_file_path(kind: RemoteLibraryKind, relative_path: &str) -> String {
    let kind_path = match kind {
        RemoteLibraryKind::Logo => "logo",
        RemoteLibraryKind::Font => "font",
    };
    format!("libraries/{kind_path}/{relative_path}")
}

fn remote_library_storage_key(kind: RemoteLibraryKind) -> DirectoryKey {
    match kind {
        RemoteLibraryKind::Logo => DirectoryKey::Logos,
        RemoteLibraryKind::Font => DirectoryKey::Materials,
    }
}

fn remote_library_local_relative_path(
    kind: RemoteLibraryKind,
    relative_path: &str,
) -> Result<String, String> {
    crate::desktop_runtime::resolve_inside_directory(Path::new("/"), relative_path)?;
    let kind_path = match kind {
        RemoteLibraryKind::Logo => "logo",
        RemoteLibraryKind::Font => "font",
    };
    Ok(format!("online/{kind_path}/{relative_path}"))
}

fn install_font_for_current_user(font_path: &Path) -> Result<(), String> {
    if !font_path.is_file() {
        return Err("字体文件不存在，无法安装。".to_string());
    }
    let file_name = font_path
        .file_name()
        .ok_or_else(|| "字体文件名无效。".to_string())?;
    let target_dir = user_font_directory()?;
    fs::create_dir_all(&target_dir).map_err(|e| format!("创建用户字体目录失败：{e}"))?;
    let target_path = target_dir.join(file_name);
    fs::copy(font_path, &target_path).map_err(|e| format!("安装字体失败：{e}"))?;
    refresh_system_font_cache();
    Ok(())
}

#[cfg(target_os = "macos")]
fn user_font_directory() -> Result<PathBuf, String> {
    std::env::var_os("HOME")
        .map(PathBuf::from)
        .map(|home| home.join("Library/Fonts"))
        .ok_or_else(|| "无法定位 macOS 用户字体目录。".to_string())
}

#[cfg(target_os = "windows")]
fn user_font_directory() -> Result<PathBuf, String> {
    std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .map(|local_app_data| local_app_data.join("Microsoft/Windows/Fonts"))
        .ok_or_else(|| "无法定位 Windows 用户字体目录。".to_string())
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn user_font_directory() -> Result<PathBuf, String> {
    std::env::var_os("HOME")
        .map(PathBuf::from)
        .map(|home| home.join(".local/share/fonts"))
        .ok_or_else(|| "无法定位用户字体目录。".to_string())
}

#[cfg(target_os = "macos")]
fn refresh_system_font_cache() {
    let _ = std::process::Command::new("atsutil")
        .args(["databases", "-removeUser"])
        .status();
}

#[cfg(target_os = "windows")]
fn refresh_system_font_cache() {}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn refresh_system_font_cache() {
    let _ = std::process::Command::new("fc-cache").args(["-f"]).status();
}

fn write_library_download_index(
    root: &Path,
    kind: RemoteLibraryKind,
    metadata: RemoteResourceDescriptor,
) -> Result<(), String> {
    let index_relative_path = remote_library_local_relative_path(kind, ".gaotuya-downloads.json")?;
    let index_path = resolve_inside_directory(root, &index_relative_path)?;
    let mut index = fs::read_to_string(&index_path)
        .ok()
        .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
        .unwrap_or_else(|| serde_json::json!({ "version": 1, "files": {} }));
    index["files"][&metadata.relative_path] = serde_json::json!({
        "relativePath": metadata.relative_path,
        "updatedAt": metadata.updated_at,
        "size": metadata.size,
        "hash": metadata.hash,
        "displayName": metadata.display_name,
        "family": metadata.family,
        "familyDisplayName": metadata.family_display_name,
        "weight": metadata.weight,
        "style": metadata.style,
        "downloadedAt": chrono::Utc::now().to_rfc3339(),
    });
    if let Some(parent) = index_path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建下载索引目录失败：{e}"))?;
    }
    fs::write(
        index_path,
        serde_json::to_vec_pretty(&index).map_err(|e| format!("序列化下载索引失败：{e}"))?,
    )
    .map_err(|e| format!("写入下载索引失败：{e}"))
}

fn read_library_download_index(root: &Path, kind: RemoteLibraryKind) -> Value {
    let Ok(index_relative_path) =
        remote_library_local_relative_path(kind, ".gaotuya-downloads.json")
    else {
        return serde_json::json!({ "version": 1, "files": {} });
    };
    let Ok(index_path) = resolve_inside_directory(root, &index_relative_path) else {
        return serde_json::json!({ "version": 1, "files": {} });
    };
    fs::read_to_string(index_path)
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_else(|| serde_json::json!({ "version": 1, "files": {} }))
}

fn read_string(value: Option<&Value>) -> Option<String> {
    value
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
}

fn read_font_family_display_name(file: &Value) -> Option<String> {
    [
        "familyDisplayName",
        "displayFamilyName",
        "localizedFamilyName",
        "familyNameZh",
        "displayNameZh",
    ]
    .into_iter()
    .find_map(|key| read_string(file.get(key)))
}

fn file_name(path: &str) -> String {
    path.rsplit('/').next().unwrap_or(path).to_string()
}

fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    format!("{:x}", hasher.finalize())
}

fn sha256_file(path: &Path) -> Result<String, String> {
    let bytes = fs::read(path).map_err(|e| format!("读取文件哈希失败：{e}"))?;
    Ok(sha256_hex(&bytes))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn builds_webdav_url_with_encoded_root_and_relative_path() {
        let config = WebDavRuntimeConfig {
            base_url: "https://dav.example.com/dav/".to_string(),
            root_path: "搞图鸭 资源".to_string(),
            admin_username: "admin".to_string(),
            admin_password: "secret".to_string(),
            reader_username: "reader".to_string(),
            reader_password: "reader-secret".to_string(),
        };

        assert_eq!(
            build_webdav_url(&config, "libraries/logo/品牌 A/logo 1.png").unwrap(),
            "https://dav.example.com/dav/%E6%90%9E%E5%9B%BE%E9%B8%AD%20%E8%B5%84%E6%BA%90/libraries/logo/%E5%93%81%E7%89%8C%20A/logo%201.png"
        );
    }

    #[test]
    fn normalizes_remote_resource_center_manifests() {
        let templates = normalize_remote_templates(json!({
            "templates": [{
                "id": "poster-1",
                "name": "海报",
                "remoteDirPath": "poster-1",
                "filePaths": ["document.json"],
                "updatedAt": "2026-07-07"
            }]
        }))
        .unwrap();
        let logos = normalize_remote_logos(json!({
            "files": [{ "relativePath": "brands/a.svg", "displayName": "A" }]
        }))
        .unwrap();
        let fonts = normalize_remote_fonts(json!({
            "files": [
                { "relativePath": "Alibaba.ttf", "family": "Alibaba PuHuiTi 3.0" },
                { "relativePath": "readme.txt" }
            ]
        }))
        .unwrap();

        assert_eq!(templates[0].id, "poster-1");
        assert_eq!(templates[0].category, "设计模板");
        assert_eq!(logos[0].display_name, "A");
        assert_eq!(fonts.len(), 1);
        assert_eq!(fonts[0].family.as_deref(), Some("Alibaba PuHuiTi 3.0"));
    }
}
