<div align="center">

<img src="docs/screenshots/icon.png" width="112" alt="Orderly" />

<h1>Orderly</h1>

<p><strong>本地优先的软件项目管理桌面工具</strong></p>
<p>思维导图 · 头脑风暴 · 甘特图 · 评审记录 · 日报周报 · 资料库 · 知识库 · 待办</p>

<p>
  <a href="https://github.com/0x6e08715/Orderly/releases/latest"><img src="https://img.shields.io/github/v/release/0x6e08715/Orderly?style=flat-square&amp;color=007aff&amp;label=release" alt="Release" /></a>
  <a href="https://github.com/0x6e08715/Orderly/releases"><img src="https://img.shields.io/github/downloads/0x6e08715/Orderly/total?style=flat-square&amp;color=34c759" alt="Downloads" /></a>
  <a href="#下载与安装"><img src="https://img.shields.io/badge/platform-Windows%2010%2F11%20x64-007aff?style=flat-square" alt="Platform" /></a>
  <a href="https://tauri.app"><img src="https://img.shields.io/badge/Tauri-2-24C8DB?style=flat-square&amp;logo=tauri&amp;logoColor=white" alt="Tauri 2" /></a>
  <a href="https://www.rust-lang.org"><img src="https://img.shields.io/badge/Rust-stable-B7410E?style=flat-square&amp;logo=rust&amp;logoColor=white" alt="Rust" /></a>
  <a href="https://react.dev"><img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&amp;logo=react&amp;logoColor=black" alt="React 19" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-34c759?style=flat-square" alt="MIT License" /></a>
</p>

<p>
  <a href="#下载与安装">下载</a> ·
  <a href="#功能亮点">功能亮点</a> ·
  <a href="#界面截图">界面截图</a> ·
  <a href="#快捷键">快捷键</a> ·
  <a href="#开发与构建">开发</a> ·
  <a href="docs/CHANGELOG.md">更新日志</a> ·
  <a href="#许可证">许可证</a>
</p>

</div>

---

**Orderly** 是一款面向软件项目管理的本地优先桌面工具：项目资料仍留在原来的文件夹里，只读取目录结构，自动生成可缩放的思维导图；再配合头脑风暴画布、甘特图、评审记录、日报周报、资料库、知识库与待办，把需求、设计、测试、发布和复盘串在一处。

全部数据保存在本机 SQLite（`%APPDATA%\com.orderly.desktop\orderly.db`），不联网也能用。

![Orderly 总览大屏](docs/screenshots/overview.png)

## 功能亮点

### 🖥 启动首屏 · 总览大屏

- 打开软件第一屏是 **Apple 玻璃质感**的项目总览：极光光斑背景、毛玻璃卡片、错峰入场 / 数字滚动 / 进度环 / 柱状图生长等动画（深色 / 浅色主题自适应，支持系统「减弱动态效果」）
- **5 张 KPI**：全部项目、平均进度（进度环）、未完成待办（逾期 / 今日到期）、汇报打卡（今日日报 / 本周周报）、排期任务（进行中 / 里程碑 / 逾期）
- **7 张卡片**：项目进度、日报周报打卡、待办提醒、近期排期（未来 14 天与逾期）、最近评审、近 7 天工作趋势（完成待办 + 写日报双柱图）、模块入口
- **卡片都能直接操作**：点项目进入导图；点「今日日报 / 本周周报」未写标签直接跳到该项目对应汇报；待办可在总览直接勾选完成；排期跳甘特图；评审直达项目评审页签
- **多数据不变形**：项目进度 / 打卡最多展示前 2 个项目，待办 / 排期 / 评审各展示 4 条，超出用「还有 N 项，查看全部 →」跳转；评审卡两行紧凑布局 + 单行截断；大量数据下卡片等高、无内部滚动条，1440×900 仍保持一屏
- **小眼睛隐藏项目名称**：总览右上角「隐藏项目名称」按钮 + 项目进度 / 日报周报打卡 / 待办提醒 / 近期排期 / 最近评审卡片标题旁的小眼睛，一键把所有项目名替换为「项目 A / 项目 B…」（提示文字同步替换，不泄露真实名称），再点恢复，设置会记住 —— 投屏、录屏、截图演示更安心
- 侧栏「总览」随时可回（`Ctrl + 0`），`Ctrl + R` 重新汇总

### ✨ 统一视觉与动效

- **极光背景**：所有页面与总览共享蓝 / 紫缓慢漂移光斑与柔和的径向渐变底色，深色 / 浅色主题自适应
- **玻璃材质**：首页 KPI 与项目卡、各模块侧栏 / 卡片 / 模板 / 表单块、项目信息卡与预览面板、弹窗、搜索下拉与右键菜单统一为半透明毛玻璃 + 高光描边
- **细节一致**：渐变标题、玻璃胶囊计数、主按钮强调色光晕、卡片与列表行悬浮抬升 / 选中蓝色光晕、空状态图标缓慢漂浮
- **动效**：首页 KPI 数字滚动与进度条生长、卡片 / 列表 / 模板错峰入场、待办勾选与筛选反馈；尊重系统「减弱动态效果」「减弱透明度」与高对比度设置

### 🗂 项目与思维导图

- **软件项目模板**：软件开发 / 产品迭代 / 版本发布 / 客户实施交付 / 运维与支持 / 个人资料整理 / 其他项目，阶段、字段与状态自动配好
- **项目文件夹不搬家**：自动扫描目录生成思维导图；新建项目默认在安装目录 `projects\<项目名>` 创建资料文件夹
- **版本组自动识别**：`-修改稿`、`_最终版`、`v2`、`(1)` 等自动归组，每组可标定稿，导图只显示定稿
- **右键菜单**：预览、设为定稿、**存入资料库**、在资源管理器中显示、归入主题；支持全部折叠 / 展开、滚轮缩放、聚焦节点、拖动平移
- **文件预览**：图片、视频、音频、PDF、Word（docx）、Excel（xlsx）、Markdown / 文本（UTF-8 / GBK）
- **搜索与整理**：项目内搜索（空格分词、`!排除`）、文件备注、主题（同一文件可归入多个主题，原文件不动）
- **文件夹自动刷新**：后台每 4 秒对比文件夹指纹，外部新增 / 修改 / 删除文件后自动重扫导图并刷新预览
- **大目录不卡顿**：视口裁剪只渲染可见节点与连线；大目录 / 大项目默认折叠分级展开；单目录超过 1000 个文件时截断建图并标注「部分」，顶部搜索仍可找到全部文件
- **Git 仓库状态**：分支、工作区状态（已暂存 / 已修改 / 未跟踪）、领先 / 落后远端、remote 链接与最近提交（只读，不执行提交）

### 💡 头脑风暴

- **无限画布**：便签（临时记录）、思维导图节点、自由画笔（7 色 × 3 档粗细）与橡皮、右侧速记面板
- **思维导图**：`Tab` / 按钮加子节点、自动整理成树形、曲线连线跟随节点颜色；最多 60 步撤销 / 重做
- 三个模板（空白画布 / 思维导图 / 便签墙），修改后自动保存，切换画布或离开板块自动落盘

### 📅 甘特图

- 按项目排期：**拖动任务条改期、拖两端调整工期**（按天吸附），里程碑菱形标记，进度百分比填充
- 日 / 周 / 月三种时间粒度、今日线与「今天」定位、周末底纹与月份分隔
- 任务编辑弹窗（负责人 / 起止日期 / 进度 / 里程碑）；**从待办导入**一键把本项目未完成且带截止日期的待办转为任务

### 📋 评审记录与汇报

- **评审记录**（项目页签）：评审日期、类型（需求 / 设计 / 测试 / 发布 / 复盘）、结论（通过 / 有条件通过 / 不通过 / 待定）、主持人、参与人、评审对象 / 版本、意见与问题、跟进事项
- **日报周报**（项目页签）：今日完成 / 明日计划 / 问题与风险三段式，一行一条；「从待办带入」按周期汇总完成与到期的待办；支持按署名多人各写一份、一键复制纯文本
- **补写往日 / 往期汇报**：之前没写的日报或周报，选过去的任意一天（昨天 / 前天 / 3 天前 / 7 天前快捷或日期选择）或任意一周补写；自动列出该周期已有汇报可直接打开，也可按当前署名新建；历史列表按 本周 / 上周 / 两周前 / 月份 分组
- **项目台账导出**：工作区顶栏「导出台账」导出 Markdown —— 项目概览、资料文件夹与主题、甘特任务与里程碑、评审记录、日报周报、关联待办

### 📚 资料库、知识库与待办

- **资料库**：标准编号自动识别（`GBT 8567-2006`、`GB_T 25000.51-2016` → `GB/T …`）、类型自动归类，可自定义类型
- **资料库互存**：导图右键「存入资料库」复制存档到 `library/`（同来源自动复用）；资料详情「引用到项目」加入项目「资料库引用」主题
- **知识库**：会议纪要、发布检查清单、排障复盘、踩过的坑等模板；Markdown 渲染、历史版本（30 个）与恢复；页面图标采用 Lucide 矢量图标（30 种语义配色可选，旧 emoji 图标自动映射为矢量图标）
- **待办**：截止日期、关联项目、分组列表、月历（点某天筛选）
- **界面克制**：页面只保留标题、数据与操作，去掉多余的小标题、副标题、空状态解释与提示文案
- **统一玻璃质感**：浅色 / 深色两套极光背景与玻璃材质贯穿首页、各模块、工作区、弹窗与浮层（见上方「统一视觉与动效」）
- 全站图标采用开源线性图标库 [Lucide](https://lucide.dev)（ISC License）；设置支持跟随系统 / 浅色 / 深色主题与 7 种强调色

## 界面截图

| | |
| :---: | :---: |
| ![总览大屏 · 隐藏项目名称](docs/screenshots/overview-masked.png)<br/>**总览大屏 · 小眼睛隐藏项目名称** | ![首页](docs/screenshots/home.png)<br/>**首页** · 项目一览与进度 |
| ![日报周报](docs/screenshots/reports.png)<br/>**日报周报** · 记录与补写往日 / 往期 | ![头脑风暴](docs/screenshots/brainstorm.png)<br/>**头脑风暴** · 便签、导图与画笔 |
| ![甘特图](docs/screenshots/gantt.png)<br/>**甘特图** · 拖动排期与里程碑 | ![评审记录](docs/screenshots/reviews.png)<br/>**评审记录** · 结论与跟进事项 |
| ![资料库](docs/screenshots/library.png)<br/>**资料库** · 自动识别标准与类型 | ![思维导图](docs/screenshots/mindmap.png)<br/>**项目导图** · 版本组、主题与预览 |

## 下载与安装

前往 **[GitHub Releases](https://github.com/0x6e08715/Orderly/releases/latest)** 下载最新版本（当前 `v0.15.1`）：

| 文件 | 说明 |
| --- | --- |
| `Orderly_x.x.x_x64_zh-CN.msi` | Windows x64 安装包，简体中文安装向导 |
| `Orderly_x.x.x_x64_portable.zip` | 免安装便携版，解压后直接运行 `orderly.exe` |

**系统要求**：Windows 10 / 11 x64（依赖 WebView2 Runtime，Windows 11 自带）

> [!NOTE]
> 安装包未做代码签名，若 Windows SmartScreen 提示未知发布者，请选择「更多信息 → 仍要运行」。覆盖安装即可升级，原有数据与项目文件夹保留。

## 快捷键

| 快捷键 | 作用 |
| --- | --- |
| `Ctrl + N` | 新建项目 |
| `Ctrl + K` | 搜索（当前模块） |
| `Ctrl + R` | 刷新 / 重新扫描项目 / 重新汇总总览 |
| `Ctrl + 0` | 回到总览（启动首屏） |
| `Ctrl + 1 … 6` | 切换模块：项目 / 头脑风暴 / 甘特图 / 待办 / 知识库 / 资料库 |
| `Ctrl + ,` | 打开设置 |
| `Ctrl + S` | 保存当前知识库页面 / 评审记录 / 日报周报 / 头脑风暴画布 |
| `Ctrl + Z` / `Ctrl + Shift + Z` | 头脑风暴画布撤销 / 重做（`Ctrl + Y` 亦可） |

**头脑风暴画布工具**：`V` 选择 · `H` 平移 · `N` 便签 · `M` 导图节点 · `P` 画笔 · `E` 橡皮 · `Space` 临时平移 · `Tab` 加子节点 · `Delete` 删除节点 · `Ctrl + 滚轮` 缩放。

## 开发与构建

**环境要求**：Rust（stable，MSVC 工具链）、Node.js 20+、VS Build Tools（C++ 工作负载）、WebView2 Runtime。

```bash
npm install
npm run tauri dev      # 开发运行
npm run tauri build    # 打包（Windows MSI 安装包，简体中文界面）
```

**测试**：

```bash
npm run build                                              # TypeScript 检查 + Vite 构建
cargo test --manifest-path src-tauri/Cargo.toml            # Rust 单元测试（18 项）
```

**演示数据 / 辅助脚本**（只清理演示数据，不动其它项目）：

```bash
cargo run --manifest-path src-tauri/Cargo.toml --example seed_demo -- \
  "$env:APPDATA\com.orderly.desktop\orderly.db" "D:\demo\订单中心 v2.0 重构" "D:\demo\资料示例-软件"
cargo run --manifest-path src-tauri/Cargo.toml --example scan_demo -- "$env:APPDATA\com.orderly.desktop\orderly.db"
```

打包产物位于：

- `src-tauri\target\release\orderly.exe`
- `src-tauri\target\release\bundle\msi\Orderly_<版本>_x64_zh-CN.msi`

## 技术栈

| 层 | 技术 |
| --- | --- |
| 桌面壳 | Tauri 2（Rust）+ Windows WebView2 |
| 后端 | Rust、rusqlite（SQLite，WAL + 外键级联）、uuid、chrono、regex、walkdir、zip / quick-xml / calamine / encoding_rs（docx、xlsx 与 GBK 文本预览） |
| 前端 | React 19、TypeScript 5、Vite 7、Zustand 5、lucide-react |
| 样式 | 原生 CSS 设计令牌，Apple HIG 风格（浅 / 深色、强调色、减弱动态效果与高对比度适配） |
| 打包 | MSI（WiX，`zh-CN` 简体中文语言文件）；预留 NSIS `SimpChinese` |

## 目录结构

<details>
<summary>展开查看</summary>

```text
src/                        前端（React + TypeScript + Zustand）
  components/
    Sidebar / Overview / Home / ProjectModal / Workspace / MindMap / PreviewPanel / PreviewContent
    Overview                启动首屏总览大屏（KPI / 项目进度 / 待办 / 汇报打卡 / 排期 / 评审 / 趋势 / 模块入口）
    CountUp                 数字滚动（总览 KPI 与首页统计共用）
    Brainstorm              头脑风暴（便签 / 导图节点 / 画笔 / 速记 / 撤销重做 / 自动保存）
    Gantt / GanttView       甘特图（项目列表 + 时间轴：拖动改期 / 里程碑 / 任务弹窗）
    ReviewsView             评审记录（列表 / 编辑器 / 结论与跟进事项）
    ReportsView             日报周报（列表 / 编辑器 / 从待办带入 / 复制文本）
    Library                 资料库（类型 / 识别 / 引用到项目）
    Knowledge               知识库（模板 / Markdown / 历史版本）
    KbIcon                  知识库页面矢量图标（Lucide）与旧 emoji 兼容映射
    Todos                   待办（分组列表 / 月历）
    SettingsModal           设置（主题 / 强调色 / 数据位置）
  lib/
    theme.ts                主题设置存取与应用
    industries.ts           软件项目类型模板
    reportDate.ts           日报周报日期与周范围工具
    ganttDate.ts            甘特图日期工具（UTC 日序号 / 月周刻度）
    brainstorm.ts           头脑风暴画布数据模型（容错解析 / 模板 / 自动布局）
    markdown.ts             零依赖 Markdown 渲染器
    layout.ts               导图布局算法
    format.ts               格式化工具
  api.ts                    Tauri invoke 封装
  store.ts                  全局状态（模块 / 项目 / 设置 / 导图）
src-tauri/                  Rust 后端
  src/db.rs                 SQLite 表结构、迁移与项目 CRUD
  src/modules.rs            资料库 / 知识库 / 待办 / 日报周报 / 画布 / 甘特图 / 评审 / 台账 / 互存
  src/scanner.rs            目录扫描、版本组识别、自然排序
  src/preview.rs            文本 / docx / xlsx 解析预览
  src/gitinfo.rs            只读读取 Git 分支 / 状态 / remote / 最近提交
  src/watcher.rs            项目文件夹轮询监听（4 秒对比指纹）
  src/explorer.rs           在资源管理器中定位 / 打开
  src/commands.rs           Tauri commands
  wix/zh-CN.wxl             MSI 简体中文安装向导文案
  icons/                    应用图标（SVG 源 + 全尺寸 ico / icns / png）
  examples/                 seed_demo / scan_demo 辅助程序
docs/
  CHANGELOG.md              完整版本记录（0.1 → 0.15.1）
  DELIVERY.md               交付清单与交付记录
  screenshots/              README 截图
LICENSE                     MIT 许可证
scripts/make-app-icon.mjs   应用图标生成脚本
```

</details>

## 数据与隐私

- 全部数据保存在本机，不联网也能用；软件不收集、不上传任何项目内容
- **数据库**：`%APPDATA%\com.orderly.desktop\orderly.db`
- **项目资料**：默认在安装目录 `projects\<项目名>`；安装目录不可写时退回 `%APPDATA%\com.orderly.desktop\projects`
- **资料库存档**：「存入资料库」的副本位于 `%APPDATA%\com.orderly.desktop\library`
- 扫描项目文件夹只读取目录结构；Git 状态只读调用本机 `git`；文件监听只读取文件元数据

## 更新日志

- 完整版本记录见 **[docs/CHANGELOG.md](docs/CHANGELOG.md)**
- 交付清单与交付记录见 **[docs/DELIVERY.md](docs/DELIVERY.md)**
- 各版本下载见 **[GitHub Releases](https://github.com/0x6e08715/Orderly/releases)**

| 版本 | 主要内容 |
| --- | --- |
| **v0.15.1** | 总览多数据防变形：卡片展示上限 + 查看全部链接、评审卡紧凑两行、移除内部滚动条，大量数据仍保持等高与一屏 |
| v0.15.0 | 知识库页面图标改用 Lucide 矢量图标（30 种图标 + 语义配色、玻璃图标选择器），旧 emoji 图标自动映射 |
| v0.14.1 | README 新增许可证章节与 MIT 徽章，仓库补充 MIT `LICENSE` 与许可证元数据 |
| v0.14.0 | 全站统一主题与动效：极光背景、玻璃材质卡片 / 侧栏 / 弹窗、渐变标题、首页数字滚动与卡片悬浮入场，README 截图重拍 |
| v0.13.0 | 界面去噪：移除不必要的辅助标签与说明（页头副标题、空状态解释、侧栏 / 弹窗 / 表单提示文案），重拍全部界面截图 |
| v0.12.0 | 总览小眼睛隐藏项目名称（项目 A / 项目 B 代称）；README 更新总览与日报周报截图 |
| v0.11.0 | 启动首屏「总览」大屏：Apple 玻璃质感、KPI / 项目 / 待办 / 汇报打卡 / 排期 / 评审 / 趋势 / 模块入口与组件动画 |
| v0.10.0 | 日报周报支持补写往日 / 往期：日期 / 周选择、已有汇报打开或按署名新建、历史按月分组 |
| v0.9.1 | 大目录导图性能优化：视口裁剪、超大目录折叠截断、搜索定位自动展开 |
| v0.9.0 | 评审记录、项目台账导出、资料库互存、文件夹自动刷新、Git 仓库状态 |
| v0.8.1 | 设置入口固定在侧栏底部 |
| v0.8.0 | 中文安装包、头脑风暴画布、甘特图 |
| v0.7.1 | 修复「在资源管理器中显示」 |
| v0.7.0 | 品牌名统一为 Orderly、Lucide 开源图标、动效重做 |
| v0.6.0 | 移除地图；项目资料默认放在安装目录 `projects/` |
| v0.5.0 | 日报周报（绑定项目） |
| v0.4.0 | 按 Apple HIG 调整视觉与交互 |
| v0.3.0 | 聚焦软件项目管理 |
| v0.1 – 0.2 | 项目、导图、资料库、知识库、待办基础功能 |

## 后续

- [ ] 局域网快传、MCP 智能体
- [ ] 资料库存档与来源文件的双向同步

## 许可证

本项目基于 **[MIT License](LICENSE)** 开源，Copyright © 2026 Orderly Contributors。

- 可自由使用、复制、修改、合并、发布、分发、再许可和销售本软件的副本
- 需保留版权声明与许可声明
- 软件按「现状」提供，不附带任何明示或暗示的担保

图标库 [Lucide](https://lucide.dev) 采用 ISC License；其余第三方依赖遵循各自许可证。

## 致谢

- [Tauri](https://tauri.app) · [Rust](https://www.rust-lang.org) · [React](https://react.dev) · [Vite](https://vite.dev) · [Zustand](https://zustand.docs.pmnd.rs)
- 图标：[Lucide](https://lucide.dev)（ISC License）
