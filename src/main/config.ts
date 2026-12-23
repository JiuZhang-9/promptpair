import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import type { AppConfig, BatchBarMaterial } from '../shared/types'

const BATCH_BAR_MATERIALS: BatchBarMaterial[] = ['opaque', 'glass', 'translucent']

const DEFAULTS: Omit<AppConfig, 'libraryPath'> = {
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
  startupDefaultVersion: 2,
  batchBarScale: 1.15,
  batchBarMaterial: 'glass',
  batchBarTransparency: 30,
  sidebarCollapsed: false,
  rightPanelCollapsed: false,
  viewerPaneWidth: 480,
  quickPanelEnabled: false,
  quickPanelHotkey: 'Shift+F5',
  quickPanelCaptureHotkey: 'Shift+F6',
  quickPanelCloseOnBlur: true,
  quickPanelAutoPaste: true,
  packBaseExportedAt: '',
  packBasePackId: '',
  packBaseLibraryId: '',
  aiEnabled: false,
  aiBaseUrl: 'https://api.openai.com/v1',
  aiApiKey: '',
  aiModel: 'gpt-4o-mini'
}

export function defaultLibraryPath(): string {
  return path.join(app.getPath('documents'), 'PromptPair')
}

export class Config {
  private file: string
  private migrated = false
  data: AppConfig

  constructor() {
    this.file = path.join(app.getPath('userData'), 'config.json')
    this.data = this.load()
    if (this.migrated) {
      this.migrated = false
      this.save()
    }
  }

  private load(): AppConfig {
    let raw: Partial<AppConfig> = {}
    try {
      if (fs.existsSync(this.file)) raw = JSON.parse(fs.readFileSync(this.file, 'utf8'))
    } catch {
      raw = {}
    }
    const cfg: AppConfig = {
      ...DEFAULTS,
      ...raw,
      libraryPath: raw.libraryPath && raw.libraryPath.trim() ? raw.libraryPath : defaultLibraryPath()
    }
    // 0.21.0：开机自启默认行为改为「最小化到托盘」，不再直接弹主窗口。
    // 旧配置只迁移一次；之后用户手动关闭该开关仍以手改为准。
    if (raw.startupDefaultVersion !== DEFAULTS.startupDefaultVersion) {
      cfg.startMinimized = true
      cfg.startupDefaultVersion = DEFAULTS.startupDefaultVersion
      this.migrated = true
    }
    // 0.6.0 把默认卡片宽度从 220 调到 200；只迁移还没保存过 uiScale 的旧配置，
    // 之后用户自己调过的值不再覆盖。
    if (raw.uiScale == null && raw.thumbSize === 220) cfg.thumbSize = 200
    const scale = Number(cfg.uiScale)
    cfg.uiScale = Number.isFinite(scale) ? Math.max(0.9, Math.min(1.1, scale)) : 1
    const pane = Number(cfg.viewerPaneWidth)
    cfg.viewerPaneWidth = Number.isFinite(pane)
      ? Math.max(360, Math.min(760, Math.round(pane)))
      : 480
    const bb = Number(cfg.batchBarScale)
    cfg.batchBarScale = Number.isFinite(bb) ? Math.max(0.8, Math.min(1.6, bb)) : 1.15
    if (!BATCH_BAR_MATERIALS.includes(cfg.batchBarMaterial as BatchBarMaterial)) {
      cfg.batchBarMaterial = 'glass'
    }
    const bt = Number(cfg.batchBarTransparency)
    cfg.batchBarTransparency = Number.isFinite(bt)
      ? Math.max(20, Math.min(80, Math.round(bt)))
      : 30
    if (raw.sidebarWidth != null) {
      const sw = Number(raw.sidebarWidth)
      if (Number.isFinite(sw) && sw > 0) cfg.sidebarWidth = Math.max(212, Math.min(560, Math.round(sw)))
      else delete cfg.sidebarWidth
    }
    return cfg
  }

  save(): void {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2), 'utf8')
    } catch (e) {
      console.error('[config] 保存失败', e)
    }
  }

  patch(p: Partial<AppConfig>): AppConfig {
    const next = { ...p }
    if (next.uiScale != null) {
      const n = Number(next.uiScale)
      next.uiScale = Number.isFinite(n) ? Math.max(0.9, Math.min(1.1, n)) : 1
    }
    if (next.viewerPaneWidth != null) {
      const n = Number(next.viewerPaneWidth)
      next.viewerPaneWidth = Number.isFinite(n)
        ? Math.max(360, Math.min(760, Math.round(n)))
        : 480
    }
    if (next.batchBarScale != null) {
      const n = Number(next.batchBarScale)
      next.batchBarScale = Number.isFinite(n) ? Math.max(0.8, Math.min(1.6, n)) : 1.15
    }
    if (next.batchBarMaterial != null) {
      if (!BATCH_BAR_MATERIALS.includes(next.batchBarMaterial)) next.batchBarMaterial = 'glass'
    }
    if (next.batchBarTransparency != null) {
      const n = Number(next.batchBarTransparency)
      next.batchBarTransparency = Number.isFinite(n)
        ? Math.max(20, Math.min(80, Math.round(n)))
        : 30
    }
    if ('sidebarWidth' in next) {
      const n = Number(next.sidebarWidth)
      if (Number.isFinite(n) && n > 0) next.sidebarWidth = Math.max(212, Math.min(560, Math.round(n)))
      else {
        delete next.sidebarWidth
        delete this.data.sidebarWidth
      }
    }
    Object.assign(this.data, next)
    this.save()
    return this.data
  }
}
