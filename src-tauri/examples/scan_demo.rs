//! Dev helper: exercise scan + preview + themes against the real local database.
//! Usage: cargo run --example scan_demo -- <db_path>

use orderly_lib::{db, preview, scanner};
use std::path::{Path, PathBuf};

fn main() {
    let db_path = std::env::args().nth(1).expect("db path");
    let conn = db::open(Path::new(&db_path)).expect("open db");
    let projects = db::list_projects(&conn).expect("list projects");
    for p in &projects {
        println!("project: {} folders={:?}", p.name, p.folders);
        let roots: Vec<PathBuf> = p.folders.iter().map(PathBuf::from).collect();
        let finals = db::version_finals(&conn, &p.id);
        let notes = db::notes_for(&conn, &p.id);
        let scan = scanner::scan(roots, finals, notes);
        println!("  total_files={} groups={}", scan.total_files, scan.groups.len());
        for g in &scan.groups {
            println!("  group: {} members={} final={}", g.base, g.members.len(), g.final_path);
            let pv = preview::preview_file(Path::new(&g.final_path));
            println!("    preview kind={} msg={:?}", pv.kind, pv.message);
        }
        let themes = db::list_themes(&conn, &p.id).expect("list themes");
        for t in &themes {
            println!("  theme: {} items={}", t.name, t.items.len());
            for it in &t.items {
                println!("    item: {} -> {:?}", it.name, it.preview_kind);
            }
        }
        // preview every file found in the tree
        fn walk(nodes: &[orderly_lib::models::FsNode], out: &mut Vec<String>) {
            for n in nodes {
                if n.kind == "file" || n.kind == "group" {
                    out.push(n.path.clone());
                }
                walk(&n.children, out);
            }
        }
        let mut files = Vec::new();
        walk(&scan.roots, &mut files);
        for f in files {
            let pv = preview::preview_file(Path::new(&f));
            println!(
                "  preview {} => kind={} blocks={:?} text_len={:?} msg={:?}",
                Path::new(&f).file_name().unwrap().to_string_lossy(),
                pv.kind,
                pv.blocks.as_ref().map(|b| b.len()),
                pv.text.as_ref().map(|t| t.len()),
                pv.message
            );
        }
    }
}
