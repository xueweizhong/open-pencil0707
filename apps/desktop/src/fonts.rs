use crate::desktop_runtime::{configured_directory, resolve_inside_directory, DirectoryKey};
use font_kit::{handle::Handle, properties::Style, source::SystemSource};
use serde::Serialize;
use serde_json::Value;
use std::{
    collections::{BTreeMap, HashSet},
    fs,
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock},
};
use tauri::AppHandle;
use tokio::sync::Mutex as AsyncMutex;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct FontFamily {
    family: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    display_name: Option<String>,
    styles: Vec<String>,
}

static FONT_CACHE: OnceLock<Mutex<Option<Vec<FontFamily>>>> = OnceLock::new();
static FONT_BYTES_CACHE: OnceLock<Mutex<BTreeMap<String, Vec<u8>>>> = OnceLock::new();
static FONT_LOAD_QUEUE: OnceLock<AsyncMutex<()>> = OnceLock::new();

pub fn clear_font_runtime_cache() {
    if let Some(cache) = FONT_CACHE.get() {
        if let Ok(mut cache) = cache.lock() {
            *cache = None;
        }
    }
    if let Some(cache) = FONT_BYTES_CACHE.get() {
        if let Ok(mut cache) = cache.lock() {
            cache.clear();
        }
    }
}

fn font_cache() -> &'static Mutex<Option<Vec<FontFamily>>> {
    FONT_CACHE.get_or_init(|| Mutex::new(None))
}

fn font_bytes_cache() -> &'static Mutex<BTreeMap<String, Vec<u8>>> {
    FONT_BYTES_CACHE.get_or_init(|| Mutex::new(BTreeMap::new()))
}

fn font_load_queue() -> &'static AsyncMutex<()> {
    FONT_LOAD_QUEUE.get_or_init(|| AsyncMutex::new(()))
}

fn font_cache_key(family: &str, style: &str) -> String {
    format!("{family}\0{style}")
}

fn font_style_name(font: &font_kit::font::Font) -> String {
    let props = font.properties();
    let mut style = match props.weight.0 as i32 {
        0..=150 => "Thin",
        151..=250 => "ExtraLight",
        251..=350 => "Light",
        351..=450 => "Regular",
        451..=550 => "Medium",
        551..=650 => "SemiBold",
        651..=750 => "Bold",
        751..=850 => "ExtraBold",
        _ => "Black",
    }
    .to_string();
    if props.style == Style::Italic {
        style.push_str(" Italic");
    }
    style
}

fn enumerate_system_fonts() -> Vec<FontFamily> {
    let source = SystemSource::new();
    let mut families = Vec::new();
    if let Ok(family_names) = source.all_families() {
        for name in &family_names {
            if let Ok(handle) = source.select_family_by_name(name) {
                let styles = handle
                    .fonts()
                    .iter()
                    .filter_map(|font_handle| {
                        font_handle.load().ok().map(|font| font_style_name(&font))
                    })
                    .collect::<Vec<_>>();
                if !styles.is_empty() {
                    families.push(FontFamily {
                        family: name.clone(),
                        display_name: None,
                        styles,
                    });
                }
            }
        }
    }
    families.sort_by(|left, right| left.family.cmp(&right.family));
    families
}

fn is_supported_font_path(path: &Path) -> bool {
    path.extension()
        .and_then(|value| value.to_str())
        .map(|extension| {
            matches!(
                extension.to_ascii_lowercase().as_str(),
                "ttf" | "otf" | "ttc" | "otc"
            )
        })
        .unwrap_or(false)
}

fn collect_font_paths(root: &Path, paths: &mut Vec<PathBuf>) {
    let Ok(entries) = fs::read_dir(root) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_font_paths(&path, paths);
        } else if is_supported_font_path(&path) {
            paths.push(path);
        }
    }
}

fn managed_fonts_root(app: &AppHandle) -> Result<PathBuf, String> {
    let materials = configured_directory(app, DirectoryKey::Materials)?;
    resolve_inside_directory(&materials, "online/font")
}

fn managed_font_display_names(root: &Path) -> BTreeMap<String, String> {
    let index_path = root.join(".gaotuya-downloads.json");
    let Ok(raw) = fs::read_to_string(index_path) else {
        return BTreeMap::new();
    };
    let Ok(index) = serde_json::from_str::<Value>(&raw) else {
        return BTreeMap::new();
    };
    let Some(files) = index.get("files").and_then(Value::as_object) else {
        return BTreeMap::new();
    };
    files
        .iter()
        .filter_map(|(relative_path, metadata)| {
            let display_name = metadata
                .get("familyDisplayName")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|value| !value.is_empty())?;
            Some((relative_path.replace('\\', "/"), display_name.to_string()))
        })
        .collect()
}

fn read_managed_font_index(root: &Path) -> Option<Value> {
    let index_path = root.join(".gaotuya-downloads.json");
    let raw = fs::read_to_string(index_path).ok()?;
    serde_json::from_str::<Value>(&raw).ok()
}

fn managed_font_candidates_from_index(root: &Path, family: &str, style: &str) -> Vec<PathBuf> {
    let Some(index) = read_managed_font_index(root) else {
        return Vec::new();
    };
    let Some(files) = index.get("files").and_then(Value::as_object) else {
        return Vec::new();
    };
    files
        .iter()
        .filter_map(|(key, metadata)| {
            let indexed_family = metadata.get("family").and_then(Value::as_str)?;
            if indexed_family != family {
                return None;
            }
            let indexed_style = metadata
                .get("style")
                .and_then(Value::as_str)
                .unwrap_or("Regular");
            if indexed_style != style {
                return None;
            }
            let relative_path = metadata
                .get("relativePath")
                .and_then(Value::as_str)
                .unwrap_or(key);
            resolve_inside_directory(root, relative_path).ok()
        })
        .filter(|path| is_supported_font_path(path) && path.is_file())
        .collect()
}

fn enumerate_managed_fonts(app: &AppHandle) -> Vec<FontFamily> {
    let Ok(root) = managed_fonts_root(app) else {
        return Vec::new();
    };
    if let Some(indexed) = enumerate_managed_fonts_from_index(&root) {
        return indexed;
    }
    let display_names_by_path = managed_font_display_names(&root);
    let mut by_family: BTreeMap<String, (Option<String>, HashSet<String>)> = BTreeMap::new();
    let mut paths = Vec::new();
    collect_font_paths(&root, &mut paths);
    for path in paths {
        let Ok(font) = Handle::from_path(path.clone(), 0).load() else {
            continue;
        };
        let family = font.family_name();
        let relative_path = path
            .strip_prefix(&root)
            .ok()
            .and_then(|path| path.to_str())
            .map(|path| path.replace('\\', "/"));
        let display_name = relative_path
            .as_ref()
            .and_then(|relative_path| display_names_by_path.get(relative_path))
            .filter(|display_name| display_name.as_str() != family)
            .cloned();
        let entry = by_family
            .entry(family)
            .or_insert_with(|| (None, HashSet::new()));
        if entry.0.is_none() {
            entry.0 = display_name;
        }
        entry.1.insert(font_style_name(&font));
    }
    by_family
        .into_iter()
        .map(|(family, (display_name, styles))| {
            let mut styles = styles.into_iter().collect::<Vec<_>>();
            styles.sort();
            FontFamily {
                family,
                display_name,
                styles,
            }
        })
        .collect()
}

fn enumerate_managed_fonts_from_index(root: &Path) -> Option<Vec<FontFamily>> {
    let index = read_managed_font_index(root)?;
    let files = index.get("files").and_then(Value::as_object)?;
    let mut by_family: BTreeMap<String, (Option<String>, HashSet<String>)> = BTreeMap::new();
    for (key, metadata) in files {
        let family = metadata.get("family").and_then(Value::as_str)?.trim();
        if family.is_empty() {
            continue;
        }
        let relative_path = metadata
            .get("relativePath")
            .and_then(Value::as_str)
            .unwrap_or(key);
        let Ok(path) = resolve_inside_directory(root, relative_path) else {
            continue;
        };
        if !is_supported_font_path(&path) || !path.is_file() {
            continue;
        }
        let display_name = metadata
            .get("familyDisplayName")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|value| !value.is_empty() && *value != family)
            .map(ToOwned::to_owned);
        let style = metadata
            .get("style")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .unwrap_or("Regular");
        let entry = by_family
            .entry(family.to_string())
            .or_insert_with(|| (None, HashSet::new()));
        if entry.0.is_none() {
            entry.0 = display_name;
        }
        entry.1.insert(style.to_string());
    }
    if by_family.is_empty() {
        return None;
    }
    Some(
        by_family
            .into_iter()
            .map(|(family, (display_name, styles))| {
                let mut styles = styles.into_iter().collect::<Vec<_>>();
                styles.sort();
                FontFamily {
                    family,
                    display_name,
                    styles,
                }
            })
            .collect(),
    )
}

fn merge_font_families(
    system_fonts: Vec<FontFamily>,
    managed_fonts: Vec<FontFamily>,
) -> Vec<FontFamily> {
    let mut by_family: BTreeMap<String, (Option<String>, HashSet<String>)> = BTreeMap::new();
    for font in system_fonts.into_iter().chain(managed_fonts) {
        let entry = by_family
            .entry(font.family)
            .or_insert_with(|| (None, HashSet::new()));
        if entry.0.is_none() {
            entry.0 = font.display_name;
        }
        entry.1.extend(font.styles);
    }
    by_family
        .into_iter()
        .map(|(family, (display_name, styles))| {
            let mut styles = styles.into_iter().collect::<Vec<_>>();
            styles.sort();
            FontFamily {
                family,
                display_name,
                styles,
            }
        })
        .collect()
}

#[tauri::command]
pub async fn list_system_fonts(app: AppHandle) -> Vec<FontFamily> {
    let cached_system_fonts = font_cache().lock().ok().and_then(|cache| cache.clone());
    if let Some(cached) = cached_system_fonts {
        let managed_fonts =
            tauri::async_runtime::spawn_blocking(move || enumerate_managed_fonts(&app))
                .await
                .unwrap_or_default();
        return merge_font_families(cached, managed_fonts);
    }
    let system_fonts = tauri::async_runtime::spawn_blocking(enumerate_system_fonts)
        .await
        .unwrap_or_default();
    if let Ok(mut cache) = font_cache().lock() {
        *cache = Some(system_fonts.clone());
    }
    let managed_fonts = tauri::async_runtime::spawn_blocking(move || enumerate_managed_fonts(&app))
        .await
        .unwrap_or_default();
    merge_font_families(system_fonts, managed_fonts)
}

fn load_managed_font_blocking(app: AppHandle, family: &str, style: &str) -> Option<Vec<u8>> {
    let Ok(root) = managed_fonts_root(&app) else {
        return None;
    };
    for path in managed_font_candidates_from_index(&root, family, style) {
        if let Ok(bytes) = fs::read(path) {
            return Some(bytes);
        }
    }
    let mut paths = Vec::new();
    collect_font_paths(&root, &mut paths);
    for path in paths {
        let Ok(font) = Handle::from_path(path.clone(), 0).load() else {
            continue;
        };
        if font.family_name() == family && font_style_name(&font) == style {
            return fs::read(path).ok();
        }
    }
    None
}

fn load_system_font_blocking(family: String, style: String) -> Result<Vec<u8>, String> {
    let source = SystemSource::new();
    let family_handle = source
        .select_family_by_name(&family)
        .map_err(|e| format!("Font family not found: {e}"))?;
    let is_italic = style.contains("Italic");
    let weight_str = style.replace(" Italic", "");
    let weight = match weight_str.as_str() {
        "Thin" => font_kit::properties::Weight::THIN,
        "ExtraLight" => font_kit::properties::Weight::EXTRA_LIGHT,
        "Light" => font_kit::properties::Weight::LIGHT,
        "Regular" | "" => font_kit::properties::Weight::NORMAL,
        "Medium" => font_kit::properties::Weight::MEDIUM,
        "SemiBold" => font_kit::properties::Weight::SEMIBOLD,
        "Bold" => font_kit::properties::Weight::BOLD,
        "ExtraBold" => font_kit::properties::Weight::EXTRA_BOLD,
        "Black" => font_kit::properties::Weight::BLACK,
        _ => font_kit::properties::Weight::NORMAL,
    };
    let style_prop = if is_italic {
        font_kit::properties::Style::Italic
    } else {
        font_kit::properties::Style::Normal
    };

    for handle in family_handle.fonts() {
        if let Ok(font) = handle.load() {
            let props = font.properties();
            let w_diff = (props.weight.0 - weight.0).abs();
            if w_diff < 50.0 && props.style == style_prop {
                if let Some(data) = font.copy_font_data() {
                    return Ok((*data).clone());
                }
            }
        }
    }
    if let Some(handle) = family_handle.fonts().first() {
        if let Ok(font) = handle.load() {
            if let Some(data) = font.copy_font_data() {
                return Ok((*data).clone());
            }
        }
    }
    Err(format!("Could not load font {family} {style}"))
}

#[tauri::command]
pub async fn load_system_font(
    app: AppHandle,
    family: String,
    style: String,
) -> Result<Vec<u8>, String> {
    let cache_key = font_cache_key(&family, &style);
    if let Ok(cache) = font_bytes_cache().lock() {
        if let Some(bytes) = cache.get(&cache_key) {
            return Ok(bytes.clone());
        }
    }

    let _guard = font_load_queue().lock().await;
    if let Ok(cache) = font_bytes_cache().lock() {
        if let Some(bytes) = cache.get(&cache_key) {
            return Ok(bytes.clone());
        }
    }

    let bytes = tauri::async_runtime::spawn_blocking(move || {
        load_managed_font_blocking(app, &family, &style)
            .map(Ok)
            .unwrap_or_else(|| load_system_font_blocking(family, style))
    })
    .await
    .map_err(|e| format!("Font load task failed: {e}"))??;
    if let Ok(mut cache) = font_bytes_cache().lock() {
        cache.insert(cache_key, bytes.clone());
    }
    Ok(bytes)
}
