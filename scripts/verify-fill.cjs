/**
 * 0.20.1 真实填入验收：快速面板 → 隐藏 → Ctrl+V 是否落进之前的输入框。
 *
 * 依赖一个真实的 WinForms 文本框（scripts/fill-target.ps1），它把内容写进
 * build/shots-020/fill-target.txt。只在本机运行，不参与打包；需要桌面会话。
 *
 * 用法：node scripts/demo-seed.mjs && node scripts/verify-020.cjs（生成 .smoke/lib-020）
 *       npx electron scripts/verify-fill.cjs
 */
const path = require('node:path')
const fs = require('node:fs')
const { spawn, execSync } = require('node:child_process')
const { app, BrowserWindow, clipboard } = require('electron')

const OUT = path.resolve('build/shots-020')
const TARGET = path.join(OUT, 'fill-target.txt')
const UD = path.resolve('.smoke/userdata-fill')
const LIB = path.resolve('.smoke/lib-020')
if (!fs.existsSync(path.join(LIB, 'library.json'))) {
  console.error('✗ 缺少 .smoke/lib-020，请先运行：node scripts/demo-seed.mjs && node scripts/verify-020.cjs')
  process.exit(1)
}
fs.mkdirSync(OUT, { recursive: true })
fs.rmSync(UD, { recursive: true, force: true })
fs.mkdirSync(UD, { recursive: true })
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
      quickPanelAutoPaste: true,
      minimizeToTray: true
    },
    null,
    2
  )
)
const lib = JSON.parse(fs.readFileSync(path.join(LIB, 'library.json'), 'utf8'))
const fixture = lib.entries.find((e) => (e.title || '').includes('中式超现实'))
if (!fixture) {
  console.error('✗ 找不到 MJ 夹具')
  process.exit(1)
}

app.setPath('userData', UD)
require('../out/main/index.js')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let form = null
let failed = 0
function check(name, ok, detail) {
  if (!ok) failed++
  console.log(`  ${ok ? '✓' : '✗'} ${name}${detail === undefined ? '' : '  ' + JSON.stringify(detail)}`)
}
function activateTarget() {
  execSync(
    'powershell.exe -NoProfile -Command "Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.Interaction]::AppActivate(\'PromptPairFillTarget\')"',
    { windowsHide: true, stdio: 'ignore' }
  )
}
function killTarget() {
  try {
    execSync('taskkill /FI "WINDOWTITLE eq PromptPairFillTarget" /F', {
      windowsHide: true,
      stdio: 'ignore'
    })
  } catch {
    /* ignore */
  }
}

app.whenReady().then(async () => {
  form = spawn(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.resolve('scripts/fill-target.ps1')],
    { stdio: 'ignore' }
  )
  await sleep(5000)

  const mainWin = BrowserWindow.getAllWindows().find((w) =>
    w.webContents.getURL().includes('index.html')
  )
  const palette = BrowserWindow.getAllWindows().find((w) =>
    w.webContents.getURL().includes('palette.html')
  )
  if (!mainWin || !palette) {
    console.error('✗ 主窗口或快速面板窗口缺失')
    killTarget()
    app.quit()
    return
  }

  try {
    mainWin.hide()
    activateTarget()
    await sleep(700)
    await mainWin.webContents.executeJavaScript("window.pp.quickPanelShow('search')")
    await sleep(600)
    const res = await palette.webContents.executeJavaScript(
      `window.pp.paletteFill(${JSON.stringify(fixture.id)}, 'full')`
    )
    check('填入返回已发送', res && res.ok && res.pasted === true, res)
    check('剪贴板是完整信息', clipboard.readText().includes('--sref'), clipboard.readText().slice(0, 40))
    await sleep(5000)
    const text = fs.existsSync(TARGET) ? fs.readFileSync(TARGET, 'utf8') : ''
    check('目标输入框收到正文', text.includes(String(fixture.positive).slice(0, 40)), text.slice(0, 50))
    check('目标输入框收到风格码', text.includes('--sref'), text.slice(-80))
  } catch (e) {
    failed++
    console.error('✗ 验收异常：', e)
  }

  killTarget()
  if (form) form.kill()
  console.log(failed ? `✗ 失败 ${failed} 项` : '✓ 全部通过')
  app.quit()
  setTimeout(() => process.exit(failed ? 1 : 0), 300)
})
