# Orderly 交付清单与交付记录

## 一、交付物清单（v0.14.0）

| 交付物 | 位置 | 说明 |
| --- | --- | --- |
| 源码仓库 | https://github.com/0x6e08715/Orderly | `main` 分支，Tag `v0.14.0` |
| 中文安装包 | GitHub Releases：`Orderly_0.14.0_x64_zh-CN.msi` | Windows x64，简体中文安装向导（WiX `zh-CN` / ProductLanguage 2052），约 5.3 MB |
| 免安装便携版 | GitHub Releases：`Orderly_0.14.0_x64_portable.zip` | 解压后直接运行 `orderly.exe` |
| 使用说明 | `README.md` | 功能说明、目录结构、构建与测试命令 |
| 交付文档 | `docs/DELIVERY.md` | 本文件：交付清单、去修改痕迹说明、交付记录 |

下载页：https://github.com/0x6e08715/Orderly/releases/tag/v0.14.0

## 二、去修改痕迹与干净构建检查

- [x] `git status` 干净，全部源码 / 图标 / 文档已提交并推送，发布标签与提交一致
- [x] 仓库不包含 `node_modules/`、`dist/`、`src-tauri/target/`、`*.log`（见 `.gitignore`）
- [x] 仓库不包含本机数据库 `%APPDATA%\com.orderly.desktop\orderly.db`、`projects/` 项目资料、演示数据或临时脚本
- [x] 仓库不包含任何访问令牌、密钥或本机用户目录路径
- [x] 安装包与便携版直接来自 release 构建产物，源码与产物版本号一致（`package.json` / `src-tauri/Cargo.toml` / `src-tauri/tauri.conf.json`）
- [x] 中文安装包检查：MSI 文件名带 `_zh-CN`、`ProductLanguage = 2052`、向导对话框与完成页为简体中文、结束页选项为「安装完成后运行 Orderly」

## 三、发布前检查清单（v0.14.0 已完成）

- [x] `npm run build`（tsc + vite）通过
- [x] `cargo test --manifest-path src-tauri/Cargo.toml` 全部通过（v0.14.0：18 项）
- [x] `npx tauri build` 生成 `orderly.exe`（14.3 MB）与 `Orderly_0.14.0_x64_zh-CN.msi`（5.30 MB）
- [x] 统一主题实测（深色 / 浅色）：全局极光背景与漂移光斑、玻璃卡片 / 侧栏 / 弹窗 / 浮层、渐变标题、玻璃按钮与胶囊；首页 5 张 KPI 玻璃卡 + CountUp 数字滚动 + 进度条生长；项目工作区侧栏卡片 / 预览面板 / 画布氛围渐变；待办 / 资料库 / 知识库 / 头脑风暴 / 甘特图 / 评审记录 / 日报周报在空状态与有数据状态均正常
- [x] 动效与可访问性：`ovRise` 错峰入场、`ovFloat` 空状态漂浮、`ovBarGrowX` 进度条 / 任务条、悬浮抬升与选中蓝色光晕；`prefers-reduced-motion` / `prefers-reduced-transparency` / `forced-colors` 回退规则已补齐；总览 1440×900 一屏 `scrollHeight = 880`
- [x] README 更新：新增「统一视觉与动效」说明；9 张截图按新主题重拍（总览、隐藏项目名总览、首页、日报周报、评审记录、甘特图、头脑风暴、资料库、项目导图），不暴露「河北电校」与本机路径
- [x] 测试数据清理：演示用的 8 条待办、8 份汇报、6 个甘特任务、2 条评审、1 张画布、1 篇知识库页面全部删除，项目（2）/ 资料库（9）/ 知识库（2）恢复原状，隐藏项目名称状态恢复关闭，主题恢复「跟随系统」，不污染用户数据
- [x] Release 版实测：`0.14.0` 版本号正确、深色主题下首页 KPI 玻璃卡 `backdrop-filter` 生效、渐变标题生效、数据计数干净
- [x] 打 Tag `v0.14.0`、推送、创建 GitHub Release 并上传附件（MSI 5,562,368 字节；便携版 zip 5,237,377 字节）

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

## 五、升级与数据兼容

- 覆盖安装即可升级：SQLite 启动时自动创建新表 `reviews`、为 `library_items` 增加 `source_path` 列，旧数据不受影响
- 「存入资料库」的存档文件保存在 `%APPDATA%\com.orderly.desktop\library\`；「从资料库移除」只移除资料记录，不删除存档文件
- 项目文件夹变化监听只读取文件元数据（路径 / 大小 / 修改时间），不会修改项目文件
- Git 状态只读调用本机 `git` 命令，不会执行提交、推送等写操作
