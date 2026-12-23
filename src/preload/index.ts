import { contextBridge, ipcRenderer, webUtils } from 'electron'

/**
 * 渲染层唯一的对外通道。
 * 规则：渲染层拿不到 Node，所有文件系统/系统能力都必须经这里显式列出。
 * 新增能力时：① 这里加一个方法；② index.d.ts 补类型；③ main/ipc.ts 加 handle。
 */

const api = {
  /* 基础 */
  info: () => ipcRenderer.invoke('app:info'),
  getState: () => ipcRenderer.invoke('lib:get'),
  revealLibrary: () => ipcRenderer.invoke('lib:reveal'),
  chooseLibraryRoot: () => ipcRenderer.invoke('lib:chooseRoot') as Promise<string | null>,
  switchLibrary: (dir: string) => ipcRenderer.invoke('lib:switch', dir),
  resetLibrary: () => ipcRenderer.invoke('lib:resetToDefault'),

  /* 配置 */
  getConfig: () => ipcRenderer.invoke('config:get'),
  patchConfig: (patch: Record<string, unknown>) => ipcRenderer.invoke('config:patch', patch),

  /* 条目 */
  saveEntry: (draft: unknown) => ipcRenderer.invoke('entry:save', draft),
  deleteEntries: (ids: string[]) => ipcRenderer.invoke('entry:delete', ids) as Promise<{ deleted: number }>,
  batchPatch: (ids: string[], patch: unknown) =>
    ipcRenderer.invoke('entry:batch', ids, patch) as Promise<{ updated: number }>,
  patchEntry: (id: string, patch: unknown) => ipcRenderer.invoke('entry:patch', id, patch),

  /* 标签 / 集合 */
  createTag: (name: string, groupId: string) => ipcRenderer.invoke('tag:create', name, groupId),
  updateTag: (id: string, patch: unknown) => ipcRenderer.invoke('tag:update', id, patch),
  deleteTag: (id: string) => ipcRenderer.invoke('tag:delete', id),
  deleteTags: (ids: string[]) => ipcRenderer.invoke('tag:deleteMany', ids),
  mergeTags: (fromIds: string[], toId: string) =>
    ipcRenderer.invoke('tag:merge', fromIds, toId),
  createModel: (name: string, kind: string) => ipcRenderer.invoke('model:create', name, kind),
  updateModel: (id: string, patch: unknown, syncEntries?: boolean) =>
    ipcRenderer.invoke('model:update', id, patch, syncEntries),
  deleteModel: (id: string) => ipcRenderer.invoke('model:delete', id),
  mergeModels: (fromIds: string[], toId: string, syncEntries?: boolean) =>
    ipcRenderer.invoke('model:merge', fromIds, toId, syncEntries),
  createView: (input: unknown) => ipcRenderer.invoke('view:create', input),
  deleteView: (id: string) => ipcRenderer.invoke('view:delete', id),
  resetModels: () => ipcRenderer.invoke('model:reset'),
  createTagGroup: (name: string, color: string) => ipcRenderer.invoke('tagGroup:create', name, color),
  updateTagGroup: (id: string, patch: unknown) => ipcRenderer.invoke('tagGroup:update', id, patch),
  deleteTagGroup: (id: string) => ipcRenderer.invoke('tagGroup:delete', id),
  createCollection: (name: string, color: string) =>
    ipcRenderer.invoke('collection:create', name, color),
  updateCollection: (id: string, patch: unknown) => ipcRenderer.invoke('collection:update', id, patch),
  deleteCollection: (id: string) => ipcRenderer.invoke('collection:delete', id),
  moveCollectionContents: (fromId: string, toId: string) =>
    ipcRenderer.invoke('collection:move', fromId, toId),
  mergeCollections: (fromIds: string[], toId: string) =>
    ipcRenderer.invoke('collection:merge', fromIds, toId),

  /* 导入 */
  pickFiles: () => ipcRenderer.invoke('import:pickFiles') as Promise<string[]>,
  pickFolder: () => ipcRenderer.invoke('import:pickFolder') as Promise<string[]>,
  importPaths: (paths: string[], opts?: unknown) => ipcRenderer.invoke('import:paths', paths, opts),

  /* 媒体 */
  addAssets: (paths: string[]) => ipcRenderer.invoke('asset:add', paths),
  addFromClipboard: () => ipcRenderer.invoke('asset:fromClipboard'),
  transformAsset: (assetId: string, opts: unknown) =>
    ipcRenderer.invoke('asset:transform', assetId, opts),
  copyAssetImage: (assetId: string) => ipcRenderer.invoke('asset:copyImage', assetId),
  analyzeAsset: (assetId: string) => ipcRenderer.invoke('asset:analyze', assetId),
  exportAssetLut: (assetId: string, suggestedName?: string) =>
    ipcRenderer.invoke('asset:exportLut', assetId, suggestedName) as Promise<{
      path: string
      bytes: number
    } | null>,
  exportCompareGif: (aId: string, bId: string, suggestedName?: string, outPath?: string) =>
    ipcRenderer.invoke('compare:exportGif', aId, bId, suggestedName, outPath),
  exportAssetWithPrompt: (
    assetId: string,
    text: string,
    suggestedName?: string,
    outPath?: string
  ) => ipcRenderer.invoke('asset:exportWithPrompt', assetId, text, suggestedName, outPath),
  exportCompressedAsset: (
    assetId: string,
    quality: number,
    suggestedName?: string,
    outPath?: string
  ) => ipcRenderer.invoke('asset:exportCompressed', assetId, quality, suggestedName, outPath),
  revealAsset: (assetId: string) => ipcRenderer.invoke('asset:reveal', assetId),
  saveAssetAs: (assetId: string, suggestedName?: string) =>
    ipcRenderer.invoke('asset:saveAs', assetId, suggestedName) as Promise<string | null>,
  repairAssets: () => ipcRenderer.invoke('asset:repairAll') as Promise<{ fixed: number }>,

  /* 重复检测 */
  scanDuplicates: (threshold?: number) => ipcRenderer.invoke('dup:scan', threshold),
  compareAssets: (a: string, b: string) => ipcRenderer.invoke('dup:compare', a, b) as Promise<number>,
  resolveDuplicates: (keepAssetId: string, restAssetIds: string[]) =>
    ipcRenderer.invoke('dup:resolve', keepAssetId, restAssetIds) as Promise<{
      removed: number
      affectedEntries: number
    }>,

  /* 分享包 */
  exportPack: (opts: unknown) => ipcRenderer.invoke('pack:export', opts),
  exportSite: (opts: unknown) => ipcRenderer.invoke('pack:exportSite', opts),
  exportHtml: (opts: unknown) => ipcRenderer.invoke('pack:exportHtml', opts),
  importPack: () => ipcRenderer.invoke('pack:import'),
  exportJson: () => ipcRenderer.invoke('data:exportJson') as Promise<string | null>,
  exportCsv: () => ipcRenderer.invoke('data:exportCsv') as Promise<string | null>,

  /* 采集 */
  captureInfo: () => ipcRenderer.invoke('capture:info') as Promise<{ port: number }>,
  captureTest: () => ipcRenderer.invoke('capture:test'),

  /* AI 辅助打标（可选） */
  aiSuggestTags: (entryIds: string[]) => ipcRenderer.invoke('ai:suggestTags', entryIds),
  aiTest: () => ipcRenderer.invoke('ai:test'),
  aiApplyTags: (assignments: unknown) => ipcRenderer.invoke('ai:applyTags', assignments),

  /* 更新 */
  updaterStatus: () => ipcRenderer.invoke('updater:status'),
  checkUpdate: () => ipcRenderer.invoke('updater:check'),
  installUpdate: () => ipcRenderer.invoke('updater:install'),

  /* 系统 */
  openExternal: (url: string) => ipcRenderer.invoke('shell:openExternal', url),
  openLogs: () =>
    ipcRenderer.invoke('app:openLogs') as Promise<{ ok: boolean; path: string; message?: string }>,
  openExtensionFolder: () =>
    ipcRenderer.invoke('app:openExtensionFolder') as Promise<{
      ok: boolean
      path: string
      message?: string
    }>,
  showItem: (p: string) => ipcRenderer.invoke('shell:showItem', p),

  /* 窗口 */
  winMinimize: () => ipcRenderer.invoke('window:minimize'),
  winToggleMaximize: () => ipcRenderer.invoke('window:toggleMaximize'),
  winClose: () => ipcRenderer.invoke('window:close'),
  winIsMaximized: () => ipcRenderer.invoke('window:isMaximized') as Promise<boolean>,

  /* 快速面板（0.18.0） */
  paletteState: () => ipcRenderer.invoke('palette:getState'),
  paletteSearch: (q: string) => ipcRenderer.invoke('palette:search', q),
  paletteMeta: () => ipcRenderer.invoke('palette:meta'),
  paletteClipboard: () => ipcRenderer.invoke('palette:readClipboard') as Promise<string>,
  paletteCopy: (entryId: string, variantId?: string) =>
    ipcRenderer.invoke('palette:copy', entryId, variantId),
  paletteFill: (entryId: string, variantId?: string) =>
    ipcRenderer.invoke('palette:fill', entryId, variantId) as Promise<{
      ok: boolean
      text?: string
      pasted: boolean
    }>,
  paletteSave: (input: unknown, force?: boolean) =>
    ipcRenderer.invoke('palette:save', input, force),
  paletteHide: () => ipcRenderer.invoke('palette:hide'),
  paletteOpenEntry: (entryId: string) => ipcRenderer.invoke('palette:openEntry', entryId),
  paletteOpenSettings: () => ipcRenderer.invoke('palette:openSettings'),
  quickPanelStatus: () => ipcRenderer.invoke('quickPanel:status'),
  quickPanelShow: (mode: 'search' | 'capture') => ipcRenderer.invoke('quickPanel:show', mode),
  quickPanelSetHotkeys: (hotkeys: { search: string; capture: string }) =>
    ipcRenderer.invoke('quickPanel:setHotkeys', hotkeys),
  quickPanelSetPaused: (paused: boolean) => ipcRenderer.invoke('quickPanel:setPaused', paused),

  /** 拖拽进来的 File 对象 → 真实磁盘路径（Electron 32+ 必须走 webUtils） */
  pathForFile: (file: File): string => {
    try {
      return webUtils.getPathForFile(file)
    } catch {
      return ''
    }
  },

  /* 事件订阅 —— 返回取消订阅函数 */
  on: (channel: string, cb: (payload: any) => void): (() => void) => {
    const allowed = new Set([
      'import:start',
      'import:progress',
      'import:done',
      'pack:progress',
      'pack:done',
      'updater:status',
      'capture:received',
      'theme:changed',
      'window:state',
      'palette:show',
      'quickPanel:status',
      'app:openEntry',
      'app:openSettings',
      'lib:changed',
      'config:changed'
    ])
    if (!allowed.has(channel)) throw new Error('非法事件：' + channel)
    const listener = (_e: unknown, payload: any): void => cb(payload)
    ipcRenderer.on(channel, listener)
    return () => ipcRenderer.removeListener(channel, listener)
  }
}

contextBridge.exposeInMainWorld('pp', api)

export type PpApi = typeof api
