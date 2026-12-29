use crate::models::{FsNode, ScanResult, VersionGroup};
use regex::Regex;
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use walkdir::WalkDir;

const MAX_DEPTH: usize = 7;
/// 单个目录最多保留的文件 / 子目录数量：防止超大目录一次性生成几万个节点拖垮导图，
/// 超出的部分会在节点上标记 `truncated`（前端显示「部分」提示），完整文件仍可用搜索查找。
const MAX_FILES_PER_DIR: usize = 1000;
const MAX_DIRS_PER_DIR: usize = 200;
const HIDDEN_DIRS: &[&str] = &[".git", "node_modules", "target", "__pycache__", "$RECYCLE.BIN", "System Volume Information"];

fn trim_sep(s: &str) -> &str {
    s.trim_matches(|c: char| c.is_whitespace() || matches!(c, '-' | '_' | '.' | '·' | '~' | '—'))
}

fn patterns() -> &'static Vec<Regex> {
    static RE: OnceLock<Vec<Regex>> = OnceLock::new();
    RE.get_or_init(|| {
        let raw = [
            // copy numbers: (1), （2）, [3]
            r"(?i)[\(（\[【]\s*\d{1,3}\s*[\)）\]】]$",
            // versions: v1, v1.2, ver2, rev3, V2
            r"(?i)(?:^|[\s\-_·])?(?:ver|rev|v)\s*\d+(?:\.\d+)*$",
            // Chinese version markers
            r"(?:第?\d+版|版本?\d*|改\d*|修改稿\d*|修订稿?\d*|最终版\d*|最终稿?\d*|终稿\d*|定稿\d*|初稿\d*|送审稿?\d*|报审稿?\d*|报批稿?\d*|评审稿?\d*|发布稿?\d*|完成版\d*|正式版\d*|副本\d*|备份\d*|重修版\d*)$",
            // English markers
            r"(?i)(?:final|draft|copy|backup|revised|updated|new|old|ok|done)$",
            // trailing dates: 2024-01-02, 2024.1.2, 20240102, 2024-01
            r"(?:20\d{2}[-_.]?\d{1,2}[-_.]?\d{1,2}|20\d{2}[-_.]?\d{2}|20\d{2}[-_.]\d{1,2})$",
        ];
        raw.iter().map(|p| Regex::new(p).unwrap()).collect()
    })
}

/// Normalize a file stem by stripping version / copy / date markers so that
/// "方案说明-修改稿", "方案说明_最终版(2)", "方案说明 v3" all collapse to "方案说明".
pub fn normalize_stem(stem: &str) -> String {
    let mut cur = stem.trim().to_string();
    let pats = patterns();
    for _ in 0..10 {
        let before = cur.clone();
        for re in pats {
            if let Some(m) = re.find(&cur) {
                if m.end() == cur.len() && m.start() > 0 {
                    let head = trim_sep(&cur[..m.start()]);
                    if !head.is_empty() {
                        cur = head.to_string();
                        break;
                    }
                }
            }
        }
        if cur == before {
            break;
        }
    }
    trim_sep(&cur).to_lowercase()
}

pub fn preview_kind_for(ext: &str) -> &'static str {
    crate::preview::preview_kind(ext)
}

#[derive(Clone)]
struct FileEntry {
    path: PathBuf,
    name: String,
    stem: String,
    ext: String,
    size: u64,
    mtime: i64,
}

fn group_key(dir: &Path, norm_base: &str, ext: &str) -> String {
    format!("{}|{}|{}", dir.to_string_lossy().to_lowercase(), norm_base, ext)
}

struct ScanCtx {
    finals: HashMap<String, String>,
    groups: BTreeMap<String, VersionGroup>,
    notes: HashMap<String, String>,
    total_files: usize,
}

pub fn scan(roots: Vec<PathBuf>, finals: HashMap<String, String>, notes: HashMap<String, String>) -> ScanResult {
    let mut ctx = ScanCtx {
        finals,
        groups: BTreeMap::new(),
        notes,
        total_files: 0,
    };
    let mut out_roots = Vec::new();
    for (idx, root) in roots.iter().enumerate() {
        if !root.exists() {
            out_roots.push(FsNode {
                id: format!("root:{}", idx),
                name: format!("{}（路径不存在）", root.file_name().and_then(|n| n.to_str()).unwrap_or("未命名")),
                path: root.to_string_lossy().to_string(),
                kind: "root".into(),
                ext: String::new(),
                size: 0,
                mtime: 0,
                children: Vec::new(),
                file_count: 0,
                truncated: false,
                is_final: false,
                version_count: 0,
                preview_kind: "unsupported".into(),
                note: String::new(),
            });
            continue;
        }
        let node = build_dir(&mut ctx, root, idx, 0, true);
        out_roots.push(node);
    }
    let groups: Vec<VersionGroup> = ctx.groups.into_values().collect();
    ScanResult {
        roots: out_roots,
        groups,
        total_files: ctx.total_files,
        truncated: false,
    }
}

fn build_dir(ctx: &mut ScanCtx, dir: &Path, root_idx: usize, depth: usize, is_root: bool) -> FsNode {
    let name = if is_root {
        dir.file_name()
            .and_then(|n| n.to_str())
            .map(|s| s.to_string())
            .unwrap_or_else(|| dir.to_string_lossy().to_string())
    } else {
        dir.file_name().and_then(|n| n.to_str()).unwrap_or("未命名").to_string()
    };
    let meta = std::fs::metadata(dir).ok();
    let mtime = meta
        .as_ref()
        .and_then(|m| m.modified().ok())
        .map(crate::db::unix_mtime)
        .unwrap_or(0);
    let mut node = FsNode {
        id: if is_root { format!("root:{}", root_idx) } else { format!("dir:{}", dir.to_string_lossy()) },
        name,
        path: dir.to_string_lossy().to_string(),
        kind: if is_root { "root".into() } else { "dir".into() },
        ext: String::new(),
        size: 0,
        mtime,
        children: Vec::new(),
        file_count: 0,
        truncated: false,
        is_final: false,
        version_count: 0,
        preview_kind: "folder".into(),
        note: ctx.notes.get(&dir.to_string_lossy().to_string()).cloned().unwrap_or_default(),
    };

    if depth >= MAX_DEPTH {
        node.truncated = true;
        return node;
    }

    let mut dirs: Vec<PathBuf> = Vec::new();
    let mut files: Vec<FileEntry> = Vec::new();
    let read = match std::fs::read_dir(dir) {
        Ok(r) => r,
        Err(_) => {
            node.truncated = true;
            return node;
        }
    };
    for entry in read.flatten() {
        let path = entry.path();
        let fname = entry.file_name().to_string_lossy().to_string();
        if fname.starts_with('.') || fname.starts_with("~$") {
            continue;
        }
        let ft = match entry.file_type() {
            Ok(t) => t,
            Err(_) => continue,
        };
        if ft.is_dir() {
            if HIDDEN_DIRS.iter().any(|h| h.eq_ignore_ascii_case(&fname)) {
                continue;
            }
            dirs.push(path);
        } else if ft.is_file() {
            let meta = match entry.metadata() {
                Ok(m) => m,
                Err(_) => continue,
            };
            ctx.total_files += 1;
            let ext = path.extension().and_then(|e| e.to_str()).map(|s| s.to_lowercase()).unwrap_or_default();
            let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_string();
            files.push(FileEntry {
                path,
                name: fname,
                stem,
                ext,
                size: meta.len(),
                mtime: meta.modified().ok().map(crate::db::unix_mtime).unwrap_or(0),
            });
        }
    }
    dirs.sort_by(|a, b| {
        natural_cmp(
            &a.file_name().unwrap_or_default().to_string_lossy(),
            &b.file_name().unwrap_or_default().to_string_lossy(),
        )
    });
    files.sort_by(|a, b| natural_cmp(&a.name, &b.name));

    // ---- 超大目录截断：只保留前 N 项参与建图，避免导图节点爆炸 ----
    if dirs.len() > MAX_DIRS_PER_DIR {
        dirs.truncate(MAX_DIRS_PER_DIR);
        node.truncated = true;
    }
    if files.len() > MAX_FILES_PER_DIR {
        files.truncate(MAX_FILES_PER_DIR);
        node.truncated = true;
    }

    // ---- detect version groups within this directory ----
    let mut by_norm: HashMap<(String, String), Vec<usize>> = HashMap::new();
    for (i, f) in files.iter().enumerate() {
        if f.stem.is_empty() {
            continue;
        }
        let nb = normalize_stem(&f.stem);
        if nb.is_empty() {
            continue;
        }
        by_norm.entry((nb, f.ext.clone())).or_default().push(i);
    }
    let mut local_groups: HashMap<(String, String), String> = HashMap::new();
    for ((nb, ext), idxs) in &by_norm {
        let changed_any = idxs.iter().any(|&i| files[i].stem.to_lowercase() != *nb);
        if idxs.len() < 2 || !changed_any {
            continue;
        }
        let key = group_key(dir, nb, ext);
        let mut members: Vec<&FileEntry> = idxs.iter().map(|&i| &files[i]).collect();
        members.sort_by_key(|f| f.mtime);
        let final_path = ctx
            .finals
            .get(&key)
            .filter(|p| members.iter().any(|m| m.path.to_string_lossy() == p.as_str()))
            .cloned()
            .unwrap_or_else(|| members.last().map(|m| m.path.to_string_lossy().to_string()).unwrap_or_default());
        let group_nodes: Vec<FsNode> = members
            .iter()
            .map(|f| make_file_node(ctx, f, f.path.to_string_lossy().as_ref() == final_path))
            .collect();
        let base_name = Path::new(&final_path)
            .file_stem()
            .and_then(|s| s.to_str())
            .map(|s| s.to_string())
            .unwrap_or_else(|| nb.clone());
        let group_node = FsNode {
            id: format!("group:{}", key),
            name: base_name,
            path: final_path.clone(),
            kind: "group".into(),
            ext: ext.clone(),
            size: 0,
            mtime: members.last().map(|m| m.mtime).unwrap_or(0),
            children: group_nodes,
            file_count: members.len(),
            truncated: false,
            is_final: true,
            version_count: members.len(),
            preview_kind: preview_kind_for(ext).to_string(),
            note: ctx.notes.get(&final_path).cloned().unwrap_or_default(),
        };
        ctx.groups.insert(
            key.clone(),
            VersionGroup {
                key: key.clone(),
                dir: dir.to_string_lossy().to_string(),
                base: nb.clone(),
                ext: ext.clone(),
                final_path,
                members: group_node.children.clone(),
            },
        );
        local_groups.insert((nb.clone(), ext.clone()), key);
    }

    // ---- file children with groups collapsed ----
    let mut file_children: Vec<FsNode> = Vec::new();
    let mut emitted_groups: Vec<String> = Vec::new();
    for f in &files {
        let nb = normalize_stem(&f.stem);
        if let Some(key) = local_groups.get(&(nb, f.ext.clone())) {
            if emitted_groups.contains(key) {
                continue;
            }
            emitted_groups.push(key.clone());
            if let Some(g) = ctx.groups.get(key) {
                file_children.push(FsNode {
                    id: format!("group:{}", key),
                    name: g.base.clone(),
                    path: g.final_path.clone(),
                    kind: "group".into(),
                    ext: g.ext.clone(),
                    size: 0,
                    mtime: g.members.iter().map(|m| m.mtime).max().unwrap_or(0),
                    children: g.members.clone(),
                    file_count: g.members.len(),
                    truncated: false,
                    is_final: true,
                    version_count: g.members.len(),
                    preview_kind: preview_kind_for(&g.ext).to_string(),
                    note: ctx.notes.get(&g.final_path).cloned().unwrap_or_default(),
                });
            }
        } else {
            file_children.push(make_file_node(ctx, f, false));
        }
    }

    // ---- sub directories ----
    let mut children: Vec<FsNode> = Vec::new();
    for d in &dirs {
        if ctx.total_files > 150_000 {
            node.truncated = true;
            break;
        }
        children.push(build_dir(ctx, d, root_idx, depth + 1, false));
    }
    children.extend(file_children);
    node.children = children;
    node.file_count = count_leaves(&node);
    node
}

fn count_leaves(n: &FsNode) -> usize {
    if n.kind == "file" || n.kind == "group" {
        return 1;
    }
    n.children.iter().map(count_leaves).sum()
}

fn make_file_node(ctx: &mut ScanCtx, f: &FileEntry, is_final: bool) -> FsNode {
    let p = f.path.to_string_lossy().to_string();
    FsNode {
        id: format!("file:{}", p),
        name: f.name.clone(),
        path: p.clone(),
        kind: "file".into(),
        ext: f.ext.clone(),
        size: f.size,
        mtime: f.mtime,
        children: Vec::new(),
        file_count: 0,
        truncated: false,
        is_final,
        version_count: 0,
        preview_kind: preview_kind_for(&f.ext).to_string(),
        note: ctx.notes.get(&p).cloned().unwrap_or_default(),
    }
}

/// Natural sort: "2 基础资料" before "10 成果", case-insensitive.
pub fn natural_cmp(a: &str, b: &str) -> std::cmp::Ordering {
    let mut ai = a.chars().peekable();
    let mut bi = b.chars().peekable();
    loop {
        match (ai.peek().copied(), bi.peek().copied()) {
            (None, None) => return std::cmp::Ordering::Equal,
            (None, Some(_)) => return std::cmp::Ordering::Less,
            (Some(_), None) => return std::cmp::Ordering::Greater,
            (Some(ca), Some(cb)) => {
                if ca.is_ascii_digit() && cb.is_ascii_digit() {
                    let mut na = String::new();
                    while let Some(&c) = ai.peek() {
                        if c.is_ascii_digit() {
                            na.push(c);
                            ai.next();
                        } else {
                            break;
                        }
                    }
                    let mut nb = String::new();
                    while let Some(&c) = bi.peek() {
                        if c.is_ascii_digit() {
                            nb.push(c);
                            bi.next();
                        } else {
                            break;
                        }
                    }
                    let va: u128 = na.parse().unwrap_or(0);
                    let vb: u128 = nb.parse().unwrap_or(0);
                    if va != vb {
                        return va.cmp(&vb);
                    }
                    if na.len() != nb.len() {
                        return na.len().cmp(&nb.len());
                    }
                } else {
                    let la = ca.to_lowercase().next().unwrap_or(ca);
                    let lb = cb.to_lowercase().next().unwrap_or(cb);
                    if la != lb {
                        return la.cmp(&lb);
                    }
                    ai.next();
                    bi.next();
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_version_markers() {
        assert_eq!(normalize_stem("方案说明-修改稿"), "方案说明");
        assert_eq!(normalize_stem("方案说明_最终版(2)"), "方案说明");
        assert_eq!(normalize_stem("方案说明-最终版"), "方案说明");
        assert_eq!(normalize_stem("桥型布置图_v1"), "桥型布置图");
        assert_eq!(normalize_stem("桥型布置图_v1.2"), "桥型布置图");
        assert_eq!(normalize_stem("桥型布置图-修改稿"), "桥型布置图");
        assert_eq!(normalize_stem("桥型布置图（2）"), "桥型布置图");
        assert_eq!(normalize_stem("平面布置图"), "平面布置图");
        assert_eq!(normalize_stem("GZ-12 布局图v3"), "gz-12 布局图");
        assert_eq!(normalize_stem("report final"), "report");
        assert_eq!(normalize_stem("方案 2026-01-02"), "方案");
        assert_eq!(normalize_stem("最终版"), "最终版");
    }

    #[test]
    fn natural_order() {
        assert!(natural_cmp("2 基础资料", "10 成果") == std::cmp::Ordering::Less);
        assert!(natural_cmp("a", "A") == std::cmp::Ordering::Equal);
    }

    #[test]
    fn scans_and_groups_versions() {
        let dir = std::env::temp_dir().join(format!("orderly_scan_test_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let sub = dir.join("03 施工图");
        std::fs::create_dir_all(&sub).unwrap();
        std::fs::write(sub.join("方案说明.docx"), b"a").unwrap();
        std::fs::write(sub.join("方案说明-修改稿.docx"), b"ab").unwrap();
        std::fs::write(sub.join("方案说明-最终版.docx"), b"abc").unwrap();
        std::fs::write(dir.join("说明.txt"), b"hello").unwrap();

        // 1) no override -> a version group is detected, collapsed to a single node
        let res = scan(vec![dir.clone()], HashMap::new(), HashMap::new());
        assert_eq!(res.groups.len(), 1);
        let g = &res.groups[0];
        assert_eq!(g.members.len(), 3);
        assert_eq!(res.roots[0].children.len(), 2); // one dir + one file
        let dir_node = &res.roots[0].children[0];
        assert_eq!(dir_node.children.len(), 1);
        assert_eq!(dir_node.children[0].kind, "group");
        assert_eq!(dir_node.children[0].version_count, 3);

        // 2) override final -> respected
        let mut finals = HashMap::new();
        let key = format!("{}|{}|{}", sub.to_string_lossy().to_lowercase(), "方案说明", "docx");
        let chosen = sub.join("方案说明-修改稿.docx").to_string_lossy().to_string();
        finals.insert(key, chosen.clone());
        let res2 = scan(vec![dir.clone()], finals, HashMap::new());
        assert_eq!(res2.groups[0].final_path, chosen);
        assert!(res2.roots[0].children[0].children[0].children.iter().any(|m| m.path == chosen && m.is_final));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn caps_oversized_directories() {
        let dir = std::env::temp_dir().join(format!("orderly_scan_cap_test_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        // 1005 个文件 + 205 个子目录，超过单目录上限
        for i in 0..(MAX_FILES_PER_DIR + 5) {
            std::fs::write(dir.join(format!("file-{i:04}.txt")), b"x").unwrap();
        }
        for i in 0..(MAX_DIRS_PER_DIR + 5) {
            std::fs::create_dir_all(dir.join(format!("dir-{i:03}"))).unwrap();
        }
        let res = scan(vec![dir.clone()], HashMap::new(), HashMap::new());
        let root = &res.roots[0];
        assert!(root.truncated);
        assert_eq!(res.total_files, MAX_FILES_PER_DIR + 5);
        let kept_dirs = root.children.iter().filter(|c| c.kind == "dir").count();
        let kept_files = root.children.iter().filter(|c| c.kind == "file").count();
        assert_eq!(kept_dirs, MAX_DIRS_PER_DIR);
        assert_eq!(kept_files, MAX_FILES_PER_DIR);
        // 保留的是自然排序后的前 N 项
        assert_eq!(root.children.iter().find(|c| c.kind == "file").map(|c| c.name.as_str()), Some("file-0000.txt"));
        let _ = std::fs::remove_dir_all(&dir);
    }
}

/// Collect file paths (used for search) with pruning of hidden/system directories.
pub fn walk_files(root: &Path, out: &mut Vec<PathBuf>) {
    for entry in WalkDir::new(root)
        .max_depth(8)
        .follow_links(false)
        .into_iter()
        .filter_entry(|e| {
            if e.depth() == 0 {
                return true;
            }
            let name = e.file_name().to_string_lossy();
            if name.starts_with('.') {
                return false;
            }
            !(e.file_type().is_dir() && HIDDEN_DIRS.iter().any(|h| h.eq_ignore_ascii_case(&name)))
        })
        .flatten()
    {
        if entry.file_type().is_file() {
            out.push(entry.path().to_path_buf());
        }
    }
}
