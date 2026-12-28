use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub id: String,
    pub name: String,
    pub client: String,
    pub code: String,
    pub location: String,
    pub owner: String,
    pub industry: String,
    pub stage: String,
    pub progress: i64,
    pub status: String,
    pub start_date: String,
    pub due_date: String,
    pub color: String,
    pub description: String,
    pub folders: Vec<String>,
    /// 代码仓库 / 项目链接（软件项目适配）
    #[serde(default)]
    pub repo_url: String,
    /// 技术栈 / 标签
    #[serde(default)]
    pub tech_stack: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct NewProject {
    pub name: String,
    #[serde(default)]
    pub client: String,
    #[serde(default)]
    pub code: String,
    #[serde(default)]
    pub location: String,
    #[serde(default)]
    pub owner: String,
    #[serde(default)]
    pub industry: String,
    #[serde(default)]
    pub stage: String,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub start_date: String,
    #[serde(default)]
    pub due_date: String,
    #[serde(default)]
    pub color: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub folders: Vec<String>,
    #[serde(default)]
    pub repo_url: String,
    #[serde(default)]
    pub tech_stack: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FsNode {
    /// Stable unique id. `root:<idx>`, `dir:<path>`, `file:<path>`, `group:<key>`, `theme:<id>`
    pub id: String,
    pub name: String,
    pub path: String,
    /// root | dir | file | group
    pub kind: String,
    pub ext: String,
    pub size: u64,
    pub mtime: i64,
    pub children: Vec<FsNode>,
    pub file_count: usize,
    pub truncated: bool,
    #[serde(default)]
    pub is_final: bool,
    #[serde(default)]
    pub version_count: usize,
    pub preview_kind: String,
    #[serde(default)]
    pub note: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct VersionGroup {
    pub key: String,
    pub dir: String,
    pub base: String,
    pub ext: String,
    pub final_path: String,
    pub members: Vec<FsNode>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ScanResult {
    pub roots: Vec<FsNode>,
    pub groups: Vec<VersionGroup>,
    pub total_files: usize,
    pub truncated: bool,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Theme {
    pub id: String,
    pub project_id: String,
    pub name: String,
    pub color: String,
    pub items: Vec<FsNode>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    pub project_id: String,
    pub ref_path: String,
    pub content: String,
    pub updated_at: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    pub project_id: String,
    pub project_name: String,
    pub path: String,
    pub name: String,
    pub dir: String,
    pub size: u64,
    pub mtime: i64,
    pub preview_kind: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DocBlock {
    pub kind: String,
    pub text: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SheetData {
    pub name: String,
    pub rows: Vec<Vec<String>>,
    pub truncated: bool,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LibraryType {
    pub id: String,
    pub name: String,
    pub color: String,
    pub count: i64,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LibraryItem {
    pub id: String,
    pub title: String,
    pub type_id: String,
    pub code: String,
    pub status: String,
    pub tags: String,
    pub note: String,
    pub file_path: String,
    pub is_dir: bool,
    pub size: u64,
    pub mtime: i64,
    pub created_at: String,
    pub updated_at: String,
    pub preview_kind: String,
    pub type_name: String,
    pub type_color: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LibraryData {
    pub types: Vec<LibraryType>,
    pub items: Vec<LibraryItem>,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LibraryItemPatch {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub type_id: String,
    #[serde(default)]
    pub code: String,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub tags: String,
    #[serde(default)]
    pub note: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct KbPage {
    pub id: String,
    pub title: String,
    pub icon: String,
    pub content: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct KbVersion {
    pub id: String,
    pub content: String,
    pub created_at: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct KbPageDetail {
    pub page: KbPage,
    pub versions: Vec<KbVersion>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Todo {
    pub id: String,
    pub title: String,
    pub owner: String,
    pub due_date: String,
    pub done: bool,
    pub project_id: String,
    pub note: String,
    pub created_at: String,
    pub completed_at: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub id: String,
    pub project_id: String,
    /// daily | weekly
    pub kind: String,
    /// daily: YYYY-MM-DD；weekly: 该周周一的日期（YYYY-MM-DD）
    pub report_date: String,
    pub author: String,
    /// 今日完成 / 本周完成（一行一条）
    pub done: String,
    /// 明日计划 / 下周计划（一行一条）
    pub plan: String,
    /// 问题与风险
    pub issues: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ReportSuggestion {
    pub done: String,
    pub plan: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct BrainstormBoardMeta {
    pub id: String,
    pub title: String,
    pub item_count: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct BrainstormBoard {
    pub id: String,
    pub title: String,
    /// 画布内容的 JSON 字符串（nodes / strokes / view）
    pub content: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct GanttTask {
    pub id: String,
    pub project_id: String,
    pub title: String,
    pub owner: String,
    /// YYYY-MM-DD
    pub start_date: String,
    /// YYYY-MM-DD（里程碑时与开始日期相同）
    pub end_date: String,
    /// 0 - 100
    pub progress: i64,
    pub is_milestone: bool,
    pub sort: i64,
    pub created_at: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub data_dir: String,
    pub db_path: String,
    pub db_size: u64,
    /// 安装目录（可执行文件所在目录）
    pub install_dir: String,
    /// 新项目的默认资料根目录：安装目录下的 projects
    pub projects_root: String,
    /// 默认目录是否就是安装目录（false 表示安装目录不可写，已退回应用数据目录）
    pub projects_root_default: bool,
    pub projects: i64,
    pub library_items: i64,
    pub kb_pages: i64,
    pub todos: i64,
    pub reports: i64,
    pub brainstorm_boards: i64,
    pub version: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PreviewResult {
    /// image | video | audio | pdf | text | docx | xlsx | unsupported
    pub kind: String,
    pub path: String,
    pub title: String,
    pub ext: String,
    pub size: u64,
    pub mtime: i64,
    pub text: Option<String>,
    pub blocks: Option<Vec<DocBlock>>,
    pub sheets: Option<Vec<SheetData>>,
    pub message: Option<String>,
}
