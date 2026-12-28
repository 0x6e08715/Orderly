import { invoke } from '@tauri-apps/api/core';

export interface Project {
  id: string;
  name: string;
  client: string;
  code: string;
  location: string;
  owner: string;
  industry: string;
  stage: string;
  progress: number;
  status: string;
  startDate: string;
  dueDate: string;
  color: string;
  description: string;
  folders: string[];
  /** 代码仓库 / 项目链接 */
  repoUrl: string;
  /** 技术栈 / 标签 */
  techStack: string;
  createdAt: string;
  updatedAt: string;
}

export interface NewProjectInput {
  name: string;
  client?: string;
  code?: string;
  location?: string;
  owner?: string;
  industry?: string;
  stage?: string;
  status?: string;
  startDate?: string;
  dueDate?: string;
  color?: string;
  description?: string;
  folders?: string[];
  repoUrl?: string;
  techStack?: string;
}

export interface FsNode {
  id: string;
  name: string;
  path: string;
  kind: 'project' | 'root' | 'dir' | 'file' | 'group' | 'theme';
  ext: string;
  size: number;
  mtime: number;
  children: FsNode[];
  fileCount: number;
  truncated: boolean;
  isFinal: boolean;
  versionCount: number;
  previewKind: string;
  note: string;
}

export interface VersionGroup {
  key: string;
  dir: string;
  base: string;
  ext: string;
  finalPath: string;
  members: FsNode[];
}

export interface ScanResult {
  roots: FsNode[];
  groups: VersionGroup[];
  totalFiles: number;
  truncated: boolean;
}

export interface Theme {
  id: string;
  projectId: string;
  name: string;
  color: string;
  items: FsNode[];
}

export interface DocBlock {
  kind: string;
  text: string;
}

export interface SheetData {
  name: string;
  rows: string[][];
  truncated: boolean;
}

export interface PreviewResult {
  kind: string;
  path: string;
  title: string;
  ext: string;
  size: number;
  mtime: number;
  text: string | null;
  blocks: DocBlock[] | null;
  sheets: SheetData[] | null;
  message: string | null;
}

export interface SearchHit {
  projectId: string;
  projectName: string;
  path: string;
  name: string;
  dir: string;
  size: number;
  mtime: number;
  previewKind: string;
}

export interface LibraryType {
  id: string;
  name: string;
  color: string;
  count: number;
}

export interface LibraryItem {
  id: string;
  title: string;
  typeId: string;
  code: string;
  status: string;
  tags: string;
  note: string;
  filePath: string;
  isDir: boolean;
  size: number;
  mtime: number;
  createdAt: string;
  updatedAt: string;
  previewKind: string;
  typeName: string;
  typeColor: string;
}

export interface LibraryData {
  types: LibraryType[];
  items: LibraryItem[];
}

export interface LibraryItemPatch {
  id: string;
  title: string;
  typeId: string;
  code: string;
  status: string;
  tags: string;
  note: string;
}

export interface KbPage {
  id: string;
  title: string;
  icon: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface KbVersion {
  id: string;
  content: string;
  createdAt: string;
}

export interface Todo {
  id: string;
  title: string;
  owner: string;
  dueDate: string;
  done: boolean;
  projectId: string;
  note: string;
  createdAt: string;
  completedAt: string;
}

export interface Report {
  id: string;
  projectId: string;
  kind: 'daily' | 'weekly' | string;
  /** daily: YYYY-MM-DD；weekly: 该周周一的日期 YYYY-MM-DD */
  reportDate: string;
  author: string;
  /** 今日完成 / 本周完成（一行一条） */
  done: string;
  /** 明日计划 / 下周计划（一行一条） */
  plan: string;
  /** 问题与风险 */
  issues: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReportSuggestion {
  done: string;
  plan: string;
}

export interface BrainstormBoardMeta {
  id: string;
  title: string;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface BrainstormBoard {
  id: string;
  title: string;
  /** 画布内容 JSON 字符串（见 lib/brainstorm.ts 的 BoardDoc） */
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface GanttTask {
  id: string;
  projectId: string;
  title: string;
  owner: string;
  /** YYYY-MM-DD */
  startDate: string;
  /** YYYY-MM-DD（里程碑时与开始日期相同） */
  endDate: string;
  /** 0 - 100 */
  progress: number;
  isMilestone: boolean;
  sort: number;
  createdAt: string;
}

export interface Review {
  id: string;
  projectId: string;
  title: string;
  /** YYYY-MM-DD */
  reviewDate: string;
  kind: string;
  host: string;
  attendees: string;
  target: string;
  /** 待定 / 通过 / 有条件通过 / 不通过 */
  result: string;
  /** 意见与问题 */
  notes: string;
  /** 跟进事项 */
  actions: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewInput {
  id: string | null;
  projectId: string;
  title: string;
  reviewDate: string;
  kind: string;
  host: string;
  attendees: string;
  target: string;
  result: string;
  notes: string;
  actions: string;
}

export interface LibraryStoreResult {
  data: LibraryData;
  itemId: string;
  title: string;
  destPath: string;
  /** true 表示这份来源文件之前已经存过，直接复用已有存档 */
  deduped: boolean;
}

export interface LinkToProjectResult {
  themeId: string;
  themeName: string;
  createdTheme: boolean;
  already: boolean;
  projectName: string;
}

export interface GitCommit {
  hash: string;
  date: string;
  author: string;
  subject: string;
}

export interface GitInfo {
  isRepo: boolean;
  repoRoot: string;
  folder: string;
  branch: string;
  remote: string;
  remoteUrl: string;
  ahead: number;
  behind: number;
  staged: number;
  changed: number;
  untracked: number;
  commits: GitCommit[];
}

export interface AppInfo {
  dataDir: string;
  dbPath: string;
  dbSize: number;
  /** 安装目录（可执行文件所在目录） */
  installDir: string;
  /** 新项目的默认资料根目录：安装目录下的 projects */
  projectsRoot: string;
  /** 是否使用安装目录下的默认位置（false 表示安装目录不可写，已退回应用数据目录） */
  projectsRootDefault: boolean;
  projects: number;
  libraryItems: number;
  kbPages: number;
  todos: number;
  reports: number;
  brainstormBoards: number;
  version: string;
}

export const api = {
  listProjects: () => invoke<Project[]>('list_projects'),
  createProject: (input: NewProjectInput) => invoke<Project>('create_project', { input }),
  updateProject: (project: Project) => invoke<Project>('update_project', { project }),
  deleteProject: (id: string) => invoke<void>('delete_project', { id }),
  scanProject: (id: string) => invoke<ScanResult>('scan_project', { id }),
  setVersionFinal: (projectId: string, groupKey: string, finalPath: string) =>
    invoke<ScanResult>('set_version_final', { projectId, groupKey, finalPath }),
  listThemes: (projectId: string) => invoke<Theme[]>('list_themes', { projectId }),
  createTheme: (projectId: string, name: string, color: string) =>
    invoke<Theme[]>('create_theme', { projectId, name, color }),
  deleteTheme: (projectId: string, themeId: string) => invoke<Theme[]>('delete_theme', { projectId, themeId }),
  addToTheme: (projectId: string, themeId: string, path: string, name: string, kind: string) =>
    invoke<Theme[]>('add_to_theme', { projectId, themeId, path, name, kind }),
  removeFromTheme: (projectId: string, themeId: string, path: string) =>
    invoke<Theme[]>('remove_from_theme', { projectId, themeId, path }),
  setNote: (projectId: string, refPath: string, content: string) =>
    invoke<void>('set_note', { projectId, refPath, content }),
  previewFile: (path: string) => invoke<PreviewResult>('preview_file', { path }),
  searchFiles: (query: string, projectId?: string | null) =>
    invoke<SearchHit[]>('search_files', { query, projectId: projectId ?? null }),

  // 资料库
  getLibrary: () => invoke<LibraryData>('get_library'),
  addLibraryItems: (paths: string[]) => invoke<LibraryData>('add_library_items', { paths }),
  createLibraryType: (name: string, color: string) => invoke<LibraryData>('create_library_type', { name, color }),
  deleteLibraryType: (id: string) => invoke<LibraryData>('delete_library_type', { id }),
  updateLibraryItem: (patch: LibraryItemPatch) => invoke<LibraryData>('update_library_item', { patch }),
  deleteLibraryItem: (id: string) => invoke<LibraryData>('delete_library_item', { id }),

  // 知识库
  getKb: () => invoke<KbPage[]>('get_kb'),
  createKbPage: (title: string, icon: string, content: string) =>
    invoke<KbPage>('create_kb_page', { title, icon, content }),
  updateKbPage: (id: string, title: string, icon: string, content: string, saveVersion: boolean) =>
    invoke<KbPage>('update_kb_page', { id, title, icon, content, saveVersion }),
  getKbVersions: (pageId: string) => invoke<KbVersion[]>('get_kb_versions', { pageId }),
  deleteKbPage: (id: string) => invoke<void>('delete_kb_page', { id }),

  // 待办
  listTodos: () => invoke<Todo[]>('list_todos'),
  createTodo: (title: string, owner: string, dueDate: string, projectId: string, note: string) =>
    invoke<Todo>('create_todo', { title, owner, dueDate, projectId, note }),
  updateTodo: (todo: Todo) => invoke<Todo>('update_todo', { todo }),
  toggleTodo: (id: string, done: boolean) => invoke<Todo>('toggle_todo', { id, done }),
  deleteTodo: (id: string) => invoke<void>('delete_todo', { id }),

  // 日报 / 周报（绑定项目）
  listReports: (projectId: string) => invoke<Report[]>('list_reports', { projectId }),
  openReport: (projectId: string, kind: string, reportDate: string, author: string) =>
    invoke<Report>('open_report', { projectId, kind, reportDate, author }),
  updateReport: (id: string, author: string, done: string, plan: string, issues: string) =>
    invoke<Report>('update_report', { id, author, done, plan, issues }),
  deleteReport: (id: string) => invoke<void>('delete_report', { id }),
  suggestReportTodos: (projectId: string, kind: string, reportDate: string) =>
    invoke<ReportSuggestion>('suggest_report_todos', { projectId, kind, reportDate }),

  // 头脑风暴画布
  brainstormList: () => invoke<BrainstormBoardMeta[]>('brainstorm_list'),
  brainstormGet: (id: string) => invoke<BrainstormBoard | null>('brainstorm_get', { id }),
  brainstormCreate: (title: string, content: string) =>
    invoke<BrainstormBoard>('brainstorm_create', { title, content }),
  brainstormUpdate: (id: string, title: string, content: string) =>
    invoke<BrainstormBoard>('brainstorm_update', { id, title, content }),
  brainstormDelete: (id: string) => invoke<void>('brainstorm_delete', { id }),

  // 甘特图任务
  ganttList: (projectId: string) => invoke<GanttTask[]>('gantt_list', { projectId }),
  ganttCreate: (
    projectId: string,
    title: string,
    owner: string,
    startDate: string,
    endDate: string,
    progress: number,
    isMilestone: boolean,
  ) => invoke<GanttTask>('gantt_create', { projectId, title, owner, startDate, endDate, progress, isMilestone }),
  ganttUpdate: (task: GanttTask) => invoke<GanttTask>('gantt_update', { task }),
  ganttDelete: (id: string) => invoke<void>('gantt_delete', { id }),

  // 评审记录（按项目）
  listReviews: (projectId: string) => invoke<Review[]>('list_reviews', { projectId }),
  saveReview: (input: ReviewInput) => invoke<Review>('save_review', { input }),
  deleteReview: (id: string) => invoke<void>('delete_review', { id }),

  // 项目台账导出（Markdown）
  exportProjectLedger: (projectId: string, path: string) =>
    invoke<string>('export_project_ledger', { projectId, path }),

  // 资料库互存
  storeFileToLibrary: (path: string, sourceLabel: string) =>
    invoke<LibraryStoreResult>('store_file_to_library', { path, sourceLabel }),
  linkLibraryToProject: (itemId: string, projectId: string) =>
    invoke<LinkToProjectResult>('link_library_to_project', { itemId, projectId }),

  // Git 仓库状态与最近提交（只读）
  getGitInfo: (projectId: string) => invoke<GitInfo>('get_git_info', { projectId }),

  // 在系统文件管理器中定位 / 打开（自实现，修复原生插件窗口不置前、错误提示不友好的问题）
  revealInExplorer: (path: string) => invoke<string>('reveal_in_explorer', { path }),
  openInExplorer: (path: string) => invoke<string>('open_in_explorer', { path }),

  // 应用信息
  getAppInfo: () => invoke<AppInfo>('get_app_info'),
  readTextFile: (path: string) => invoke<string>('read_text_file', { path }),
};
