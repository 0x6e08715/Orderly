# Orderly 交付清单与交付记录

## 一、交付物清单（v0.9.1）

| 交付物 | 位置 | 说明 |
| --- | --- | --- |
| 源码仓库 | https://github.com/0x6e08715/Orderly | `main` 分支，Tag `v0.9.1` |
| 中文安装包 | GitHub Releases：`Orderly_0.9.1_x64_zh-CN.msi` | Windows x64，简体中文安装向导（WiX `zh-CN` / ProductLanguage 2052），约 5.3 MB |
| 免安装便携版 | GitHub Releases：`Orderly_0.9.1_x64_portable.zip` | 解压后直接运行 `orderly.exe` |
| 使用说明 | `README.md` | 功能说明、目录结构、构建与测试命令 |
| 交付文档 | `docs/DELIVERY.md` | 本文件：交付清单、去修改痕迹说明、交付记录 |

下载页：https://github.com/0x6e08715/Orderly/releases/tag/v0.9.1

## 二、去修改痕迹与干净构建检查

- [x] `git status` 干净，全部源码 / 图标 / 文档已提交并推送，发布标签与提交一致
- [x] 仓库不包含 `node_modules/`、`dist/`、`src-tauri/target/`、`*.log`（见 `.gitignore`）
- [x] 仓库不包含本机数据库 `%APPDATA%\com.orderly.desktop\orderly.db`、`projects/` 项目资料、演示数据或临时脚本
- [x] 仓库不包含任何访问令牌、密钥或本机用户目录路径
- [x] 安装包与便携版直接来自 release 构建产物，源码与产物版本号一致（`package.json` / `src-tauri/Cargo.toml` / `src-tauri/tauri.conf.json`）
- [x] 中文安装包检查：MSI 文件名带 `_zh-CN`、`ProductLanguage = 2052`、向导对话框与完成页为简体中文、结束页选项为「安装完成后运行 Orderly」

## 三、发布前检查清单（v0.9.1 已完成）

- [x] `npm run build`（tsc + vite）通过
- [x] `cargo test --manifest-path src-tauri/Cargo.toml` 全部通过（v0.9.1：18 项，含超大目录截断测试）
- [x] `npx tauri build` 生成 `orderly.exe`（14.3 MB）与 `Orderly_0.9.1_x64_zh-CN.msi`（5.29 MB）
- [x] 实测主要流程：首页 / 导图 / 评审记录 / 日报周报 / 导出台账 / 资料库互存 / Git 仓库卡片 / 文件夹自动刷新 / 头脑风暴 / 甘特图
- [x] 大目录性能实测：2815 个文件的项目打开约 0.12s（首屏 DOM 仅 8 个节点）；全部展开后缩放 / 拖动流畅（100% 缩放时 DOM 20 余个节点）；搜索定位可自动展开被折叠的大目录并聚焦节点
- [x] 测试数据清理：大文件测试目录已删除，演示项目、待办、资料库、主题、评审记录恢复原状，不污染用户数据
- [x] 打 Tag `v0.9.1`、推送、创建 GitHub Release 并上传附件（MSI 5,550,080 字节；便携版 zip 5,229,309 字节）

## 四、交付记录

| 版本 | 日期 | 主要内容 | 发布地址 |
| --- | --- | --- | --- |
| v0.8.0 | 2026-12-28 | 中文安装包、头脑风暴画布、甘特图 | https://github.com/0x6e08715/Orderly/releases/tag/v0.8.0 |
| v0.8.1 | 2026-12-28 | 侧栏「设置…」固定在最底部 | https://github.com/0x6e08715/Orderly/releases/tag/v0.8.1 |
| v0.9.0 | 2026-12-28 | 评审记录、项目台账导出、资料库互存、文件夹自动刷新、Git 仓库状态 | https://github.com/0x6e08715/Orderly/releases/tag/v0.9.0 |
| v0.9.1 | 2026-12-29 | 大目录思维导图性能优化：视口裁剪、超大目录折叠 / 截断、搜索定位自动展开 | https://github.com/0x6e08715/Orderly/releases/tag/v0.9.1 |

## 五、升级与数据兼容

- 覆盖安装即可升级：SQLite 启动时自动创建新表 `reviews`、为 `library_items` 增加 `source_path` 列，旧数据不受影响
- 「存入资料库」的存档文件保存在 `%APPDATA%\com.orderly.desktop\library\`；「从资料库移除」只移除资料记录，不删除存档文件
- 项目文件夹变化监听只读取文件元数据（路径 / 大小 / 修改时间），不会修改项目文件
- Git 状态只读调用本机 `git` 命令，不会执行提交、推送等写操作
