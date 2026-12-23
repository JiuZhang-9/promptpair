import { create } from 'zustand'
import type {
  AppConfig,
  Asset,
  BatchPatch,
  Collection,
  EntryDraft,
  EntryPatch,
  ImportResult,
  KindFilter,
  LibraryData,
  PromptEntry,
  SavedView,
  SortKey,
  Tag,
  TaskMode,
  TagGroup,
  TagMode,
  UpdateStatus
} from '../../shared/types'
import type { DupReport, ImportOptions, LibrarySnapshot } from '../../preload/index.d'
import { hammingHex } from './similar'
import { parseQuery } from './query'

export type PanelKind = 'none' | 'settings' | 'dups' | 'tags' | 'models'
export type BatchTagModal = 'none' | 'add' | 'remove'

export interface Toast {
  id: string
  text: string
  kind: 'info' | 'ok' | 'err'
}

/** 鼠标旁的轻提示：用于复制等高频动作，不参与布局 */
export interface CopyTip {
  id: string
  text: string
  x: number
  y: number
  kind: 'ok' | 'info'
}

/** 应用内确认框；onConfirm 在用户点确认按钮后执行 */
export interface ConfirmRequest {
  title: string
  message: string
  confirmLabel?: string
  danger?: boolean
  onConfirm: () => void | Promise<void>
}

/** 分享包导入进度（解压 → 导入媒体/记录） */
export interface PackImportState {
  active: boolean
  stage: 'prepare' | 'extract' | 'import' | 'done'
  done: number
  total: number
  current: string
  entriesDone?: number
  entriesTotal?: number
}

export interface PackImportError {
  message: string
  logPath?: string
}

interface ImportUiState {
  active: boolean
  done: number
  total: number
  current: string
}

/** 对比目标：一条记录 + 其中一个产物 */
export interface CompareTarget {
  entryId: string
  assetId: string
}

export interface StoreState {
  ready: boolean
  fatal: string | null
  data: LibraryData
  root: string
  config: AppConfig
  version: string
  capturePort: number

  /* 筛选 */
  q: string
  collectionId: string | null
  tagIds: string[]
  tagMode: 'or' | 'and'
  ratingMin: number
  onlyFavorite: boolean
  kind: KindFilter
  /** 生成方式筛选（0.15.0） */
  task: TaskMode | 'all'
  platform: string | null
  /** 模型筛选：词表里的模型名；null = 不筛 */
  model: string | null
  /** 相似图搜索：种子条目和结果 id；null = 未启用 */
  similarTo: string | null
  similarLabel: string
  similarIds: string[]

  /* 展示 */
  sort: SortKey
  thumbSize: number
  galleryLayout: 'grid' | 'masonry'
  panel: PanelKind
  batchTagModal: BatchTagModal
  shortcutsOpen: boolean
  sidebarCollapsed: boolean
  rightPanelCollapsed: boolean

  /* 交互 */
  selectedIds: string[]
  anchorId: string | null
  /** 键盘焦点：与 selectedIds 分开，J/K 只移动它，Space 才切换选中 */
  focusIndex: number | null
  /** 仅键盘移动焦点时递增；画廊据此滚动，鼠标点选不会触发滚动跳动（0.21.0） */
  focusScrollTick: number
  /** 大图查看器当前条目；null = 关闭 */
  viewerId: string | null
  /** 打开查看器时当前筛选结果的顺序快照：单图条目用滚轮/方向键翻记录 */
  viewerIds: string[]
  viewerIndex: number
  /** A/B 对比浮层；null = 关闭 */
  compare: { a: CompareTarget; b: CompareTarget } | null
  editorOpen: boolean
  draft: EntryDraft | null
  dupReport: DupReport | null

  toasts: Toast[]
  tip: CopyTip | null
  confirm: ConfirmRequest | null
  packImport: PackImportState | null
  packError: PackImportError | null
  importing: ImportUiState
  update: UpdateStatus
  systemDark: boolean

  /* actions */
  init: () => Promise<void>
  refresh: (snap?: LibrarySnapshot) => Promise<void>
  applyConfig: (patch: Partial<AppConfig>) => Promise<void>

  setQ: (v: string) => void
  setCollection: (id: string | null) => void
  toggleTag: (id: string) => void
  switchTag: (id: string) => void
  filterByTag: (id: string) => void
  clearTags: () => void
  setTagMode: (m: 'or' | 'and') => void
  setRatingMin: (n: number) => void
  toggleFavorite: () => void
  setKind: (k: KindFilter) => void
  setTask: (t: TaskMode | 'all') => void
  setPlatform: (p: string | null) => void
  setModelFilter: (m: string | null) => void
  findSimilar: (id: string) => void
  clearSimilar: () => void
  saveCurrentView: (name: string) => Promise<SavedView | null>
  applyView: (id: string) => void
  deleteView: (id: string) => Promise<void>
  setSort: (s: SortKey) => void
  setThumbSize: (n: number) => void
  setGalleryLayout: (l: 'grid' | 'masonry') => void
  resetFilters: () => void
  setPanel: (p: PanelKind) => void
  setBatchTagModal: (m: BatchTagModal) => void
  setShortcutsOpen: (v: boolean) => void
  setSidebarCollapsed: (v: boolean) => void
  setRightPanelCollapsed: (v: boolean) => void
  toggleSidebar: () => void
  toggleRightPanel: () => void

  select: (id: string | null, opts?: { additive?: boolean; range?: boolean }) => void
  selectMany: (ids: string[]) => void
  clearSelection: () => void
  setFocusIndex: (i: number | null) => void
  moveFocus: (delta: number) => void
  toggleFocusSelection: () => void
  selectAllFiltered: () => void
  openViewer: (id: string | null) => void
  closeViewer: () => void
  openCompare: (a: CompareTarget, b: CompareTarget) => void
  closeCompare: () => void

  startCreate: (assetIds?: string[]) => void
  startEdit: (id: string) => void
  closeEditor: () => void
  setDraft: (d: EntryDraft | null) => void
  saveDraft: () => Promise<boolean>
  removeEntries: (ids: string[]) => Promise<void>
  patchEntries: (
    ids: string[],
    patch: BatchPatch,
    opts?: { quiet?: boolean; optimistic?: boolean }
  ) => Promise<void>
  patchEntry: (id: string, patch: EntryPatch) => Promise<void>

  doImport: (paths: string[], opts?: ImportOptions) => Promise<ImportResult | null>
  importDialog: (mode: 'files' | 'folder') => Promise<void>
  exportPack: (
    ids: string[],
    includeMedia: boolean,
    name?: string,
    mode?: 'full' | 'incremental'
  ) => Promise<void>
  exportHtml: (ids: string[], embed: 'thumb' | 'full', name?: string) => Promise<void>
  exportSite: (ids: string[], name?: string) => Promise<void>
  importPackDialog: () => Promise<void>
  scanDups: () => Promise<void>
  checkUpdate: () => Promise<void>
  installUpdate: () => Promise<void>

  toast: (text: string, kind?: Toast['kind']) => void
  dropToast: (id: string) => void
  /** 鼠标旁轻提示；不传坐标时用最后一次指针位置 */
  showTip: (text: string, x?: number, y?: number, kind?: CopyTip['kind']) => void
  dropTip: (id?: string) => void
  askConfirm: (req: ConfirmRequest) => void
  closeConfirm: () => void
  setPackImport: (p: PackImportState | null) => void
  setPackError: (e: PackImportError | null) => void
}

const EMPTY_LIB: LibraryData = {
  schemaVersion: 2,
  id: '',
  name: '',
  createdAt: '',
  updatedAt: '',
  entries: [],
  assets: [],
  tagGroups: [],
  tags: [],
  collections: []
}

const EMPTY_CFG: AppConfig = {
  libraryPath: '',
  theme: 'system',
  thumbSize: 200,
  uiScale: 1,
  duplicateThreshold: 6,
  autoTagFromFolder: true,
  autoCreateTags: true,
  autoReadSidecar: true,
  autoGroupByStem: true,
  minimizeToTray: false,
  launchAtLogin: false,
  startMinimized: true,
  batchBarScale: 1.15,
  batchBarMaterial: 'glass',
  batchBarTransparency: 30,
  sidebarCollapsed: false,
  rightPanelCollapsed: false,
  quickPanelEnabled: false,
  quickPanelHotkey: 'Shift+F5',
  quickPanelCaptureHotkey: 'Shift+F6',
  quickPanelCloseOnBlur: true,
  quickPanelAutoPaste: true,
  aiEnabled: false,
  aiBaseUrl: '',
  aiApiKey: '',
  aiModel: ''
}

function uid(): string {
  return Math.random().toString(36).slice(2, 10)
}

/* 鼠标旁轻提示需要最后指针位置；capture 阶段挂一次，不阻塞交互 */
const lastPointer = { x: 0, y: 0 }
if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointermove',
    (e) => {
      lastPointer.x = e.clientX
      lastPointer.y = e.clientY
    },
    { passive: true }
  )
}
function lastPointerPos(): { x: number; y: number } {
  if (lastPointer.x || lastPointer.y) return { ...lastPointer }
  return {
    x: (window?.innerWidth ?? 1200) / 2,
    y: (window?.innerHeight ?? 800) / 2
  }
}

let thumbPersistTimer: ReturnType<typeof setTimeout> | null = null

/** 主进程负责页面缩放；这里同步根变量，让标题栏原生按钮预留区反向补偿 */
function applyUiScaleVar(scale?: number): void {
  const n = Number(scale)
  const s = Number.isFinite(n) ? Math.max(0.9, Math.min(1.1, n)) : 1
  document.documentElement.style.setProperty('--ui-scale', String(s))
}

export const useStore = create<StoreState>((set, get) => ({
  ready: false,
  fatal: null,
  data: EMPTY_LIB,
  root: '',
  config: EMPTY_CFG,
  version: '',
  capturePort: 0,

  q: '',
  collectionId: null,
  tagIds: [],
  tagMode: 'or',
  ratingMin: 0,
  onlyFavorite: false,
  kind: 'all',
  task: 'all',
  platform: null,
  model: null,
  similarTo: null,
  similarLabel: '',
  similarIds: [],

  sort: 'newest',
  thumbSize: 220,
  galleryLayout: 'grid',
  panel: 'none',
  batchTagModal: 'none',
  shortcutsOpen: false,
  sidebarCollapsed: false,
  rightPanelCollapsed: false,

  selectedIds: [],
  anchorId: null,
  focusIndex: null,
  focusScrollTick: 0,
  viewerId: null,
  viewerIds: [],
  viewerIndex: -1,
  compare: null,
  editorOpen: false,
  draft: null,
  dupReport: null,

  toasts: [],
  tip: null,
  confirm: null,
  packImport: null,
  packError: null,
  importing: { active: false, done: 0, total: 0, current: '' },
  update: { state: 'idle' },
  systemDark: true,

  async init() {
    try {
      const snap = (await window.pp.getState()) as LibrarySnapshot
      set({
        ready: true,
        data: snap.data,
        root: snap.root,
        config: snap.config,
        version: snap.version,
        capturePort: snap.capturePort,
        thumbSize: snap.config.thumbSize || 200,
        galleryLayout: snap.config.galleryLayout === 'masonry' ? 'masonry' : 'grid',
        sidebarCollapsed: snap.config.sidebarCollapsed ?? false,
        rightPanelCollapsed: snap.config.rightPanelCollapsed ?? false
      })
      applyUiScaleVar(snap.config.uiScale)

      // 主进程托盘菜单改了配置（如开机自启）时，同步到界面与本地偏好
      window.pp.on('config:changed', (cfg: AppConfig) => {
        set({ config: cfg })
        applyUiScaleVar(cfg.uiScale)
        if (typeof cfg.sidebarCollapsed === 'boolean') set({ sidebarCollapsed: cfg.sidebarCollapsed })
        if (typeof cfg.rightPanelCollapsed === 'boolean')
          set({ rightPanelCollapsed: cfg.rightPanelCollapsed })
      })

      // 主题：跟随系统
      const dark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true
      set({ systemDark: dark })
      applyTheme(snap.config.theme, dark)

      window.pp.on('import:progress', (p: any) =>
        set((s) => ({
          importing: { active: true, done: p.done, total: p.total, current: p.current ?? '' }
        }))
      )
      window.pp.on('import:done', (r: ImportResult) => {
        set({ importing: { active: false, done: 0, total: 0, current: '' } })
        const parts = [`新增 ${r.createdEntries} 条记录`, `入库 ${r.importedAssets} 个文件`]
        if (r.reusedAssets) parts.push(`跳过重复 ${r.reusedAssets}`)
        if (r.createdTags.length) parts.push(`新建标签 ${r.createdTags.length}`)
        get().toast(parts.join(' · '), 'ok')
        if (r.failed.length) get().toast(`${r.failed.length} 个文件导入失败`, 'err')
        void get().refresh()
      })
      window.pp.on('pack:progress', (p: any) => {
        if (p?.stage !== 'extract' && p?.stage !== 'import' && p?.stage !== 'done') return
        if (p.stage === 'done' && !get().packImport?.active) return
        set({
          packImport: {
            active: p.stage !== 'done',
            stage: p.stage,
            done: Number(p.done) || 0,
            total: Number(p.total) || 0,
            current: p.current ?? '',
            entriesDone: p.entriesDone,
            entriesTotal: p.entriesTotal
          }
        })
      })
      window.pp.on('capture:received', (p: any) => {
        get().toast(`已采集：${p.title}`, 'ok')
        void get().refresh()
      })
      // 快速面板保存/删除后，主窗口立即同步（面板和主窗口共享主进程的 Library）
      window.pp.on('lib:changed', () => {
        void get().refresh()
      })
      window.pp.on('updater:status', (s: UpdateStatus) => set({ update: s }))
      window.pp.on('theme:changed', ({ dark }: any) => {
        set({ systemDark: dark })
        applyTheme(get().config.theme, dark)
      })
      window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', (e) => {
        set({ systemDark: e.matches })
        applyTheme(get().config.theme, e.matches)
      })

      const us = (await window.pp.updaterStatus()) as UpdateStatus
      set({ update: us })
    } catch (e) {
      set({ ready: true, fatal: (e as Error).message })
    }
  },

  async refresh(snap) {
    const s = snap ?? ((await window.pp.getState()) as LibrarySnapshot)
    applyUiScaleVar(s.config.uiScale)
    set((st) => {
      const entryIds = new Set(s.data.entries.map((e) => e.id))
      const tagIds = new Set(s.data.tags.map((t) => t.id))
      const collIds = new Set(s.data.collections.map((c) => c.id))
      const models = new Set(
        (s.data.models ?? []).map((m) => m.name.trim().toLowerCase())
      )
      for (const e of s.data.entries) {
        const name = (e.params?.model ?? '').trim().toLowerCase()
        if (name) models.add(name)
      }
      const platforms = new Set(s.data.entries.map((e) => e.source?.platform ?? ''))
      return {
        data: s.data,
        root: s.root,
        config: s.config,
        version: s.version,
        capturePort: s.capturePort,
        sidebarCollapsed: s.config.sidebarCollapsed ?? st.sidebarCollapsed,
        rightPanelCollapsed: s.config.rightPanelCollapsed ?? st.rightPanelCollapsed,
        // 清理已不存在的选中项 / 失效筛选 / 已删除的大图条目
        selectedIds: st.selectedIds.filter((id) => entryIds.has(id)),
        viewerId: st.viewerId && entryIds.has(st.viewerId) ? st.viewerId : null,
        viewerIds: st.viewerIds.filter((id) => entryIds.has(id)),
        viewerIndex:
          st.viewerId && entryIds.has(st.viewerId)
            ? st.viewerIds.filter((id) => entryIds.has(id)).indexOf(st.viewerId)
            : -1,
        compare:
          st.compare &&
          entryIds.has(st.compare.a.entryId) &&
          entryIds.has(st.compare.b.entryId)
            ? st.compare
            : null,
        collectionId:
          st.collectionId && !collIds.has(st.collectionId) ? null : st.collectionId,
        tagIds: st.tagIds.filter((id) => tagIds.has(id)),
        model:
          st.model && !models.has(st.model.trim().toLowerCase()) ? null : st.model,
        platform:
          st.platform && !platforms.has(st.platform) ? null : st.platform
      }
    })
  },

  async applyConfig(patch) {
    const cfg = (await window.pp.patchConfig(patch as Record<string, unknown>)) as AppConfig
    set({ config: cfg })
    applyUiScaleVar(cfg.uiScale)
    if (patch.theme) applyTheme(cfg.theme, get().systemDark)
    if (typeof patch.thumbSize === 'number') set({ thumbSize: patch.thumbSize })
    if (typeof patch.sidebarCollapsed === 'boolean') set({ sidebarCollapsed: patch.sidebarCollapsed })
    if (typeof patch.rightPanelCollapsed === 'boolean')
      set({ rightPanelCollapsed: patch.rightPanelCollapsed })
  },

  setQ: (v) => set({ q: v }),
  setCollection: (id) => set({ collectionId: id }),
  toggleTag: (id) =>
    set((s) => ({
      tagIds: s.tagIds.includes(id) ? s.tagIds.filter((t) => t !== id) : [...s.tagIds, id]
    })),
  filterByTag: (id) =>
    set((s) => ({
      // 卡片标签是“只看这个标签”；再点一次取消。多标签组合仍在左栏操作。
      tagIds: s.tagIds.length === 1 && s.tagIds[0] === id ? [] : [id]
    })),
  /** 左栏标签：单击直接切换到只看它（2026-11-15 用户定），Ctrl+点 才往多选里加 */
  switchTag: (id) =>
    set((s) => ({
      tagIds: s.tagIds.length === 1 && s.tagIds[0] === id ? [] : [id]
    })),
  clearTags: () => set({ tagIds: [] }),
  setTagMode: (m) => set({ tagMode: m }),
  setRatingMin: (n) => set({ ratingMin: n }),
  toggleFavorite: () => set((s) => ({ onlyFavorite: !s.onlyFavorite })),
  setKind: (k) => set({ kind: k }),
  setTask: (t) => set({ task: t }),
  setPlatform: (p) => set({ platform: p }),
  setModelFilter: (m) => set({ model: m }),
  findSimilar: (id) => {
    const s = get()
    const seed = s.data.entries.find((e) => e.id === id)
    if (!seed) return
    const assets = assetMap(s.data)
    const seedHashes = seed.assetIds
      .map((aid) => assets.get(aid)?.phash)
      .filter((h): h is string => !!h)
    if (!seedHashes.length) {
      get().toast('这条记录还没有可比较的图片指纹，先运行「修复缩略图」', 'info')
      return
    }
    const threshold = Math.max(4, Math.min(16, s.config.duplicateThreshold || 6))
    const ids = s.data.entries
      .filter((e) => e.id !== id)
      .filter((e) =>
        e.assetIds.some((aid) => {
          const ph = assets.get(aid)?.phash
          return !!ph && seedHashes.some((h) => hammingHex(h, ph) <= threshold)
        })
      )
      .map((e) => e.id)
    if (!ids.length) {
      get().toast(`没有找到相似图（汉明距离 ≤ ${threshold}）`, 'info')
      return
    }
    set({
      similarTo: id,
      similarLabel: seed.title || '未命名',
      similarIds: ids,
      q: '',
      collectionId: null,
      tagIds: [],
      ratingMin: 0,
      onlyFavorite: false,
      kind: 'all',
      platform: null,
      model: null,
      selectedIds: [],
      viewerId: null,
      anchorId: null,
      focusIndex: null
    })
    get().toast(`找到 ${ids.length} 张相似图`, 'ok')
  },
  clearSimilar: () => set({ similarTo: null, similarLabel: '', similarIds: [] }),
  saveCurrentView: async (name) => {
    const clean = name.trim()
    if (!clean) return null
    const s = get()
    try {
      const v = (await window.pp.createView({
        name: clean,
        q: s.q,
        collectionId: s.collectionId,
        tagIds: s.tagIds,
        tagMode: s.tagMode,
        ratingMin: s.ratingMin,
        onlyFavorite: s.onlyFavorite,
        kind: s.kind,
        task: s.task,
        platform: s.platform,
        model: s.model,
        sort: s.sort
      })) as SavedView
      await get().refresh()
      get().toast(`已保存视图「${v.name}」`, 'ok')
      return v
    } catch (e) {
      get().toast('保存视图失败：' + (e as Error).message, 'err')
      return null
    }
  },
  applyView: (id) => {
    const v = (get().data.views ?? []).find((x) => x.id === id)
    if (!v) return
    set({
      q: v.q,
      collectionId: v.collectionId,
      tagIds: v.tagIds,
      tagMode: v.tagMode,
      ratingMin: v.ratingMin,
      onlyFavorite: v.onlyFavorite,
      kind: v.kind,
      task: v.task ?? 'all',
      platform: v.platform,
      model: v.model,
      sort: v.sort,
      similarTo: null,
      similarLabel: '',
      similarIds: [],
      selectedIds: [],
      viewerId: null,
      anchorId: null,
      focusIndex: null
    })
    get().toast(`已应用视图「${v.name}」`, 'ok')
  },
  deleteView: async (id) => {
    try {
      await window.pp.deleteView(id)
      await get().refresh()
      get().toast('已删除视图', 'ok')
    } catch (e) {
      get().toast('删除视图失败：' + (e as Error).message, 'err')
    }
  },
  setSort: (s) => set({ sort: s }),
  setThumbSize: (n) => {
    const next = Math.max(120, Math.min(380, Math.round(n)))
    set({ thumbSize: next })
    // 连续 Ctrl+滚轮时不要每一格都写盘
    if (thumbPersistTimer) clearTimeout(thumbPersistTimer)
    thumbPersistTimer = setTimeout(() => {
      thumbPersistTimer = null
      void window.pp.patchConfig({ thumbSize: next })
    }, 220)
  },
  setGalleryLayout: (l) => {
    set({ galleryLayout: l })
    void window.pp.patchConfig({ galleryLayout: l })
  },
  resetFilters: () =>
    set({
      q: '',
      collectionId: null,
      tagIds: [],
      ratingMin: 0,
      onlyFavorite: false,
      kind: 'all',
      task: 'all',
      platform: null,
      model: null,
      similarTo: null,
      similarLabel: '',
      similarIds: []
    }),
  setPanel: (p) => {
    if (p === 'settings' || p === 'none') {
      set({ panel: p })
      return
    }
    const wasCollapsed = get().rightPanelCollapsed
    set({ panel: p, viewerId: null, rightPanelCollapsed: false })
    if (wasCollapsed) void window.pp.patchConfig({ rightPanelCollapsed: false })
  },
  setBatchTagModal: (m) => set({ batchTagModal: m }),
  setShortcutsOpen: (v) => set({ shortcutsOpen: v }),
  setSidebarCollapsed: (v) => {
    set({ sidebarCollapsed: v })
    void window.pp.patchConfig({ sidebarCollapsed: v })
  },
  setRightPanelCollapsed: (v) => {
    set({ rightPanelCollapsed: v })
    void window.pp.patchConfig({ rightPanelCollapsed: v })
  },
  toggleSidebar: () => get().setSidebarCollapsed(!get().sidebarCollapsed),
  toggleRightPanel: () => {
    const s = get()
    const hasPanel = s.panel === 'dups' || s.panel === 'tags' || s.panel === 'models'
    if (hasPanel) {
      get().setRightPanelCollapsed(!s.rightPanelCollapsed)
      return
    }
    // 右栏只承载工具面板；没有工具面板时，这个快捷键用来打开当前项的大图
    const list = selectEntries(s)
    const id = s.focusIndex != null ? list[s.focusIndex]?.id : s.selectedIds[0]
    if (id) {
      get().openViewer(id)
    } else {
      s.toast('先选中一条记录，或把鼠标移到卡片上', 'info')
    }
  },

  select: (id, opts) => {
    const { selectedIds } = get()
    if (!id) {
      set({ selectedIds: [], anchorId: null, focusIndex: null })
      return
    }
    const list = selectEntries(get()).map((e) => e.id)
    const idx = list.indexOf(id)
    const anchor = get().anchorId

    if (opts?.range && anchor) {
      const a = list.indexOf(anchor)
      const b = idx
      if (a >= 0 && b >= 0) {
        const [lo, hi] = a < b ? [a, b] : [b, a]
        set({ selectedIds: list.slice(lo, hi + 1), focusIndex: idx })
        return
      }
    }
    if (opts?.additive) {
      set({
        selectedIds: selectedIds.includes(id)
          ? selectedIds.filter((x) => x !== id)
          : [...selectedIds, id],
        anchorId: id,
        focusIndex: idx >= 0 ? idx : get().focusIndex
      })
      return
    }
    set({ selectedIds: [id], anchorId: id, focusIndex: idx >= 0 ? idx : null })
  },
  selectMany: (ids) => set({ selectedIds: ids, anchorId: ids[0] ?? null }),
  clearSelection: () =>
    set({ selectedIds: [], anchorId: null, focusIndex: null, batchTagModal: 'none' }),
  setFocusIndex: (i) => set({ focusIndex: i }),
  moveFocus: (delta) => {
    const list = selectEntries(get())
    if (!list.length) return
    const cur = get().focusIndex
    const next =
      cur == null
        ? delta > 0
          ? 0
          : list.length - 1
        : Math.max(0, Math.min(list.length - 1, cur + delta))
    set({ focusIndex: next, focusScrollTick: get().focusScrollTick + 1 })
  },
  toggleFocusSelection: () => {
    const s = get()
    const list = selectEntries(s)
    if (!list.length) return
    const idx = s.focusIndex == null ? 0 : Math.max(0, Math.min(list.length - 1, s.focusIndex))
    const id = list[idx].id
    set({
      focusIndex: idx,
      focusScrollTick: s.focusScrollTick + 1,
      selectedIds: s.selectedIds.includes(id)
        ? s.selectedIds.filter((x) => x !== id)
        : [...s.selectedIds, id],
      anchorId: id
    })
  },
  selectAllFiltered: () => {
    const ids = selectEntries(get()).map((e) => e.id)
    set({ selectedIds: ids, anchorId: ids[0] ?? null })
  },
  openViewer: (id) => {
    if (!id) {
      set({ viewerId: null, viewerIds: [], viewerIndex: -1 })
      return
    }
    const s = get()
    if (!s.data.entries.some((e) => e.id === id)) return
    // 当前筛选结果的顺序快照：多图条目滚轮切图，单图条目滚轮切记录
    const list = selectEntries(s)
      .filter((e) => e.assetIds.length > 0)
      .map((e) => e.id)
    const ids = list.includes(id) ? list : [id, ...list.filter((x) => x !== id)]
    set({
      viewerId: id,
      viewerIds: ids,
      viewerIndex: Math.max(0, ids.indexOf(id)),
      compare: null,
      panel: 'none',
      batchTagModal: 'none'
    })
  },
  closeViewer: () => set({ viewerId: null, viewerIds: [], viewerIndex: -1 }),
  openCompare: (a, b) => {
    if (!a?.assetId || !b?.assetId) return
    const s = get()
    if (!s.data.entries.some((e) => e.id === a.entryId)) return
    if (!s.data.entries.some((e) => e.id === b.entryId)) return
    set({
      compare: { a, b },
      viewerId: null,
      viewerIds: [],
      viewerIndex: -1,
      panel: 'none',
      batchTagModal: 'none'
    })
  },
  closeCompare: () => set({ compare: null }),

  startCreate: (assetIds) =>
    set({
      editorOpen: true,
      draft: {
        title: '',
        positive: '',
        negative: '',
        note: '',
        rating: 0,
        favorite: false,
        collectionIds: get().collectionId ? [get().collectionId!] : [],
        tagIds: get().tagIds.slice(),
        assetIds: assetIds ?? [],
        task: 't2i',
        params: {},
        source: {}
      }
    }),

  startEdit: (id) => {
    const e = get().data.entries.find((x) => x.id === id)
    if (!e) return
    set({
      editorOpen: true,
      viewerId: null,
      draft: {
        id: e.id,
        title: e.title,
        positive: e.positive,
        negative: e.negative,
        note: e.note,
        rating: e.rating,
        favorite: e.favorite,
        collectionIds: [...e.collectionIds],
        tagIds: [...e.tagIds],
        assetIds: [...e.assetIds],
        task: e.task ?? 't2i',
        params: { ...e.params },
        source: { ...e.source }
      }
    })
  },

  closeEditor: () => set({ editorOpen: false, draft: null }),

  setDraft: (d) => set({ draft: d }),

  async saveDraft() {
    const d = get().draft
    if (!d) return false
    if (!d.positive.trim() && !d.title.trim() && !d.assetIds.length) {
      get().toast('至少填一个标题、提示词，或拖入一个文件', 'err')
      return false
    }
    const payload: EntryDraft = {
      ...d,
      title: d.title.trim() || d.positive.trim().slice(0, 24) || '未命名'
    }
    try {
      await window.pp.saveEntry(payload)
      set({ editorOpen: false, draft: null })
      await get().refresh()
      get().toast('已保存', 'ok')
      return true
    } catch (e) {
      get().toast('保存失败：' + (e as Error).message, 'err')
      return false
    }
  },

  async removeEntries(ids) {
    if (!ids.length) return
    try {
      await window.pp.deleteEntries(ids)
      set((s) => ({
        selectedIds: s.selectedIds.filter((x) => !ids.includes(x)),
        viewerId: ids.includes(s.viewerId ?? '') ? null : s.viewerId
      }))
      await get().refresh()
      get().toast(`已删除 ${ids.length} 条记录`, 'ok')
    } catch (e) {
      get().toast('删除失败：' + (e as Error).message, 'err')
    }
  },

  async patchEntries(ids, patch, opts = {}) {
    if (!ids.length) return
    const optimistic = !!opts.optimistic
    const before = optimistic
      ? new Map(
          get()
            .data.entries.filter((e) => ids.includes(e.id))
            .map((e) => [e.id, { rating: e.rating, favorite: e.favorite, task: e.task }])
        )
      : null

    if (optimistic) {
      set((s) => ({
        data: {
          ...s.data,
          entries: s.data.entries.map((e) => {
            if (!ids.includes(e.id)) return e
            const next = { ...e }
            if (patch.rating !== undefined) next.rating = patch.rating
            if (patch.favorite !== undefined) next.favorite = patch.favorite
            if (patch.task !== undefined) next.task = patch.task
            return next
          })
        }
      }))
    }

    try {
      const r = await window.pp.batchPatch(ids, patch)
      if (!optimistic) await get().refresh()
      if (!opts.quiet) get().toast(`已更新 ${r.updated} 条`, 'ok')
    } catch (e) {
      if (before) {
        set((s) => ({
          data: {
            ...s.data,
            entries: s.data.entries.map((entry) => {
              const b = before.get(entry.id)
              return b ? { ...entry, ...b } : entry
            })
          }
        }))
      }
      get().toast('批量修改失败：' + (e as Error).message, 'err')
    }
  },

  /** 查看器内联编辑：只改单条记录，本地先更新，失败回滚 */
  async patchEntry(id, patch) {
    const prev = get().data.entries.find((e) => e.id === id)
    if (!prev) return
    set((s) => ({
      data: {
        ...s.data,
        entries: s.data.entries.map((e) => {
          if (e.id !== id) return e
          const next = { ...e }
          if (patch.title !== undefined) next.title = patch.title
          if (patch.positive !== undefined) next.positive = patch.positive
          if (patch.negative !== undefined) next.negative = patch.negative
          if (patch.note !== undefined) next.note = patch.note
          if (patch.task !== undefined) next.task = patch.task
          if (patch.params !== undefined) next.params = patch.params
          if (patch.source !== undefined) next.source = { ...e.source, ...patch.source }
          if (patch.rating !== undefined) next.rating = patch.rating
          if (patch.favorite !== undefined) next.favorite = patch.favorite
          if (patch.tagIds !== undefined) next.tagIds = [...new Set(patch.tagIds)]
          if (patch.collectionIds !== undefined)
            next.collectionIds = [...new Set(patch.collectionIds)]
          if (patch.assetIds !== undefined) next.assetIds = [...new Set(patch.assetIds)]
          next.updatedAt = new Date().toISOString()
          return next
        })
      }
    }))
    try {
      await window.pp.patchEntry(id, patch)
    } catch (e) {
      set((s) => ({
        data: {
          ...s.data,
          entries: s.data.entries.map((x) => (x.id === id ? prev : x))
        }
      }))
      get().toast('保存失败：' + (e as Error).message, 'err')
    }
  },

  async doImport(paths, opts) {
    if (!paths.length) return null
    set({ importing: { active: true, done: 0, total: paths.length, current: '正在扫描…' } })
    try {
      const r = (await window.pp.importPaths(paths, opts)) as ImportResult
      return r
    } catch (e) {
      set({ importing: { active: false, done: 0, total: 0, current: '' } })
      get().toast('导入失败：' + (e as Error).message, 'err')
      return null
    }
  },

  async importDialog(mode) {
    const paths = mode === 'files' ? await window.pp.pickFiles() : await window.pp.pickFolder()
    if (!paths?.length) return
    await get().doImport(paths, { roots: paths })
  },

  async exportPack(ids, includeMedia, name, mode = 'full') {
    if (mode === 'full' && !ids.length) return
    try {
      const r = await window.pp.exportPack({
        entryIds: ids,
        includeMedia,
        suggestedName: name,
        mode
      })
      if (r) {
        await get().refresh()
        get().toast(
          mode === 'incremental'
            ? `已导出增量包：${r.entries} 条新增/修改（${(r.bytes / 1024 / 1024).toFixed(1)} MB）`
            : `已导出 ${r.entries} 条记录（${(r.bytes / 1024 / 1024).toFixed(1)} MB）`,
          'ok'
        )
      }
    } catch (e) {
      get().toast('导出失败：' + (e as Error).message, 'err')
    }
  },

  async exportSite(ids, name) {
    if (!ids.length) return
    try {
      const r = await window.pp.exportSite({ entryIds: ids, suggestedName: name })
      if (r) {
        get().toast(
          `已导出静态站点：${r.entries} 条（${(r.bytes / 1024 / 1024).toFixed(1)} MB）`,
          'ok'
        )
      }
    } catch (e) {
      get().toast('导出静态站点失败：' + (e as Error).message, 'err')
    }
  },

  async exportHtml(ids, embed, name) {
    if (!ids.length) return
    try {
      const r = await window.pp.exportHtml({ entryIds: ids, embed, suggestedName: name })
      if (r) get().toast(`已导出单页 HTML（${(r.bytes / 1024 / 1024).toFixed(1)} MB）`, 'ok')
    } catch (e) {
      const msg = (e as Error).message.replace(
        /^Error invoking remote method '[^']+':\s*(Error:\s*)?/,
        ''
      )
      get().toast('导出单页 HTML 失败：' + msg, 'err')
    }
  },

  async importPackDialog() {
    set({
      packError: null,
      packImport: { active: true, stage: 'prepare', done: 0, total: 0, current: '选择分享包…' }
    })
    try {
      const r = await window.pp.importPack()
      if (!r) {
        set({ packImport: null })
        return
      }
      set({ packImport: null })
      if (r.mode === 'new') {
        set({
          data: r.snapshot.data,
          root: r.snapshot.root,
          config: r.snapshot.config,
          selectedIds: [],
          viewerId: null
        })
        get().toast(`已作为新库打开：${r.result.entries} 条记录 / ${r.result.assets} 个媒体`, 'ok')
        applyUiScaleVar(r.snapshot.config.uiScale)
      } else {
        await get().refresh()
        get().toast(`合并完成：${r.result.entries} 条记录 / ${r.result.assets} 个媒体`, 'ok')
      }
    } catch (e) {
      const raw = (e as Error).message.replace(
        /^Error invoking remote method '[^']+':\s*(Error:\s*)?/,
        ''
      )
      const m = /\n\n日志：(.+)$/m.exec(raw)
      set({
        packImport: null,
        packError: { message: raw, logPath: m?.[1]?.trim() }
      })
    }
  },

  async scanDups() {
    try {
      const r = (await window.pp.scanDuplicates()) as DupReport
      set({ dupReport: r, panel: 'dups' })
    } catch (e) {
      get().toast('检测失败：' + (e as Error).message, 'err')
    }
  },

  async checkUpdate() {
    const s = (await window.pp.checkUpdate()) as UpdateStatus
    set({ update: s })
    if (s.state === 'not-available') get().toast('已是最新版本', 'ok')
    else if (s.state === 'error') get().toast('检查更新失败：' + (s.message ?? ''), 'err')
    else if (s.message) get().toast(s.message, 'info')
  },

  async installUpdate() {
    await window.pp.installUpdate()
  },

  toast: (text, kind = 'info') => {
    const id = uid()
    set((s) => ({ toasts: [...s.toasts, { id, text, kind }] }))
    setTimeout(() => get().dropToast(id), kind === 'err' ? 5200 : 2600)
  },
  dropToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  showTip: (text, x, y, kind = 'ok') => {
    const id = uid()
    const pos = lastPointerPos()
    set({
      tip: {
        id,
        text,
        x: typeof x === 'number' ? x : pos.x,
        y: typeof y === 'number' ? y : pos.y,
        kind
      }
    })
    setTimeout(() => get().dropTip(id), 1500)
  },
  dropTip: (id) => {
    if (!id) {
      set({ tip: null })
      return
    }
    set((s) => (s.tip?.id === id ? { tip: null } : {}))
  },
  askConfirm: (req) => set({ confirm: req }),
  closeConfirm: () => set({ confirm: null }),
  setPackImport: (p) => set({ packImport: p }),
  setPackError: (e) => set({ packError: e })
}))

export function applyTheme(mode: AppConfig['theme'], systemDark: boolean): void {
  const dark = mode === 'dark' || (mode === 'system' && systemDark)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
}

/* ───────────── 派生数据 ───────────── */

export function assetMap(data: LibraryData): Map<string, Asset> {
  const m = new Map<string, Asset>()
  for (const a of data.assets) m.set(a.id, a)
  return m
}

export function tagMap(data: LibraryData): Map<string, Tag> {
  const m = new Map<string, Tag>()
  for (const t of data.tags) m.set(t.id, t)
  return m
}

export function groupMap(data: LibraryData): Map<string, TagGroup> {
  const m = new Map<string, TagGroup>()
  for (const g of data.tagGroups) m.set(g.id, g)
  return m
}

export function collMap(data: LibraryData): Map<string, Collection> {
  const m = new Map<string, Collection>()
  for (const c of data.collections) m.set(c.id, c)
  return m
}

/** 当前筛选与排序后的条目列表 —— 单一真相，侧栏计数与画廊共用。
 *  ignoreTags / ignoreCollection 只用于侧栏计数：算某个维度时不受该维度自身筛选影响。 */
export interface SelectEntriesOptions {
  ignoreTags?: boolean
  ignoreCollection?: boolean
}

export function selectEntries(s: StoreState, opts: SelectEntriesOptions = {}): PromptEntry[] {
  const { data, q, collectionId, tagIds, tagMode, ratingMin, onlyFavorite, kind, task, platform, model, sort } = s
  const assets = assetMap(data)
  const tags = tagMap(data)
  const colls = collMap(data)
  const parsed = parseQuery(q)
  const query = parsed.text

  const ratingMatch = (rating: number, op: string, value: number): boolean => {
    if (op === '>=') return rating >= value
    if (op === '<=') return rating <= value
    if (op === '>') return rating > value
    if (op === '<') return rating < value
    return rating === value
  }

  const out: PromptEntry[] = []
  for (const e of data.entries) {
    if (s.similarTo && !s.similarIds.includes(e.id)) continue
    if (!opts.ignoreCollection && collectionId && !e.collectionIds.includes(collectionId)) continue
    if (onlyFavorite && !e.favorite) continue
    if (ratingMin > 0 && e.rating < ratingMin) continue
    if (task !== 'all' && e.task !== task) continue
    if (parsed.tasks.length && !parsed.tasks.includes(e.task)) continue
    if (platform && (e.source?.platform ?? '') !== platform) continue
    if (model) {
      const cur = (e.params?.model ?? '').trim()
      if (!cur || cur.toLowerCase() !== model.trim().toLowerCase()) continue
    }

    if (kind === 'text') {
      // 纯提示词：没有挂任何产物（快速面板录入的条目）
      if (e.assetIds.length > 0) continue
    } else if (kind !== 'all') {
      const has = e.assetIds.some((id) => assets.get(id)?.kind === kind)
      if (!has) continue
    }

    if (!opts.ignoreTags && tagIds.length) {
      if (tagMode === 'and') {
        if (!tagIds.every((t) => e.tagIds.includes(t))) continue
      } else if (!tagIds.some((t) => e.tagIds.includes(t))) continue
    }

    const names = e.tagIds.map((t) => tags.get(t)?.name ?? '').filter(Boolean)
    const collNames = e.collectionIds.map((id) => colls.get(id)?.name ?? '').filter(Boolean)
    const entryModel = (e.params?.model ?? '').toLowerCase()
    const entryPlatform = (e.source?.platform ?? '').toLowerCase()
    const extra = (e.params?.extra ?? {}) as Record<string, string>
    const codeHay = [
      extra['mjCodes'],
      extra['mjCodeparam'],
      extra['sref'],
      extra['profile'],
      extra['styleRef'],
      extra['mjVibe']
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    const mode = (extra['mjCodeMode'] ?? '').toLowerCase()

    if (
      !opts.ignoreTags &&
      parsed.tags.length &&
      !parsed.tags.every((needle) =>
        names.some((name) => name.toLowerCase().includes(needle.toLowerCase()))
      )
    )
      continue
    if (
      parsed.models.length &&
      !parsed.models.every((needle) => entryModel.includes(needle.toLowerCase()))
    )
      continue
    if (
      parsed.platforms.length &&
      !parsed.platforms.every((needle) => entryPlatform.includes(needle.toLowerCase()))
    )
      continue
    if (
      parsed.collections.length &&
      !parsed.collections.every((needle) =>
        collNames.some((name) => name.toLowerCase().includes(needle.toLowerCase()))
      )
    )
      continue
    if (
      parsed.codes.length &&
      !parsed.codes.every((needle) => codeHay.includes(needle.toLowerCase()))
    )
      continue
    if (!parsed.ratings.every((r) => ratingMatch(e.rating, r.op, r.value))) continue
    if (parsed.kinds.length) {
      const ok = parsed.kinds.every((k) => e.assetIds.some((id) => assets.get(id)?.kind === k))
      if (!ok) continue
    }
    if (parsed.flags.includes('favorite') && !e.favorite) continue
    if (parsed.flags.includes('unrated') && e.rating !== 0) continue
    if (parsed.flags.includes('rated') && e.rating === 0) continue
    if (parsed.has.includes('prompt') && !e.positive.trim()) continue
    if (parsed.has.includes('negative') && !e.negative.trim()) continue
    if (parsed.has.includes('note') && !e.note.trim()) continue
    const day = e.createdAt.slice(0, 10)
    if (parsed.before && day >= parsed.before) continue
    if (parsed.after && day < parsed.after) continue

    if (query) {
      const hay = [
        e.title,
        e.positive,
        e.negative,
        e.note,
        names.join(' '),
        collNames.join(' '),
        e.params?.model ?? '',
        e.params?.sampler ?? '',
        e.params?.seed ?? '',
        e.params?.reference ?? '',
        e.source?.platform ?? '',
        e.source?.originalName ?? '',
        e.source?.url ?? '',
        // MJ / 风格码等自由字段：让 8 位风格码、--sref、--profile 直接可搜
        codeHay,
        mode === 'solo' ? '独码' : mode === 'multi' ? '混码' : '',
        Object.values(extra).join(' ')
      ]
        .join(' \n ')
        .toLowerCase()
      if (!hay.includes(query)) continue
    }

    out.push(e)
  }

  switch (sort) {
    case 'oldest':
      out.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      break
    case 'rating':
      out.sort((a, b) => b.rating - a.rating || b.createdAt.localeCompare(a.createdAt))
      break
    case 'title':
      out.sort((a, b) => a.title.localeCompare(b.title, 'zh-Hans-CN'))
      break
    case 'assets':
      out.sort((a, b) => b.assetIds.length - a.assetIds.length)
      break
    default:
      out.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }
  return out
}

export function thumbUrl(a: Asset | undefined): string {
  if (!a) return ''
  return a.thumbRel ? `ppmedia://thumb/${a.id}` : `ppmedia://media/${a.id}`
}

export function mediaUrl(a: Asset | undefined): string {
  if (!a) return ''
  return `ppmedia://media/${a.id}`
}
