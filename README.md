# PromptPair · 提示词配对

把**提示词**和它产出的**图片/视频**配成一对，本地管理、打标分类、打包带走。

一个提示词 → 多张结果图。全部存在你自己的硬盘上，不上云，不需要登录。

<p align="center">
  <img src="build/icon.png" width="96" alt="PromptPair">
</p>

<p align="center">
  <a href="https://github.com/JiuZhang-9/promptpair/releases/latest">
    <img src="https://img.shields.io/github/v/release/JiuZhang-9/promptpair?label=%E4%B8%8B%E8%BD%BD&style=for-the-badge" alt="下载最新版">
  </a>
  <img src="https://img.shields.io/github/actions/workflow/status/JiuZhang-9/promptpair/ci.yml?label=CI" alt="CI">
  <img src="https://img.shields.io/badge/platform-Windows%20x64-6c8cff" alt="Platform">
  <img src="https://img.shields.io/badge/license-MIT-4fd1a5" alt="License">
</p>

## 下载安装

**[⇩ 点这里下载最新版 PromptPair-Setup.exe](https://github.com/JiuZhang-9/promptpair/releases/latest)**

安装时 Windows 会提示「未知发布者」（因为没买代码签名证书），点 **更多信息 → 仍要运行** 即可。
装好之后，以后有新版本会**自动提示升级**，不用再来这里下载。

---

## 为什么是"配对"而不是"图库"

普通素材管理工具只关心**文件**。但生成式创作的资产其实是**一条提示词 + 它跑出来的 N 个结果**——分开存，也就失去了复用价值。

所以本工具的第一性设计只有三条：

1. **配对**：一条记录 = 1 个提示词 + N 个产物（一对多）
2. **元数据**：标签、集合、评分、生成参数（模型 / seed / 尺寸 / 步数 / CFG）
3. **可搬运**：整个库是一个文件夹，可以整体搬走；导出的分享包**对方不装软件也能看**

其余（画廊、搜索、批量操作）都是这三条之上的界面。

---

## 功能

| 能力 | 说明 |
| --- | --- |
| 一对多 | 同一提示词的多张/多段产物共用一条记录，画廊里横滑查看 |
| 全屏编辑 | 左图右参数（约 396px）：图片滚轮缩放 / 拖拽 / 双击 1:1；右栏填标题、模型、MJ 参数、P 值、标签、集合、备注 |
| 大图查看 | 双击卡片 / 回车打开（单击只选中，选中后 `Ctrl+C` 复制提示词）：多图滚轮切图，单图滚轮翻记录；`Ctrl+滚轮` 缩放、中键平移、右键翻转/去色；单击图片关闭；右栏按「提示词 → 生成参数 → 备注 → 负向提示词 → 标签和集合 → 关联推荐 → 产物文件与来源 → 配色分析」排列，负向默认折叠，MJ 专属参数仅 Midjourney 模型显示，关联推荐为大图卡片 |
| A/B 对比 | 同一条记录多图 / 同 prompt 跨模型：滑杆（左右或上下）、并排、闪烁；底部换图、一键交换、导出 GIF |
| 图片工具 | 查看器右键：导出带提示词的 PNG（iTXt）、压缩另存 JPG；翻转 / 去色可另存为新产物 |
| MJ 参数 / P 值 | 参数整串粘贴后解析，或逐项填比例/版本/Profile/Sref/Stylize/Chaos/`--p`；任意参数可加 |
| 生成方式 | 文生图 / 图生图（T2I/I2I）标记与筛选；卡片徽标、`task:` 搜索、老库自动推断 |
| 纯提示词卡片 | 没有图片/视频的记录显示为文字卡片，双击进入文字查看器，不再是空图位 |
| 模型能力 | 词表标注文生 / 图生 / 编辑 / 垫图 / 风格码；Midjourney 默认带垫图与风格码 |
| 快速面板 | 任意软件里 `Shift+F5` 取用 / `Shift+F6` 录入：搜索最近/收藏、复制到剪贴板，或把剪贴板内容直接存进画廊；快捷键可改、可暂停 |
| 三种录入 | 拖拽 + 粘贴 / 整目录批量导入 / 浏览器插件框选采集 |
| CLI 批量录入 | 批次 JSON 直连库；支持图片 URL 自动下载，适合让 AI 提炼文章后一次导入 |
| 浏览器采集 | 任意网页框选图片/视频；`blob:` 或受保护时先转 data URL；读不到还可以拖框截图 |
| 自动识别 | 读同名 `.txt`、PNG 内嵌参数（SD WebUI）、ComfyUI `.json`，从文件名猜 seed 与尺寸 |
| 自动打标 | 按父文件夹名生成标签；自动识别 13 个生成平台 |
| 连号合并 | `xxx_1.png` `xxx_2.png` 自动合成一条记录 |
| 去重 | 内容哈希去重（精确）+ 感知哈希检测（近似），可一键清理 |
| 打标效率 | 多选批量加/移标签、批量评分、批量归入集合 |
| 标签治理 | 按使用数排序，批量重命名 / 合并 / 删除；自动提示近似重复标签 |
| 集合治理 | 右键集合：重命名 / 移动内容 / 合并 / 删除（带确认） |
| 快捷键 | `Ctrl+J`/`Ctrl+K` 移动焦点、`Space` 选中、`1`–`5` 评分、`?` 查看全部，不看鼠标走完打标流程 |
| 布局 | 设置改为居中弹窗；侧栏是覆盖式浮层抽屉（展开盖住左列、收起直接露出，无空白条），可拖动右缘调宽并记住（212–560px，双击复位）；`Ctrl+B` 开合不移动画布与卡片；底部批量操作托盘默认 115%、可自定义 80%–160%，材质可切换不透明 / 磨砂玻璃（默认）/ 半透明，透度 20%–80% 共用 |
| 侧栏检索 | 风格 / 标签、集合、视图各自带搜索框：去标点连续匹配、空格分词、中文子序列、英文容错，结果高亮并按相关度排序；分区和每个标签分组可独立折叠，大分组默认收起、分批展开，集合默认只列前 12 个 |
| 界面动效 | 统一强调色与弹性曲线：按钮按压缩放、卡片选中描边光晕与弹入、图片悬停轻缩放、底部操作托盘（握柄 + 已选缩略图叠放 + 大号图标磁贴，软强调色导出块 / 危险红删除；不透明 / 磨砂玻璃 / 半透明 + 共享透度）；输入框 / 滑杆 / 开关 / 菜单 / 弹窗 / Toast 均有即时反馈，并支持 reduced-motion |
| 卡片操作 | 悬停或 `Ctrl+C` 复制提示词；`Ctrl+滚轮` 缩放；任意位置（含卡片上）按住左键拖拽框选，`Ctrl` 追加；`Alt+左键` 拖卡片可把提示词拖到外部输入框（未选卡片单条 / 已选卡片带出全部，空行分隔）；点空白取消选中 |
| 右键菜单 | 四档复制 / 复制图片 / 放大查看 / 编辑 / 导出另存 / 删除 |
| 搜索风格码 | 普通关键词可搜 `mjCodes` / `sref` / `profile`；`code:xxx` 精确筛风格码 |
| 模型显示 | 卡片/大图显示生成模型；编辑器里点开紧凑模型选择器直接改；AI 模型在设置里常显 |
| AI 打标（可选） | 接入任意 OpenAI 兼容接口，候选标签确认后才写入；不填 Key 时完全离线 |
| 分享 | 导出 `.promptpack`（可导回、含原图/视频）或单页 HTML（双击即看、直接复制）；预览页自带浏览 |
| 窗口与托盘 | 记住窗口位置/大小/最大化；关闭到托盘；开机自启默认启动后最小化至托盘（设置与托盘菜单均可切换） |
| 自动更新 | GitHub Releases + electron-updater，启动 2 秒首查、之后每 8 秒静默检查、一键重启 |

---

## 快速开始（普通用户）

1. 下载 `PromptPair-Setup-x.y.z.exe`，双击安装（Windows 会提示"未知发布者"，点「更多信息 → 仍要运行」）
2. 首次打开会在「文档\PromptPair」创建素材库
3. 把图片拖进窗口 → 粘贴提示词 → 打标签 → 保存

详细图文步骤见 **[docs/使用手册.md](docs/使用手册.md)**。
让 AI 批量爬取提示词和图片（不需要 SQL）见 **[docs/AI批量录入指南.md](docs/AI批量录入指南.md)**。

---

## 开发

```bash
npm install          # 安装依赖
npm run dev          # 开发模式（热更新）
npm run typecheck    # 类型检查
npm run build        # 只编译，不打包
npm run dist         # 生成 Windows 安装包到 release/
npm run clean        # 清空构建产物（构建失败时先跑它）
```

### 验收脚本

```bash
# 如果环境里设置了 ELECTRON_RUN_AS_NODE，先去掉它
env -u ELECTRON_RUN_AS_NODE npx electron scripts/verify-import.cjs   # 导入管线
env -u ELECTRON_RUN_AS_NODE npx electron scripts/verify-pack.cjs     # 分享包端到端
env -u ELECTRON_RUN_AS_NODE npx electron scripts/verify-tags.cjs     # 标签治理
env -u ELECTRON_RUN_AS_NODE npx electron scripts/verify-ai.cjs       # AI 全链路（本地 mock）
env -u ELECTRON_RUN_AS_NODE npx electron scripts/verify-keys.cjs     # 键盘与面板
env -u ELECTRON_RUN_AS_NODE npx electron scripts/verify-ui.cjs       # 布局、复制、缩放、框选
env -u ELECTRON_RUN_AS_NODE npx electron scripts/verify-share.cjs    # 单页 HTML 分享
env -u ELECTRON_RUN_AS_NODE npx electron scripts/verify-capture.cjs  # 浏览器采集接收端
env -u ELECTRON_RUN_AS_NODE node scripts/verify-017.cjs              # 窗口记忆 / 托盘 / 开机自启（连启 4 次）
env -u ELECTRON_RUN_AS_NODE npx electron scripts/verify-021.cjs      # 0.21.0 体验收口（侧栏浮层 / 露边卡 / 底部栏 / 详情重排 / MJ 条件）
env -u ELECTRON_RUN_AS_NODE npx electron scripts/verify-022.cjs      # 0.22.3 托盘材质与透度 + 0.22.2 托盘 / 0.22.0 顺手 4
env -u ELECTRON_RUN_AS_NODE npx electron scripts/verify-drag.cjs     # 0.22.4 任意位置框选 + Alt 拖出提示词
```

> **产物目录只有一个：`release/`。**
> 构建报「文件被占用」时，先 `npm run clean` 再重来，
> **不要**用 `--config.directories.output=xxx` 换个目录绕过去 —— 那正是仓库里一度出现
> `rel/`、`rel2/` 三个产物目录的原因。规则见 [docs/发布规范.md 第 9 节](docs/发布规范.md)。
>
> 本地打好的安装包会**按版本号保留**在 `release/`，`npm run clean` 不会删它们；只有坏包才删。

### 环境要求

- Node.js ≥ 20（推荐 22）
- Windows 10/11 x64

### 目录结构

```
src/
├─ main/            Electron 主进程（有 Node 权限）
│  ├─ index.ts      窗口、自定义协议、生命周期
│  ├─ ipc.ts        全部 IPC 契约（渲染层唯一入口）
│  ├─ library.ts    库存储：原子写、迁移、CRUD
│  ├─ media.ts      内容寻址入库、缩略图、感知哈希
│  ├─ sidecar.ts    旁车文件 / PNG 内嵌元数据 / 平台识别
│  ├─ importer.ts   导入编排 + 规则引擎（连号合并、自动打标）
│  ├─ exporter.ts   .promptpack 打包 / 解包 / 合并
│  ├─ preview.ts    分享包自带的静态浏览页
│  ├─ duplicates.ts 近似重复检测（dHash + 并查集）
│  ├─ ai.ts        AI 辅助打标（OpenAI 兼容接口）
│  ├─ capture.ts    浏览器采集的本地接收端（127.0.0.1）
│  ├─ updater.ts    自动更新
│  └─ config.ts     应用配置（存 userData，不进库）
├─ preload/         contextBridge 白名单 API
├─ renderer/        React 界面
└─ shared/types.ts  数据模型（唯一事实来源）
extension/          Chrome / Edge 插件（MV3，通用框选）
build/              图标与 NSIS 脚本
scripts/            图标生成、演示库、视觉验收截图
docs/               规范与手册
```

### 技术栈

Electron 33 · React 18 · TypeScript · Vite (electron-vite) · Zustand · fflate
无原生模块依赖 —— 这是刻意选择：克隆下来 `npm install` 就能构建成功，不需要 Visual Studio Build Tools。

---

## 数据存在哪

```
文档\PromptPair\
├─ library.json        全部结构化数据（可读的 JSON）
├─ library.json.bak    上一次保存的备份
├─ media/ab/<sha>.png  原始文件（按 SHA-256 内容寻址）
└─ thumbs/ab/<sha>.jpg 缩略图
```

整个文件夹可以直接复制到 U 盘、另一台电脑，或压缩发给别人（对方装同款即可打开）。

应用配置单独存在 `%APPDATA%\PromptPair\config.json`，**不随库走**。

---

## 路线图

| 版本 | 主题 | 状态 |
| --- | --- | --- |
| 0.1.0 | 能用：配对 / 录入 / 打标 / 分享 / 自动更新 | ✅ |
| 0.2.0 | 专业：黑白灰设计体系 | ✅ |
| 0.2.1 | 修复：自动更新报错 | ✅ |
| 0.3.0 | 打得快：标签治理、快捷键、AI 辅助打标 | ✅ 已并入 0.3.1 |
| 0.3.1 | 补丁：Ctrl 快捷键、帮助入口、窗口显示修复 | ✅ 已发布 |
| 0.4.0 | 顺手：设置弹窗、左右栏收起、快捷复制、缩放、框选 | ✅ 已发布 |
| 0.4.1 | 补丁：栏位动画不抖、Shift+右键复制 | ✅ 已发布 |
| 0.5.0 | 分享：单页 HTML、模型显示与设置 | ✅ 已发布 |
| 0.5.1 | 补丁：浏览器采集 blob 图片修复 | ✅ 已发布 |
| 0.5.2 | 补丁：浏览器拖框截图采集、点卡片不再缩放 | ✅ 已发布 |
| 0.6.0 | 看得清：大字号、卡片打星/收藏/标签、界面比例 | ✅ 已发布 |
| 0.7.0 | 视频：时长与分辨率、悬停预览，黑白灰调柔 | ✅ 已发布 |
| 0.7.1 | 界面细则：卡片固定尺寸（收放不缩放） | ✅ 已发布 |
| 0.8.0 | 模型词表：受控录入、模型管理、模型筛选 | ✅ 已发布 |
| 0.8.1 | 补丁：分享包携带模型词表 | ✅ 已发布 |
| 0.8.2 | 补丁：英文模型名、版本判重、缩放松手生效、双击重命名 | ✅ 已发布 |
| 0.9.0 | 顺手 2：设置分组导航、顶栏工具、快捷键体系 | ✅ 已发布 |
| 0.10.0 | 找得到：保存视图、查询语法、相似图搜索 | ✅ 已发布 |
| 0.11.0 | 带得走：静态站点、增量分享包 | ✅ 已发布 |
| 0.12.0 | 好录入：CLI 无头通道、批量录入、复制变体、瀑布流 | ✅ 已发布 |
| 0.13.0 | 顺手 3：大图查看、集合治理、右键菜单、风格码搜索、性能 | ✅ 已发布 |
| 0.13.1 | 补丁：分享包导入进度、错误日志、纯提示词条目 | ✅ 已发布 |
| 0.14.0 | 用得顺：全屏左图右参数、P 值 / MJ 参数、查看器内联编辑与滚轮/右键 | ✅ 已发布 |
| 0.14.1 | 补丁：单击进详情、单图滚轮翻记录、红心、星级冷暖、关闭按钮命中区 | ✅ 已发布 |
| 0.15.0 | 分得清：纯提示词文字卡片、T2I/I2I、模型能力标注（MJ 垫图），库结构 v3 | ✅ 已发布 |
| 0.16.0 | 比得出：滑杆 / 并排 / 闪烁对比、同 prompt 跨模型、GIF、图片工具 | ✅ 已发布 |
| 0.17.0 | 留得住：窗口记忆、开机自启、后台启动、关闭到托盘、更新提速 | ✅ 已发布 |
| 0.18.0 | 随手取：全局 Shift+F5 取用 / Shift+F6 录入、搜索复制、剪贴板预填、纯文本筛选 | ✅ 已发布 |
| 0.18.1 | 补丁：面板预热、顶栏拖动、边缘缩放、位置与大小记忆 | ✅ 已发布 |
| 0.19.0 | 看得顺：可拖分栏、右栏折叠、关联推荐、配色分析与 LUT | ✅ 已发布 |
| 0.20.0 | 填得进：快速面板完整复制档位、填入当前输入框（模拟 Ctrl+V） | ✅ 已发布 |
| 0.20.1 | 补丁：填入前交还焦点、wscript 发送按键 | ✅ 已发布 |
| 0.20.2 | 补丁：卡片单击只选中、双击打开大图（恢复选中后 Ctrl+C 复制） | ✅ 已发布 |
| 0.21.0 | 体验收口：侧栏浮层零位移、点击露边不滚、自启默认托盘、底部栏可缩放、详情重排与大图推荐 | ✅ 已发布 |
| 0.21.1 | 修复：收起侧栏不再留下左侧空白条，画廊始终满宽、侧栏覆盖在画布上方 | ✅ 已发布 |
| 0.21.2 | 修复：侧栏宽度跟随卡片列边界，展开时与首张可见卡片无缝贴合（无 4px 空隙白条） | ✅ 已发布 |
| 0.21.3 | 修复：画廊卡片宽度摊平剩余空间，右侧不再留下大块空白；侧栏随实际列宽对齐 | ✅ 已发布 |
| 0.22.0 | 顺手 4：侧栏可拖宽、风格标签与集合模糊搜索 / 折叠、批量条高亮、全站微交互、右键复制图片 | ✅ 已发布 |
| 0.22.1 | 修复：批量条改深蓝渐变高亮，暗色主题不再纯白；本地验证通过后才推送 | ✅ 已发布 |
| 0.22.2 | 界面：底部批量条改为「底部操作托盘」（握柄 / 已选缩略图 / 大号图标磁贴，去渐变）；暗亮主题与 80–160% 尺寸验证 | ✅ 已发布 |
| 0.22.3 | 界面：托盘配色提亮；设置新增不透明 / 磨砂玻璃（默认）/ 半透明三种材质与共享透度 20–80% | ✅ 已发布 |
| 0.22.4 | 交互：任意位置（含卡片上）直接框选；`Alt+左键` 拖出提示词（单张 / 已选全部），拖影与提示 | ✅ 已发布 |
| 1.0.0 | 敢托付：迁移保障、性能基线 | 远期 |

完整清单（含每项的**验收标准**与"明确不做"的范围）见 **[docs/路线图.md](docs/路线图.md)**。

---

## 发布

版本、提交、标签、日志的规则见 **[docs/发布规范.md](docs/发布规范.md)**。摘要：

- 版本号遵循 **SemVer 2.0.0**，标签格式 `v1.2.3`
- 提交遵循 **Conventional Commits**（`feat(import): ...`）
- 变更日志遵循 **Keep a Changelog 1.1.0**
- 打 tag 推送到 GitHub → Actions 自动构建并发布 Release → 客户端自动更新

第一次发版前，把仓库地址填进去：

```bash
node scripts/set-repo.mjs 你的GitHub用户名
```

---

## 许可

MIT
