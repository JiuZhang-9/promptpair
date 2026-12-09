import path from 'node:path'
import fs from 'node:fs'
import { spawn } from 'node:child_process'
import {
  app,
  BrowserWindow,
  clipboard,
  globalShortcut,
  ipcMain,
  screen
} from 'electron'
import type {
  AppConfig,
  EntryDraft,
  PaletteEntrySummary,
  PaletteGroup,
  PaletteMeta,
  PaletteSaveInput,
  PaletteSaveResult,
  PaletteSearchResult,
  PromptEntry,
  QuickPanelStatus
} from '../shared/types'
import type { Library } from './library'
import type { Config } from './config'
import {
  copyVariants,
  fullCopyText,
  isMjEntry,
  type CopyVariantId,
  type PaletteCopyVariantId
} from '../shared/copyVariants'
import { buildCodes } from '../shared/mjParams'

/**
 * 全局快速面板（0.18.0 · 方案 A）
 *
 * 一个无边框悬浮窗，两种模式：
 *   - 取用：搜库 → Enter 复制 → 回到当前软件 Ctrl+V
 *   - 录入：读剪贴板预填 → Ctrl+Enter 存进画廊
 *
 * Electron 不能跨应用输入文本，所以本版只写系统剪贴板；
 * 模拟 Ctrl+V 留给后续版本，不在这里偷偷注入按键。
 */

const PANEL_W = 780
const PANEL_H = 540
const WINDOW_PAD = 0
const MIN_W = 640
const MIN_H = 420
const DEFAULT_TOP_RATIO = 0.18
const DEFAULT_HOTKEYS = { search: 'Shift+F5', capture: 'Shift+F6' }

const MODIFIERS = new Set([
  'ctrl',
  'control',
  'alt',
  'shift',
  'super',
  'meta',
  'win',
  'command',
  'cmd',
  'commandorcontrol',
  'cmdorctrl'
])

const RESERVED = new Set([
  'super+l',
  'super+d',
  'super+e',
  'super+r',
  'super+x',
  'super+i',
  'super+a',
  'super+s',
  'super+v',
  'alt+tab',
  'alt+f4',
  'ctrl+alt+del',
  'ctrl+shift+esc',
  'ctrl+alt+esc'
])

const nowIso = (): string => new Date().toISOString()

function norm(text: string): string {
  return String(text || '').toLowerCase().replace(/\s+/g, ' ').trim()
}

function deriveTitle(text: string): string {
  const first = String(text || '').split('\n').map((x) => x.trim()).find(Boolean) || ''
  const clause = first.split(/[，,。.；;]/)[0].trim()
  const base = clause.length >= 6 ? clause : first
  const clean = base.replace(/\s--\S+(?:\s+[^\s-]+)?/g, '').replace(/[，。,.!?！？；;：:]+$/, '').trim()
  const t = clean || '未命名提示词'
  return t.length > 28 ? t.slice(0, 28) + '…' : t
}

/** 校验 accelerator；返回错误文案，合法时返回 null */
function validateAccel(accel: string): string | null {
  const raw = String(accel || '').trim()
  if (!raw) return '快捷键不能为空'
  const parts = raw.split('+').map((s) => s.trim()).filter(Boolean)
  if (parts.length < 2) return '至少需要一个修饰键 + 一个按键'
  const key = parts[parts.length - 1]
  const mods = parts.slice(0, -1)
  if (!mods.length) return '至少需要一个修饰键（Ctrl / Alt / Shift / Win）'
  if (MODIFIERS.has(key.toLowerCase())) return '最后必须是一个非修饰键'
  const bad = mods.find((m) => !MODIFIERS.has(m.toLowerCase()))
  if (bad) return '不支持的修饰键：' + bad
  const normalized = raw.toLowerCase().replace(/\s+/g, '')
  if (RESERVED.has(normalized)) return '这是 Windows 系统保留组合'
  return null
}

/** Electron 的 Windows 键写 Super；界面显示 Win */
function registerable(accel: string): string {
  return accel.replace(/\bWin\b/gi, 'Super').replace(/\bMeta\b/gi, 'Super')
}

function sameAccel(a: string, b: string): boolean {
  return registerable(a).toLowerCase() === registerable(b).toLowerCase()
}

export interface QuickPanelCtx {
  get lib(): Library
  get cfg(): Config
  mainWindow(): BrowserWindow | null
  showMainWindow(): void
  openSettings(): void
  notifyLibraryChanged(): void
  syncTray(): void
}

interface HotkeyState {
  accel: string
  ok: boolean
  error?: string
}

export class QuickPanel {
  private win: BrowserWindow | null = null
  private registered: string[] = []
  private paused = false
  private quitting = false
  private started = false
  private mode: 'search' | 'capture' = 'search'
  private status: { search: HotkeyState; capture: HotkeyState } = {
    search: { accel: DEFAULT_HOTKEYS.search, ok: true },
    capture: { accel: DEFAULT_HOTKEYS.capture, ok: true }
  }
  private blurTimer: NodeJS.Timeout | null = null
  private boundsTimer: NodeJS.Timeout | null = null
  private placing = false
  private showInFlight = false
  private showCooldownUntil = 0

  constructor(private ctx: QuickPanelCtx) {}

  private get cfg(): AppConfig {
    return this.ctx.cfg.data
  }

  /* ────────────────────────── 生命周期 ────────────────────────── */

  start(): void {
    if (this.started) return
    this.started = true
    this.syncConfig()
    app.on('will-quit', () => this.dispose())
  }

  dispose(): void {
    this.quitting = true
    this.flushBounds()
    this.unregisterAll()
    if (this.blurTimer) {
      clearTimeout(this.blurTimer)
      this.blurTimer = null
    }
    if (this.win && !this.win.isDestroyed()) {
      try {
        this.win.destroy()
      } catch {
        /* ignore */
      }
    }
    this.win = null
  }

  isEnabled(): boolean {
    return !!this.cfg.quickPanelEnabled
  }

  isPaused(): boolean {
    return this.paused
  }

  getStatus(): QuickPanelStatus {
    return {
      enabled: !!this.cfg.quickPanelEnabled,
      paused: this.paused,
      hotkeys: {
        search: this.cfg.quickPanelHotkey || DEFAULT_HOTKEYS.search,
        capture: this.cfg.quickPanelCaptureHotkey || DEFAULT_HOTKEYS.capture
      },
      search: this.status.search,
      capture: this.status.capture
    }
  }

  /* ────────────────────────── 快捷键 ────────────────────────── */

  private unregisterAll(): void {
    for (const accel of this.registered) {
      try {
        globalShortcut.unregister(accel)
      } catch {
        /* ignore */
      }
    }
    this.registered = []
  }

  private registerOne(accel: string, mode: 'search' | 'capture'): HotkeyState {
    const error = validateAccel(accel)
    if (error) return { accel, ok: false, error }
    const target = registerable(accel)
    try {
      const ok = globalShortcut.register(target, () => {
        void this.show(mode)
      })
      if (!ok) return { accel, ok: false, error: '可能被其他软件占用' }
      this.registered.push(target)
      return { accel, ok: true }
    } catch (e) {
      return { accel, ok: false, error: (e as Error).message || '注册失败' }
    }
  }

  /** 配置变化 / 暂停 / 开关后调用：重新注册并同步托盘 */
  syncConfig(): void {
    this.unregisterAll()
    const searchAccel = this.cfg.quickPanelHotkey || DEFAULT_HOTKEYS.search
    const captureAccel = this.cfg.quickPanelCaptureHotkey || DEFAULT_HOTKEYS.capture
    const enabled = !!this.cfg.quickPanelEnabled
    if (!enabled || this.paused) {
      this.status = {
        search: { accel: searchAccel, ok: true },
        capture: { accel: captureAccel, ok: true }
      }
    } else if (sameAccel(searchAccel, captureAccel)) {
      const search = this.registerOne(searchAccel, 'search')
      this.status = {
        search,
        capture: { accel: captureAccel, ok: false, error: '取用和录入不能使用同一个组合' }
      }
    } else {
      this.status = {
        search: this.registerOne(searchAccel, 'search'),
        capture: this.registerOne(captureAccel, 'capture')
      }
    }
    if (!enabled && this.win?.isVisible()) this.hide()
    if (!enabled && this.win && !this.win.isDestroyed()) {
      const w = this.win
      this.win = null
      try {
        w.destroy()
      } catch {
        /* ignore */
      }
    }
    // 提前把面板加载好（隐藏）：第一次按 Shift+F5 不该再等窗口创建/首屏加载
    if (enabled) this.ensureWindow()
    this.ctx.syncTray()
    this.pushStatus()
  }

  setPaused(paused: boolean): QuickPanelStatus {
    this.paused = !!paused
    this.syncConfig()
    return this.getStatus()
  }

  setHotkeys(next: { search: string; capture: string }): {
    ok: boolean
    error?: string
    status: QuickPanelStatus
  } {
    const search = String(next?.search || '').trim()
    const capture = String(next?.capture || '').trim()
    const err = validateAccel(search) || validateAccel(capture)
    if (err) return { ok: false, error: err, status: this.getStatus() }
    if (sameAccel(search, capture)) {
      return { ok: false, error: '取用和录入不能使用同一个组合', status: this.getStatus() }
    }

    const old = {
      search: this.cfg.quickPanelHotkey,
      capture: this.cfg.quickPanelCaptureHotkey
    }
    this.ctx.cfg.patch({
      quickPanelHotkey: search,
      quickPanelCaptureHotkey: capture
    })
    this.syncConfig()
    const failed = [this.status.search, this.status.capture].find((s) => !s.ok)
    if (failed) {
      this.ctx.cfg.patch({
        quickPanelHotkey: old.search || DEFAULT_HOTKEYS.search,
        quickPanelCaptureHotkey: old.capture || DEFAULT_HOTKEYS.capture
      })
      this.syncConfig()
      return { ok: false, error: failed.error || '快捷键注册失败', status: this.getStatus() }
    }
    return { ok: true, status: this.getStatus() }
  }

  private pushStatus(): void {
    this.ctx.mainWindow()?.webContents.send('quickPanel:status', this.getStatus())
  }

  /* ────────────────────────── 窗口 ────────────────────────── */

  private ensureWindow(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) return this.win
    const win = new BrowserWindow({
      width: PANEL_W + WINDOW_PAD * 2,
      height: PANEL_H + WINDOW_PAD * 2,
      minWidth: MIN_W,
      minHeight: MIN_H,
      show: false,
      frame: false,
      resizable: true,
      thickFrame: true,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: true,
      roundedCorners: true,
      webPreferences: {
        preload: path.join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
        webSecurity: true,
        spellcheck: false
      }
    })
    win.setMenuBarVisibility(false)
    win.setAlwaysOnTop(true, 'screen-saver')
    win.setSkipTaskbar(true)
    win.setMinimumSize(MIN_W, MIN_H)

    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e, url) => {
      const dev = process.env['ELECTRON_RENDERER_URL']
      if (dev && url.startsWith(dev)) return
      if (url.startsWith('file://')) return
      e.preventDefault()
    })

    win.on('blur', () => {
      if (this.quitting || !this.cfg.quickPanelCloseOnBlur) return
      if (win.webContents.isDevToolsOpened()) return
      if (this.blurTimer) clearTimeout(this.blurTimer)
      this.blurTimer = setTimeout(() => {
        this.blurTimer = null
        if (!win.isDestroyed() && !win.isFocused()) this.hide()
      }, 90)
    })

    win.on('close', (e) => {
      if (this.quitting) return
      e.preventDefault()
      this.hide()
    })

    win.on('move', () => this.scheduleSaveBounds())
    win.on('resize', () => this.scheduleSaveBounds())

    win.on('closed', () => {
      if (this.boundsTimer) {
        clearTimeout(this.boundsTimer)
        this.boundsTimer = null
      }
      this.win = null
    })

    const dev = process.env['ELECTRON_RENDERER_URL']
    if (dev) {
      void win.loadURL(dev + '/palette.html')
    } else {
      void win.loadFile(path.join(__dirname, '../renderer/palette.html'))
    }

    this.win = win
    return win
  }

  private waitReady(win: BrowserWindow): Promise<void> {
    return new Promise((resolve) => {
      if (!win.webContents.isLoadingMainFrame()) {
        resolve()
        return
      }
      let done = false
      const finish = (): void => {
        if (done) return
        done = true
        resolve()
      }
      win.webContents.once('did-finish-load', finish)
      setTimeout(finish, 1800)
    })
  }

  private displayForBounds(b: { x: number; y: number; width: number; height: number }):
    | Electron.Display
    | undefined {
    return screen.getAllDisplays().find((d) => {
      const a = d.workArea
      const ox = Math.min(b.x + b.width, a.x + a.width) - Math.max(b.x, a.x)
      const oy = Math.min(b.y + b.height, a.y + a.height) - Math.max(b.y, a.y)
      return ox >= 100 && oy >= 80
    })
  }

  private applyBounds(win: BrowserWindow, b: Electron.Rectangle): void {
    this.placing = true
    win.setBounds(b)
    setTimeout(() => {
      this.placing = false
    }, 120)
  }

  private placeWindow(win: BrowserWindow): void {
    const saved = this.cfg.quickPanelBounds
    if (saved && saved.width > 0 && saved.height > 0) {
      const display = this.displayForBounds(saved)
      if (display) {
        const area = display.workArea
        const width = Math.max(MIN_W, Math.min(saved.width, area.width - 16))
        const height = Math.max(MIN_H, Math.min(saved.height, area.height - 16))
        const x = Math.max(area.x + 8, Math.min(saved.x, area.x + area.width - width - 8))
        const y = Math.max(area.y + 8, Math.min(saved.y, area.y + area.height - height - 8))
        this.applyBounds(win, { x: Math.round(x), y: Math.round(y), width, height })
        return
      }
    }

    const point = screen.getCursorScreenPoint()
    const display = screen.getDisplayNearestPoint(point)
    const area = display.workArea
    const width = Math.min(PANEL_W + WINDOW_PAD * 2, Math.max(MIN_W, area.width - 20))
    const height = Math.min(PANEL_H + WINDOW_PAD * 2, Math.max(MIN_H, area.height - 20))
    const x = Math.round(area.x + (area.width - width) / 2)
    const top = Math.round(area.y + Math.max(36, area.height * DEFAULT_TOP_RATIO))
    const y = Math.round(Math.min(top, area.y + area.height - height - 12))
    this.applyBounds(win, { x, y, width, height })
  }

  private scheduleSaveBounds(): void {
    if (this.placing || this.quitting) return
    if (this.boundsTimer) clearTimeout(this.boundsTimer)
    this.boundsTimer = setTimeout(() => {
      this.boundsTimer = null
      this.persistBounds()
    }, 300)
  }

  private persistBounds(): void {
    const win = this.win
    if (!win || win.isDestroyed()) return
    const b = win.getBounds()
    if (!b.width || !b.height) return
    const prev = this.cfg.quickPanelBounds
    if (
      prev &&
      prev.x === b.x &&
      prev.y === b.y &&
      prev.width === b.width &&
      prev.height === b.height
    ) {
      return
    }
    this.ctx.cfg.patch({
      quickPanelBounds: {
        x: Math.round(b.x),
        y: Math.round(b.y),
        width: Math.round(b.width),
        height: Math.round(b.height)
      }
    })
  }

  private flushBounds(): void {
    if (this.boundsTimer) {
      clearTimeout(this.boundsTimer)
      this.boundsTimer = null
    }
    this.persistBounds()
  }

  async show(mode: 'search' | 'capture', force = false): Promise<void> {
    if (!this.cfg.quickPanelEnabled) {
      this.ctx.showMainWindow()
      this.ctx.openSettings()
      return
    }
    if (this.paused && !force) {
      this.ctx.showMainWindow()
      this.ctx.openSettings()
      return
    }

    // 首次呼出还在创建/加载时忽略重复按键，避免第二下把面板又关掉
    if (this.showInFlight) return

    const win = this.ensureWindow()
    if (win.isVisible() && this.mode === mode) {
      // 可见但没焦点（比如点到别的窗口且关了失焦收起）：先拉回前台，不要误关
      if (!win.isFocused()) {
        win.focus()
        win.moveTop()
        return
      }
      if (Date.now() < this.showCooldownUntil) return
      this.hide()
      return
    }
    if (win.isVisible() && this.mode !== mode) {
      this.mode = mode
      win.webContents.send('palette:show', { mode })
      win.focus()
      win.moveTop()
      return
    }

    this.mode = mode
    this.showInFlight = true
    try {
      await this.waitReady(win)
      this.placeWindow(win)
      win.show()
      win.focus()
      win.moveTop()
      win.webContents.send('palette:show', { mode })
      this.showCooldownUntil = Date.now() + 350
    } finally {
      this.showInFlight = false
    }
  }

  hide(): void {
    if (this.blurTimer) {
      clearTimeout(this.blurTimer)
      this.blurTimer = null
    }
    if (this.win && !this.win.isDestroyed()) {
      this.flushBounds()
      // 先 blur 再 hide：Windows 才会把焦点还给上一个窗口。
      // 直接 hide 时前台窗口仍是面板自己，随后的 SendKeys 会打空。
      if (this.win.isVisible()) {
        try {
          this.win.blur()
        } catch {
          /* ignore */
        }
      }
      this.win.hide()
    }
  }

  /* ────────────────────────── 数据 ────────────────────────── */

  private lastUsedTime(e: PromptEntry): number {
    return Date.parse(e.lastUsedAt || e.updatedAt || e.createdAt || '') || 0
  }

  private summary(e: PromptEntry): PaletteEntrySummary {
    const tags = new Map(this.ctx.lib.data.tags.map((t) => [t.id, t.name]))
    const coll = e.collectionIds.length
      ? this.ctx.lib.data.collections.find((c) => c.id === e.collectionIds[0])
      : undefined
    const asset = e.assetIds.length ? this.ctx.lib.getAsset(e.assetIds[0]) : undefined
    const variants = copyVariants(e)
    const textOf = (id: CopyVariantId): string => {
      const v = variants.find((x) => x.id === id)
      return v && !v.disabled ? v.text : ''
    }
    return {
      id: e.id,
      title: e.title || '未命名',
      positive: e.positive || '',
      negative: e.negative || '',
      tags: e.tagIds.map((id) => tags.get(id) || '').filter(Boolean),
      collection: coll?.name || '',
      model: (e.params?.model || '').trim(),
      favorite: !!e.favorite,
      useCount: e.useCount || 0,
      lastUsedAt: e.lastUsedAt,
      updatedAt: e.updatedAt,
      assetId: asset?.id,
      assetKind: asset?.kind,
      textOnly: !asset,
      mj: isMjEntry(e),
      params: textOf('mjParams'),
      codes: buildCodes((e.params?.extra ?? {}) as Record<string, string>)
    }
  }

  private score(
    e: PromptEntry,
    q: string,
    tokens: string[],
    tagNames: Map<string, string>,
    collNames: Map<string, string>
  ): number {
    const title = e.title.toLowerCase()
    const positive = e.positive.toLowerCase()
    const tags = e.tagIds.map((id) => tagNames.get(id) || '')
    const collection = (e.collectionIds[0] ? collNames.get(e.collectionIds[0]) || '' : '').toLowerCase()
    const model = (e.params?.model || '').toLowerCase()
    const hay = norm(
      [title, positive, e.negative, collection, model, tags.join(' ')].join(' ')
    )
    if (!tokens.every((t) => hay.includes(t))) return 0
    let s = 0
    if (title === q) s += 220
    else if (title.startsWith(q)) s += 130
    else if (title.includes(q)) s += 85
    if (positive.startsWith(q)) s += 55
    else if (positive.includes(q)) s += 18
    if (tags.some((t) => t.toLowerCase().includes(q))) s += 48
    if (collection.includes(q)) s += 26
    if (model.includes(q)) s += 26
    if (e.favorite) s += 6
    s += Math.min(e.useCount || 0, 20)
    return s
  }

  search(raw: string): PaletteSearchResult {
    const query = String(raw || '').trim()
    const data = this.ctx.lib.data
    if (!query) {
      const recent = data.entries
        .slice()
        .sort((a, b) => this.lastUsedTime(b) - this.lastUsedTime(a))
        .slice(0, 8)
      const recentIds = new Set(recent.map((e) => e.id))
      const favorites = data.entries
        .filter((e) => e.favorite && !recentIds.has(e.id))
        .slice(0, 6)
      const favIds = new Set(favorites.map((e) => e.id))
      const newest = data.entries
        .filter((e) => !recentIds.has(e.id) && !favIds.has(e.id))
        .slice()
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .slice(0, 8)
      const groups: PaletteGroup[] = []
      if (recent.length) {
        groups.push({ key: 'recent', label: '最近使用', items: recent.map((e) => this.summary(e)) })
      }
      if (favorites.length) {
        groups.push({
          key: 'favorites',
          label: '收藏',
          items: favorites.map((e) => this.summary(e))
        })
      }
      if (newest.length) {
        groups.push({ key: 'newest', label: '最近添加', items: newest.map((e) => this.summary(e)) })
      }
      return { query, total: data.entries.length, groups }
    }

    const tokens = norm(query).split(' ').filter(Boolean)
    const tagNames = new Map(data.tags.map((t) => [t.id, t.name]))
    const collNames = new Map(data.collections.map((c) => [c.id, c.name]))
    const scored = data.entries
      .map((e) => ({ e, s: this.score(e, query.toLowerCase(), tokens, tagNames, collNames) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || this.lastUsedTime(b.e) - this.lastUsedTime(a.e))
      .slice(0, 50)
    return {
      query,
      total: data.entries.length,
      groups: [
        {
          key: 'results',
          label: '搜索结果',
          items: scored.map((x) => this.summary(x.e))
        }
      ]
    }
  }

  meta(): PaletteMeta {
    const data = this.ctx.lib.data
    const groupColor = new Map(data.tagGroups.map((g) => [g.id, g.color]))
    const counts = new Map<string, number>()
    for (const e of data.entries) {
      for (const id of e.tagIds) counts.set(id, (counts.get(id) || 0) + 1)
    }
    const tags = data.tags
      .slice()
      .sort((a, b) => (counts.get(b.id) || 0) - (counts.get(a.id) || 0) || a.name.localeCompare(b.name, 'zh-Hans-CN'))
      .slice(0, 40)
      .map((t) => ({ id: t.id, name: t.name, color: groupColor.get(t.groupId) || '#8e8e93' }))
    return {
      tags,
      collections: data.collections
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'))
        .map((c) => ({ id: c.id, name: c.name, color: c.color }))
    }
  }

  /**
   * 取用一条提示词。variantId 省略时取「仅提示词」；
   * 传入 disabled 的档位时回退到仅提示词。
   */
  copy(entryId: string, variantId?: PaletteCopyVariantId): { ok: boolean; text?: string } {
    const entry = this.ctx.lib.getEntry(entryId)
    if (!entry) return { ok: false }
    const variants = copyVariants(entry)
    const chosen = variants.find((v) => v.id === variantId) || variants[0]
    const text = variantId === 'full' ? fullCopyText(entry) : chosen.disabled ? variants[0].text : chosen.text
    clipboard.writeText(text || '')
    entry.useCount = (entry.useCount || 0) + 1
    entry.lastUsedAt = nowIso()
    this.ctx.lib.touch()
    return { ok: true, text: text || '' }
  }

  /**
   * 填入：复制到剪贴板 → 隐藏面板 → 让焦点回到上一个窗口 → 模拟 Ctrl+V。
   *
   * 跨应用输入没有 Electron API，只能借助 PowerShell 的 SendKeys；
   * 不保证每个软件接受（管理员权限窗口 / UIPI 会拒绝）。失败时剪贴板里仍有内容，
   * 用户可以手动 Ctrl+V。这里不等待 PowerShell 结果，避免卡住面板。
   */
  fill(
    entryId: string,
    variantId?: PaletteCopyVariantId
  ): { ok: boolean; text?: string; pasted: boolean } {
    const r = this.copy(entryId, variantId)
    if (!r.ok) return { ok: false, pasted: false }
    if (!this.cfg.quickPanelAutoPaste || process.platform !== 'win32') {
      return { ...r, pasted: false }
    }
    this.hide()
    setTimeout(() => {
      try {
        // 用 wscript 而不是 powershell：powershell 启动时会带一个控制台窗口，
        // 可能把前台抢走，SendKeys 就打不到目标输入框了。wscript 无窗口。
        const vbs = path.join(app.getPath('temp'), 'promptpair-paste.vbs')
        if (!fs.existsSync(vbs)) {
          fs.writeFileSync(
            vbs,
            [
              'WScript.Sleep 120',
              'Set sh = CreateObject("WScript.Shell")',
              'sh.SendKeys "^v"',
              ''
            ].join('\r\n'),
            'utf8'
          )
        }
        const child = spawn('wscript.exe', [vbs], {
          windowsHide: true,
          detached: true,
          stdio: 'ignore'
        })
        child.unref()
      } catch {
        /* 失败就保留剪贴板，让用户手动粘贴 */
      }
    }, 180)
    return { ...r, pasted: true }
  }

  save(input: PaletteSaveInput, force?: boolean): PaletteSaveResult {
    const text = String(input?.text || '').trim()
    if (!text) return { ok: false, error: '提示词正文不能为空' }
    const dup = this.ctx.lib.data.entries.find((e) => norm(e.positive) === norm(text))
    if (dup && !force) {
      return { ok: true, duplicateOf: this.summary(dup) }
    }
    const tagIds = new Set(this.ctx.lib.data.tags.map((t) => t.id))
    const collIds = new Set(this.ctx.lib.data.collections.map((c) => c.id))
    const draft: EntryDraft = {
      title: String(input.title || '').trim() || deriveTitle(text),
      positive: text,
      negative: '',
      note: String(input.note || '').trim(),
      rating: 0,
      favorite: false,
      collectionIds: (input.collectionIds || []).filter((id) => collIds.has(id)),
      tagIds: (input.tagIds || []).filter((id) => tagIds.has(id)),
      assetIds: [],
      params: {},
      source: { platform: '快速录入' }
    }
    const entry = this.ctx.lib.upsertEntry(draft)
    this.ctx.lib.flush()
    this.ctx.notifyLibraryChanged()
    return { ok: true, entry: this.summary(entry) }
  }

  readClipboard(): string {
    const text = clipboard.readText().trim()
    return text.length > 20000 ? text.slice(0, 20000) : text
  }

  openEntry(entryId: string): void {
    this.hide()
    this.ctx.showMainWindow()
    setTimeout(() => {
      this.ctx.mainWindow()?.webContents.send('app:openEntry', entryId)
    }, 100)
  }

  openSettings(): void {
    this.hide()
    this.ctx.showMainWindow()
    setTimeout(() => {
      this.ctx.mainWindow()?.webContents.send('app:openSettings', { section: 'quick' })
    }, 100)
  }

  getPaletteState(): {
    enabled: boolean
    paused: boolean
    mode: 'search' | 'capture'
    closeOnBlur: boolean
    autoPaste: boolean
    hotkeys: { search: string; capture: string }
  } {
    return {
      enabled: !!this.cfg.quickPanelEnabled,
      paused: this.paused,
      mode: this.mode,
      closeOnBlur: !!this.cfg.quickPanelCloseOnBlur,
      autoPaste: !!this.cfg.quickPanelAutoPaste,
      hotkeys: {
        search: this.cfg.quickPanelHotkey || DEFAULT_HOTKEYS.search,
        capture: this.cfg.quickPanelCaptureHotkey || DEFAULT_HOTKEYS.capture
      }
    }
  }
}

/** 注册面板专用 IPC；由主入口在 ctx 建好后调用一次 */
export function registerPaletteIpc(qp: QuickPanel): void {
  ipcMain.handle('palette:getState', () => qp.getPaletteState())
  ipcMain.handle('palette:search', (_e, q: string) => qp.search(q))
  ipcMain.handle('palette:meta', () => qp.meta())
  ipcMain.handle('palette:readClipboard', () => qp.readClipboard())
  ipcMain.handle('palette:copy', (_e, id: string, variantId?: PaletteCopyVariantId) =>
    qp.copy(id, variantId)
  )
  ipcMain.handle('palette:fill', (_e, id: string, variantId?: PaletteCopyVariantId) =>
    qp.fill(id, variantId)
  )
  ipcMain.handle('palette:save', (_e, input: PaletteSaveInput, force?: boolean) =>
    qp.save(input, force)
  )
  ipcMain.handle('palette:hide', () => qp.hide())
  ipcMain.handle('palette:openEntry', (_e, id: string) => qp.openEntry(id))
  ipcMain.handle('palette:openSettings', () => qp.openSettings())
  ipcMain.handle('quickPanel:status', () => qp.getStatus())
  ipcMain.handle('quickPanel:show', (_e, mode: 'search' | 'capture') =>
    qp.show(mode === 'capture' ? 'capture' : 'search', true)
  )
  ipcMain.handle(
    'quickPanel:setHotkeys',
    (_e, next: { search: string; capture: string }) => qp.setHotkeys(next)
  )
  ipcMain.handle('quickPanel:setPaused', (_e, paused: boolean) => qp.setPaused(paused))
}
