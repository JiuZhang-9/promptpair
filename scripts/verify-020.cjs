/**
 * 0.20.0 验收：快速面板完整复制档位 + 填入回退。
 * 用法：node scripts/demo-seed.mjs && npm run build && npx electron scripts/verify-020.cjs
 *
 * 测试配置把 quickPanelAutoPaste 设为 false，避免自动化真的向系统前台窗口
 * 发送 Ctrl+V；跨应用实际输入需要人工在目标软件里点一次验证。
 */
const path = require('node:path')
const fs = require('node:fs')
const { app, BrowserWindow, clipboard } = require('electron')

const OUT = path.resolve('build/shots-020')
const UD = path.resolve('.smoke/userdata-020')
const LIB = path.resolve('.smoke/lib-020')
const SRC_LIB = path.resolve('.smoke/lib')
fs.mkdirSync(OUT, { recursive: true })
fs.rmSync(UD, { recursive: true, force: true })
fs.rmSync(LIB, { recursive: true, force: true })
fs.mkdirSync(UD, { recursive: true })
fs.cpSync(SRC_LIB, LIB, { recursive: true })

const seed = JSON.parse(fs.readFileSync(path.join(LIB, 'library.json'), 'utf8'))
const fixture = seed.entries.find((e) => (e.title || '').includes('中式超现实'))
if (!fixture) {
  console.error('✗ 演示库里找不到 MJ 夹具（中式超现实）')
  process.exit(1)
}
const positive = String(fixture.positive || '').trim()
const negative = String(fixture.negative || '').trim()
const params = String(fixture.params?.extra?.mjCodeparam || '').trim()

fs.writeFileSync(
  path.join(UD, 'config.json'),
  JSON.stringify(
    {
      libraryPath: LIB,
      theme: 'dark',
      thumbSize: 200,
      quickPanelEnabled: true,
      quickPanelHotkey: 'Alt+F9',
      quickPanelCaptureHotkey: 'Alt+F10',
      quickPanelCloseOnBlur: false,
      quickPanelAutoPaste: false,
      minimizeToTray: true
    },
    null,
    2
  ),
  'utf8'
)

app.setPath('userData', UD)
const errors = []
app.on('browser-window-created', (_e, w) => {
  w.webContents.on('console-message', (_ev, level, message) => {
    if (level >= 2 && !message.includes('Security Warning')) {
      errors.push(message)
      console.log('[renderer]', message)
    }
  })
})
require('../out/main/index.js')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = 0
function check(name, ok, detail) {
  if (!ok) failed++
  console.log(`  ${ok ? '✓' : '✗'} ${name}${detail === undefined ? '' : '  ' + JSON.stringify(detail)}`)
}

async function shot(win, name) {
  const [w, h] = win.getSize()
  win.setSize(w + 2, h)
  await sleep(160)
  win.setSize(w, h)
  await sleep(380)
  const img = await win.webContents.capturePage()
  fs.writeFileSync(path.join(OUT, name + '.png'), img.toPNG())
  console.log('  · ' + name + '.png')
}

async function openAndSearch(mainWin, palette, query) {
  await mainWin.webContents.executeJavaScript("window.pp.quickPanelShow('search')")
  await sleep(300)
  await palette.webContents.executeJavaScript(`(() => {
    const input = document.querySelector('.qp-search-row input')
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    set.call(input, ${JSON.stringify(query)})
    input.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })()`)
  await sleep(350)
  await palette.webContents.executeJavaScript(`(() => {
    const row = [...document.querySelectorAll('.qp-row')].find(r => r.textContent.includes('中式超现实'))
    row?.click()
    return !!row
  })()`)
  await sleep(250)
}

async function pressEnter(palette) {
  await palette.webContents.executeJavaScript(
    `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`
  )
  await sleep(500)
}

app.whenReady().then(async () => {
  await sleep(2200)
  const mainWin = BrowserWindow.getAllWindows().find((w) =>
    w.webContents.getURL().includes('index.html')
  )
  const palette = BrowserWindow.getAllWindows().find((w) =>
    w.webContents.getURL().includes('palette.html')
  )
  if (!mainWin || !palette) {
    console.error('✗ 主窗口或快速面板窗口缺失')
    app.quit()
    return
  }
  mainWin.setSize(1440, 900)
  await sleep(500)

  try {
    await openAndSearch(mainWin, palette, '中式')
    const ui = await palette.webContents.executeJavaScript(`(() => ({
      title: document.querySelector('.qp-pv-title')?.textContent || '',
      chips: [...document.querySelectorAll('.qp-vchip')].map(b => b.textContent.trim()),
      active: document.querySelector('.qp-vchip.on')?.textContent?.trim() || '',
      fillBtn: !!document.querySelector('.qp-btn.fill'),
      meta: document.querySelector('.qp-variants-label')?.textContent?.replace(/\\s+/g, ' ').trim() || ''
    }))()`)
    console.log('panel:', JSON.stringify(ui))
    check('选中 MJ 夹具', ui.title.includes('中式超现实'), ui.title)
    check('MJ 显示 5 个复制档位', ui.chips.length === 5, ui.chips)
    check('默认完整信息', ui.active === '完整信息', ui.active)
    check('关闭自动填入时不显示填入按钮', ui.fillBtn === false)
    check('档位显示字数', /\d+ 字/.test(ui.meta), ui.meta)
    await shot(palette, '020-01-variants')

    // 完整信息 → 剪贴板
    await pressEnter(palette)
    const full = clipboard.readText()
    check('完整信息包含正文', full.startsWith(positive.slice(0, 24)), full.slice(0, 50))
    check('完整信息包含负向', !negative || full.includes(negative), negative)
    check('完整信息包含 MJ 参数', !params || full.includes(params.slice(0, 20)), params.slice(0, 40))

    // 仅提示词 → 剪贴板
    await openAndSearch(mainWin, palette, '中式')
    await palette.webContents.executeJavaScript(`(() => {
      const chip = [...document.querySelectorAll('.qp-vchip')].find(b => b.textContent.includes('仅提示词'))
      chip?.click()
      return !!chip
    })()`)
    await sleep(250)
    await pressEnter(palette)
    const onlyPrompt = clipboard.readText()
    check('仅提示词与正文一致', onlyPrompt === positive, {
      same: onlyPrompt === positive,
      len: onlyPrompt.length
    })

    // 直接调用 fill：autoPaste=false 时只复制、返回 pasted=false
    const fill = await palette.webContents.executeJavaScript(
      `window.pp.paletteFill(${JSON.stringify(fixture.id)}, 'full')`
    )
    check('填入回退为复制', fill && fill.ok === true && fill.pasted === false, fill)
    const filled = clipboard.readText()
    check('回退后剪贴板仍是完整信息', filled.includes(positive.slice(0, 20)), filled.slice(0, 40))

    // 设置里的开关存在
    const settings = await mainWin.webContents.executeJavaScript(`(() => {
      window.pp.paletteOpenSettings()
      return true
    })()`)
    await sleep(800)
    const hasToggle = await mainWin.webContents.executeJavaScript(`(() => {
      const text = document.body.innerText
      return text.includes('填入当前输入框（实验）')
    })()`)
    check('设置页有填入开关', settings && hasToggle)

    check('渲染层无报错', errors.length === 0, errors.slice(0, 3))
  } catch (e) {
    failed++
    console.error('✗ 验收异常：', e)
  }

  console.log(failed ? `✗ 失败 ${failed} 项` : '✓ 全部通过')
  app.quit()
  setTimeout(() => process.exit(failed ? 1 : 0), 300)
})
