use crate::db;
use crate::models::*;
use crate::modules;
use crate::preview;
use crate::scanner;
use rusqlite::{params, Connection};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{Manager, State};
use uuid::Uuid;

pub struct AppState {
    pub db: Mutex<Connection>,
}

type CmdResult<T> = Result<T, String>;

fn lock<'a>(state: &'a State<'_, AppState>) -> Result<std::sync::MutexGuard<'a, Connection>, String> {
    state.db.lock().map_err(|e| e.to_string())
}

/// 安装目录：可执行文件（orderly.exe）所在的目录
pub fn install_dir(app: &tauri::AppHandle) -> PathBuf {
    std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.to_path_buf()))
        .or_else(|| app.path().app_data_dir().ok())
        .unwrap_or_default()
}

/// 项目资料默认根目录：安装目录下的 `projects`。
/// 如果安装目录不可写（例如装在 Program Files 且未提权），自动退回到本机应用数据目录下的 `projects`。
/// 返回 (根目录, 是否为安装目录下的默认位置)。
pub fn projects_root(app: &tauri::AppHandle) -> (PathBuf, bool) {
    let candidate = install_dir(app).join("projects");
    if std::fs::create_dir_all(&candidate).is_ok() {
        // 再探测一次写入权限，避免目录存在但只读的情况
        let probe = candidate.join(".orderly_write_test");
        if std::fs::write(&probe, b"ok").is_ok() {
            let _ = std::fs::remove_file(&probe);
            return (candidate, true);
        }
    }
    let fallback = app
        .path()
        .app_data_dir()
        .map(|d| d.join("projects"))
        .unwrap_or_else(|_| candidate.clone());
    let _ = std::fs::create_dir_all(&fallback);
    (fallback, false)
}

#[tauri::command]
pub fn list_projects(state: State<'_, AppState>) -> CmdResult<Vec<Project>> {
    let conn = lock(&state)?;
    db::list_projects(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn create_project(app: tauri::AppHandle, state: State<'_, AppState>, mut input: NewProject) -> CmdResult<Project> {
    if input.name.trim().is_empty() {
        return Err("项目名称不能为空".into());
    }
    // 没有手动关联文件夹时：自动在安装目录 projects 下创建「项目名」文件夹，作为项目资料默认存放位置
    if input.folders.is_empty() {
        let (root, _) = projects_root(&app);
        let dir = modules::create_project_dir(&root, &input.name).map_err(|e| format!("创建项目资料文件夹失败：{}", e))?;
        input.folders.push(dir.to_string_lossy().to_string());
    }
    let mut conn = lock(&state)?;
    let p = db::create_project(&mut conn, input).map_err(|e| e.to_string())?;
    // create a default theme so the canvas is never empty on the right side
    let _ = conn.execute(
        "INSERT INTO themes (id, project_id, name, color, created_at, sort) VALUES (?1, ?2, ?3, ?4, ?5, 0)",
        params![Uuid::new_v4().to_string(), p.id, "重点资料", "#f59e0b", db::now()],
    );
    Ok(p)
}

#[tauri::command]
pub fn update_project(state: State<'_, AppState>, project: Project) -> CmdResult<Project> {
    let conn = lock(&state)?;
    db::update_project(&conn, &project).map_err(|e| e.to_string())?;
    db::get_project(&conn, &project.id)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "项目不存在".to_string())
}

#[tauri::command]
pub fn delete_project(state: State<'_, AppState>, id: String) -> CmdResult<()> {
    let conn = lock(&state)?;
    db::delete_project(&conn, &id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn scan_project(state: State<'_, AppState>, id: String) -> CmdResult<ScanResult> {
    let (folders, finals, notes) = {
        let conn = lock(&state)?;
        let project = db::get_project(&conn, &id).map_err(|e| e.to_string())?.ok_or("项目不存在")?;
        (
            project.folders,
            db::version_finals(&conn, &id),
            db::notes_for(&conn, &id),
        )
    };
    let roots: Vec<PathBuf> = folders.into_iter().map(PathBuf::from).collect();
    Ok(scanner::scan(roots, finals, notes))
}

#[tauri::command]
pub fn set_version_final(
    state: State<'_, AppState>,
    project_id: String,
    group_key: String,
    final_path: String,
) -> CmdResult<ScanResult> {
    {
        let conn = lock(&state)?;
        conn.execute(
            "INSERT INTO version_finals (project_id, group_key, final_path, updated_at) VALUES (?1,?2,?3,?4)
             ON CONFLICT(project_id, group_key) DO UPDATE SET final_path = excluded.final_path, updated_at = excluded.updated_at",
            params![project_id, group_key, final_path, db::now()],
        )
        .map_err(|e| e.to_string())?;
    }
    scan_project(state, project_id)
}

#[tauri::command]
pub fn list_themes(state: State<'_, AppState>, project_id: String) -> CmdResult<Vec<Theme>> {
    let conn = lock(&state)?;
    db::list_themes(&conn, &project_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn create_theme(state: State<'_, AppState>, project_id: String, name: String, color: String) -> CmdResult<Vec<Theme>> {
    if name.trim().is_empty() {
        return Err("主题名称不能为空".into());
    }
    let conn = lock(&state)?;
    conn.execute(
        "INSERT INTO themes (id, project_id, name, color, created_at, sort) VALUES (?1,?2,?3,?4,?5, (SELECT COALESCE(MAX(sort),0)+1 FROM themes WHERE project_id=?2))",
        params![Uuid::new_v4().to_string(), project_id, name.trim(), color, db::now()],
    )
    .map_err(|e| e.to_string())?;
    db::list_themes(&conn, &project_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_theme(state: State<'_, AppState>, project_id: String, theme_id: String) -> CmdResult<Vec<Theme>> {
    let conn = lock(&state)?;
    conn.execute("DELETE FROM themes WHERE id = ?1 AND project_id = ?2", params![theme_id, project_id])
        .map_err(|e| e.to_string())?;
    db::list_themes(&conn, &project_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn add_to_theme(
    state: State<'_, AppState>,
    project_id: String,
    theme_id: String,
    path: String,
    name: String,
    kind: String,
) -> CmdResult<Vec<Theme>> {
    let conn = lock(&state)?;
    let exists: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM theme_items WHERE theme_id = ?1 AND path = ?2",
            params![theme_id, path],
            |r| r.get(0),
        )
        .unwrap_or(0);
    if exists == 0 {
        conn.execute(
            "INSERT INTO theme_items (id, theme_id, path, name, kind, created_at) VALUES (?1,?2,?3,?4,?5,?6)",
            params![Uuid::new_v4().to_string(), theme_id, path, name, kind, db::now()],
        )
        .map_err(|e| e.to_string())?;
    }
    db::list_themes(&conn, &project_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn remove_from_theme(state: State<'_, AppState>, project_id: String, theme_id: String, path: String) -> CmdResult<Vec<Theme>> {
    let conn = lock(&state)?;
    conn.execute("DELETE FROM theme_items WHERE theme_id = ?1 AND path = ?2", params![theme_id, path])
        .map_err(|e| e.to_string())?;
    db::list_themes(&conn, &project_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_note(state: State<'_, AppState>, project_id: String, ref_path: String, content: String) -> CmdResult<()> {
    let conn = lock(&state)?;
    if content.trim().is_empty() {
        conn.execute("DELETE FROM notes WHERE project_id = ?1 AND ref_path = ?2", params![project_id, ref_path])
            .map_err(|e| e.to_string())?;
    } else {
        conn.execute(
            "INSERT INTO notes (project_id, ref_path, content, updated_at) VALUES (?1,?2,?3,?4)
             ON CONFLICT(project_id, ref_path) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at",
            params![project_id, ref_path, content, db::now()],
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn get_notes(state: State<'_, AppState>, project_id: String) -> CmdResult<Vec<Note>> {
    let conn = lock(&state)?;
    db::list_notes(&conn, &project_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn preview_file(path: String) -> PreviewResult {
    preview::preview_file(Path::new(&path))
}

#[tauri::command]
pub fn search_files(state: State<'_, AppState>, query: String, project_id: Option<String>) -> CmdResult<Vec<SearchHit>> {
    let q = query.trim().to_lowercase();
    if q.is_empty() {
        return Ok(Vec::new());
    }
    let tokens: Vec<&str> = q.split_whitespace().collect();
    let (include, exclude): (Vec<&str>, Vec<&str>) = tokens.iter().partition(|t| !t.starts_with('!'));

    let projects = {
        let conn = lock(&state)?;
        db::list_projects(&conn).map_err(|e| e.to_string())?
    };
    let mut hits: Vec<SearchHit> = Vec::new();
    let mut visited = 0usize;
    for p in projects {
        if let Some(pid) = &project_id {
            if &p.id != pid {
                continue;
            }
        }
        for folder in &p.folders {
            let mut files = Vec::new();
            scanner::walk_files(Path::new(folder), &mut files);
            for f in files {
                visited += 1;
                if visited > 120_000 || hits.len() >= 150 {
                    break;
                }
                let name = f.file_name().and_then(|n| n.to_str()).unwrap_or("").to_string();
                let lower = name.to_lowercase();
                let full_lower = f.to_string_lossy().to_lowercase();
                if !include.iter().all(|t| full_lower.contains(t) || lower.contains(t)) {
                    continue;
                }
                if exclude.iter().any(|t| lower.contains(&t[1..])) {
                    continue;
                }
                let ext = f.extension().and_then(|e| e.to_str()).map(|s| s.to_lowercase()).unwrap_or_default();
                let meta = std::fs::metadata(&f).ok();
                hits.push(SearchHit {
                    project_id: p.id.clone(),
                    project_name: p.name.clone(),
                    path: f.to_string_lossy().to_string(),
                    name,
                    dir: f.parent().map(|d| d.to_string_lossy().to_string()).unwrap_or_default(),
                    size: meta.as_ref().map(|m| m.len()).unwrap_or(0),
                    mtime: meta
                        .as_ref()
                        .and_then(|m| m.modified().ok())
                        .map(db::unix_mtime)
                        .unwrap_or(0),
                    preview_kind: preview::preview_kind(&ext).to_string(),
                });
                if hits.len() >= 150 {
                    break;
                }
            }
        }
    }
    Ok(hits)
}

// ============================ 资料库 ============================

#[tauri::command]
pub fn get_library(state: State<'_, AppState>) -> CmdResult<LibraryData> {
    let conn = lock(&state)?;
    modules::library_data(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn add_library_items(state: State<'_, AppState>, paths: Vec<String>) -> CmdResult<LibraryData> {
    let conn = lock(&state)?;
    let (_, data) = modules::add_library_items(&conn, &paths)?;
    Ok(data)
}

#[tauri::command]
pub fn create_library_type(state: State<'_, AppState>, name: String, color: String) -> CmdResult<LibraryData> {
    let conn = lock(&state)?;
    modules::create_library_type(&conn, &name, &color)
}

#[tauri::command]
pub fn delete_library_type(state: State<'_, AppState>, id: String) -> CmdResult<LibraryData> {
    let conn = lock(&state)?;
    modules::delete_library_type(&conn, &id)
}

#[tauri::command]
pub fn update_library_item(state: State<'_, AppState>, patch: LibraryItemPatch) -> CmdResult<LibraryData> {
    let conn = lock(&state)?;
    modules::update_library_item(&conn, &patch)
}

#[tauri::command]
pub fn delete_library_item(state: State<'_, AppState>, id: String) -> CmdResult<LibraryData> {
    let conn = lock(&state)?;
    modules::delete_library_item(&conn, &id)
}

// ============================ 知识库 ============================

#[tauri::command]
pub fn get_kb(state: State<'_, AppState>) -> CmdResult<Vec<KbPage>> {
    let conn = lock(&state)?;
    modules::kb_list(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn create_kb_page(state: State<'_, AppState>, title: String, icon: String, content: String) -> CmdResult<KbPage> {
    let conn = lock(&state)?;
    modules::kb_create(&conn, &title, &icon, &content).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn update_kb_page(
    state: State<'_, AppState>,
    id: String,
    title: String,
    icon: String,
    content: String,
    save_version: bool,
) -> CmdResult<KbPage> {
    let conn = lock(&state)?;
    modules::kb_update(&conn, &id, &title, &icon, &content, save_version)
}

#[tauri::command]
pub fn get_kb_versions(state: State<'_, AppState>, page_id: String) -> CmdResult<Vec<KbVersion>> {
    let conn = lock(&state)?;
    modules::kb_versions(&conn, &page_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_kb_page(state: State<'_, AppState>, id: String) -> CmdResult<()> {
    let conn = lock(&state)?;
    modules::kb_delete(&conn, &id).map_err(|e| e.to_string())
}

// ============================ 待办 ============================

#[tauri::command]
pub fn list_todos(state: State<'_, AppState>) -> CmdResult<Vec<Todo>> {
    let conn = lock(&state)?;
    modules::todo_list(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn create_todo(
    state: State<'_, AppState>,
    title: String,
    owner: String,
    due_date: String,
    project_id: String,
    note: String,
) -> CmdResult<Todo> {
    let conn = lock(&state)?;
    modules::todo_create(&conn, &title, &owner, &due_date, &project_id, &note)
}

#[tauri::command]
pub fn update_todo(state: State<'_, AppState>, todo: Todo) -> CmdResult<Todo> {
    let conn = lock(&state)?;
    modules::todo_update(&conn, &todo)
}

#[tauri::command]
pub fn toggle_todo(state: State<'_, AppState>, id: String, done: bool) -> CmdResult<Todo> {
    let conn = lock(&state)?;
    modules::todo_toggle(&conn, &id, done)
}

#[tauri::command]
pub fn delete_todo(state: State<'_, AppState>, id: String) -> CmdResult<()> {
    let conn = lock(&state)?;
    modules::todo_delete(&conn, &id).map_err(|e| e.to_string())
}

// ============================ 头脑风暴画布 ============================

#[tauri::command]
pub fn brainstorm_list(state: State<'_, AppState>) -> CmdResult<Vec<BrainstormBoardMeta>> {
    let conn = lock(&state)?;
    modules::brainstorm_list(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn brainstorm_get(state: State<'_, AppState>, id: String) -> CmdResult<Option<BrainstormBoard>> {
    let conn = lock(&state)?;
    modules::brainstorm_get(&conn, &id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn brainstorm_create(state: State<'_, AppState>, title: String, content: String) -> CmdResult<BrainstormBoard> {
    let conn = lock(&state)?;
    modules::brainstorm_create(&conn, &title, &content)
}

#[tauri::command]
pub fn brainstorm_update(state: State<'_, AppState>, id: String, title: String, content: String) -> CmdResult<BrainstormBoard> {
    let conn = lock(&state)?;
    modules::brainstorm_update(&conn, &id, &title, &content)
}

#[tauri::command]
pub fn brainstorm_delete(state: State<'_, AppState>, id: String) -> CmdResult<()> {
    let conn = lock(&state)?;
    modules::brainstorm_delete(&conn, &id).map_err(|e| e.to_string())
}

// ============================ 甘特图任务 ============================

#[tauri::command]
pub fn gantt_list(state: State<'_, AppState>, project_id: String) -> CmdResult<Vec<GanttTask>> {
    let conn = lock(&state)?;
    modules::gantt_list(&conn, &project_id).map_err(|e| e.to_string())
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn gantt_create(
    state: State<'_, AppState>,
    project_id: String,
    title: String,
    owner: String,
    start_date: String,
    end_date: String,
    progress: i64,
    is_milestone: bool,
) -> CmdResult<GanttTask> {
    let conn = lock(&state)?;
    modules::gantt_create(&conn, &project_id, &title, &owner, &start_date, &end_date, progress, is_milestone)
}

#[tauri::command]
pub fn gantt_update(state: State<'_, AppState>, task: GanttTask) -> CmdResult<GanttTask> {
    let conn = lock(&state)?;
    modules::gantt_update(&conn, &task)
}

#[tauri::command]
pub fn gantt_delete(state: State<'_, AppState>, id: String) -> CmdResult<()> {
    let conn = lock(&state)?;
    modules::gantt_delete(&conn, &id).map_err(|e| e.to_string())
}

// ============================ 评审记录 ============================

#[tauri::command]
pub fn list_reviews(state: State<'_, AppState>, project_id: String) -> CmdResult<Vec<Review>> {
    let conn = lock(&state)?;
    modules::review_list(&conn, &project_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_review(state: State<'_, AppState>, input: ReviewInput) -> CmdResult<Review> {
    let conn = lock(&state)?;
    modules::review_save(&conn, &input)
}

#[tauri::command]
pub fn delete_review(state: State<'_, AppState>, id: String) -> CmdResult<()> {
    let conn = lock(&state)?;
    modules::review_delete(&conn, &id).map_err(|e| e.to_string())
}

// ============================ 项目台账导出 ============================

/// 生成项目台账 Markdown 并写入指定路径（UTF-8）。返回写入的路径。
#[tauri::command]
pub fn export_project_ledger(state: State<'_, AppState>, project_id: String, path: String) -> CmdResult<String> {
    let md = {
        let conn = lock(&state)?;
        modules::project_ledger(&conn, &project_id)?
    };
    let p = PathBuf::from(&path);
    if let Some(parent) = p.parent() {
        if !parent.as_os_str().is_empty() {
            let _ = std::fs::create_dir_all(parent);
        }
    }
    std::fs::write(&p, md.as_bytes()).map_err(|e| format!("写入台账文件失败：{}", e))?;
    Ok(path)
}

// ============================ 资料库互存 ============================

/// 把项目里的文件复制一份存入资料库（数据目录下的 library 文件夹），同一来源已存档则复用。
#[tauri::command]
pub fn store_file_to_library(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    path: String,
    source_label: String,
) -> CmdResult<LibraryStoreResult> {
    let dest_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("library");
    let conn = lock(&state)?;
    let (item_id, title, deduped) = modules::store_library_copy(&conn, &path, &dest_dir, &source_label)?;
    let data = modules::library_data(&conn).map_err(|e| e.to_string())?;
    let dest_path = data
        .items
        .iter()
        .find(|i| i.id == item_id)
        .map(|i| i.file_path.clone())
        .unwrap_or_default();
    Ok(LibraryStoreResult { data, item_id, title, dest_path, deduped })
}

/// 把资料作为引用加入项目的「资料库引用」主题（不移动 / 复制原文件）。
#[tauri::command]
pub fn link_library_to_project(
    state: State<'_, AppState>,
    item_id: String,
    project_id: String,
) -> CmdResult<LinkToProjectResult> {
    let conn = lock(&state)?;
    modules::link_library_item_to_project(&conn, &item_id, &project_id)
}

// ============================ Git 仓库状态 ============================

#[tauri::command]
pub fn get_git_info(state: State<'_, AppState>, project_id: String) -> CmdResult<GitInfo> {
    let folders = {
        let conn = lock(&state)?;
        db::get_project(&conn, &project_id)
            .map_err(|e| e.to_string())?
            .map(|p| p.folders)
            .unwrap_or_default()
    };
    Ok(crate::gitinfo::git_info(&folders))
}

// ============================ 在资源管理器中定位 / 打开 ============================

/// 在系统文件管理器中选中文件 / 文件夹。返回空字符串表示正常；非空字符串为降级打开上级目录时的提示。
#[tauri::command]
pub fn reveal_in_explorer(path: String) -> CmdResult<String> {
    crate::explorer::reveal_in_explorer(&path)
}

/// 直接打开文件夹内容（传入文件时定位该文件）。返回非空字符串表示带提示的降级结果。
#[tauri::command]
pub fn open_in_explorer(path: String) -> CmdResult<String> {
    crate::explorer::open_in_explorer(&path)
}

// ============================ 应用信息 ============================

#[tauri::command]
pub fn get_app_info(app: tauri::AppHandle, state: State<'_, AppState>) -> CmdResult<AppInfo> {
    let conn = lock(&state)?;
    let data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let db_path = data_dir.join("orderly.db");
    let db_size = std::fs::metadata(&db_path).map(|m| m.len()).unwrap_or(0);
    let count = |table: &str| -> i64 {
        conn.query_row(&format!("SELECT COUNT(*) FROM {}", table), [], |r| r.get(0))
            .unwrap_or(0)
    };
    let install = install_dir(&app);
    let (root, root_is_default) = projects_root(&app);
    Ok(AppInfo {
        data_dir: data_dir.to_string_lossy().to_string(),
        db_path: db_path.to_string_lossy().to_string(),
        db_size,
        install_dir: install.to_string_lossy().to_string(),
        projects_root: root.to_string_lossy().to_string(),
        projects_root_default: root_is_default,
        projects: count("projects"),
        library_items: count("library_items"),
        kb_pages: count("kb_pages"),
        todos: count("todos"),
        reports: count("reports"),
        brainstorm_boards: count("brainstorm_boards"),
        version: env!("CARGO_PKG_VERSION").to_string(),
    })
}

// ============================ 日报 / 周报 ============================

#[tauri::command]
pub fn list_reports(state: State<'_, AppState>, project_id: String) -> CmdResult<Vec<Report>> {
    let conn = lock(&state)?;
    modules::report_list(&conn, &project_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn open_report(
    state: State<'_, AppState>,
    project_id: String,
    kind: String,
    report_date: String,
    author: String,
) -> CmdResult<Report> {
    let conn = lock(&state)?;
    modules::report_open(&conn, &project_id, &kind, &report_date, &author)
}

#[tauri::command]
pub fn update_report(
    state: State<'_, AppState>,
    id: String,
    author: String,
    done: String,
    plan: String,
    issues: String,
) -> CmdResult<Report> {
    let conn = lock(&state)?;
    modules::report_update(&conn, &id, &author, &done, &plan, &issues)
}

#[tauri::command]
pub fn delete_report(state: State<'_, AppState>, id: String) -> CmdResult<()> {
    let conn = lock(&state)?;
    modules::report_delete(&conn, &id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn suggest_report_todos(
    state: State<'_, AppState>,
    project_id: String,
    kind: String,
    report_date: String,
) -> CmdResult<ReportSuggestion> {
    let conn = lock(&state)?;
    modules::report_suggest_todos(&conn, &project_id, &kind, &report_date)
}

#[tauri::command]
pub fn read_text_file(path: String) -> CmdResult<String> {
    preview::read_text_file(Path::new(&path), 8 * 1024 * 1024)
}
