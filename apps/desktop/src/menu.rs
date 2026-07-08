use serde::Deserialize;
use tauri::menu::{MenuBuilder, MenuItemBuilder, PredefinedMenuItem, Submenu, SubmenuBuilder};

#[derive(Deserialize)]
struct MenuGroup {
    label: String,
    items: Vec<MenuEntry>,
}

#[derive(Deserialize)]
struct MenuEntry {
    #[serde(default)]
    r#type: Option<String>,
    id: Option<String>,
    label: Option<String>,
    #[serde(rename = "accelerator")]
    accelerator: Option<String>,
    #[serde(default)]
    sub: Vec<MenuEntry>,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum AppMenuProfile {
    Workbench,
    AiStudio,
    Editor,
}

impl AppMenuProfile {
    fn from_str(value: &str) -> Self {
        match value {
            "ai-studio" => Self::AiStudio,
            "editor" => Self::Editor,
            _ => Self::Workbench,
        }
    }
}

fn build_submenu<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    label: &str,
    items: &[MenuEntry],
) -> tauri::Result<Submenu<R>> {
    let mut builder = SubmenuBuilder::new(app, label);

    for entry in items {
        if entry.r#type.as_deref() == Some("separator") {
            builder = builder.separator();
            continue;
        }

        let label = entry.label.as_deref().unwrap_or_default();
        if !entry.sub.is_empty() {
            let submenu = build_submenu(app, label, &entry.sub)?;
            builder = builder.item(&submenu);
            continue;
        }

        if entry.id.as_deref() == Some("paste") {
            builder = builder.item(&PredefinedMenuItem::paste(app, Some(label))?);
            continue;
        }

        let mut item = MenuItemBuilder::new(label);
        if let Some(id) = &entry.id {
            item = item.id(id);
        }
        if let Some(accelerator) = &entry.accelerator {
            item = item.accelerator(accelerator);
        }
        builder = builder.item(&item.build(app)?);
    }

    builder.build()
}

fn build_edit_menu<R: tauri::Runtime>(app: &tauri::AppHandle<R>) -> tauri::Result<Submenu<R>> {
    SubmenuBuilder::new(app, "编辑")
        .item(
            &MenuItemBuilder::new("剪切")
                .id("cut")
                .accelerator("CmdOrCtrl+X")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::new("复制")
                .id("copy")
                .accelerator("CmdOrCtrl+C")
                .build(app)?,
        )
        .item(&PredefinedMenuItem::paste(app, Some("粘贴"))?)
        .item(
            &MenuItemBuilder::new("全选")
                .id("selection.selectAll")
                .accelerator("CmdOrCtrl+A")
                .build(app)?,
        )
        .build()
}

fn build_editor_menus<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
) -> tauri::Result<Vec<Submenu<R>>> {
    let groups: Vec<MenuGroup> =
        serde_json::from_str(include_str!("../../editor/desktop/generated/menu.json"))?;
    groups
        .iter()
        .map(|group| build_submenu(app, &group.label, &group.items))
        .collect()
}

fn build_simple_menu<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    label: &str,
    items: &[(&str, &str)],
) -> tauri::Result<Submenu<R>> {
    let mut builder = SubmenuBuilder::new(app, label);
    for (id, item_label) in items {
        builder = builder.item(&MenuItemBuilder::new(*item_label).id(*id).build(app)?);
    }
    builder.build()
}

fn build_simple_menu_with_accelerators<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    label: &str,
    items: &[(&str, &str, Option<&str>)],
) -> tauri::Result<Submenu<R>> {
    let mut builder = SubmenuBuilder::new(app, label);
    for (id, item_label, accelerator) in items {
        let mut item = MenuItemBuilder::new(*item_label).id(*id);
        if let Some(accelerator) = accelerator {
            item = item.accelerator(*accelerator);
        }
        builder = builder.item(&item.build(app)?);
    }
    builder.build()
}

fn build_ai_studio_menus<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
) -> tauri::Result<Vec<Submenu<R>>> {
    Ok(vec![
        build_simple_menu(
            app,
            "文件",
            &[
                ("ai-studio.new-project", "新建项目"),
                ("ai-studio.import-canvas", "导入画布"),
                ("ai-studio.export-canvas", "导出画布"),
            ],
        )?,
        build_edit_menu(app)?,
        build_simple_menu(
            app,
            "视图",
            &[
                ("ai-studio.zoom-in", "放大"),
                ("ai-studio.zoom-out", "缩小"),
                ("ai-studio.zoom-fit", "适应画布"),
            ],
        )?,
        build_simple_menu(
            app,
            "Agent",
            &[
                ("ai-studio.toggle-agent", "显示或隐藏 Agent"),
                ("ai-studio.new-chat", "新建对话"),
            ],
        )?,
    ])
}

fn build_workbench_menus<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
) -> tauri::Result<Vec<Submenu<R>>> {
    Ok(vec![
        build_simple_menu(
            app,
            "文件",
            &[
                ("workbench.open-ai-studio", "打开 AI Studio"),
                ("workbench.open-editor", "打开模板编辑器"),
            ],
        )?,
        build_simple_menu_with_accelerators(
            app,
            "视图",
            &[
                ("workbench.home", "工作台", None),
                ("workbench.resources", "资源中心", None),
                ("workbench.settings", "全局设置", None),
                ("workbench.reload", "重新载入", Some("CmdOrCtrl+R")),
            ],
        )?,
    ])
}

fn build_profile_menus<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    profile: AppMenuProfile,
) -> tauri::Result<Vec<Submenu<R>>> {
    match profile {
        AppMenuProfile::AiStudio => build_ai_studio_menus(app),
        AppMenuProfile::Editor => build_editor_menus(app),
        AppMenuProfile::Workbench => build_workbench_menus(app),
    }
}

fn set_app_menu<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    profile: AppMenuProfile,
) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    let app_menu = SubmenuBuilder::new(app, "搞图鸭")
        .item(&PredefinedMenuItem::about(app, Some("关于搞图鸭"), None)?)
        .separator()
        .item(&PredefinedMenuItem::services(app, Some("服务"))?)
        .separator()
        .item(&PredefinedMenuItem::hide(app, Some("隐藏搞图鸭"))?)
        .item(&PredefinedMenuItem::hide_others(app, Some("隐藏其他"))?)
        .item(&PredefinedMenuItem::show_all(app, Some("全部显示"))?)
        .separator()
        .item(&PredefinedMenuItem::quit(app, Some("退出搞图鸭"))?)
        .build()?;

    let profile_menus = build_profile_menus(app, profile)?;
    let mut builder = MenuBuilder::new(app);

    #[cfg(target_os = "macos")]
    {
        builder = builder.item(&app_menu);
    }

    for menu in &profile_menus {
        builder = builder.item(menu);
    }

    app.set_menu(builder.build()?)?;
    Ok(())
}

pub fn install_app_menu<R: tauri::Runtime>(app: &mut tauri::App<R>) -> tauri::Result<()> {
    let handle = app.handle().clone();
    set_app_menu(&handle, AppMenuProfile::Workbench)
}

#[tauri::command]
pub fn set_active_app_menu(app: tauri::AppHandle, profile: String) -> Result<(), String> {
    set_app_menu(&app, AppMenuProfile::from_str(&profile)).map_err(|error| error.to_string())
}
