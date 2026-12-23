/**
 * PromptPair 数据模型（唯一事实来源 / Single Source of Truth）
 *
 * 设计原则：
 * 1. 一个「提示词」= 一条 PromptEntry；一条 PromptEntry 挂 N 个 Asset（一对多）。
 * 2. Asset 以 sha256 内容寻址，全局唯一 → 同文件重复导入自动复用，天然去重。
 * 3. 媒体文件一律复制进库（media/），库内只存相对路径 → 整个库文件夹可整体搬迁/分享。
 * 4. 库是纯 JSON（library.json）+ 扁平文件夹，无数据库依赖 → 用户可自行备份、可被任何工具读取。
 * 5. schemaVersion 单调递增，迁移函数集中在 library.ts 的 MIGRATIONS 中。
 */

export type Id = string

/** 库结构版本，与 App 版本无关；每次破坏性改动 +1 并补迁移 */
export const SCHEMA_VERSION = 3

/** 支持的媒体类型 */
export type AssetKind = 'image' | 'video'

/** 生成方式：文生图/文生视频 = t2i；图生图/图生视频 = i2i */
export type TaskMode = 't2i' | 'i2i'

/** 模型能力：只用于标注与筛选，不参与生成 */
export interface ModelCapabilities {
  /** 文生图 / 文生视频 */
  t2i: boolean
  /** 图生图 / 图生视频 */
  i2i: boolean
  /** 图像编辑（局部重绘、扩图、改图等） */
  edit: boolean
  /** Midjourney 式「垫图」：图片作为底图/图像提示 */
  imagePrompt: boolean
  /** 风格参考：--sref / --profile / 风格码 */
  styleRef: boolean
}

export interface Asset {
  /** 主键 = sha256 前 24 位，稳定且可读 */
  id: Id
  sha256: string
  kind: AssetKind
  /** 含点小写，如 .png / .mp4 */
  ext: string
  bytes: number
  width?: number
  height?: number
  /** 视频时长（秒，浮点）；仅 kind = video 有。老库没有此字段，repair 会回填 */
  duration?: number
  /** 相对库根的路径，正斜杠，如 media/ab/abcd….png */
  relPath: string
  /** 缩略图相对路径；视频为抽帧结果 */
  thumbRel?: string
  /** 感知哈希（dHash，16 位十六进制 = 64 bit），用于近似重复检测 */
  phash?: string
  addedAt: string
}

/** 生成参数：想「复现同一张图」时必需 */
export interface PromptParams {
  model?: string
  seed?: string
  width?: number
  height?: number
  steps?: number
  cfg?: number
  sampler?: string
  /** 参考图 / 垫图说明（文字记法，避免再挂一层资源树） */
  reference?: string
  /** 其它键值对，自由扩展，如 style_raw / lora / version */
  extra?: Record<string, string>
}

/** 来源信息：由导入规则自动派生，默认不要求用户手填 */
export interface SourceInfo {
  /** 平台名，如 即梦 / 可灵 / Midjourney / 本地导入 / 浏览器采集 */
  platform?: string
  /** 原始页面地址（浏览器插件采集时写入） */
  url?: string
  /** 原始文件名 */
  originalName?: string
  /** 原始绝对路径（仅记录，不用于读取） */
  originalPath?: string
}

export interface PromptEntry {
  id: Id
  /** 跨库稳定的来源条目 id；分享包导入/增量更新靠它匹配 */
  originId?: Id
  title: string
  /** 正向提示词正文 —— 这是整个工具的主角 */
  positive: string
  negative: string
  note: string
  /** 0–5 星，0 = 未评分 */
  rating: number
  favorite: boolean
  collectionIds: Id[]
  tagIds: Id[]
  /** 一对多的「多」；顺序即展示顺序 */
  assetIds: Id[]
  /** 生成方式（0.15.0）：t2i 文生 / i2i 图生；老库迁移时推断 */
  task: TaskMode
  params: PromptParams
  source: SourceInfo
  createdAt: string
  updatedAt: string
  /** 最近一次从快速面板取用的时间；老库没有，缺省时按 updatedAt 兜底 */
  lastUsedAt?: string
  /** 从快速面板取用的次数；老库没有 */
  useCount?: number
}

export interface TagGroup {
  id: Id
  name: string
  /** 十六进制色值，标签继承所属组的颜色 */
  color: string
  order: number
}

export interface Tag {
  id: Id
  name: string
  /** 空字符串 = 未分组 */
  groupId: Id | ''
}

export interface Collection {
  id: Id
  name: string
  color: string
  createdAt: string
}

/** 集合内容移动 / 合并的结果（0.13.0） */
export interface CollectionMoveResult {
  /** 受影响的记录数 */
  moved: number
  target: Collection
}

export interface CollectionMergeResult extends CollectionMoveResult {
  /** 被合并掉的来源集合数（不含目标） */
  merged: number
}

/* ────────────────────────── 模型词表 ────────────────────────── */

/** 模型类型：只用于分组与筛选，不参与导出 */
export type ModelKind = 'image' | 'video' | 'other'

/**
 * 模型词表条目。词表存在 library.json 里，随库搬迁、随分享包带走；
 * 条目上的 params.model 仍是字符串快照，分享包与旧版本都能直接读。
 */
export interface ModelPreset {
  id: Id
  name: string
  kind: ModelKind
  /** 模型能力标注（0.15.0）；老库 / 自定义模型缺省时按名字与 kind 兜底 */
  capabilities?: ModelCapabilities
  /** 内置预设：可一键恢复默认词表 */
  builtin?: boolean
}

const IMAGE_MODEL_CAPS: ModelCapabilities = {
  t2i: true,
  i2i: true,
  edit: true,
  imagePrompt: false,
  styleRef: false
}

const VIDEO_MODEL_CAPS: ModelCapabilities = {
  t2i: true,
  i2i: true,
  edit: false,
  imagePrompt: false,
  styleRef: false
}

const MJ_MODEL_CAPS: ModelCapabilities = {
  t2i: true,
  i2i: true,
  edit: true,
  imagePrompt: true,
  styleRef: true
}

/** 首次建库 / 老库升级时种入的默认模型词表。
 *  命名规范（2026-11-15 用户定）：英文官方名，不带版本号 */
export const DEFAULT_MODELS: { name: string; kind: ModelKind; capabilities: ModelCapabilities }[] = [
  // Seedream = 字节跳动的图像模型（Seedance 才是视频模型）
  { name: 'Seedream', kind: 'image', capabilities: { ...IMAGE_MODEL_CAPS } },
  { name: 'Kling', kind: 'video', capabilities: { ...VIDEO_MODEL_CAPS } },
  { name: 'Runway', kind: 'video', capabilities: { ...VIDEO_MODEL_CAPS } },
  { name: 'Sora', kind: 'video', capabilities: { ...VIDEO_MODEL_CAPS } },
  { name: 'Veo', kind: 'video', capabilities: { ...VIDEO_MODEL_CAPS } },
  { name: 'Hailuo', kind: 'video', capabilities: { ...VIDEO_MODEL_CAPS } },
  { name: 'PixVerse', kind: 'video', capabilities: { ...VIDEO_MODEL_CAPS } },
  { name: 'Vidu', kind: 'video', capabilities: { ...VIDEO_MODEL_CAPS } },
  { name: 'Wan', kind: 'video', capabilities: { ...VIDEO_MODEL_CAPS } },
  { name: 'Midjourney', kind: 'image', capabilities: { ...MJ_MODEL_CAPS } },
  { name: 'SDXL', kind: 'image', capabilities: { ...IMAGE_MODEL_CAPS } },
  { name: 'Flux', kind: 'image', capabilities: { ...IMAGE_MODEL_CAPS } }
]

export const MODEL_KIND_LABEL: Record<ModelKind, string> = {
  image: '图片',
  video: '视频',
  other: '其他'
}

export interface LibraryData {
  schemaVersion: number
  /** 库唯一 ID，用于导入合并时判断是否同源 */
  id: string
  name: string
  createdAt: string
  updatedAt: string
  entries: PromptEntry[]
  assets: Asset[]
  tagGroups: TagGroup[]
  tags: Tag[]
  collections: Collection[]
  /** 模型词表（可选：老库没有，加载时自动种入默认值） */
  models?: ModelPreset[]
  /** 保存的筛选视图；0.10.0 新增，老库迁移时补空数组 */
  views?: SavedView[]
}

export type SortKey = 'newest' | 'oldest' | 'rating' | 'title' | 'assets'
export type KindFilter = 'all' | 'image' | 'video' | 'text'
export type TagMode = 'or' | 'and'

/** 把当前搜索、筛选和排序保存成一个可复用视图 */
export interface SavedView {
  id: Id
  name: string
  q: string
  collectionId: Id | null
  tagIds: Id[]
  tagMode: TagMode
  ratingMin: number
  onlyFavorite: boolean
  kind: KindFilter
  platform: string | null
  model: string | null
  /** 生成方式筛选（0.15.0） */
  task?: TaskMode | 'all'
  sort: SortKey
  createdAt: string
  updatedAt: string
}

/* ────────────────────────── 应用配置（存 userData，不进库） ────────────────────────── */

export type ThemeMode = 'system' | 'dark' | 'light'

/** 窗口位置与大小，单位为 DIP（与 Electron getBounds 一致） */
export interface WindowBounds {
  x: number
  y: number
  width: number
  height: number
}

/** 底部批量操作托盘材质（0.22.3）：opaque 不透明 / glass 磨砂玻璃 / translucent 半透明 */
export type BatchBarMaterial = 'opaque' | 'glass' | 'translucent'

export interface AppConfig {
  /** 当前库根目录绝对路径 */
  libraryPath: string
  theme: ThemeMode
  /** 画廊缩略图边长 px */
  thumbSize: number
  /** 界面比例：0.9–1.1，默认 1（在已放大的基础字号上再缩放） */
  uiScale?: number
  /** 画廊布局：grid 对齐网格 / masonry 瀑布流 */
  galleryLayout?: 'grid' | 'masonry'
  /** 近似重复判定阈值（汉明距离 0–64，越小越严格） */
  duplicateThreshold: number
  /** 导入时是否按父文件夹名自动打标 */
  autoTagFromFolder: boolean
  /** 自动打标时若标签不存在，是否自动创建 */
  autoCreateTags: boolean
  /** 导入后自动尝试读取同名 .txt / .json 旁车文件作为提示词 */
  autoReadSidecar: boolean
  /**
   * 同批次连号文件合并成一条记录。
   * 规则：`xxx_1.png / xxx_2.png / xxx_3.png`、`xxx (1).jpg`、`xxx-02.jpg`
   * 会归为一条「一对多」记录，共用同一个提示词。
   */
  autoGroupByStem: boolean
  /** 关闭窗口时最小化到托盘 */
  minimizeToTray: boolean
  /** 登录 Windows 后自动启动 PromptPair */
  launchAtLogin: boolean
  /** 开机自启时不显示主窗口，直接在托盘后台运行（默认开启） */
  startMinimized: boolean
  /** 上次退出时的窗口位置与大小（含最大化标记） */
  winBounds?: WindowBounds
  winMaximized?: boolean
  /** 启动默认值迁移标记（0.21.0：旧配置也默认托盘启动） */
  startupDefaultVersion?: number
  /** 底部批量操作栏缩放比例（0.8–1.6，默认 1.15；0.21.0） */
  batchBarScale?: number
  /** 底部操作托盘材质（默认磨砂玻璃；0.22.3） */
  batchBarMaterial?: BatchBarMaterial
  /** 磨砂玻璃 / 半透明共用的透度百分比（20–80，默认 30，越高越透；不透明模式不使用；0.22.3） */
  batchBarTransparency?: number
  /** 最后选中的集合（仅记忆，非业务数据） */
  lastCollectionId?: string
  /** 左栏是否收起（仅 UI 偏好，存 userData，不进库） */
  sidebarCollapsed?: boolean
  /** 左栏手动宽度（px）；缺省 = 自动贴合卡片列边界；0.22.0 起可拖动 */
  sidebarWidth?: number
  /** 右栏是否收起（仅 UI 偏好，存 userData，不进库） */
  rightPanelCollapsed?: boolean
  /** 查看器信息栏宽度（px）；0.19.0 起可拖动并记住 */
  viewerPaneWidth?: number
  /** 全局快速面板总开关 */
  quickPanelEnabled: boolean
  /** 取用快捷键（Electron accelerator，如 Shift+F5） */
  quickPanelHotkey: string
  /** 录入快捷键（Electron accelerator，如 Shift+F6） */
  quickPanelCaptureHotkey: string
  /** 面板失焦自动收起 */
  quickPanelCloseOnBlur: boolean
  /** 快速面板「填入」：隐藏面板后模拟 Ctrl+V 把内容打进当前输入框（实验） */
  quickPanelAutoPaste: boolean
  /** 上次拖动/缩放后的面板位置与大小（DIP） */
  quickPanelBounds?: WindowBounds
  /** 最近一次「整个库」全量分享包的基线，用于增量导出 */
  packBaseExportedAt?: string
  packBasePackId?: string
  packBaseLibraryId?: string

  /* ── AI 辅助打标（可选）── */
  /** 总开关。关闭或没有 Key 时，相关入口整体隐藏 */
  aiEnabled: boolean
  /** OpenAI 兼容接口，例如 https://api.openai.com/v1 */
  aiBaseUrl: string
  /** API Key。只保存在本机 config.json（明文），不进入素材库 */
  aiApiKey: string
  /** 模型名，例如 gpt-4o-mini */
  aiModel: string
}

/* ────────────────────────── 操作载荷 ────────────────────────── */

/** 新建/编辑条目时提交的草稿 */
export interface EntryDraft {
  id?: Id
  originId?: Id
  title: string
  positive: string
  negative: string
  note: string
  rating: number
  favorite: boolean
  collectionIds: Id[]
  tagIds: Id[]
  assetIds: Id[]
  /** 生成方式；省略时由主进程按提示词/参考图推断 */
  task?: TaskMode
  params: PromptParams
  source: SourceInfo
}

/** 批量修改：多选后统一处理 */
export interface BatchPatch {
  addTagIds?: Id[]
  removeTagIds?: Id[]
  addCollectionIds?: Id[]
  removeCollectionIds?: Id[]
  rating?: number
  favorite?: boolean
  /** 批量改生成方式 */
  task?: TaskMode
}

/**
 * 单条记录的局部修改（0.14.0：大图查看器里直接改参数 / 备注 / 标题）。
 * 只列出允许改的字段，避免渲染层误改 id / 时间戳。
 */
export interface EntryPatch {
  title?: string
  positive?: string
  negative?: string
  note?: string
  task?: TaskMode
  params?: PromptParams
  source?: SourceInfo
  rating?: number
  favorite?: boolean
  tagIds?: Id[]
  collectionIds?: Id[]
  assetIds?: Id[]
}

/** 图片变换：翻转 / 去色，保存为新产物时原图不动 */
export interface AssetTransform {
  flipX?: boolean
  flipY?: boolean
  gray?: boolean
}

/** 导入结果回执 */
export interface ImportResult {
  /** 新入库媒体数 */
  importedAssets: number
  /** 因已存在而跳过的媒体数 */
  reusedAssets: number
  /** 新建的条目数 */
  createdEntries: number
  /** 新建的标签名 */
  createdTags: string[]
  /** 失败文件 */
  failed: { path: string; reason: string }[]
}

/** 浏览器插件送来的采集数据 */
export interface CapturePayload {
  imageUrl?: string
  /** 插件直接给的 dataURL（跨域图走这条路） */
  dataUrl?: string
  pageUrl: string
  pageTitle: string
  promptText: string
  negativeText?: string
  platform?: string
}

export interface DuplicateGroup {
  /** 组内 assetId */
  assetIds: Id[]
  /** 组内最大汉明距离 */
  maxDistance: number
  /** 是否有完全相同（sha256 相同不可能出现在两个 asset，故此项仅表示近乎相同） */
  exact: boolean
}

export interface ExportOptions {
  entryIds: Id[]
  /** 目标 .promptpack 路径 */
  outPath: string
  includeMedia: boolean
  /** full = 完整包；incremental = 只带基线之后新增/修改的条目 */
  mode?: 'full' | 'incremental'
  basePackId?: string
  baseExportedAt?: string
  baseLibraryId?: string
}

export interface UpdateStatus {
  state: 'idle' | 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error'
  version?: string
  percent?: number
  message?: string
}

/* ────────────────────────── 快速面板（0.18.0） ────────────────────────── */

/** 面板里的一条结果；只带渲染需要的字段，不把整库塞进渲染进程 */
export interface PaletteEntrySummary {
  id: Id
  title: string
  positive: string
  negative: string
  tags: string[]
  collection: string
  model: string
  favorite: boolean
  useCount: number
  lastUsedAt?: string
  updatedAt: string
  /** 是否 MJ 条目：决定面板显示哪些复制档位 */
  mj: boolean
  /** MJ 参数串（优先原始串）；普通条目为空 */
  params: string
  /** 风格码段（--sref / --profile） */
  codes: string
  /** 首个产物；纯提示词条目为空 */
  assetId?: Id
  assetKind?: AssetKind
  textOnly: boolean
}

export type PaletteGroupKey = 'recent' | 'favorites' | 'newest' | 'results'

export interface PaletteGroup {
  key: PaletteGroupKey
  label: string
  items: PaletteEntrySummary[]
}

export interface PaletteSearchResult {
  query: string
  /** 全库条数，空查询时显示总数而不是分组条数 */
  total: number
  groups: PaletteGroup[]
}

export interface PaletteMeta {
  tags: { id: Id; name: string; color: string }[]
  collections: { id: Id; name: string; color: string }[]
}

export interface QuickPanelHotkeyState {
  accel: string
  ok: boolean
  error?: string
}

export interface QuickPanelStatus {
  enabled: boolean
  paused: boolean
  hotkeys: { search: string; capture: string }
  search: QuickPanelHotkeyState
  capture: QuickPanelHotkeyState
}

export interface PaletteSaveInput {
  text: string
  title: string
  note: string
  tagIds: Id[]
  collectionIds: Id[]
}

export interface PaletteSaveResult {
  ok: boolean
  entry?: PaletteEntrySummary
  /** 正文已存在时返回该条，不重复写入 */
  duplicateOf?: PaletteEntrySummary
  error?: string
}

/* ────────────────────────── 标签治理 / AI 打标 ────────────────────────── */

/** 标签合并结果 */
export interface TagMergeResult {
  /** 被合并掉的标签数（不含目标标签） */
  merged: number
  /** 受影响的记录数 */
  affectedEntries: number
  /** 合并后的目标标签 */
  target: Tag
}

/** 一条记录的 AI 候选标签 */
export interface AiTagSuggestion {
  entryId: Id
  tags: string[]
  /** 单条失败原因；成功时为空 */
  error?: string
}

export interface AiSuggestResult {
  results: AiTagSuggestion[]
  model: string
  /** 失败的记录数 */
  failed: number
}

export interface AiTestResult {
  ok: boolean
  message: string
  model?: string
}

/* ────────────────────────── 配色分析（0.19.0） ────────────────────────── */

/** 一个主色；weight = 占采样像素的比例（0–1） */
export interface ColorSwatch {
  hex: string
  weight: number
}

/** 图片整体色彩统计：L 0–100，chroma 0–100，warm -100（冷）–100（暖），contrast 0–100 */
export interface ColorStats {
  l: number
  chroma: number
  warm: number
  contrast: number
}

export interface ColorAnalysis {
  assetId: Id
  /** 视频取封面帧；图片取原图 */
  source: 'image' | 'thumb'
  colors: ColorSwatch[]
  stats: ColorStats
}

/** 用户确认后要写入的标签：按记录分组，标签用名字表达（可新建） */
export interface TagCandidateAssignment {
  entryId: Id
  tags: string[]
}

/** 默认标签组：给出可用的初始分类法，用户可自由改名/删改。
 *  单色设计：组色是灰阶而非彩色，只用来区分相邻分组，不制造"调色盘" */
export const DEFAULT_TAG_GROUPS: { name: string; color: string }[] = [
  { name: '风格', color: '#c7c7cc' },
  { name: '题材', color: '#a1a1aa' },
  { name: '镜头', color: '#8e8e93' },
  { name: '画质', color: '#71717a' },
  { name: '用途', color: '#5a5a60' }
]

export const IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.avif']
export const VIDEO_EXTS = ['.mp4', '.webm', '.mov', '.m4v', '.mkv', '.avi']

export function kindOfExt(ext: string): AssetKind | null {
  const e = ext.toLowerCase()
  if (IMAGE_EXTS.includes(e)) return 'image'
  if (VIDEO_EXTS.includes(e)) return 'video'
  return null
}
