/**
 * 0.19.0 验收：详情页可拖分栏 / 折叠区 / 关联推荐 / 配色分析。
 * 用法：node scripts/demo-seed.mjs && npm run build && npx electron scripts/verify-019.cjs
 * 只改 .smoke/lib 与 .smoke/userdata，不碰真实素材库。
 */
const path = require('node:path')
const fs = require('node:fs')
const { app, BrowserWindow } = require('electron')

const OUT = path.resolve('build/shots-019')
const UD = path.resolve('.smoke/userdata')
fs.mkdirSync(OUT, { recursive: true })
fs.mkdirSync(UD, { recursive: true })
// 固定基线：上一次验收可能留下 570 / 660 的宽度
const cfgFile = path.join(UD, 'config.json')
if (fs.existsSync(cfgFile)) {
  try {
    const c = JSON.parse(fs.readFileSync(cfgFile, 'utf8'))
    c.viewerPaneWidth = 480
    fs.writeFileSync(cfgFile, JSON.stringify(c, null, 2))
  } catch {
    /* ignore */
  }
}

app.setPath('userData', UD)
const errors = []
app.on('browser-window-created', (_e, w) => {
  w.webContents.on('console-message', (_ev, level, message, line, source) => {
    if (level >= 2 && !message.includes('Security Warning')) {
      errors.push(message)
      console.log(`[renderer] ${message} (${String(source).split('/').pop()}:${line})`)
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
  await sleep(140)
  win.setSize(w, h)
  await sleep(420)
  const img = await win.webContents.capturePage()
  fs.writeFileSync(path.join(OUT, name + '.png'), img.toPNG())
  console.log('  · ' + name + '.png')
}

app.whenReady().then(async () => {
  await sleep(1700)
  const win = BrowserWindow.getAllWindows()[0]
  if (!win) {
    console.error('✗ 没有窗口')
    app.quit()
    return
  }
  win.setSize(1440, 900)
  await sleep(900)
  const js = (code) => win.webContents.executeJavaScript(code)

  try {
    // 等卡片真正挂载（库快照可能比窗口晚 1s 左右）
    for (let i = 0; i < 40; i++) {
      if (await js(`!!document.querySelector('.card')`)) break
      await sleep(200)
    }
    await js(`document.querySelector('.card')?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }))`)
    for (let i = 0; i < 30; i++) {
      if (await js(`!!document.querySelector('.viewer-shell')`)) break
      await sleep(200)
    }
    await sleep(700)

    const base = await js(`(() => {
      const shell = document.querySelector('.viewer-shell')
      const info = document.querySelector('.v-info')
      return {
        viewer: !!shell,
        infoW: Math.round(info?.getBoundingClientRect().width || 0),
        cols: shell ? getComputedStyle(shell).gridTemplateColumns : '',
        title: document.querySelector('.v-title-input')?.value,
        folds: [...document.querySelectorAll('.v-fold')].map(s => ({
          title: s.querySelector('h4')?.textContent?.trim(),
          open: s.classList.contains('open')
        })),
        bodies: document.querySelectorAll('.v-fold-body').length,
        related: document.querySelectorAll('.v-rel').length,
        relatedBox: (() => { const r = document.querySelector('.v-rel')?.getBoundingClientRect(); return r ? { w: Math.round(r.width), h: Math.round(r.height) } : null })(),
        relatedTitles: [...document.querySelectorAll('.v-rel-title')].slice(0, 3).map(e => e.textContent)
      }
    })()`)
    console.log('viewer:', JSON.stringify(base))
    check('查看器打开', base.viewer)
    check('默认右栏 480px', base.infoW >= 470 && base.infoW <= 500, base.infoW)
    const fold = Object.fromEntries(base.folds.map((f) => [f.title, f.open]))
    check(
      '模块顺序符合 0.21.0',
      base.folds.map((f) => f.title).join(' → ') ===
        '提示词 → 生成参数 → 备注 → 负向提示词 → 标签和集合 → 关联推荐 → 产物文件与来源 → 配色分析',
      base.folds.map((f) => f.title)
    )
    check('提示词默认展开', fold['提示词'] === true)
    check('生成参数紧随提示词默认展开', fold['生成参数'] === true)
    check('备注默认折叠', fold['备注'] === false)
    check('负向提示词默认折叠', fold['负向提示词'] === false)
    check('关联推荐默认展开', fold['关联推荐'] === true)
    check('产物文件默认折叠', fold['产物文件与来源'] === false)
    check('初始只渲染 3 个展开区', base.bodies === 3, base.bodies)
    check('有推荐结果', base.related > 0, base.related)
    check('关联推荐卡片已放大（大图卡）', !!base.relatedBox && base.relatedBox.w >= 160 && base.relatedBox.h >= 110, base.relatedBox)
    await shot(win, '019-01-viewer')

    // 拖分隔条：向右拖 90px（往左拖会加宽右栏）
    const drag = await js(`(() => {
      const sp = document.querySelector('.v-splitter')
      const before = Math.round(document.querySelector('.v-info').getBoundingClientRect().width)
      const r = sp.getBoundingClientRect()
      const cx = r.left + 3
      const cy = Math.round(r.top + r.height / 2)
      sp.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerId: 9, clientX: cx, clientY: cy }))
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 9, clientX: cx - 90, clientY: cy }))
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 9, clientX: cx - 90, clientY: cy }))
      return { before }
    })()`)
    await sleep(900)
    const afterDrag = await js(`Math.round(document.querySelector('.v-info').getBoundingClientRect().width)`)
    check('拖动后右栏变宽约 90px', afterDrag - drag.before >= 80, { before: drag.before, after: afterDrag })
    const cfg = JSON.parse(fs.readFileSync(path.join(UD, 'config.json'), 'utf8'))
    check('右栏宽度已写入配置', Math.abs(cfg.viewerPaneWidth - afterDrag) <= 2, cfg.viewerPaneWidth)
    await shot(win, '019-02-dragged')

    // 关联推荐跳转
    const jump = await js(`(() => {
      const before = document.querySelector('.v-title-input')?.value
      document.querySelector('.v-rel')?.click()
      return { before }
    })()`)
    await sleep(900)
    const afterJump = await js(`(() => ({
      title: document.querySelector('.v-title-input')?.value,
      related: document.querySelectorAll('.v-rel').length
    }))()`)
    check('点击推荐跳转详情', afterJump.title && afterJump.title !== jump.before, {
      before: jump.before,
      after: afterJump.title
    })
    check('跳转后推荐重新计算', afterJump.related > 0, afterJump.related)

    // 展开标签和集合
    const metaClick = await js(`(() => {
      const btn = [...document.querySelectorAll('.v-fold-btn')].find(b => b.querySelector('h4')?.textContent?.includes('标签和集合'))
      btn?.click()
      return { clicked: !!btn }
    })()`)
    await sleep(400)
    const meta = await js(`(() => {
      const btn = [...document.querySelectorAll('.v-fold-btn')].find(b => b.querySelector('h4')?.textContent?.includes('标签和集合'))
      const sec = btn?.closest('.v-fold')
      return { open: !!sec?.classList.contains('open'), tags: sec?.querySelectorAll('.v-pillbtn').length || 0, body: !!sec?.querySelector('.v-fold-body') }
    })()`)
    check('标签和集合可展开', metaClick.clicked && meta.open && meta.body, meta)
    check('展开后能看到标签', meta.tags > 0, meta.tags)

    // 配置折叠
    const paletteBefore = await js(`(() => {
      const btn = [...document.querySelectorAll('.v-fold-btn')].find(b => b.querySelector('h4')?.textContent?.includes('配色分析'))
      btn?.scrollIntoView({ block: 'center' })
      btn?.click()
      return { clicked: !!btn }
    })()`)
    await sleep(1800)
    const palette = await js(`(() => ({
      swatches: document.querySelectorAll('.v-swatch').length,
      stats: [...document.querySelectorAll('.v-stat')].map(e => e.textContent.replace(/\\s+/g, ' ').trim()),
      actions: [...document.querySelectorAll('.v-palette-actions button')].map(b => b.textContent.trim()),
      note: document.querySelector('.v-palette-note')?.textContent?.replace(/\\s+/g, ' ').trim()
    }))()`)
    console.log('palette:', JSON.stringify(palette))
    check('配色分析已展开', paletteBefore.clicked)
    check('取到 6 个主色', palette.swatches === 6, palette.swatches)
    check('四项统计齐全', palette.stats.length === 4, palette.stats)
    check('有复制 / 导出入口', palette.actions.length === 2, palette.actions)
    check('LUT 说明写明统计生成', /不是还原原始 LUT/.test(palette.note || ''), palette.note)
    await js(`document.querySelector('.v-scroll')?.scrollTo({ top: 100000 })`)
    await sleep(350)
    await shot(win, '019-03-palette')

    check('渲染层无报错', errors.length === 0, errors.slice(0, 3))
  } catch (e) {
    failed++
    console.error('✗ 验收异常：', e)
  }

  console.log(failed ? `✗ 失败 ${failed} 项` : '✓ 全部通过')
  app.quit()
  setTimeout(() => process.exit(failed ? 1 : 0), 300)
})
