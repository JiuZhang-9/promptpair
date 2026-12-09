/**
 * 0.18.0 快速面板视觉/链路验收
 * 用法：npx electron scripts/screenshot-018.cjs
 *
 * 使用隔离的 userData + 测试库副本，不动真实库。
 */
const path = require('node:path')
const fs = require('node:fs')
const { app, BrowserWindow, clipboard, globalShortcut, desktopCapturer } = require('electron')

const OUT = path.resolve('build/shots-018')
const UD = path.resolve('.smoke/userdata-018')
const LIB = path.resolve('.smoke/lib-018')
const SRC_LIB = path.resolve('.smoke/lib')

fs.mkdirSync(OUT, { recursive: true })
fs.rmSync(UD, { recursive: true, force: true })
fs.rmSync(LIB, { recursive: true, force: true })
fs.mkdirSync(UD, { recursive: true })
fs.cpSync(SRC_LIB, LIB, { recursive: true })

fs.writeFileSync(
  path.join(UD, 'config.json'),
  JSON.stringify(
    {
      libraryPath: LIB,
      theme: 'dark',
      thumbSize: 200,
      galleryLayout: 'grid',
      quickPanelEnabled: true,
      quickPanelHotkey: 'Alt+F9',
      quickPanelCaptureHotkey: 'Alt+F10',
      quickPanelCloseOnBlur: true,
      minimizeToTray: true,
      winBounds: { x: 80, y: 60, width: 1440, height: 900 },
      winMaximized: false
    },
    null,
    2
  ),
  'utf8'
)

app.setPath('userData', UD)

app.on('browser-window-created', (_e, w) => {
  w.webContents.on('console-message', (_ev, level, message, line, source) => {
    log(`[renderer:${level}] ${message} (${String(source).split('/').pop()}:${line})`)
  })
  w.webContents.on('did-fail-load', (_ev, code, desc, url) => {
    log(`[did-fail-load] ${code} ${desc} ${url}`)
  })
  w.webContents.on('preload-error', (_ev, p, err) => {
    log('[preload-error]', p, err && err.message)
  })
})

require('../out/main/index.js')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const LOG = path.join(OUT, 'run.log')
try {
  fs.writeFileSync(LOG, '')
} catch {
  /* ignore */
}
function log(...args) {
  const line = args
    .map((a) => (typeof a === 'string' ? a : JSON.stringify(a)))
    .join(' ')
  console.log(line)
  try {
    fs.appendFileSync(LOG, line + '\n')
  } catch {
    /* ignore */
  }
}

function timeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(label + ' timeout')), ms))
  ])
}

async function shot(win, name) {
  try {
    await timeout(win.webContents.capturePage(), 5000, 'capture warmup')
  } catch (e) {
    log('  ! warmup capture skipped:', e.message)
  }
  try {
    const [w, h] = win.getSize()
    win.setSize(w + 2, h)
    await sleep(180)
    win.setSize(w, h)
    await sleep(450)
    const img = await timeout(win.webContents.capturePage(), 6000, 'capture ' + name)
    const buf = img.toPNG()
    fs.writeFileSync(path.join(OUT, name + '.png'), buf)
    log('  ✓ ' + name + '.png ' + (buf.length / 1024).toFixed(0) + ' KB')
  } catch (e) {
    log('  ✗ ' + name + ' capture failed:', e.message)
  }
}

async function main() {
  log("[start] waiting for app ready")
  await app.whenReady()
  log("[start] app ready")
  await sleep(2400)

  const mainWin = BrowserWindow.getAllWindows().find((w) =>
    w.webContents.getURL().includes('index.html')
  )
  if (!mainWin) {
    log('✗ 没有主窗口')
    app.exit(0)
    return
  }
  mainWin.setSize(1440, 900)
  await sleep(600)

  log('shortcut Alt+F9 registered:', globalShortcut.isRegistered('Alt+F9'))
  log('shortcut Alt+F10 registered:', globalShortcut.isRegistered('Alt+F10'))

  const status = await mainWin.webContents.executeJavaScript('window.pp.quickPanelStatus()')
  log('quickPanelStatus:', JSON.stringify(status))

  const warmPalette = BrowserWindow.getAllWindows().find(
    (w) => w !== mainWin && w.webContents.getURL().includes('palette.html')
  )
  log(
    'warm palette:',
    JSON.stringify({
      exists: !!warmPalette,
      visible: !!warmPalette && warmPalette.isVisible()
    })
  )

  const showStart = Date.now()
  await mainWin.webContents.executeJavaScript("window.pp.quickPanelShow('search')")
  let palette = warmPalette
  for (let i = 0; i < 60; i++) {
    if (palette && palette.isVisible()) break
    await sleep(20)
  }
  log('first show latency:', Date.now() - showStart, 'ms')

  if (!palette) {
    palette = BrowserWindow.getAllWindows().find(
      (w) => w !== mainWin && w.webContents.getURL().includes('palette.html')
    )
  }
  if (!palette) {
    log('✗ 没有快速面板窗口')
    log(
      'windows:',
      BrowserWindow.getAllWindows().map((w) => w.webContents.getURL())
    )
    app.exit(0)
    return
  }
  palette.setAlwaysOnTop(true, 'screen-saver')
  await sleep(500)

  const panelLook = await palette.webContents.executeJavaScript(`
    (() => ({
      drag: getComputedStyle(document.querySelector('.qp-head')).getPropertyValue('-webkit-app-region'),
      tabDrag: getComputedStyle(document.querySelector('.qp-tabs')).getPropertyValue('-webkit-app-region')
    }))()
  `)
  log('panel look:', JSON.stringify({ ...panelLook, bounds: palette.getBounds(), resizable: palette.isResizable() }))

  // 连按两次不应该把刚打开的面板又关掉
  await mainWin.webContents.executeJavaScript('window.pp.paletteHide()')
  await sleep(500)
  await mainWin.webContents.executeJavaScript("window.pp.quickPanelShow('search')")
  await mainWin.webContents.executeJavaScript("window.pp.quickPanelShow('search')")
  await sleep(400)
  log('double press stays visible:', palette.isVisible())
  await sleep(300)

  const searchInfo = await palette.webContents.executeJavaScript(`
    (() => ({
      rows: document.querySelectorAll('.qp-row').length,
      groups: [...document.querySelectorAll('.qp-group')].map(x => x.textContent.trim()),
      count: document.querySelector('.qp-count')?.textContent || '',
      title: document.querySelector('.qp-pv-title')?.textContent || '',
      mode: document.querySelector('.qp-mode-label')?.textContent || ''
    }))()
  `)
  log('search view:', JSON.stringify(searchInfo))
  await shot(palette, '01-search')

  // 缩放 + 位置/大小记忆
  const beforeResize = palette.getBounds()
  palette.setBounds({ x: beforeResize.x, y: beforeResize.y, width: 900, height: 620 })
  await sleep(700)
  const cfgAfterResize = await mainWin.webContents.executeJavaScript('window.pp.getConfig()')
  log(
    'resize:',
    JSON.stringify({
      resizable: palette.isResizable(),
      size: palette.getSize(),
      saved: cfgAfterResize.quickPanelBounds
    })
  )
  await mainWin.webContents.executeJavaScript('window.pp.paletteHide()')
  await sleep(450)
  await mainWin.webContents.executeJavaScript("window.pp.quickPanelShow('search')")
  await sleep(550)
  log('restored bounds:', JSON.stringify(palette.getBounds()))
  palette.setBounds({
    x: beforeResize.x,
    y: beforeResize.y,
    width: 780,
    height: 540
  })
  await sleep(600)

  // 桌面级截图：检查透明窗口/阴影在真实桌面上的效果
  try {
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 1600, height: 1000 }
    })
    if (sources[0]) {
      fs.writeFileSync(path.join(OUT, '05-desktop.png'), sources[0].thumbnail.toPNG())
      log('  ✓ 05-desktop.png')
    }
  } catch (e) {
    log('  ! desktop capture skipped:', e.message)
  }

  // 取用 → 复制到系统剪贴板
  const selectedText = await palette.webContents.executeJavaScript(
    "document.querySelector('.qp-pv-prompt')?.textContent || ''"
  )
  // 0.20.0 默认档位是「完整信息」；这里先切回「仅提示词」，保持原有断言
  await palette.webContents.executeJavaScript(`(() => {
    const chip = [...document.querySelectorAll('.qp-vchip')].find(b => b.textContent.includes('仅提示词'))
    chip?.click()
    return !!chip
  })()`)
  await sleep(300)
  await palette.webContents.executeJavaScript(`
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  `)
  await sleep(800)
  const copiedText = clipboard.readText()
  log(
    'copy check:',
    JSON.stringify({
      selected: selectedText.slice(0, 36),
      clipboard: copiedText.slice(0, 36),
      matches: !!selectedText && copiedText === selectedText,
      paletteVisible: palette.isVisible()
    })
  )
  await mainWin.webContents.executeJavaScript("window.pp.quickPanelShow('search')")
  await sleep(700)

  // 切到录入
  await palette.webContents.executeJavaScript(`
    (() => {
      const tabs = [...document.querySelectorAll('.qp-tabs button')]
      const b = tabs.find(x => x.textContent.includes('录入'))
      if (b) b.click()
      return !!b
    })()
  `)
  await sleep(700)
  const capInfo = await palette.webContents.executeJavaScript(`
    (() => ({
      mode: document.querySelector('.qp-mode-label')?.textContent || '',
      textLen: document.getElementById('root') ? document.querySelector('.qp-cap-main textarea')?.value.length : 0,
      chips: document.querySelectorAll('.qp-chip').length
    }))()
  `)
  log('capture view:', JSON.stringify(capInfo))

  // 填一条唯一提示词并保存
  const unique = '快速面板验收 · ' + Date.now() + ' · cinematic rain street, neon, 35mm'
  await palette.webContents.executeJavaScript(`
    (() => {
      const ta = document.querySelector('.qp-cap-main textarea')
      if (!ta) return false
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set
      setter.call(ta, ${JSON.stringify(unique)})
      ta.dispatchEvent(new Event('input', { bubbles: true }))
      return true
    })()
  `)
  await sleep(300)
  await shot(palette, '02-capture')

  await palette.webContents.executeJavaScript(`
    (() => {
      const b = [...document.querySelectorAll('.qp-cap-actions button')].find(x => x.textContent.includes('保存'))
      if (b) b.click()
      return !!b
    })()
  `)
  await sleep(250)
  const successVisible = await palette.webContents.executeJavaScript(
    "!!document.querySelector('.qp-success')"
  )
  log('success overlay:', successVisible)

  await sleep(900)
  const lib = JSON.parse(fs.readFileSync(path.join(LIB, 'library.json'), 'utf8'))
  const saved = lib.entries.find((e) => e.positive === unique)
  log('saved entry:', saved ? { title: saved.title, source: saved.source, tags: saved.tagIds.length } : null)
  log('library entries:', lib.entries.length)

  await sleep(500)
  const mainHasNew = await mainWin.webContents.executeJavaScript(`
    (() => [...document.querySelectorAll('.card-title')].some(x => x.textContent.includes('快速面板验收')))()
  `)
  log('main window refreshed with new card:', mainHasNew)

  const dupResult = await mainWin.webContents.executeJavaScript(
    `window.pp.paletteSave({ text: ${JSON.stringify(selectedText)}, title: '', note: '', tagIds: [], collectionIds: [] })`
  )
  log(
    'duplicate check:',
    JSON.stringify({
      ok: dupResult.ok,
      duplicateOf: dupResult.duplicateOf?.title || null,
      createdNew: !!dupResult.entry
    })
  )

  // 文本筛选：纯提示词条目
  const textFilter = await mainWin.webContents.executeJavaScript(`
    (() => {
      const b = [...document.querySelectorAll('.seg-btn')].find(x => x.textContent.trim() === '文本')
      if (b) b.click()
      return !!b
    })()
  `)
  await sleep(400)
  const textCards = await mainWin.webContents.executeJavaScript(
    "document.querySelectorAll('.card.text-card').length"
  )
  log('text filter:', JSON.stringify({ clicked: textFilter, textCards }))

  // 主窗口打开设置 → 快速面板分组
  await mainWin.webContents.executeJavaScript('window.pp.paletteOpenSettings()')
  await sleep(900)
  await mainWin.webContents.executeJavaScript(`
    (() => {
      const el = document.getElementById('set-quick')
      if (el) el.scrollIntoView({ block: 'start' })
      return !!el
    })()
  `)
  await sleep(400)
  await shot(mainWin, '04-settings-quick')

  // 真实改键流程：录制时先注销全局键，再捕获新组合
  const startedRecord = await mainWin.webContents.executeJavaScript(`
    (() => {
      const b = document.querySelector('#set-quick .qp-hk-ctl .btn')
      if (b) b.click()
      return !!b
    })()
  `)
  await sleep(450)
  const duringRecord = await mainWin.webContents.executeJavaScript(`
    (() => ({
      status: document.querySelector('#set-quick .qp-set-status')?.textContent || '',
      paused: null
    }))()
  `)
  const duringStatus = await mainWin.webContents.executeJavaScript('window.pp.quickPanelStatus()')
  log(
    'recording start:',
    JSON.stringify({ clicked: startedRecord, text: duringRecord.status, paused: duringStatus.paused })
  )
  await mainWin.webContents.executeJavaScript(`
    window.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'F7', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true
    }))
  `)
  await sleep(900)
  const afterRecord = await mainWin.webContents.executeJavaScript('window.pp.quickPanelStatus()')
  log('recording commit:', JSON.stringify(afterRecord))
  const resetRecord = await mainWin.webContents.executeJavaScript(
    "window.pp.quickPanelSetHotkeys({ search: 'Alt+F9', capture: 'Alt+F10' })"
  )
  log('record reset:', JSON.stringify(resetRecord.ok))

  // 设置/暂停/改键的 IPC 状态
  const paused = await mainWin.webContents.executeJavaScript('window.pp.quickPanelSetPaused(true)')
  log('paused status:', JSON.stringify(paused))
  const resumed = await mainWin.webContents.executeJavaScript('window.pp.quickPanelSetPaused(false)')
  log('resumed status:', JSON.stringify(resumed))

  // 改键 / 冲突校验 / 恢复默认
  const rebind = await mainWin.webContents.executeJavaScript(
    "window.pp.quickPanelSetHotkeys({ search: 'Super+Shift+F7', capture: 'Super+Shift+F8' })"
  )
  log('rebind status:', JSON.stringify(rebind))
  log('Super+Shift+F7 registered:', globalShortcut.isRegistered('Super+Shift+F7'))
  const conflict = await mainWin.webContents.executeJavaScript(
    "window.pp.quickPanelSetHotkeys({ search: 'Shift+F6', capture: 'Shift+F6' })"
  )
  log('conflict status:', JSON.stringify(conflict))
  const reset = await mainWin.webContents.executeJavaScript(
    "window.pp.quickPanelSetHotkeys({ search: 'Alt+F9', capture: 'Alt+F10' })"
  )
  log('reset status:', JSON.stringify(reset))

  // 关闭总开关 → 注销快捷键；重新开启 → 恢复
  await mainWin.webContents.executeJavaScript(
    'window.pp.patchConfig({ quickPanelEnabled: false })'
  )
  await sleep(500)
  const disabled = await mainWin.webContents.executeJavaScript('window.pp.quickPanelStatus()')
  log(
    'disable check:',
    JSON.stringify({
      enabled: disabled.enabled,
      registered: globalShortcut.isRegistered('Alt+F9'),
      paletteVisible: !palette.isDestroyed() && palette.isVisible()
    })
  )
  await mainWin.webContents.executeJavaScript(
    'window.pp.patchConfig({ quickPanelEnabled: true, minimizeToTray: true })'
  )
  await sleep(500)
  const reenabled = await mainWin.webContents.executeJavaScript('window.pp.quickPanelStatus()')
  log(
    'reenable check:',
    JSON.stringify({
      enabled: reenabled.enabled,
      registered: globalShortcut.isRegistered('Alt+F9')
    })
  )

  // 关闭主窗口后进程/快捷键是否仍存活
  mainWin.close()
  await sleep(600)
  const hidden = !mainWin.isVisible() && !mainWin.isDestroyed()
  await mainWin.webContents.executeJavaScript("window.pp.quickPanelShow('search')")
  await sleep(700)
  const currentPalette = BrowserWindow.getAllWindows().find((w) =>
    w.webContents.getURL().includes('palette.html')
  )
  log(
    'close-to-tray check:',
    JSON.stringify({
      mainHidden: hidden,
      paletteVisible: !!(currentPalette && currentPalette.isVisible())
    })
  )

  clipboard.clear()
  app.exit(0)
}

main().catch((e) => {
  log('✗ 验收失败', e)
  app.exit(0)
})
