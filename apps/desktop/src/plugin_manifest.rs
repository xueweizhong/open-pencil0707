use serde::Serialize;
use serde_json::Value;

const PLUGIN_CAPABILITIES: &[&str] = &[
    "document.read",
    "document.write",
    "document.replacementFields",
    "templates.read",
    "logoLibrary.read",
    "assets.read",
    "export.image",
    "notifications.show",
];

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
pub struct PluginEntry {
    pub main: String,
    #[serde(rename = "devUrl")]
    pub dev_url: Option<String>,
}

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
pub struct PluginWindow {
    pub width: u32,
    pub height: u32,
    pub resizable: bool,
}

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
pub struct PluginManifest {
    pub id: String,
    pub name: String,
    pub version: String,
    pub description: Option<String>,
    pub entry: PluginEntry,
    pub icon: Option<String>,
    pub capabilities: Vec<String>,
    pub window: PluginWindow,
}

pub fn parse_plugin_manifest(
    plugin_folder_name: &str,
    raw: Value,
) -> Result<PluginManifest, String> {
    let object = raw
        .as_object()
        .ok_or_else(|| "plugin.json 必须是对象。".to_string())?;
    let id = read_string(object.get("id")).ok_or_else(|| "插件 id 不能为空。".to_string())?;
    if !is_valid_plugin_id(&id) {
        return Err("插件 id 只能包含小写字母、数字和短横线。".to_string());
    }
    if id != plugin_folder_name {
        return Err("插件 id 必须等于插件目录名。".to_string());
    }

    let name = read_string(object.get("name")).ok_or_else(|| "插件 name 不能为空。".to_string())?;
    let version = read_string(object.get("version"))
        .ok_or_else(|| "插件 version 必须是 semver，例如 0.1.0。".to_string())?;
    if !is_semver(&version) {
        return Err("插件 version 必须是 semver，例如 0.1.0。".to_string());
    }

    let entry = object
        .get("entry")
        .and_then(Value::as_object)
        .ok_or_else(|| "插件 entry 必须是对象。".to_string())?;
    let main = read_string(entry.get("main"))
        .ok_or_else(|| "entry.main 不是安全相对路径。".to_string())?;
    if !is_safe_relative_path(&main) {
        return Err("entry.main 不是安全相对路径。".to_string());
    }
    let dev_url = read_string(entry.get("devUrl"));
    if let Some(dev_url) = dev_url.as_deref() {
        if !is_local_dev_url(dev_url) {
            return Err("entry.devUrl 只能指向本机开发服务。".to_string());
        }
    }

    let capabilities = object
        .get("capabilities")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .map(|item| {
                    let capability = item
                        .as_str()
                        .ok_or_else(|| format!("未知插件能力：{item}"))?
                        .trim()
                        .to_string();
                    if PLUGIN_CAPABILITIES.contains(&capability.as_str()) {
                        Ok(capability)
                    } else {
                        Err(format!("未知插件能力：{capability}"))
                    }
                })
                .collect::<Result<Vec<_>, String>>()
        })
        .transpose()?
        .unwrap_or_default();

    let ui = object.get("ui").and_then(Value::as_object);
    let icon = ui.and_then(|ui| read_string(ui.get("icon")));
    let window = ui
        .and_then(|ui| ui.get("window"))
        .and_then(Value::as_object);

    Ok(PluginManifest {
        id,
        name,
        version,
        description: read_string(object.get("description")),
        entry: PluginEntry { main, dev_url },
        icon,
        capabilities,
        window: PluginWindow {
            width: window
                .and_then(|window| window.get("width"))
                .and_then(Value::as_u64)
                .and_then(|value| u32::try_from(value).ok())
                .unwrap_or(1280),
            height: window
                .and_then(|window| window.get("height"))
                .and_then(Value::as_u64)
                .and_then(|value| u32::try_from(value).ok())
                .unwrap_or(860),
            resizable: window
                .and_then(|window| window.get("resizable"))
                .and_then(Value::as_bool)
                .unwrap_or(true),
        },
    })
}

fn read_string(value: Option<&Value>) -> Option<String> {
    value
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
}

fn is_valid_plugin_id(value: &str) -> bool {
    if value.is_empty() || value.starts_with('-') || value.ends_with('-') {
        return false;
    }
    let mut previous_dash = false;
    for character in value.chars() {
        let valid =
            character.is_ascii_lowercase() || character.is_ascii_digit() || character == '-';
        if !valid || (character == '-' && previous_dash) {
            return false;
        }
        previous_dash = character == '-';
    }
    true
}

fn is_semver(value: &str) -> bool {
    let core = value.split_once(['-', '+']).map_or(value, |(core, _)| core);
    let parts = core.split('.').collect::<Vec<_>>();
    parts.len() == 3
        && parts.iter().all(|part| {
            !part.is_empty() && part.chars().all(|character| character.is_ascii_digit())
        })
}

fn is_safe_relative_path(value: &str) -> bool {
    !value.starts_with('/')
        && value.split('/').all(|segment| {
            !segment.is_empty() && segment != "." && segment != ".." && !segment.contains('\\')
        })
}

fn is_local_dev_url(value: &str) -> bool {
    let Ok(url) = reqwest::Url::parse(value) else {
        return false;
    };
    matches!(url.scheme(), "http" | "https")
        && matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "::1"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn parses_valid_plugin_manifest() {
        let manifest = parse_plugin_manifest(
            "logo-helper",
            json!({
                "id": "logo-helper",
                "name": "Logo 助手",
                "version": "0.1.0",
                "entry": { "main": "dist/index.html", "devUrl": "http://localhost:5173" },
                "ui": { "window": { "width": 900, "height": 700, "resizable": false } },
                "capabilities": ["logoLibrary.read", "assets.read"]
            }),
        )
        .unwrap();

        assert_eq!(manifest.id, "logo-helper");
        assert_eq!(manifest.entry.main, "dist/index.html");
        assert_eq!(manifest.window.width, 900);
        assert_eq!(
            manifest.capabilities,
            vec!["logoLibrary.read", "assets.read"]
        );
    }

    #[test]
    fn rejects_manifest_with_path_escape() {
        let error = parse_plugin_manifest(
            "bad-plugin",
            json!({
                "id": "bad-plugin",
                "name": "坏插件",
                "version": "0.1.0",
                "entry": { "main": "../index.html" },
                "capabilities": []
            }),
        )
        .unwrap_err();

        assert!(error.contains("entry.main"));
    }

    #[test]
    fn rejects_non_local_dev_url() {
        let error = parse_plugin_manifest(
            "bad-plugin",
            json!({
                "id": "bad-plugin",
                "name": "坏插件",
                "version": "0.1.0",
                "entry": { "main": "index.html", "devUrl": "https://example.com" },
                "capabilities": []
            }),
        )
        .unwrap_err();

        assert!(error.contains("entry.devUrl"));
    }
}
