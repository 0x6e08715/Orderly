//! Data logic for the extra local modules: 资料库 / 知识库 / 待办 / 地图.

use crate::db;
use crate::models::*;
use crate::preview;
use chrono::{Datelike, Duration, NaiveDate};
use regex::Regex;
use rusqlite::{params, Connection, OptionalExtension};
use std::path::Path;
use std::sync::OnceLock;
use uuid::Uuid;

// ============================ 资料库 ============================

fn std_code_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        // 软件/IT 相关标准优先（GB/T、GB/Z、SJ/T、ISO/IEC、IEEE、YD/T、JR/T、T/CCSA…），同时兼容工程类标准
        Regex::new(r"(?i)((?:GB(?:[/_\-]?T|[/_\-]?Z)?|SJ(?:[/_\-]?T)?|ISO(?:[/_\-]?IEC)?|IEC|IEEE|YD(?:[/_\-]?T)?|JR(?:[/_\-]?T)?|DB\d+(?:[/_\-]?T)?|T[/_\-](?:CECS|CCSA|ISC|BSA)|JGJ|CJJ|JTG|DL(?:[/_\-]?T)?|NB(?:[/_\-]?T)?|SH(?:[/_\-]?T)?|HG(?:[/_\-]?T)?|YB(?:[/_\-]?T)?|TB|SL)\s*[A-Z]*\s*\d+(?:\.\d+)*(?:\s*[-—–]\s*\d{4})?)").unwrap()
    })
}

/// Normalize the standard prefix so filenames that cannot contain `/` (e.g. "GBT 8567-2006", "GB_T 25000.51-2016")
/// still map to the canonical form "GB/T 8567-2006".
fn normalize_code_prefix(raw: &str) -> String {
    let (prefix, rest) = match raw.find(char::is_whitespace) {
        Some(i) => (&raw[..i], &raw[i..]),
        None => (raw, ""),
    };
    let up = prefix.to_uppercase();
    let fixed: String = match up.as_str() {
        "GBT" => "GB/T".into(),
        "GBZ" => "GB/Z".into(),
        "SJT" => "SJ/T".into(),
        "YDT" => "YD/T".into(),
        "JRT" => "JR/T".into(),
        "DLT" => "DL/T".into(),
        "NBT" => "NB/T".into(),
        "SHT" => "SH/T".into(),
        "HGT" => "HG/T".into(),
        "YBT" => "YB/T".into(),
        _ => {
            if let Some(rest2) = up.strip_prefix("T_").or_else(|| up.strip_prefix("T-")) {
                format!("T/{}", rest2)
            } else if !up.contains('/') && (up.contains('_') || up.contains('-')) {
                let mut s = up.clone();
                if let Some(pos) = s.find(|c| c == '_' || c == '-') {
                    s.replace_range(pos..pos + 1, "/");
                }
                s
            } else {
                up.clone()
            }
        }
    };
    format!("{}{}", fixed, rest)
}

pub fn extract_standard_code(name: &str) -> String {
    if let Some(m) = std_code_regex().find(name) {
        let raw = m.as_str();
        let mut out = String::new();
        let mut last_space = false;
        for ch in raw.chars() {
            if ch.is_whitespace() {
                if !last_space {
                    out.push(' ');
                }
                last_space = true;
            } else {
                out.push(ch);
                last_space = false;
            }
        }
        normalize_code_prefix(out.trim())
    } else {
        String::new()
    }
}

fn type_exists(conn: &Connection, id: &str) -> bool {
    conn.query_row("SELECT 1 FROM library_types WHERE id = ?1", params![id], |_| Ok(()))
        .optional()
        .ok()
        .flatten()
        .is_some()
}

fn infer_types(conn: &Connection, name: &str, ext: &str) -> (String, String) {
    let code = extract_standard_code(name);
    let (wanted, code) = if !code.is_empty() {
        ("std", code)
    } else {
        let lower = name.to_lowercase();
        let is_image = matches!(
            ext,
            "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" | "svg" | "tif" | "tiff" | "heic" | "psd" | "fig" | "sketch"
        );
        let wanted = if is_image {
            // 截图、原型图、架构图等
            "photo"
        } else if name.contains("合同") || name.contains("协议") || lower.contains("contract") {
            "contract"
        } else if name.contains("模板") || name.contains("范本") || name.contains("样表") || name.contains("样例") || lower.contains("template") {
            "template"
        } else if ["手册", "说明书", "接口", "api", "prd", "需求", "设计", "架构", "方案", "技术", "文档", "readme", "指南", "规范", "方案"]
            .iter()
            .any(|k| name.contains(k) || lower.contains(k))
        {
            // 产品与技术文档：PRD、接口文档、架构/设计方案、手册…
            "product"
        } else {
            "other"
        };
        (wanted, String::new())
    };
    if type_exists(conn, wanted) {
        (wanted.to_string(), code)
    } else {
        ("other".to_string(), code)
    }
}

pub fn library_data(conn: &Connection) -> rusqlite::Result<LibraryData> {
    let mut tstmt = conn.prepare(
        "SELECT t.id, t.name, t.color,
                (SELECT COUNT(*) FROM library_items i WHERE i.type_id = t.id)
         FROM library_types t ORDER BY t.sort, t.name",
    )?;
    let types: Vec<LibraryType> = tstmt
        .query_map([], |r| {
            Ok(LibraryType {
                id: r.get(0)?,
                name: r.get(1)?,
                color: r.get(2)?,
                count: r.get(3)?,
            })
        })?
        .filter_map(|r| r.ok())
        .collect();

    let mut istmt = conn.prepare(
        "SELECT i.id, i.title, i.type_id, i.code, i.status, i.tags, i.note, i.file_path, i.is_dir,
                i.size, i.mtime, i.created_at, i.updated_at, COALESCE(t.name, '未分类'), COALESCE(t.color, '#64748b')
         FROM library_items i LEFT JOIN library_types t ON t.id = i.type_id
         ORDER BY i.updated_at DESC, i.title",
    )?;
    let items: Vec<LibraryItem> = istmt
        .query_map([], |r| {
            let file_path: String = r.get(7)?;
            let is_dir: bool = r.get::<_, i64>(8)? != 0;
            let ext = Path::new(&file_path)
                .extension()
                .and_then(|e| e.to_str())
                .map(|s| s.to_lowercase())
                .unwrap_or_default();
            Ok(LibraryItem {
                id: r.get(0)?,
                title: r.get(1)?,
                type_id: r.get(2)?,
                code: r.get(3)?,
                status: r.get(4)?,
                tags: r.get(5)?,
                note: r.get(6)?,
                preview_kind: if is_dir { "folder".into() } else { preview::preview_kind(&ext).to_string() },
                file_path,
                is_dir,
                size: r.get::<_, i64>(9)? as u64,
                mtime: r.get(10)?,
                created_at: r.get(11)?,
                updated_at: r.get(12)?,
                type_name: r.get(13)?,
                type_color: r.get(14)?,
            })
        })?
        .filter_map(|r| r.ok())
        .collect();

    Ok(LibraryData { types, items })
}

pub fn add_library_items(conn: &Connection, paths: &[String]) -> Result<(usize, LibraryData), String> {
    let ts = db::now();
    let mut added = 0usize;
    for raw in paths {
        let path = Path::new(raw);
        let meta = match std::fs::metadata(path) {
            Ok(m) => m,
            Err(_) => continue,
        };
        let exists: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM library_items WHERE file_path = ?1",
                params![raw],
                |r| r.get(0),
            )
            .unwrap_or(0);
        if exists > 0 {
            continue;
        }
        let is_dir = meta.is_dir();
        let file_name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("未命名")
            .to_string();
        let title = if is_dir {
            file_name.clone()
        } else {
            path.file_stem().and_then(|s| s.to_str()).unwrap_or(&file_name).to_string()
        };
        let ext = if is_dir {
            String::new()
        } else {
            path.extension().and_then(|e| e.to_str()).map(|s| s.to_lowercase()).unwrap_or_default()
        };
        let (type_id, code) = if is_dir {
            ("other".to_string(), String::new())
        } else {
            infer_types(conn, &file_name, &ext)
        };
        let status = if type_id == "std" { "现行".to_string() } else { String::new() };
        let mtime = meta.modified().ok().map(db::unix_mtime).unwrap_or(0);
        conn.execute(
            "INSERT INTO library_items (id, title, type_id, code, status, tags, note, file_path, is_dir, size, mtime, created_at, updated_at)
             VALUES (?1,?2,?3,?4,?5,'','',?6,?7,?8,?9,?10,?10)",
            params![
                Uuid::new_v4().to_string(),
                title,
                type_id,
                code,
                status,
                raw,
                if is_dir { 1i64 } else { 0i64 },
                meta.len() as i64,
                mtime,
                ts
            ],
        )
        .map_err(|e| e.to_string())?;
        added += 1;
    }
    Ok((added, library_data(conn).map_err(|e| e.to_string())?))
}

pub fn create_library_type(conn: &Connection, name: &str, color: &str) -> Result<LibraryData, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("类型名称不能为空".into());
    }
    let dup: i64 = conn
        .query_row("SELECT COUNT(*) FROM library_types WHERE name = ?1", params![name], |r| r.get(0))
        .unwrap_or(0);
    if dup > 0 {
        return Err("已存在同名类型".into());
    }
    let sort: i64 = conn
        .query_row("SELECT COALESCE(MAX(sort), 0) + 1 FROM library_types", [], |r| r.get(0))
        .unwrap_or(1);
    let color = if color.trim().is_empty() { "#64748b" } else { color.trim() };
    conn.execute(
        "INSERT INTO library_types (id, name, color, sort) VALUES (?1, ?2, ?3, ?4)",
        params![format!("t-{}", &Uuid::new_v4().to_string()[..8]), name, color, sort],
    )
    .map_err(|e| e.to_string())?;
    library_data(conn).map_err(|e| e.to_string())
}

pub fn delete_library_type(conn: &Connection, id: &str) -> Result<LibraryData, String> {
    if id == "other" {
        return Err("「其他资料」是默认归类，不能删除".into());
    }
    if type_exists(conn, id) {
        conn.execute("UPDATE library_items SET type_id = 'other' WHERE type_id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM library_types WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
    }
    library_data(conn).map_err(|e| e.to_string())
}

pub fn update_library_item(conn: &Connection, patch: &LibraryItemPatch) -> Result<LibraryData, String> {
    let type_id = if type_exists(conn, &patch.type_id) { patch.type_id.clone() } else { "other".to_string() };
    let title = if patch.title.trim().is_empty() { "未命名".to_string() } else { patch.title.trim().to_string() };
    conn.execute(
        "UPDATE library_items SET title=?2, type_id=?3, code=?4, status=?5, tags=?6, note=?7, updated_at=?8 WHERE id=?1",
        params![
            patch.id,
            title,
            type_id,
            patch.code.trim(),
            patch.status.trim(),
            patch.tags.trim(),
            patch.note.trim(),
            db::now()
        ],
    )
    .map_err(|e| e.to_string())?;
    library_data(conn).map_err(|e| e.to_string())
}

pub fn delete_library_item(conn: &Connection, id: &str) -> Result<LibraryData, String> {
    conn.execute("DELETE FROM library_items WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    library_data(conn).map_err(|e| e.to_string())
}

// ============================ 知识库 ============================

fn row_to_kb_page(r: &rusqlite::Row<'_>) -> rusqlite::Result<KbPage> {
    Ok(KbPage {
        id: r.get(0)?,
        title: r.get(1)?,
        icon: r.get(2)?,
        content: r.get(3)?,
        created_at: r.get(4)?,
        updated_at: r.get(5)?,
    })
}

pub fn kb_list(conn: &Connection) -> rusqlite::Result<Vec<KbPage>> {
    let mut stmt = conn.prepare("SELECT id, title, icon, content, created_at, updated_at FROM kb_pages ORDER BY updated_at DESC")?;
    let rows = stmt.query_map([], row_to_kb_page)?;
    Ok(rows.filter_map(|r| r.ok()).collect())
}

pub fn kb_get(conn: &Connection, id: &str) -> rusqlite::Result<Option<KbPage>> {
    conn.query_row(
        "SELECT id, title, icon, content, created_at, updated_at FROM kb_pages WHERE id = ?1",
        params![id],
        row_to_kb_page,
    )
    .optional()
}

pub fn kb_create(conn: &Connection, title: &str, icon: &str, content: &str) -> rusqlite::Result<KbPage> {
    let id = Uuid::new_v4().to_string();
    let ts = db::now();
    let title = if title.trim().is_empty() { "未命名页面" } else { title.trim() };
    conn.execute(
        "INSERT INTO kb_pages (id, title, icon, content, created_at, updated_at) VALUES (?1,?2,?3,?4,?5,?5)",
        params![id, title, icon, content, ts],
    )?;
    kb_get(conn, &id)?.ok_or(rusqlite::Error::QueryReturnedNoRows)
}

pub fn kb_update(
    conn: &Connection,
    id: &str,
    title: &str,
    icon: &str,
    content: &str,
    save_version: bool,
) -> Result<KbPage, String> {
    let old = kb_get(conn, id).map_err(|e| e.to_string())?.ok_or("页面不存在")?;
    if save_version && old.content != content && !old.content.trim().is_empty() {
        conn.execute(
            "INSERT INTO kb_versions (id, page_id, content, created_at) VALUES (?1,?2,?3,?4)",
            params![Uuid::new_v4().to_string(), id, old.content, db::now()],
        )
        .map_err(|e| e.to_string())?;
        conn.execute(
            "DELETE FROM kb_versions WHERE page_id = ?1 AND id NOT IN (SELECT id FROM kb_versions WHERE page_id = ?1 ORDER BY created_at DESC LIMIT 30)",
            params![id],
        )
        .map_err(|e| e.to_string())?;
    }
    let title = if title.trim().is_empty() { "未命名页面" } else { title.trim() };
    conn.execute(
        "UPDATE kb_pages SET title=?2, icon=?3, content=?4, updated_at=?5 WHERE id=?1",
        params![id, title, icon, content, db::now()],
    )
    .map_err(|e| e.to_string())?;
    kb_get(conn, id).map_err(|e| e.to_string())?.ok_or_else(|| "页面不存在".to_string())
}

pub fn kb_versions(conn: &Connection, page_id: &str) -> rusqlite::Result<Vec<KbVersion>> {
    let mut stmt = conn.prepare("SELECT id, content, created_at FROM kb_versions WHERE page_id = ?1 ORDER BY created_at DESC LIMIT 30")?;
    let rows = stmt.query_map(params![page_id], |r| {
        Ok(KbVersion {
            id: r.get(0)?,
            content: r.get(1)?,
            created_at: r.get(2)?,
        })
    })?;
    Ok(rows.filter_map(|r| r.ok()).collect())
}

pub fn kb_delete(conn: &Connection, id: &str) -> rusqlite::Result<()> {
    conn.execute("DELETE FROM kb_versions WHERE page_id = ?1", params![id])?;
    conn.execute("DELETE FROM kb_pages WHERE id = ?1", params![id])?;
    Ok(())
}

// ============================ 待办 ============================

fn row_to_todo(r: &rusqlite::Row<'_>) -> rusqlite::Result<Todo> {
    Ok(Todo {
        id: r.get(0)?,
        title: r.get(1)?,
        owner: r.get(2)?,
        due_date: r.get(3)?,
        done: r.get::<_, i64>(4)? != 0,
        project_id: r.get(5)?,
        note: r.get(6)?,
        created_at: r.get(7)?,
        completed_at: r.get(8)?,
    })
}

pub fn todo_list(conn: &Connection) -> rusqlite::Result<Vec<Todo>> {
    let mut stmt = conn.prepare(
        "SELECT id, title, owner, due_date, done, project_id, note, created_at, completed_at FROM todos
         ORDER BY done ASC, CASE WHEN due_date = '' THEN 1 ELSE 0 END, due_date ASC, created_at DESC",
    )?;
    let rows = stmt.query_map([], row_to_todo)?;
    Ok(rows.filter_map(|r| r.ok()).collect())
}

pub fn todo_get(conn: &Connection, id: &str) -> rusqlite::Result<Option<Todo>> {
    conn.query_row(
        "SELECT id, title, owner, due_date, done, project_id, note, created_at, completed_at FROM todos WHERE id = ?1",
        params![id],
        row_to_todo,
    )
    .optional()
}

pub fn todo_create(
    conn: &Connection,
    title: &str,
    owner: &str,
    due_date: &str,
    project_id: &str,
    note: &str,
) -> Result<Todo, String> {
    let title = title.trim();
    if title.is_empty() {
        return Err("待办内容不能为空".into());
    }
    let id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO todos (id, title, owner, due_date, done, project_id, note, created_at, completed_at) VALUES (?1,?2,?3,?4,0,?5,?6,?7,'')",
        params![id, title, owner.trim(), due_date.trim(), project_id, note.trim(), db::now()],
    )
    .map_err(|e| e.to_string())?;
    todo_get(conn, &id).map_err(|e| e.to_string())?.ok_or_else(|| "创建待办失败".to_string())
}

pub fn todo_update(conn: &Connection, todo: &Todo) -> Result<Todo, String> {
    let title = if todo.title.trim().is_empty() { "未命名待办".to_string() } else { todo.title.trim().to_string() };
    let completed_at = if todo.done {
        if todo.completed_at.is_empty() { db::now() } else { todo.completed_at.clone() }
    } else {
        String::new()
    };
    conn.execute(
        "UPDATE todos SET title=?2, owner=?3, due_date=?4, done=?5, project_id=?6, note=?7, completed_at=?8 WHERE id=?1",
        params![
            todo.id,
            title,
            todo.owner.trim(),
            todo.due_date.trim(),
            if todo.done { 1i64 } else { 0i64 },
            todo.project_id,
            todo.note.trim(),
            completed_at
        ],
    )
    .map_err(|e| e.to_string())?;
    todo_get(conn, &todo.id).map_err(|e| e.to_string())?.ok_or_else(|| "待办不存在".to_string())
}

pub fn todo_toggle(conn: &Connection, id: &str, done: bool) -> Result<Todo, String> {
    let completed_at = if done { db::now() } else { String::new() };
    conn.execute(
        "UPDATE todos SET done=?2, completed_at=?3 WHERE id=?1",
        params![id, if done { 1i64 } else { 0i64 }, completed_at],
    )
    .map_err(|e| e.to_string())?;
    todo_get(conn, id).map_err(|e| e.to_string())?.ok_or_else(|| "待办不存在".to_string())
}

pub fn todo_delete(conn: &Connection, id: &str) -> rusqlite::Result<()> {
    conn.execute("DELETE FROM todos WHERE id = ?1", params![id])?;
    Ok(())
}

// ============================ 日报 / 周报（绑定项目） ============================

fn report_kind(kind: &str) -> Result<&'static str, String> {
    match kind {
        "daily" => Ok("daily"),
        "weekly" => Ok("weekly"),
        _ => Err("汇报类型应为 daily 或 weekly".into()),
    }
}

/// 校验日期并把周报日期归一化到该周周一（周一开始）。
fn normalize_report_date(kind: &str, date: &str) -> Result<String, String> {
    let d = NaiveDate::parse_from_str(date.trim(), "%Y-%m-%d").map_err(|_| "日期格式应为 YYYY-MM-DD".to_string())?;
    if kind == "weekly" {
        let monday = d - Duration::days(d.weekday().num_days_from_monday() as i64);
        Ok(monday.format("%Y-%m-%d").to_string())
    } else {
        Ok(d.format("%Y-%m-%d").to_string())
    }
}

fn row_to_report(r: &rusqlite::Row<'_>) -> rusqlite::Result<Report> {
    Ok(Report {
        id: r.get(0)?,
        project_id: r.get(1)?,
        kind: r.get(2)?,
        report_date: r.get(3)?,
        author: r.get(4)?,
        done: r.get(5)?,
        plan: r.get(6)?,
        issues: r.get(7)?,
        created_at: r.get(8)?,
        updated_at: r.get(9)?,
    })
}

const REPORT_COLS: &str = "id, project_id, kind, report_date, author, done, plan, issues, created_at, updated_at";

pub fn report_list(conn: &Connection, project_id: &str) -> rusqlite::Result<Vec<Report>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {} FROM reports WHERE project_id = ?1 ORDER BY report_date DESC, updated_at DESC",
        REPORT_COLS
    ))?;
    let rows = stmt.query_map(params![project_id], row_to_report)?;
    Ok(rows.filter_map(|r| r.ok()).collect())
}

pub fn report_get(conn: &Connection, id: &str) -> rusqlite::Result<Option<Report>> {
    conn.query_row(&format!("SELECT {} FROM reports WHERE id = ?1", REPORT_COLS), params![id], row_to_report)
        .optional()
}

/// 打开（或新建）某项目在指定日期的一份汇报：按 project + kind + date + author 唯一定位。
pub fn report_open(conn: &Connection, project_id: &str, kind: &str, report_date: &str, author: &str) -> Result<Report, String> {
    let kind = report_kind(kind)?;
    let date = normalize_report_date(kind, report_date)?;
    let author = author.trim();
    if let Some(existing) = conn
        .query_row(
            &format!(
                "SELECT {} FROM reports WHERE project_id = ?1 AND kind = ?2 AND report_date = ?3 AND author = ?4",
                REPORT_COLS
            ),
            params![project_id, kind, date, author],
            row_to_report,
        )
        .optional()
        .map_err(|e| e.to_string())?
    {
        return Ok(existing);
    }
    let exists: i64 = conn
        .query_row("SELECT COUNT(*) FROM projects WHERE id = ?1", params![project_id], |r| r.get(0))
        .unwrap_or(0);
    if exists == 0 {
        return Err("项目不存在".into());
    }
    let id = Uuid::new_v4().to_string();
    let ts = db::now();
    conn.execute(
        "INSERT INTO reports (id, project_id, kind, report_date, author, done, plan, issues, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, '', '', '', ?6, ?6)",
        params![id, project_id, kind, date, author, ts],
    )
    .map_err(|e| e.to_string())?;
    report_get(conn, &id).map_err(|e| e.to_string())?.ok_or_else(|| "创建汇报失败".to_string())
}

pub fn report_update(conn: &Connection, id: &str, author: &str, done: &str, plan: &str, issues: &str) -> Result<Report, String> {
    let author = author.trim();
    let res = conn.execute(
        "UPDATE reports SET author = ?2, done = ?3, plan = ?4, issues = ?5, updated_at = ?6 WHERE id = ?1",
        params![id, author, done.trim(), plan.trim(), issues.trim(), db::now()],
    );
    if let Err(e) = res {
        let msg = e.to_string();
        if msg.contains("UNIQUE") {
            return Err("同一天已有一份相同署名的汇报，请换一个署名或打开已有那份".into());
        }
        return Err(msg);
    }
    report_get(conn, id).map_err(|e| e.to_string())?.ok_or_else(|| "汇报不存在".into())
}

pub fn report_delete(conn: &Connection, id: &str) -> rusqlite::Result<()> {
    conn.execute("DELETE FROM reports WHERE id = ?1", params![id])?;
    Ok(())
}

/// 从项目的待办里整理出「完成项」（周期内勾选完成的）与「计划项」（未完成且已到期/即将到期），一行一条。
pub fn report_suggest_todos(conn: &Connection, project_id: &str, kind: &str, date: &str) -> Result<ReportSuggestion, String> {
    let kind = report_kind(kind)?;
    let anchor = NaiveDate::parse_from_str(date.trim(), "%Y-%m-%d").map_err(|_| "日期格式应为 YYYY-MM-DD".to_string())?;
    let (start, end, plan_end) = if kind == "weekly" {
        let monday = anchor - Duration::days(anchor.weekday().num_days_from_monday() as i64);
        (monday, monday + Duration::days(6), monday + Duration::days(13))
    } else {
        (anchor, anchor, anchor + Duration::days(1))
    };
    let start_s = start.format("%Y-%m-%d").to_string();
    let end_s = end.format("%Y-%m-%d").to_string();
    let plan_end_s = plan_end.format("%Y-%m-%d").to_string();

    let mut stmt = conn
        .prepare("SELECT title, owner, due_date, done, completed_at FROM todos WHERE project_id = ?1 ORDER BY due_date ASC, created_at ASC")
        .map_err(|e| e.to_string())?;
    let rows: Vec<(String, String, String, bool, String)> = stmt
        .query_map(params![project_id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, i64>(3)? != 0,
                r.get::<_, String>(4)?,
            ))
        })
        .map_err(|e| e.to_string())?
        .filter_map(|r| r.ok())
        .collect();

    let fmt_item = |title: &str, owner: &str| -> String {
        if owner.trim().is_empty() {
            title.trim().to_string()
        } else {
            format!("{}（{}）", title.trim(), owner.trim())
        }
    };

    let mut done_lines: Vec<String> = Vec::new();
    let mut plan_lines: Vec<String> = Vec::new();
    for (title, owner, due, done, completed_at) in rows {
        if done {
            let day = completed_at.get(0..10).unwrap_or("");
            if !day.is_empty() && day >= start_s.as_str() && day <= end_s.as_str() && done_lines.len() < 12 {
                let line = fmt_item(&title, &owner);
                if !done_lines.contains(&line) {
                    done_lines.push(line);
                }
            }
        } else if !due.is_empty() && due.as_str() <= plan_end_s.as_str() && plan_lines.len() < 12 {
            let line = fmt_item(&title, &owner);
            if !plan_lines.contains(&line) {
                plan_lines.push(line);
            }
        }
    }
    Ok(ReportSuggestion {
        done: done_lines.join("\n"),
        plan: plan_lines.join("\n"),
    })
}

// ============================ 项目资料默认目录 ============================

/// 把项目名称变成安全的文件夹名（Windows 不允许 \ / : * ? " < > | 以及结尾的点 / 空格）
pub fn sanitize_folder_name(name: &str) -> String {
    let mut out = String::new();
    for ch in name.trim().chars() {
        if matches!(ch, '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|') || (ch as u32) < 0x20 {
            out.push('_');
        } else {
            out.push(ch);
        }
    }
    let cleaned = out.trim().trim_end_matches(['.', ' ']).to_string();
    let cleaned = if cleaned.is_empty() { "未命名项目".to_string() } else { cleaned };
    cleaned.chars().take(80).collect()
}

/// 在 root 下为项目创建唯一文件夹：`项目名`，重名时用 `项目名-2`、`项目名-3`…
pub fn create_project_dir(root: &Path, project_name: &str) -> Result<std::path::PathBuf, String> {
    std::fs::create_dir_all(root).map_err(|e| format!("无法创建项目资料目录：{}", e))?;
    let base = sanitize_folder_name(project_name);
    for i in 1..=999 {
        let name = if i == 1 { base.clone() } else { format!("{}-{}", base, i) };
        let dir = root.join(name);
        if !dir.exists() {
            std::fs::create_dir_all(&dir).map_err(|e| format!("无法创建项目资料目录：{}", e))?;
            return Ok(dir);
        }
    }
    Err("同名项目文件夹过多".into())
}

// ============================ 头脑风暴画布 ============================

fn brainstorm_item_count(content: &str) -> i64 {
    serde_json::from_str::<serde_json::Value>(content)
        .ok()
        .map(|v| {
            let nodes = v.get("nodes").and_then(|x| x.as_array()).map(|a| a.len()).unwrap_or(0);
            let strokes = v.get("strokes").and_then(|x| x.as_array()).map(|a| a.len()).unwrap_or(0);
            (nodes + strokes) as i64
        })
        .unwrap_or(0)
}

pub fn brainstorm_list(conn: &Connection) -> rusqlite::Result<Vec<BrainstormBoardMeta>> {
    let mut stmt = conn.prepare("SELECT id, title, content, created_at, updated_at FROM brainstorm_boards ORDER BY updated_at DESC")?;
    let rows = stmt.query_map([], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, String>(4)?,
        ))
    })?;
    Ok(rows
        .filter_map(|r| r.ok())
        .map(|(id, title, content, created_at, updated_at)| BrainstormBoardMeta {
            id,
            title,
            item_count: brainstorm_item_count(&content),
            created_at,
            updated_at,
        })
        .collect())
}

pub fn brainstorm_get(conn: &Connection, id: &str) -> rusqlite::Result<Option<BrainstormBoard>> {
    conn.query_row(
        "SELECT id, title, content, created_at, updated_at FROM brainstorm_boards WHERE id = ?1",
        params![id],
        |r| {
            Ok(BrainstormBoard {
                id: r.get(0)?,
                title: r.get(1)?,
                content: r.get(2)?,
                created_at: r.get(3)?,
                updated_at: r.get(4)?,
            })
        },
    )
    .optional()
}

fn clean_board_title(title: &str) -> String {
    let t: String = title.trim().chars().take(60).collect();
    if t.is_empty() {
        "未命名画布".to_string()
    } else {
        t
    }
}

pub fn brainstorm_create(conn: &Connection, title: &str, content: &str) -> Result<BrainstormBoard, String> {
    if content.len() > 4 * 1024 * 1024 {
        return Err("画布内容过大".into());
    }
    let id = Uuid::new_v4().to_string();
    let ts = db::now();
    let body = if content.trim().is_empty() { "{}" } else { content };
    conn.execute(
        "INSERT INTO brainstorm_boards (id, title, content, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)",
        params![id, clean_board_title(title), body, ts],
    )
    .map_err(|e| e.to_string())?;
    brainstorm_get(conn, &id).map_err(|e| e.to_string())?.ok_or_else(|| "创建画布失败".into())
}

pub fn brainstorm_update(conn: &Connection, id: &str, title: &str, content: &str) -> Result<BrainstormBoard, String> {
    if content.len() > 4 * 1024 * 1024 {
        return Err("画布内容过大".into());
    }
    let n = conn
        .execute(
            "UPDATE brainstorm_boards SET title = ?2, content = ?3, updated_at = ?4 WHERE id = ?1",
            params![id, clean_board_title(title), content, db::now()],
        )
        .map_err(|e| e.to_string())?;
    if n == 0 {
        return Err("画布不存在".into());
    }
    brainstorm_get(conn, id).map_err(|e| e.to_string())?.ok_or_else(|| "画布不存在".into())
}

pub fn brainstorm_delete(conn: &Connection, id: &str) -> rusqlite::Result<()> {
    conn.execute("DELETE FROM brainstorm_boards WHERE id = ?1", params![id])?;
    Ok(())
}

// ============================ 甘特图任务 ============================

fn normalize_task_dates(start: &str, end: &str, is_milestone: bool) -> Result<(String, String), String> {
    let s = NaiveDate::parse_from_str(start.trim(), "%Y-%m-%d").map_err(|_| "开始日期格式应为 YYYY-MM-DD".to_string())?;
    let mut e = NaiveDate::parse_from_str(end.trim(), "%Y-%m-%d").map_err(|_| "截止日期格式应为 YYYY-MM-DD".to_string())?;
    if is_milestone || e < s {
        e = s;
    }
    Ok((s.format("%Y-%m-%d").to_string(), e.format("%Y-%m-%d").to_string()))
}

const GANTT_COLS: &str = "id, project_id, title, owner, start_date, end_date, progress, is_milestone, sort, created_at";

fn row_to_gantt(r: &rusqlite::Row<'_>) -> rusqlite::Result<GanttTask> {
    Ok(GanttTask {
        id: r.get(0)?,
        project_id: r.get(1)?,
        title: r.get(2)?,
        owner: r.get(3)?,
        start_date: r.get(4)?,
        end_date: r.get(5)?,
        progress: r.get(6)?,
        is_milestone: r.get::<_, i64>(7)? != 0,
        sort: r.get(8)?,
        created_at: r.get(9)?,
    })
}

pub fn gantt_list(conn: &Connection, project_id: &str) -> rusqlite::Result<Vec<GanttTask>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {} FROM gantt_tasks WHERE project_id = ?1 ORDER BY start_date ASC, sort ASC, created_at ASC",
        GANTT_COLS
    ))?;
    let rows = stmt.query_map(params![project_id], row_to_gantt)?;
    Ok(rows.filter_map(|r| r.ok()).collect())
}

pub fn gantt_get(conn: &Connection, id: &str) -> rusqlite::Result<Option<GanttTask>> {
    conn.query_row(&format!("SELECT {} FROM gantt_tasks WHERE id = ?1", GANTT_COLS), params![id], row_to_gantt)
        .optional()
}

pub fn gantt_create(
    conn: &Connection,
    project_id: &str,
    title: &str,
    owner: &str,
    start_date: &str,
    end_date: &str,
    progress: i64,
    is_milestone: bool,
) -> Result<GanttTask, String> {
    let title = title.trim();
    if title.is_empty() {
        return Err("任务名称不能为空".into());
    }
    let exists: i64 = conn
        .query_row("SELECT COUNT(*) FROM projects WHERE id = ?1", params![project_id], |r| r.get(0))
        .unwrap_or(0);
    if exists == 0 {
        return Err("项目不存在".into());
    }
    let (s, e) = normalize_task_dates(start_date, end_date, is_milestone)?;
    let sort: i64 = conn
        .query_row("SELECT COALESCE(MAX(sort), 0) + 1 FROM gantt_tasks WHERE project_id = ?1", params![project_id], |r| r.get(0))
        .unwrap_or(1);
    let id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO gantt_tasks (id, project_id, title, owner, start_date, end_date, progress, is_milestone, sort, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            id,
            project_id,
            title.chars().take(120).collect::<String>(),
            owner.trim(),
            s,
            e,
            progress.clamp(0, 100),
            if is_milestone { 1i64 } else { 0i64 },
            sort,
            db::now()
        ],
    )
    .map_err(|e| e.to_string())?;
    gantt_get(conn, &id).map_err(|e| e.to_string())?.ok_or_else(|| "创建任务失败".into())
}

pub fn gantt_update(conn: &Connection, task: &GanttTask) -> Result<GanttTask, String> {
    let title = task.title.trim();
    if title.is_empty() {
        return Err("任务名称不能为空".into());
    }
    let (s, e) = normalize_task_dates(&task.start_date, &task.end_date, task.is_milestone)?;
    let n = conn
        .execute(
            "UPDATE gantt_tasks SET title = ?2, owner = ?3, start_date = ?4, end_date = ?5, progress = ?6, is_milestone = ?7 WHERE id = ?1",
            params![
                task.id,
                title.chars().take(120).collect::<String>(),
                task.owner.trim(),
                s,
                e,
                task.progress.clamp(0, 100),
                if task.is_milestone { 1i64 } else { 0i64 }
            ],
        )
        .map_err(|e| e.to_string())?;
    if n == 0 {
        return Err("任务不存在".into());
    }
    gantt_get(conn, &task.id).map_err(|e| e.to_string())?.ok_or_else(|| "任务不存在".into())
}

pub fn gantt_delete(conn: &Connection, id: &str) -> rusqlite::Result<()> {
    conn.execute("DELETE FROM gantt_tasks WHERE id = ?1", params![id])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_gantt_dates() {
        assert_eq!(normalize_task_dates("2027-01-08", "2027-01-20", false).unwrap(), ("2027-01-08".into(), "2027-01-20".into()));
        // 截止早于开始 → 自动收敛为同一天
        assert_eq!(normalize_task_dates("2027-01-08", "2027-01-01", false).unwrap(), ("2027-01-08".into(), "2027-01-08".into()));
        // 里程碑固定为单日
        assert_eq!(normalize_task_dates("2027-01-08", "2027-02-01", true).unwrap(), ("2027-01-08".into(), "2027-01-08".into()));
        assert!(normalize_task_dates("2027/01/08", "2027-01-20", false).is_err());
    }

    #[test]
    fn brainstorm_roundtrip() {
        let path = std::env::temp_dir().join(format!("orderly_brainstorm_test_{}.db", std::process::id()));
        let _ = std::fs::remove_file(&path);
        let conn = db::open(&path).unwrap();
        let b = brainstorm_create(&conn, "", r##"{"nodes":[{"id":"n1","kind":"note","x":0,"y":0,"w":170,"h":120,"text":"想法","color":"#ffe58a","parentId":null}],"strokes":[]}"##).unwrap();
        assert_eq!(b.title, "未命名画布");
        let list = brainstorm_list(&conn).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].item_count, 1);
        let updated = brainstorm_update(&conn, &b.id, "需求脑暴", r##"{"nodes":[],"strokes":[{"id":"s1","color":"#111","width":4,"points":[[0,0],[10,10]]}]}"##).unwrap();
        assert_eq!(updated.title, "需求脑暴");
        assert_eq!(brainstorm_list(&conn).unwrap()[0].item_count, 1);
        assert!(brainstorm_update(&conn, "no-such-id", "x", "{}").is_err());
        brainstorm_delete(&conn, &b.id).unwrap();
        assert!(brainstorm_get(&conn, &b.id).unwrap().is_none());
        drop(conn);
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn gantt_roundtrip() {
        let path = std::env::temp_dir().join(format!("orderly_gantt_test_{}.db", std::process::id()));
        let _ = std::fs::remove_file(&path);
        let mut conn = db::open(&path).unwrap();
        let p = db::create_project(
            &mut conn,
            NewProject {
                name: "甘特测试".into(),
                client: String::new(),
                code: String::new(),
                location: String::new(),
                owner: String::new(),
                industry: "software".into(),
                stage: String::new(),
                status: String::new(),
                start_date: String::new(),
                due_date: String::new(),
                color: String::new(),
                description: String::new(),
                folders: vec![],
                repo_url: String::new(),
                tech_stack: String::new(),
            },
        )
        .unwrap();
        let t = gantt_create(&conn, &p.id, "开发实现", "陈序", "2026-11-23", "2027-01-08", 85, false).unwrap();
        assert_eq!(t.progress, 85);
        // 里程碑：截止日期归一为开始日期
        let m = gantt_create(&conn, &p.id, "灰度发布", "陈序", "2027-01-08", "2027-02-01", 0, true).unwrap();
        assert_eq!(m.end_date, "2027-01-08");
        assert!(gantt_create(&conn, &p.id, "  ", "", "2027-01-01", "2027-01-02", 0, false).is_err());
        let mut upd = t.clone();
        upd.progress = 150;
        upd.end_date = "2027-01-10".into();
        let u = gantt_update(&conn, &upd).unwrap();
        assert_eq!(u.progress, 100);
        assert_eq!(u.end_date, "2027-01-10");
        let list = gantt_list(&conn, &p.id).unwrap();
        assert_eq!(list.len(), 2);
        gantt_delete(&conn, &m.id).unwrap();
        assert_eq!(gantt_list(&conn, &p.id).unwrap().len(), 1);
        drop(conn);
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn sanitizes_project_folder_names() {
        assert_eq!(sanitize_folder_name("订单中心 v2.0 重构"), "订单中心 v2.0 重构");
        assert_eq!(sanitize_folder_name("A/B:C*D?E\"F<G>H|I"), "A_B_C_D_E_F_G_H_I");
        assert_eq!(sanitize_folder_name("   ..  "), "未命名项目");
        assert_eq!(sanitize_folder_name("name..."), "name");
    }

    #[test]
    fn creates_unique_project_folders() {
        let dir = std::env::temp_dir().join(format!("orderly_proj_dir_test_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let a = create_project_dir(&dir, "测试项目").unwrap();
        let b = create_project_dir(&dir, "测试项目").unwrap();
        assert_eq!(a.file_name().unwrap(), "测试项目");
        assert_eq!(b.file_name().unwrap(), "测试项目-2");
        assert!(a.is_dir() && b.is_dir());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn normalizes_report_dates() {
        // 2026-12-28 是周一；2027-01-01 是周五 → 都归一到 2026-12-28 这一周
        assert_eq!(normalize_report_date("weekly", "2026-12-28").unwrap(), "2026-12-28");
        assert_eq!(normalize_report_date("weekly", "2027-01-01").unwrap(), "2026-12-28");
        assert_eq!(normalize_report_date("weekly", "2026-12-27").unwrap(), "2026-12-21");
        assert_eq!(normalize_report_date("daily", "2026-12-28").unwrap(), "2026-12-28");
        assert!(normalize_report_date("daily", "2026/12/28").is_err());
    }

    #[test]
    fn extracts_standard_codes() {
        // 软件/IT 标准（含 Windows 文件名里常见的 GBT / GB_T 写法）
        assert_eq!(extract_standard_code("GBT 8567-2006 计算机软件文档编制规范"), "GB/T 8567-2006");
        assert_eq!(extract_standard_code("GB_T 25000.51-2016 系统与软件工程"), "GB/T 25000.51-2016");
        assert_eq!(extract_standard_code("GB/T 8567-2006 计算机软件文档编制规范"), "GB/T 8567-2006");
        assert_eq!(extract_standard_code("SJ/T 11618-2016 软件工程"), "SJ/T 11618-2016");
        assert_eq!(extract_standard_code("ISO/IEC 25010-2011 系统与软件质量模型"), "ISO/IEC 25010-2011");
        assert_eq!(extract_standard_code("IEEE 830-1998 软件需求规格说明指南"), "IEEE 830-1998");
        assert_eq!(extract_standard_code("T/CECS 123-2020 某规程"), "T/CECS 123-2020");
        assert_eq!(extract_standard_code("DB33/T 1234-2021 浙江地标"), "DB33/T 1234-2021");
        assert_eq!(extract_standard_code("GB 16798-1997 食品机械安全卫生"), "GB 16798-1997");
        // 不应误判的普通文件名
        assert_eq!(extract_standard_code("GZ-12 布局图"), "");
        assert_eq!(extract_standard_code("方案说明"), "");
        assert_eq!(extract_standard_code("订单中心 v2 接口文档"), "");
    }
}
