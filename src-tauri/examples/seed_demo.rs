//! Dev helper: reset the DEMO data and seed a software-project demo into the local Orderly database.
//! Only rows created by this demo (demo project names / orderly-demo files / demo kb pages / demo todos / demo map layers)
//! are removed first — other projects in the database are never touched.
//!
//! Usage:
//!   cargo run --example seed_demo -- <db_path> <project_folder> [<library_demo_folder>]

use chrono::{Datelike, Duration, Local};
use orderly_lib::models::NewProject;
use orderly_lib::{db, modules};
use rusqlite::params;
use std::path::Path;

fn note(conn: &rusqlite::Connection, project_id: &str, path: &Path, content: &str) {
    let _ = conn.execute(
        "INSERT OR REPLACE INTO notes (project_id, ref_path, content, updated_at) VALUES (?1,?2,?3,?4)",
        params![project_id, path.to_string_lossy().to_string(), content, db::now()],
    );
}

fn main() {
    let mut args = std::env::args().skip(1);
    let db_path = args.next().expect("db path");
    let folder = args.next().expect("project folder");
    let lib_folder = args.next().unwrap_or_default();
    let mut conn = db::open(Path::new(&db_path)).expect("open db");

    // ---------- 1) clean up previously seeded demo data ----------
    for name in ["翠湖花园 3-502 厨房改造", "订单中心 v2.0 重构"] {
        let _ = conn.execute("DELETE FROM projects WHERE name = ?1", params![name]);
    }
    let _ = conn.execute("DELETE FROM library_items WHERE file_path LIKE '%orderly-demo%'", []);
    let _ = conn.execute(
        "DELETE FROM kb_pages WHERE (title LIKE '发布检查清单%' OR title LIKE '排障复盘%' OR title = '会议纪要')
           AND (content LIKE '%订单中心 v2.0%' OR content LIKE '%翠湖花园%' OR content LIKE '%发布检查清单%' OR content LIKE '%排障复盘%')",
        [],
    );
    for t in [
        "催减速机的交期",
        "把报价单发给客户确认",
        "整理本周评审意见并归档",
        "约周女士现场复测岛台尺寸",
        "评审支付回调幂等方案",
        "确认回归测试环境与测试数据",
        "整理 v2.0 发布说明并同步运营",
        "完成订单状态机重构自测",
    ] {
        let _ = conn.execute("DELETE FROM todos WHERE title = ?1", params![t]);
    }
    // ---------- 2) demo software project ----------
    let project = db::create_project(
        &mut conn,
        NewProject {
            name: "订单中心 v2.0 重构".into(),
            client: "电商产品线".into(),
            code: "ORD-2026-018".into(),
            location: "git.internal/shop/order-center".into(),
            owner: "陈序".into(),
            industry: "software".into(),
            stage: "测试验证".into(),
            status: "测试中".into(),
            start_date: "2026-10-12".into(),
            due_date: "2027-01-20".into(),
            color: "#007aff".into(),
            description: "订单中心服务拆分与重构：支付回调幂等、订单状态机重构、灰度迁移与双写校验。".into(),
            folders: vec![folder.clone()],
            repo_url: "https://git.example.com/shop/order-center".into(),
            tech_stack: "Java 17 · Spring Boot 3 · MySQL · Redis · Kafka".into(),
        },
    )
    .expect("create project");
    let _ = conn.execute("UPDATE projects SET progress = 68 WHERE id = ?1", params![project.id]);

    // theme: 发版必看
    let theme_id = uuid::Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO themes (id, project_id, name, color, created_at, sort) VALUES (?1,?2,'发版必看','#af52de',?3,1)",
        params![theme_id, project.id, db::now()],
    )
    .unwrap();

    let root = Path::new(&folder);
    let dir1 = root.join("01 需求与原型");
    let dir2 = root.join("02 架构与设计");
    let dir3 = root.join("03 测试与验收");
    let dir4 = root.join("04 发布与运维");
    let final_spec = dir1.join("需求规格说明书-定稿.md");
    let arch_v2 = dir2.join("架构设计_v2.md");
    let release_list = dir4.join("发布检查清单.md");
    let api_doc = dir2.join("接口文档-支付回调.md");

    for (path, name, kind) in [
        (final_spec.clone(), "需求规格说明书-定稿.md".to_string(), "file"),
        (arch_v2.clone(), "架构设计_v2.md".to_string(), "file"),
        (release_list.clone(), "发布检查清单.md".to_string(), "file"),
        (api_doc.clone(), "接口文档-支付回调.md".to_string(), "file"),
    ] {
        let _ = conn.execute(
            "INSERT INTO theme_items (id, theme_id, path, name, kind, created_at) VALUES (?1,?2,?3,?4,?5,?6)",
            params![uuid::Uuid::new_v4().to_string(), theme_id, path.to_string_lossy().to_string(), name, kind, db::now()],
        );
    }

    // version final overrides (default would pick the newest file by mtime)
    for (dir, base, ext, final_path) in [
        (&dir1, "需求规格说明书", "md", &final_spec),
        (&dir2, "架构设计", "md", &arch_v2),
    ] {
        let key = format!("{}|{}|{}", dir.to_string_lossy().to_lowercase(), base, ext);
        let _ = conn.execute(
            "INSERT OR REPLACE INTO version_finals (project_id, group_key, final_path, updated_at) VALUES (?1,?2,?3,?4)",
            params![project.id, key, final_path.to_string_lossy().to_string(), db::now()],
        );
    }

    note(&conn, &project.id, &release_list, "上线前与值班同学逐项核对；回滚脚本放在运维仓库 ops/rollback/order-center。");
    note(&conn, &project.id, &final_spec, "评审通过版本（2026-12-18）。后续变更走需求单 ORD-2214，改完记得另存为新版本。");
    note(&conn, &project.id, &dir3.join("测试计划.md"), "联调用例优先级最高：下单、支付回调、取消、退款四条链路。");

    // ---------- 3) library demo items (auto-classified) ----------
    if !lib_folder.is_empty() {
        let mut paths: Vec<String> = Vec::new();
        if let Ok(rd) = std::fs::read_dir(&lib_folder) {
            for entry in rd.flatten() {
                if entry.file_type().map(|t| t.is_file()).unwrap_or(false) {
                    paths.push(entry.path().to_string_lossy().to_string());
                }
            }
        }
        paths.sort();
        match modules::add_library_items(&conn, &paths) {
            Ok((added, _)) => println!("library: added {} demo items", added),
            Err(e) => eprintln!("library seed failed: {}", e),
        }
    }

    // ---------- 4) knowledge base demo pages ----------
    let release_checklist = "# 发布检查清单：订单中心 v2.0\n\n- 版本号：v2.0.0\n- 发布窗口：2027-01-08 22:00 — 24:00\n- 发布负责人：陈序\n- 回滚负责人：王敏\n\n## 发布前\n- [x] 代码冻结，release/2.0 分支合并完成\n- [x] 单元测试、集成测试通过（覆盖率 81%）\n- [ ] 全量回归测试通过\n- [ ] 数据库变更脚本评审并备份\n- [ ] 配置项与开关核对（`order.v2.*`）\n- [ ] 回滚方案确认：保留 v1 双写 7 天\n\n## 发布中\n- [ ] 灰度 10% 流量，观察监控与日志\n- [ ] 支付回调冒烟：下单 → 支付 → 回调 → 发货\n- [ ] 核对订单状态机无非法流转\n\n## 发布后\n- [ ] 全量发布，关闭 v1 入口\n- [ ] 观察 30 分钟：P99 延迟、错误率、积压消息\n- [ ] 发布说明同步运营与客服\n- [ ] 关闭需求单 ORD-2187 / ORD-2214\n\n> 值班电话与升级路径见 @发布回滚手册.txt；上次踩过的坑见下方「排障复盘」。\n";

    let postmortem = "# 排障复盘：支付回调超时\n\n## 故障概述\n- 发生时间：2026-12-10 14:22\n- 发现方式：监控告警（回调失败率 > 5%）\n- 影响范围：约 3% 的支付订单延迟发货，无资损\n- 恢复时间：14:58\n- 故障等级：P2\n\n## 时间线\n1. 14:22 告警触发，回调失败率 8.3%\n2. 14:30 定位到下游网关连接池耗尽\n3. 14:41 回滚回调重试配置\n4. 14:58 失败率恢复正常，补偿任务处理积压 412 条\n\n## 根因分析\n回调重试线程与业务线程共用同一个连接池，高峰期重试风暴把连接池打满。\n\n## 改进措施\n- [x] 回调和业务连接池隔离\n- [ ] 重试增加指数退避与上限\n- [ ] 增加回调积压监控告警\n- [ ] 压测场景补充「网关超时 + 重试风暴」\n\n> 相关项目：订单中心 v2.0 重构 · 相关文档 @接口文档-支付回调.md\n";

    let _ = modules::kb_create(&conn, "发布检查清单：订单中心 v2.0", "rocket", release_checklist);
    let _ = modules::kb_create(&conn, "排障复盘：支付回调超时", "wrench", postmortem);

    // ---------- 5) demo todos ----------
    let today = Local::now().date_naive();
    let d = |offset: i64| (today + Duration::days(offset)).format("%Y-%m-%d").to_string();
    let _ = modules::todo_create(&conn, "评审支付回调幂等方案", "陈序", &d(0), &project.id, "");
    let _ = modules::todo_create(&conn, "确认回归测试环境与测试数据", "王敏", &d(1), &project.id, "");
    let _ = modules::todo_create(&conn, "整理 v2.0 发布说明并同步运营", "", &d(5), &project.id, "");
    if let Ok(done_todo) = modules::todo_create(&conn, "完成订单状态机重构自测", "陈序", &d(-1), &project.id, "") {
        let _ = modules::todo_toggle(&conn, &done_todo.id, true);
    }

    // ---------- 6) demo reports（日报 / 周报，绑定在演示项目上） ----------
    let monday = today - Duration::days(today.weekday().num_days_from_monday() as i64);
    let yesterday = today - Duration::days(1);
    let ymd = |d: chrono::NaiveDate| d.format("%Y-%m-%d").to_string();
    if let Ok(r) = modules::report_open(&conn, &project.id, "daily", &ymd(yesterday), "陈序") {
        let _ = modules::report_update(
            &conn,
            &r.id,
            "陈序",
            "完成支付回调幂等方案评审：幂等键=订单号+渠道流水号，去重窗口 7 天\n联调测试环境就绪，新库 / 旧库双写已打通\n修复订单状态机非法流转的 2 个边界问题",
            "全量回归测试第一轮（支付回调、取消、退款三条链路）\n补充压测脚本：网关超时 + 重试风暴场景",
            "灰度白名单配置页面暂由配置中心手工维护，需产品确认是否在一期上线前提供页面",
        );
    }
    if let Ok(r) = modules::report_open(&conn, &project.id, "weekly", &ymd(monday), "陈序") {
        let _ = modules::report_update(
            &conn,
            &r.id,
            "陈序",
            "技术设计评审通过（回调重试独立连接池 + 指数退避，双写校验每 5 分钟）\n订单状态机重构完成并自测通过\n支付回调幂等表与唯一索引上线到测试环境\n联调环境搭建完成，与支付网关联调 2 轮",
            "完成全量回归测试第一轮，清零 P1 / P2 缺陷\n压测 3000 QPS 下单，确认 P99 < 300ms\n评审数据库变更脚本与回滚方案\n准备 v2.0.0 发布检查清单",
            "灰度白名单配置页面排期未定，可能影响 10% 灰度放量\n压测环境只有两套 4C8G，需错峰使用并与测试同学对齐时间",
        );
    }
    // 上周的一份周报，便于看历史列表
    let last_monday = monday - Duration::days(7);
    if let Ok(r) = modules::report_open(&conn, &project.id, "weekly", &ymd(last_monday), "陈序") {
        let _ = modules::report_update(
            &conn,
            &r.id,
            "陈序",
            "需求规格说明书定稿（评审通过，含支付回调幂等与灰度方案）\n数据库分库方案确认\n订单状态机设计文档完成初稿",
            "输出技术设计评审稿并组织评审\n支付回调服务原型开发\n联调环境申请与搭建",
            "压测环境资源紧张，需要提前申请",
        );
    }

    println!("seeded software demo project '{}' into {}", project.name, db_path);
}
