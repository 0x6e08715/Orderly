//! 轻量项目文件夹监听：定时（4 秒）对比每个项目关联文件夹的「指纹」（路径 + 大小 + 修改时间），
//! 发现变化就向前端发 `projects-changed` 事件（携带发生变化的项目 id 列表），前端会自动重新扫描对应项目。
//!
//! 采用轮询而不是系统文件通知：不引入额外依赖，跨平台行为一致，也不会因为编辑器 / Git 的大量瞬时写入而刷屏。

use crate::commands::AppState;
use crate::db;
use std::collections::hash_map::DefaultHasher;
use std::collections::HashMap;
use std::hash::{Hash, Hasher};
use std::path::Path;
use std::time::{Duration, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};

const INTERVAL: Duration = Duration::from_secs(4);
/// 单个文件夹最多检查的条目数，超过后停止遍历（避免超大目录拖慢轮询）
const MAX_ENTRIES: usize = 4000;

fn skip_name(name: &str) -> bool {
    matches!(name, ".git" | "node_modules" | "target" | ".idea" | ".DS_Store" | "Thumbs.db")
}

fn hash_dir(root: &Path) -> u64 {
    let Ok(meta) = std::fs::metadata(root) else {
        return 0;
    };
    if !meta.is_dir() {
        return 0;
    }
    let mut hasher = DefaultHasher::new();
    root.hash(&mut hasher);
    let mut stack = vec![root.to_path_buf()];
    let mut visited = 0usize;
    while let Some(dir) = stack.pop() {
        let Ok(rd) = std::fs::read_dir(&dir) else {
            continue;
        };
        let mut entries: Vec<_> = rd.flatten().collect();
        entries.sort_by_key(|e| e.file_name());
        for entry in entries {
            if visited >= MAX_ENTRIES {
                break;
            }
            let name = entry.file_name();
            let name_s = name.to_string_lossy();
            if skip_name(&name_s) {
                continue;
            }
            visited += 1;
            let Ok(m) = entry.metadata() else {
                continue;
            };
            name_s.hash(&mut hasher);
            if m.is_dir() {
                if let Ok(t) = m.modified().and_then(|t| t.duration_since(UNIX_EPOCH).map_err(|_| std::io::Error::other("time"))) {
                    t.as_secs().hash(&mut hasher);
                }
                stack.push(entry.path());
            } else {
                m.len().hash(&mut hasher);
                if let Ok(t) = m.modified().and_then(|t| t.duration_since(UNIX_EPOCH).map_err(|_| std::io::Error::other("time"))) {
                    t.as_secs().hash(&mut hasher);
                    t.subsec_nanos().hash(&mut hasher);
                }
            }
        }
        if visited >= MAX_ENTRIES {
            break;
        }
    }
    visited.hash(&mut hasher);
    hasher.finish()
}

fn snapshot(app: &AppHandle) -> HashMap<String, u64> {
    let mut out = HashMap::new();
    let state = app.state::<AppState>();
    let projects = match state.db.lock() {
        Ok(conn) => db::list_projects(&conn).unwrap_or_default(),
        Err(_) => return out,
    };
    for p in projects {
        let mut h = DefaultHasher::new();
        p.folders.hash(&mut h);
        for f in &p.folders {
            hash_dir(Path::new(f)).hash(&mut h);
        }
        out.insert(p.id, h.finish());
    }
    out
}

pub fn spawn(app: AppHandle) {
    std::thread::Builder::new()
        .name("orderly-folder-watch".into())
        .spawn(move || {
            let mut last = snapshot(&app);
            loop {
                std::thread::sleep(INTERVAL);
                let cur = snapshot(&app);
                let mut changed: Vec<String> = Vec::new();
                for (id, sig) in &cur {
                    if last.get(id).map(|old| old != sig).unwrap_or(false) {
                        changed.push(id.clone());
                    }
                }
                for (id, _) in &last {
                    if !cur.contains_key(id) {
                        changed.push(id.clone());
                    }
                }
                last = cur;
                if !changed.is_empty() {
                    let _ = app.emit("projects-changed", changed);
                }
            }
        })
        .ok();
}
