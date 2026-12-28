//! 读取项目文件夹对应的 Git 仓库状态与最近提交（只读调用本机 git 命令，不修改仓库）。

use crate::models::{GitCommit, GitInfo};
use std::path::{Path, PathBuf};
use std::process::Command;

fn run_git(dir: &Path, args: &[&str]) -> Option<String> {
    let mut cmd = Command::new("git");
    cmd.arg("-C").arg(dir).args(args);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let out = cmd.output().ok()?;
    if !out.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&out.stdout).to_string())
}

fn remote_web_url(raw: &str) -> String {
    let r = raw.trim();
    if r.is_empty() {
        return String::new();
    }
    let mut s = r.to_string();
    if let Some(rest) = s.strip_prefix("git@") {
        if let Some((host, path)) = rest.split_once(':') {
            s = format!("https://{}/{}", host, path.trim_start_matches('/'));
        }
    } else if let Some(rest) = s.strip_prefix("ssh://git@") {
        s = format!("https://{}", rest);
    }
    if let Some(rest) = s.strip_suffix(".git") {
        s = rest.to_string();
    }
    s
}

fn empty_info() -> GitInfo {
    GitInfo {
        is_repo: false,
        repo_root: String::new(),
        folder: String::new(),
        branch: String::new(),
        remote: String::new(),
        remote_url: String::new(),
        ahead: 0,
        behind: 0,
        staged: 0,
        changed: 0,
        untracked: 0,
        commits: Vec::new(),
    }
}

fn parse_number_after(haystack: &str, key: &str) -> i64 {
    haystack
        .find(key)
        .and_then(|i| {
            haystack[i + key.len()..]
                .chars()
                .take_while(|c| c.is_ascii_digit())
                .collect::<String>()
                .parse::<i64>()
                .ok()
        })
        .unwrap_or(0)
}

pub fn git_info(folders: &[String]) -> GitInfo {
    let mut candidates: Vec<PathBuf> = Vec::new();
    for f in folders {
        let p = PathBuf::from(f);
        if p.is_dir() {
            candidates.push(p);
        }
    }
    // 项目文件夹本身不是仓库时，再检查它的一层子目录里有没有仓库（例如项目根目录下放了一个 git 仓库）
    let mut extra: Vec<PathBuf> = Vec::new();
    for c in &candidates {
        if let Ok(rd) = std::fs::read_dir(c) {
            for e in rd.flatten().take(24) {
                let p = e.path();
                if p.is_dir() && p.join(".git").exists() {
                    extra.push(p);
                }
            }
        }
    }
    candidates.extend(extra);

    for dir in candidates {
        let Some(root_s) = run_git(&dir, &["rev-parse", "--show-toplevel"]) else {
            continue;
        };
        let root_s = root_s.trim().to_string();
        if root_s.is_empty() || !Path::new(&root_s).is_dir() {
            continue;
        }
        let root = Path::new(&root_s);
        if root.join(".git").exists() == false {
            continue;
        }

        let mut branch = String::new();
        let mut ahead = 0i64;
        let mut behind = 0i64;
        let mut staged = 0i64;
        let mut changed = 0i64;
        let mut untracked = 0i64;

        if let Some(st) = run_git(root, &["--no-optional-locks", "status", "--porcelain=v1", "-b", "--untracked-files=normal"]) {
            let mut lines = st.lines();
            if let Some(first) = lines.next() {
                if let Some(rest) = first.strip_prefix("## ") {
                    if rest.starts_with("HEAD (no branch)") {
                        branch = String::new();
                    } else if let Some(idx) = rest.find("No commits yet on ") {
                        branch = rest[idx + "No commits yet on ".len()..]
                            .split_whitespace()
                            .next()
                            .unwrap_or("")
                            .to_string();
                    } else {
                        branch = rest.split("...").next().unwrap_or(rest).split_whitespace().next().unwrap_or("").to_string();
                    }
                    ahead = parse_number_after(rest, "ahead ");
                    behind = parse_number_after(rest, "behind ");
                }
            }
            for line in lines {
                let b = line.as_bytes();
                if b.len() < 2 {
                    continue;
                }
                let x = b[0] as char;
                let y = b[1] as char;
                if x == '!' && y == '!' {
                    continue;
                }
                if x == '?' && y == '?' {
                    untracked += 1;
                    continue;
                }
                if x != ' ' {
                    staged += 1;
                }
                if y != ' ' {
                    changed += 1;
                }
            }
        }

        let remote = run_git(root, &["remote", "get-url", "origin"]).map(|s| s.trim().to_string()).unwrap_or_default();
        let remote_url = remote_web_url(&remote);

        let mut commits: Vec<GitCommit> = Vec::new();
        if let Some(log) = run_git(root, &["log", "-8", "--date=short", "--pretty=format:%h%x1f%ad%x1f%an%x1f%s"]) {
            for line in log.lines() {
                let parts: Vec<&str> = line.split('\u{1f}').collect();
                if parts.len() >= 4 {
                    commits.push(GitCommit {
                        hash: parts[0].to_string(),
                        date: parts[1].to_string(),
                        author: parts[2].to_string(),
                        subject: parts[3].to_string(),
                    });
                }
            }
        }

        return GitInfo {
            is_repo: true,
            repo_root: root_s,
            folder: dir.to_string_lossy().to_string(),
            branch,
            remote,
            remote_url,
            ahead,
            behind,
            staged,
            changed,
            untracked,
            commits,
        };
    }

    empty_info()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_remote_urls() {
        assert_eq!(remote_web_url("git@github.com:0x6e08715/Orderly.git"), "https://github.com/0x6e08715/Orderly");
        assert_eq!(remote_web_url("https://github.com/0x6e08715/Orderly.git"), "https://github.com/0x6e08715/Orderly");
        assert_eq!(remote_web_url("ssh://git@gitee.com/C0xCA/NovelForge2.git"), "https://gitee.com/C0xCA/NovelForge2");
        assert_eq!(remote_web_url("  "), "");
    }

    #[test]
    fn parses_status_numbers() {
        assert_eq!(parse_number_after("main...origin/main [ahead 2, behind 1]", "ahead "), 2);
        assert_eq!(parse_number_after("main...origin/main [ahead 2, behind 1]", "behind "), 1);
        assert_eq!(parse_number_after("main...origin/main [gone]", "ahead "), 0);
        // 非仓库目录不会报错
        let info = git_info(&[]);
        assert!(!info.is_repo);
    }
}
