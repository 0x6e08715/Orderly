# Orderly 交付清单与交付记录

## 一、交付物清单（v0.15.0）

| 交付物 | 位置 | 说明 |
| --- | --- | --- |
| 源码仓库 | https://github.com/0x6e08715/Orderly | `main` 分支，Tag `v0.15.0` |
| 中文安装包 | GitHub Releases：`Orderly_0.15.0_x64_zh-CN.msi` | Windows x64，简体中文安装向导（WiX `zh-CN` / ProductLanguage 2052），约 5.3 MB |
| 免安装便携版 | GitHub Releases：`Orderly_0.15.0_x64_portable.zip` | 解压后直接运行 `orderly.exe` |
| 使用说明 | `README.md` | 功能说明、目录结构、构建与测试命令、许可证 |
| 交付文档 | `docs/DELIVERY.md` | 本文件：交付清单、去修改痕迹说明、交付记录 |
| 许可证 | `LICENSE` | MIT License（Copyright © 2026 Orderly Contributors） |

下载页：https://github.com/0x6e08715/Orderly/releases/tag/v0.15.0

## 二、去修改痕迹与干净构建检查

- [x] `git status` 干净，全部源码 / 图标 / 文档已提交并推送，发布标签与提交一致
- [x] 仓库不包含 `node_modules/`、`dist/`、`src-tauri/target/`、`*.log`（见 `.gitignore`）
- [x] 仓库不包含本机数据库 `%APPDATA%\com.orderly.desktop\orderly.db`、`projects/` 项目资料、演示数据或临时脚本
- [x] 仓库不包含任何访问令牌、密钥或本机用户目录路径
- [x] 安装包与便携版直接来自 release 构建产物，源码与产物版本号一致（`package.json` / `src-tauri/Cargo.toml` / `src-tauri/tauri.conf.json`）
- [x] 中文安装包检查：MSI 文件名带 `_zh-CN`、`ProductLanguage = 2052`、向导对话框与完成页为简体中文、结束页选项为「安装完成后运行 Orderly」

## 三、发布前检查清单（v0.15.0 已完成）

- [x] `npm run build`（tsc + vite）通过
- [x] `cargo test --manifest-path src-tauri/Cargo.toml` 全部通过（v0.15.0：18 项）
- [x] `npx tauri build` 生成 `orderly.exe`（14.3 MB）与 `Orderly_0.15.0_x64_zh-CN.msi`（5.31 MB）
- [x] 知识库图标实测：侧栏页面图标与模板卡片图标改用 30 个 Lucide 矢量图标（语义配色图标砖）；工具栏图标按钮 + 6×5 图标选择浮层正常打开 / 选择 / 关闭，选中高亮与标签正确
- [x] 兼容旧数据实测：数据库原有 `🚀` / `🛠️` emoji 图标页面正确显示为矢量图标，未修改数据库；选择新图标后未保存状态提示正常，刷新后丢弃；`seed_demo.rs` 图标同步改为 `rocket` / `wrench`
- [x] Release 版实测：`0.15.0` 版本号正确、知识库两篇页面矢量图标正常、图标选择浮层 30 项、背景实色可读、数据保持原状（2 个项目 / 9 份资料 / 2 篇知识库，其他 0）
- [x] 打 Tag `v0.15.0`、推送、创建 GitHub Release 并上传附件（MSI 5,566,464 字节；便携版 zip 5,244,043 字节）

## 四、交付记录

| 版本 | 日期 | 主要内容 | 发布地址 |
| --- | --- | --- | --- |
| v0.8.0 | 2026-12-28 | 中文安装包、头脑风暴画布、甘特图 | https://github.com/0x6e08715/Orderly/releases/tag/v0.8.0 |
| v0.8.1 | 2026-12-28 | 侧栏「设置…」固定在最底部 | https://github.com/0x6e08715/Orderly/releases/tag/v0.8.1 |
| v0.9.0 | 2026-12-28 | 评审记录、项目台账导出、资料库互存、文件夹自动刷新、Git 仓库状态 | https://github.com/0x6e08715/Orderly/releases/tag/v0.9.0 |
| v0.9.1 | 2026-12-29 | 大目录思维导图性能优化：视口裁剪、超大目录折叠 / 截断、搜索定位自动展开 | https://github.com/0x6e08715/Orderly/releases/tag/v0.9.1 |
| v0.10.0 | 2026-12-29 | 日报周报支持补写往日 / 往期（日期 / 周选择、已有汇报打开或按署名新建、历史按月分组） | https://github.com/0x6e08715/Orderly/releases/tag/v0.10.0 |
| v0.11.0 | 2026-12-29 | 启动首屏「总览」大屏：Apple 玻璃质感、KPI / 项目进度 / 待办 / 汇报打卡 / 排期 / 评审 / 趋势 / 模块入口与组件动画 | https://github.com/0x6e08715/Orderly/releases/tag/v0.11.0 |
| v0.12.0 | 2026-12-29 | 总览小眼睛隐藏项目名称（项目 A / 项目 B 代称）；README 更新总览 / 日报周报截图 | https://github.com/0x6e08715/Orderly/releases/tag/v0.12.0 |
| v0.13.0 | 2026-12-29 | 界面去噪：移除不必要的辅助标签与说明（页头副标题、空状态解释、侧栏 / 弹窗 / 表单提示），README 9 张截图重拍 | https://github.com/0x6e08715/Orderly/releases/tag/v0.13.0 |
| v0.14.0 | 2026-12-29 | 全站统一主题与动效：极光背景、玻璃材质卡片 / 侧栏 / 弹窗、渐变标题、首页数字滚动与进度条生长，README 截图重拍 | https://github.com/0x6e08715/Orderly/releases/tag/v0.14.0 |
| v0.14.1 | 2026-12-29 | README 新增许可证章节与 MIT 徽章；仓库补充 MIT `LICENSE` 与许可证元数据 | https://github.com/0x6e08715/Orderly/releases/tag/v0.14.1 |
| v0.15.0 | 2026-12-29 | 知识库页面图标改用 Lucide 矢量图标（30 种图标 + 语义配色、玻璃图标选择器），旧 emoji 自动映射 | https://github.com/0x6e08715/Orderly/releases/tag/v0.15.0 |

## 五、升级与数据兼容

- 覆盖安装即可升级：SQLite 启动时自动创建新表 `reviews`、为 `library_items` 增加 `source_path` 列，旧数据不受影响
- 「存入资料库」的存档文件保存在 `%APPDATA%\com.orderly.desktop\library\`；「从资料库移除」只移除资料记录，不删除存档文件
- 项目文件夹变化监听只读取文件元数据（路径 / 大小 / 修改时间），不会修改项目文件
- Git 状态只读调用本机 `git` 命令，不会执行提交、推送等写操作
