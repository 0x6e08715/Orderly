use crate::models::{FsNode, NewProject, Note, Project, Theme};
use chrono::Local;
use rusqlite::{params, Connection, OptionalExtension, Row};
use std::collections::HashMap;
use uuid::Uuid;

pub fn now() -> String {
    Local::now().format("%Y-%m-%d %H:%M:%S").to_string()
}

pub fn open(path: &std::path::Path) -> rusqlite::Result<Connection> {
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let conn = Connection::open(path)?;
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA foreign_keys = ON;
         CREATE TABLE IF NOT EXISTS projects (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            client TEXT NOT NULL DEFAULT '',
            code TEXT NOT NULL DEFAULT '',
            location TEXT NOT NULL DEFAULT '',
            owner TEXT NOT NULL DEFAULT '',
            industry TEXT NOT NULL DEFAULT '',
            stage TEXT NOT NULL DEFAULT '',
            progress INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT '',
            start_date TEXT NOT NULL DEFAULT '',
            due_date TEXT NOT NULL DEFAULT '',
            color TEXT NOT NULL DEFAULT '#007aff',
            description TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS project_folders (
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            path TEXT NOT NULL,
            sort INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (project_id, path)
         );
         CREATE TABLE IF NOT EXISTS themes (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            name TEXT NOT NULL,
            color TEXT NOT NULL DEFAULT '#f59e0b',
            created_at TEXT NOT NULL,
            sort INTEGER NOT NULL DEFAULT 0
         );
         CREATE TABLE IF NOT EXISTS theme_items (
            id TEXT PRIMARY KEY,
            theme_id TEXT NOT NULL REFERENCES themes(id) ON DELETE CASCADE,
            path TEXT NOT NULL,
            name TEXT NOT NULL,
            kind TEXT NOT NULL DEFAULT 'file',
            created_at TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS notes (
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            ref_path TEXT NOT NULL,
            content TEXT NOT NULL DEFAULT '',
            updated_at TEXT NOT NULL,
            PRIMARY KEY (project_id, ref_path)
         );
         CREATE TABLE IF NOT EXISTS version_finals (
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            group_key TEXT NOT NULL,
            final_path TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            PRIMARY KEY (project_id, group_key)
         );
         CREATE TABLE IF NOT EXISTS tasks (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            owner TEXT NOT NULL DEFAULT '',
            due_date TEXT NOT NULL DEFAULT '',
            done INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS library_types (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            color TEXT NOT NULL DEFAULT '#64748b',
            sort INTEGER NOT NULL DEFAULT 0
         );
         CREATE TABLE IF NOT EXISTS library_items (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            type_id TEXT NOT NULL DEFAULT 'other',
            code TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT '',
            tags TEXT NOT NULL DEFAULT '',
            note TEXT NOT NULL DEFAULT '',
            file_path TEXT NOT NULL,
            is_dir INTEGER NOT NULL DEFAULT 0,
            size INTEGER NOT NULL DEFAULT 0,
            mtime INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS kb_pages (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            icon TEXT NOT NULL DEFAULT '',
            content TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS kb_versions (
            id TEXT PRIMARY KEY,
            page_id TEXT NOT NULL,
            content TEXT NOT NULL,
            created_at TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS todos (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            owner TEXT NOT NULL DEFAULT '',
            due_date TEXT NOT NULL DEFAULT '',
            done INTEGER NOT NULL DEFAULT 0,
            project_id TEXT NOT NULL DEFAULT '',
            note TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            completed_at TEXT NOT NULL DEFAULT ''
         );
         CREATE TABLE IF NOT EXISTS reports (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            kind TEXT NOT NULL DEFAULT 'daily',
            report_date TEXT NOT NULL,
            author TEXT NOT NULL DEFAULT '',
            done TEXT NOT NULL DEFAULT '',
            plan TEXT NOT NULL DEFAULT '',
            issues TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            UNIQUE (project_id, kind, report_date, author)
         );
         CREATE INDEX IF NOT EXISTS idx_reports_project ON reports(project_id, report_date DESC);
         CREATE TABLE IF NOT EXISTS brainstorm_boards (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL DEFAULT '未命名画布',
            content TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS gantt_tasks (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            owner TEXT NOT NULL DEFAULT '',
            start_date TEXT NOT NULL,
            end_date TEXT NOT NULL,
            progress INTEGER NOT NULL DEFAULT 0,
            is_milestone INTEGER NOT NULL DEFAULT 0,
            sort INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
         );
         CREATE INDEX IF NOT EXISTS idx_gantt_project ON gantt_tasks(project_id, start_date);
         CREATE TABLE IF NOT EXISTS reviews (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            review_date TEXT NOT NULL,
            kind TEXT NOT NULL DEFAULT '',
            host TEXT NOT NULL DEFAULT '',
            attendees TEXT NOT NULL DEFAULT '',
            target TEXT NOT NULL DEFAULT '',
            result TEXT NOT NULL DEFAULT '',
            notes TEXT NOT NULL DEFAULT '',
            actions TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
         );
         CREATE INDEX IF NOT EXISTS idx_reviews_project ON reviews(project_id, review_date DESC);",
    )?;
    ensure_column(&conn, "projects", "repo_url", "TEXT NOT NULL DEFAULT ''");
    ensure_column(&conn, "projects", "tech_stack", "TEXT NOT NULL DEFAULT ''");
    // 资料库「存入资料库」的去重依据：来源文件路径（空字符串表示手动添加的普通资料）
    ensure_column(&conn, "library_items", "source_path", "TEXT NOT NULL DEFAULT ''");
    seed_library_types(&conn);
    migrate_library_types(&conn);
    Ok(conn)
}

/// 0.3：资料库默认类型改为面向软件项目（只改仍是旧默认名的类型，不动用户自定义改过的）
fn migrate_library_types(conn: &Connection) {
    let _ = conn.execute_batch(
        "UPDATE library_types SET name='合同协议' WHERE id='contract' AND name='合同范本';
         UPDATE library_types SET name='文档模板' WHERE id='template' AND name='报告模板';
         UPDATE library_types SET name='产品与技术文档' WHERE id='product' AND name='产品资料';
         UPDATE library_types SET name='截图与原型' WHERE id='photo' AND name='影像照片';",
    );
}

fn ensure_column(conn: &Connection, table: &str, col: &str, decl: &str) {
    let mut exists = false;
    if let Ok(mut stmt) = conn.prepare(&format!("PRAGMA table_info({})", table)) {
        if let Ok(rows) = stmt.query_map([], |r| r.get::<_, String>(1)) {
            for name in rows.flatten() {
                if name.eq_ignore_ascii_case(col) {
                    exists = true;
                    break;
                }
            }
        }
    }
    if !exists {
        let _ = conn.execute(&format!("ALTER TABLE {} ADD COLUMN {} {}", table, col, decl), []);
    }
}

pub const LIBRARY_TYPE_DEFAULTS: [(&str, &str, &str); 6] = [
    ("std", "标准规范", "#ef4444"),
    ("contract", "合同协议", "#8b5cf6"),
    ("template", "文档模板", "#0ea5e9"),
    ("product", "产品与技术文档", "#059669"),
    ("photo", "截图与原型", "#f59e0b"),
    ("other", "其他资料", "#64748b"),
];

fn seed_library_types(conn: &Connection) {
    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM library_types", [], |r| r.get(0))
        .unwrap_or(0);
    if count > 0 {
        return;
    }
    for (i, (id, name, color)) in LIBRARY_TYPE_DEFAULTS.iter().enumerate() {
        let _ = conn.execute(
            "INSERT OR IGNORE INTO library_types (id, name, color, sort) VALUES (?1, ?2, ?3, ?4)",
            params![id, name, color, i as i64],
        );
    }
}

fn row_to_project(row: &Row<'_>) -> rusqlite::Result<Project> {
    Ok(Project {
        id: row.get("id")?,
        name: row.get("name")?,
        client: row.get("client")?,
        code: row.get("code")?,
        location: row.get("location")?,
        owner: row.get("owner")?,
        industry: row.get("industry")?,
        stage: row.get("stage")?,
        progress: row.get("progress")?,
        status: row.get("status")?,
        start_date: row.get("start_date")?,
        due_date: row.get("due_date")?,
        color: row.get("color")?,
        description: row.get("description")?,
        folders: Vec::new(),
        repo_url: row.get("repo_url").ok().unwrap_or_default(),
        tech_stack: row.get("tech_stack").ok().unwrap_or_default(),
        created_at: row.get("created_at")?,
        updated_at: row.get("updated_at")?,
    })
}

pub fn folders_for(conn: &Connection, project_id: &str) -> Vec<String> {
    let mut stmt = match conn.prepare("SELECT path FROM project_folders WHERE project_id = ?1 ORDER BY sort, path") {
        Ok(s) => s,
        Err(_) => return Vec::new(),
    };
    let rows = stmt.query_map(params![project_id], |r| r.get::<_, String>(0));
    match rows {
        Ok(r) => r.filter_map(|x| x.ok()).collect(),
        Err(_) => Vec::new(),
    }
}

pub fn list_projects(conn: &Connection) -> rusqlite::Result<Vec<Project>> {
    let mut stmt = conn.prepare("SELECT * FROM projects ORDER BY updated_at DESC")?;
    let mut list: Vec<Project> = stmt
        .query_map([], row_to_project)?
        .filter_map(|r| r.ok())
        .collect();
    for p in &mut list {
        p.folders = folders_for(conn, &p.id);
    }
    Ok(list)
}

pub fn get_project(conn: &Connection, id: &str) -> rusqlite::Result<Option<Project>> {
    let mut stmt = conn.prepare("SELECT * FROM projects WHERE id = ?1")?;
    let mut p = stmt.query_row(params![id], row_to_project).optional()?;
    if let Some(p) = &mut p {
        p.folders = folders_for(conn, &p.id);
    }
    Ok(p)
}

pub fn create_project(conn: &mut Connection, input: NewProject) -> rusqlite::Result<Project> {
    let id = Uuid::new_v4().to_string();
    let ts = now();
    let color = if input.color.trim().is_empty() {
        "#007aff".to_string()
    } else {
        input.color.clone()
    };
    let tx = conn.transaction()?;
    tx.execute(
        "INSERT INTO projects (id, name, client, code, location, owner, industry, stage, progress, status, start_date, due_date, color, description, created_at, updated_at, repo_url, tech_stack)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,0,?9,?10,?11,?12,?13,?14,?14,?15,?16)",
        params![
            id,
            input.name.trim(),
            input.client,
            input.code,
            input.location,
            input.owner,
            input.industry,
            input.stage,
            input.status,
            input.start_date,
            input.due_date,
            color,
            input.description,
            ts,
            input.repo_url,
            input.tech_stack
        ],
    )?;
    for (i, folder) in input.folders.iter().enumerate() {
        let _ = tx.execute(
            "INSERT OR IGNORE INTO project_folders (project_id, path, sort) VALUES (?1, ?2, ?3)",
            params![id, folder, i as i64],
        );
    }
    tx.commit()?;
    get_project(conn, &id)?.ok_or(rusqlite::Error::QueryReturnedNoRows)
}

pub fn update_project(conn: &Connection, p: &Project) -> rusqlite::Result<()> {
    let ts = now();
    conn.execute(
        "UPDATE projects SET name=?2, client=?3, code=?4, location=?5, owner=?6, industry=?7, stage=?8, progress=?9, status=?10, start_date=?11, due_date=?12, color=?13, description=?14, updated_at=?15, repo_url=?16, tech_stack=?17 WHERE id=?1",
        params![
            p.id,
            p.name,
            p.client,
            p.code,
            p.location,
            p.owner,
            p.industry,
            p.stage,
            p.progress.clamp(0, 100),
            p.status,
            p.start_date,
            p.due_date,
            p.color,
            p.description,
            ts,
            p.repo_url,
            p.tech_stack
        ],
    )?;
    conn.execute("DELETE FROM project_folders WHERE project_id = ?1", params![p.id])?;
    for (i, folder) in p.folders.iter().enumerate() {
        let _ = conn.execute(
            "INSERT OR IGNORE INTO project_folders (project_id, path, sort) VALUES (?1, ?2, ?3)",
            params![p.id, folder, i as i64],
        );
    }
    Ok(())
}

pub fn delete_project(conn: &Connection, id: &str) -> rusqlite::Result<()> {
    conn.execute("DELETE FROM projects WHERE id = ?1", params![id])?;
    Ok(())
}

pub fn list_themes(conn: &Connection, project_id: &str) -> rusqlite::Result<Vec<Theme>> {
    let mut stmt = conn.prepare("SELECT id, project_id, name, color FROM themes WHERE project_id = ?1 ORDER BY sort, created_at")?;
    let mut themes: Vec<Theme> = stmt
        .query_map(params![project_id], |r| {
            Ok(Theme {
                id: r.get(0)?,
                project_id: r.get(1)?,
                name: r.get(2)?,
                color: r.get(3)?,
                items: Vec::new(),
            })
        })?
        .filter_map(|r| r.ok())
        .collect();
    let mut item_stmt = conn.prepare("SELECT path, name, kind FROM theme_items WHERE theme_id = ?1 ORDER BY created_at")?;
    for t in &mut themes {
        let items: Vec<FsNode> = item_stmt
            .query_map(params![t.id], |r| {
                let path: String = r.get(0)?;
                let name: String = r.get(1)?;
                let kind: String = r.get(2)?;
                Ok(make_ref_node(&path, &name, &kind))
            })?
            .filter_map(|r| r.ok())
            .collect();
        t.items = items;
    }
    Ok(themes)
}

pub fn make_ref_node(path: &str, name: &str, kind: &str) -> FsNode {
    let p = std::path::Path::new(path);
    let ext = p
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_lowercase())
        .unwrap_or_default();
    let (size, mtime) = std::fs::metadata(p)
        .map(|m| (m.len(), m.modified().ok().map(unix_mtime).unwrap_or(0)))
        .unwrap_or((0, 0));
    FsNode {
        id: format!("ref:{}", path),
        name: name.to_string(),
        path: path.to_string(),
        kind: if kind == "dir" { "dir".into() } else { "file".into() },
        preview_kind: crate::preview::preview_kind(&ext).to_string(),
        ext,
        size,
        mtime,
        children: Vec::new(),
        file_count: 0,
        truncated: false,
        is_final: false,
        version_count: 0,
        note: String::new(),
    }
}

pub fn unix_mtime(t: std::time::SystemTime) -> i64 {
    t.duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

pub fn version_finals(conn: &Connection, project_id: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    if let Ok(mut stmt) = conn.prepare("SELECT group_key, final_path FROM version_finals WHERE project_id = ?1") {
        if let Ok(rows) = stmt.query_map(params![project_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))) {
            for (k, v) in rows.flatten() {
                map.insert(k, v);
            }
        }
    }
    map
}

pub fn notes_for(conn: &Connection, project_id: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    if let Ok(mut stmt) = conn.prepare("SELECT ref_path, content FROM notes WHERE project_id = ?1") {
        if let Ok(rows) = stmt.query_map(params![project_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))) {
            for (k, v) in rows.flatten() {
                map.insert(k, v);
            }
        }
    }
    map
}

pub fn list_notes(conn: &Connection, project_id: &str) -> rusqlite::Result<Vec<Note>> {
    let mut stmt = conn.prepare("SELECT project_id, ref_path, content, updated_at FROM notes WHERE project_id = ?1 ORDER BY updated_at DESC")?;
    let rows = stmt.query_map(params![project_id], |r| {
        Ok(Note {
            project_id: r.get(0)?,
            ref_path: r.get(1)?,
            content: r.get(2)?,
            updated_at: r.get(3)?,
        })
    })?;
    Ok(rows.filter_map(|r| r.ok()).collect())
}
