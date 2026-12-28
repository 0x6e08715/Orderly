//! 在系统文件管理器中定位 / 打开文件与文件夹。
//!
//! 之前用的是 tauri-plugin-opener 的 `reveal_item_in_dir`：它在 tokio 阻塞线程池里调用
//! `SHOpenFolderAndSelectItems`，实测有两个问题：
//! 1. 资源管理器窗口经常不能置前（看起来像「点了没反应」）；
//! 2. 路径不存在时返回英文错误 `path doesn't exist`，提示不友好。
//!
//! 这里改为直接启动平台文件管理器：
//! - Windows：`explorer.exe /select,"<abs path>"`（文件与文件夹都选中，由资源管理器自己激活窗口）；
//!   打开目录内容用 `explorer.exe "<dir>"`；
//! - macOS：`open -R <path>` / `open <dir>`；
//! - 其他 Unix：`xdg-open <dir>`。
//!
//! 原路径不存在时退回到最近的已存在上级目录打开，并返回一条中文提示。

use std::path::{Path, PathBuf};

/// 在文件管理器中选中（reveal）文件 / 文件夹；返回空字符串表示正常，返回非空字符串表示带提示的降级结果。
pub fn reveal_in_explorer(path: &str) -> Result<String, String> {
    let raw = normalize(path);
    if raw.as_os_str().is_empty() {
        return Err("路径为空".into());
    }
    if raw.exists() {
        reveal_impl(&raw)?;
        return Ok(String::new());
    }
    if let Some(dir) = nearest_existing_dir(&raw) {
        open_dir_impl(&dir)?;
        return Ok(format!("原位置已不存在（可能已被移动或删除），已改为打开上级文件夹：{}", dir.display()));
    }
    Err("文件或文件夹不存在，且找不到可打开的上级文件夹".into())
}

/// 直接打开文件夹（显示目录内容）；传入文件时退化为定位该文件；路径不存在时打开最近的上级目录。
pub fn open_in_explorer(path: &str) -> Result<String, String> {
    let raw = normalize(path);
    if raw.as_os_str().is_empty() {
        return Err("路径为空".into());
    }
    if raw.is_dir() {
        open_dir_impl(&raw)?;
        return Ok(String::new());
    }
    if raw.exists() {
        reveal_impl(&raw)?;
        return Ok(String::new());
    }
    if let Some(dir) = nearest_existing_dir(&raw) {
        open_dir_impl(&dir)?;
        return Ok(format!("原位置已不存在（可能已被移动或删除），已改为打开上级文件夹：{}", dir.display()));
    }
    Err("文件夹不存在，且找不到可打开的上级文件夹".into())
}

fn normalize(path: &str) -> PathBuf {
    let trimmed = path.trim().trim_matches('"');
    let p = PathBuf::from(trimmed);
    // 统一为绝对路径并规整分隔符（不解析符号链接，不要求路径存在）
    std::path::absolute(&p).unwrap_or(p)
}

fn nearest_existing_dir(path: &Path) -> Option<PathBuf> {
    let mut cur = path.parent().map(|p| p.to_path_buf());
    while let Some(p) = cur {
        if p.is_dir() {
            return Some(p);
        }
        cur = p.parent().map(|x| x.to_path_buf());
    }
    None
}

// ---------------- Windows ----------------
#[cfg(target_os = "windows")]
mod imp {
    use super::*;
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    /// 去掉 `\\?\` 前缀（explorer.exe 对 verbatim 路径不友好）
    fn clean(p: &Path) -> String {
        let s = p.to_string_lossy().to_string();
        if let Some(rest) = s.strip_prefix(r"\\?\UNC\") {
            format!(r"\\{}", rest)
        } else if let Some(rest) = s.strip_prefix(r"\\?\") {
            rest.to_string()
        } else {
            s
        }
    }

    /// 驱动器根目录（如 `E:\`）没有父目录可定位，直接打开
    fn is_root(p: &Path) -> bool {
        p.parent().map(|x| x.as_os_str().is_empty()).unwrap_or(true)
    }

    pub fn reveal_impl(path: &Path) -> Result<(), String> {
        let abs = clean(path);
        if is_root(Path::new(&abs)) {
            return open_dir_impl(Path::new(&abs));
        }
        // 注意：/select, 后面只能给路径本身加引号，不能用 Rust 的 arg() 把整个参数再包一层引号
        Command::new("explorer.exe")
            .raw_arg(format!("/select,\"{}\"", abs))
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("无法启动资源管理器：{}", e))
    }

    pub fn open_dir_impl(path: &Path) -> Result<(), String> {
        Command::new("explorer.exe")
            .raw_arg(format!("\"{}\"", clean(path)))
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("无法启动资源管理器：{}", e))
    }
}

// ---------------- macOS ----------------
#[cfg(target_os = "macos")]
mod imp {
    use super::*;
    use std::process::Command;

    pub fn reveal_impl(path: &Path) -> Result<(), String> {
        Command::new("open")
            .arg("-R")
            .arg(path)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("无法启动访达：{}", e))
    }

    pub fn open_dir_impl(path: &Path) -> Result<(), String> {
        Command::new("open")
            .arg(path)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("无法启动访达：{}", e))
    }
}

// ---------------- 其他 Unix（Linux 等） ----------------
#[cfg(all(unix, not(target_os = "macos")))]
mod imp {
    use super::*;
    use std::process::Command;

    pub fn reveal_impl(path: &Path) -> Result<(), String> {
        let dir = if path.is_dir() {
            path.to_path_buf()
        } else {
            path.parent().map(|p| p.to_path_buf()).unwrap_or_else(|| path.to_path_buf())
        };
        open_dir_impl(&dir)
    }

    pub fn open_dir_impl(path: &Path) -> Result<(), String> {
        Command::new("xdg-open")
            .arg(path)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("无法启动文件管理器：{}", e))
    }
}

use imp::{open_dir_impl, reveal_impl};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_paths() {
        // 绝对路径保持不变并规整分隔符；相对路径转为绝对路径；空字符串保持为空
        let abs = normalize(r"E:\a b\项目\file.md");
        assert_eq!(abs, PathBuf::from(r"E:\a b\项目\file.md"));
        assert!(normalize("relative.txt").is_absolute());
        assert!(normalize(r#"  "E:\x\y.txt"  "#) == PathBuf::from(r"E:\x\y.txt"));
        assert!(normalize("   ").as_os_str().is_empty());
    }

    #[test]
    fn finds_nearest_existing_parent() {
        let dir = std::env::temp_dir().join(format!("orderly_reveal_test_{}", std::process::id()));
        let sub = dir.join("a").join("b");
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&sub).unwrap();
        // 文件不存在，但父目录 sub 存在
        let missing = sub.join("missing.txt");
        assert_eq!(nearest_existing_dir(&missing), Some(sub.clone()));
        // 多层不存在的子目录，退回到最近的已存在祖先
        let deep_missing = sub.join("x").join("y").join("z.txt");
        assert_eq!(nearest_existing_dir(&deep_missing), Some(sub.clone()));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
