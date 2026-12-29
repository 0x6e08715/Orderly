mod commands;
pub mod db;
pub mod explorer;
pub mod gitinfo;
pub mod models;
pub mod modules;
pub mod preview;
pub mod scanner;
pub mod watcher;

use commands::AppState;
use std::sync::Mutex;
use tauri::menu::{MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder};
use tauri::{Emitter, Manager};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        // Native menu bar: every main command is reachable from the menu (desktop HIG),
        // with standard shortcuts (⌘0 总览 / ⌘N / ⌘R / ⌘K / ⌘1…6 / ⌘Q). Events are forwarded to the webview.
        .menu(|handle| {
            let about = MenuItemBuilder::with_id("about", "关于 Orderly").build(handle)?;
            let settings = MenuItemBuilder::with_id("settings", "设置…").build(handle)?;
            let quit = MenuItemBuilder::with_id("quit", "退出 Orderly")
                .accelerator("CmdOrCtrl+Q")
                .build(handle)?;
            let app_menu = SubmenuBuilder::new(handle, "Orderly")
                .item(&about)
                .item(&PredefinedMenuItem::separator(handle)?)
                .item(&settings)
                .item(&PredefinedMenuItem::separator(handle)?)
                .item(&quit)
                .build()?;

            let new_project = MenuItemBuilder::with_id("new-project", "新建项目")
                .accelerator("CmdOrCtrl+N")
                .build(handle)?;
            let refresh = MenuItemBuilder::with_id("refresh", "刷新")
                .accelerator("CmdOrCtrl+R")
                .build(handle)?;
            let back = MenuItemBuilder::with_id("back", "返回项目列表")
                .accelerator("CmdOrCtrl+Shift+W")
                .build(handle)?;
            let file_menu = SubmenuBuilder::new(handle, "文件")
                .item(&new_project)
                .item(&refresh)
                .item(&PredefinedMenuItem::separator(handle)?)
                .item(&back)
                .build()?;

            let m_overview = MenuItemBuilder::with_id("mod-overview", "总览")
                .accelerator("CmdOrCtrl+0")
                .build(handle)?;
            let m_projects = MenuItemBuilder::with_id("mod-projects", "项目")
                .accelerator("CmdOrCtrl+1")
                .build(handle)?;
            let m_todos = MenuItemBuilder::with_id("mod-todos", "待办")
                .accelerator("CmdOrCtrl+2")
                .build(handle)?;
            let m_knowledge = MenuItemBuilder::with_id("mod-knowledge", "知识库")
                .accelerator("CmdOrCtrl+3")
                .build(handle)?;
            let m_library = MenuItemBuilder::with_id("mod-library", "资料库")
                .accelerator("CmdOrCtrl+4")
                .build(handle)?;
            let m_brainstorm = MenuItemBuilder::with_id("mod-brainstorm", "头脑风暴")
                .accelerator("CmdOrCtrl+5")
                .build(handle)?;
            let m_gantt = MenuItemBuilder::with_id("mod-gantt", "甘特图")
                .accelerator("CmdOrCtrl+6")
                .build(handle)?;
            let search = MenuItemBuilder::with_id("search", "搜索")
                .accelerator("CmdOrCtrl+K")
                .build(handle)?;
            let t_system = MenuItemBuilder::with_id("theme-system", "跟随系统").build(handle)?;
            let t_light = MenuItemBuilder::with_id("theme-light", "浅色").build(handle)?;
            let t_dark = MenuItemBuilder::with_id("theme-dark", "深色").build(handle)?;
            let appearance = SubmenuBuilder::new(handle, "外观")
                .item(&t_system)
                .item(&t_light)
                .item(&t_dark)
                .build()?;
            let view_menu = SubmenuBuilder::new(handle, "显示")
                .item(&m_overview)
                .item(&m_projects)
                .item(&m_brainstorm)
                .item(&m_gantt)
                .item(&m_todos)
                .item(&m_knowledge)
                .item(&m_library)
                .item(&PredefinedMenuItem::separator(handle)?)
                .item(&search)
                .item(&PredefinedMenuItem::separator(handle)?)
                .item(&appearance)
                .build()?;

            let help_settings = MenuItemBuilder::with_id("settings-help", "设置与数据…").build(handle)?;
            let help_menu = SubmenuBuilder::new(handle, "帮助").item(&help_settings).build()?;

            MenuBuilder::new(handle)
                .item(&app_menu)
                .item(&file_menu)
                .item(&view_menu)
                .item(&help_menu)
                .build()
        })
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();
            if id == "quit" {
                app.exit(0);
                return;
            }
            let payload = if id == "settings-help" { "settings" } else { id };
            let _ = app.emit("app-menu", payload.to_string());
        })
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir).ok();
            let conn = db::open(&dir.join("orderly.db"))?;
            app.manage(AppState { db: Mutex::new(conn) });
            // 每 4 秒检查一次项目文件夹是否有变化，有变化就通知前端自动刷新
            watcher::spawn(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_projects,
            commands::create_project,
            commands::update_project,
            commands::delete_project,
            commands::scan_project,
            commands::set_version_final,
            commands::list_themes,
            commands::create_theme,
            commands::delete_theme,
            commands::add_to_theme,
            commands::remove_from_theme,
            commands::set_note,
            commands::get_notes,
            commands::preview_file,
            commands::search_files,
            // 资料库
            commands::get_library,
            commands::add_library_items,
            commands::create_library_type,
            commands::delete_library_type,
            commands::update_library_item,
            commands::delete_library_item,
            // 知识库
            commands::get_kb,
            commands::create_kb_page,
            commands::update_kb_page,
            commands::get_kb_versions,
            commands::delete_kb_page,
            // 待办
            commands::list_todos,
            commands::create_todo,
            commands::update_todo,
            commands::toggle_todo,
            commands::delete_todo,
            // 日报 / 周报
            commands::list_reports,
            commands::open_report,
            commands::update_report,
            commands::delete_report,
            commands::suggest_report_todos,
            // 头脑风暴画布
            commands::brainstorm_list,
            commands::brainstorm_get,
            commands::brainstorm_create,
            commands::brainstorm_update,
            commands::brainstorm_delete,
            // 甘特图
            commands::gantt_list,
            commands::gantt_create,
            commands::gantt_update,
            commands::gantt_delete,
            // 评审记录
            commands::list_reviews,
            commands::save_review,
            commands::delete_review,
            // 项目台账导出
            commands::export_project_ledger,
            // 资料库互存
            commands::store_file_to_library,
            commands::link_library_to_project,
            // Git 仓库状态
            commands::get_git_info,
            // 在资源管理器中定位 / 打开
            commands::reveal_in_explorer,
            commands::open_in_explorer,
            // 应用信息
            commands::get_app_info,
            commands::read_text_file,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Orderly");
}
