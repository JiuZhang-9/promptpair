/**
 * 0.21.0 验收：体验优化五项。
 *   1. Ctrl+B 侧栏开合：画布与卡片零位移、列数不变（侧栏为覆盖式抽屉）
 *   2. 点击画布底部仅露边的卡片：不滚动、不跳、不打开查看器
 *   3. 开机自启：旧配置迁移为默认「最小化到托盘」；设置页开关与默认值
 *   4. 底部悬浮栏：默认 115%，A− / A＋ 与设置滑杆可调，比例写入配置
 *   5. 详情右栏：模块顺序、负向默认折叠、MJ 专属参数条件显示、关联推荐大图
 *
 * 用法：node scripts/demo-seed.mjs && npm run build && npx electron scripts/verify-021.cjs
 * 只使用 .smoke/lib-021 与 .smoke/userdata-021，不碰真实库。
 */
const path = require('node:path')
const fs = require('node:fs')
const { app, BrowserWindow } = require('electron')

const OUT = path.resolve('build/shots-021')
const UD = path.resolve('.smoke/userdata-021')
const LIB = path.resolve('.smoke/lib-021')
const SRC_LIB = path.resolve('.smoke/lib')
fs.mkdirSync(OUT, { recursive: true })
fs.rmSync(UD, { recursive: true, force: true })
fs.rmSync(LIB, { recursive: true, force: true })
fs.mkdirSync(UD, { recursive: true })
fs.cpSync(SRC_LIB, LIB, { recursive: true })

// 故意不写 startupDefaultVersion / startMinimized=false，模拟 0.20.x 旧配置迁移
fs.writeFileSync(
  path.join(UD, 'config.json'),
  JSON.stringify(
    {
      libraryPath: LIB,
      theme: 'dark',
      thumbSize: 200,
      uiScale: 1,
      galleryLayout: 'grid',
      viewerPaneWidth: 480,
      sidebarCollapsed: false,
      launchAtLogin: false,
      startMinimized: false,
      minimizeToTray: false
    },
    null,
    2
  )
)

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
  await sleep(250)
  fs.writeFileSync(path.join(OUT, name + '.png'), (await win.webContents.capturePage()).toPNG())
  console.log('  · ' + name + '.png')
}
const js = (win, code) => win.webContents.executeJavaScript(code)

app.whenReady().then(async () => {
  await sleep(1900)
  const win = BrowserWindow.getAllWindows()[0]
  if (!win) {
    console.error('✗ 没有窗口')
    app.quit()
    return
  }
  try {
    win.webContents.setBackgroundThrottling(false)
    win.show()
    win.focus()
  } catch {
    /* ignore */
  }
  win.setSize(1440, 900)
  await sleep(700)
  try {
    for (let i = 0; i < 40; i++) {
      if (await js(win, `document.querySelectorAll('.card').length > 0`)) break
      await sleep(200)
    }

    console.log('\n→ 3. 开机自启默认行为')
    const cfg0 = await js(win, `window.pp.getConfig()`)
    check('旧配置迁移为默认最小化到托盘', cfg0.startMinimized === true && cfg0.startupDefaultVersion === 2, {
      startMinimized: cfg0.startMinimized,
      startupDefaultVersion: cfg0.startupDefaultVersion
    })
    const startupUI = await js(win, `(() => {
      document.querySelector('.tb-actions [title^="设置"]')?.click()
      return true
    })()`)
    await sleep(500)
    const startupInfo = await js(win, `(() => {
      const el = document.getElementById('set-startup')
      if (!el) return null
      const rows = [...el.querySelectorAll('.set-row')].map(r => ({
        text: r.textContent.replace(/\\s+/g, ' ').trim(),
        on: !!r.querySelector('.toggle-row.on'),
        disabled: !!r.querySelector('.toggle-row:disabled'),
        toggles: r.querySelectorAll('.toggle-row').length
      }))
      return { text: el.textContent, rows }
    })()`)
    const rowLaunch = startupInfo?.rows.find((r) => r.text.includes('开机自动启动'))
    const rowTray = startupInfo?.rows.find((r) => r.text.includes('启动后最小化到托盘'))
    check('设置页有开机自启开关', !!rowLaunch && rowLaunch.toggles === 1, rowLaunch)
    check('最小化到托盘默认开启', !!rowTray && rowTray.on === true, rowTray)
    const toggleRes = await js(win, `(() => {
      const row = [...document.querySelectorAll('#set-startup .set-row')].find(x => x.textContent.includes('开机自动启动'))
      row?.querySelector('.toggle-row')?.click()
      return true
    })()`)
    await sleep(450)
    const cfg1 = await js(win, `window.pp.getConfig()`)
    check('开启自启时同步启用最小化到托盘', toggleRes && cfg1.launchAtLogin === true && cfg1.startMinimized === true, cfg1.launchAtLogin)
    await js(win, `(() => {
      const row = [...document.querySelectorAll('#set-startup .set-row')].find(x => x.textContent.includes('开机自动启动'))
      row?.querySelector('.toggle-row')?.click()
      return true
    })()`)
    await sleep(450)
    const cfg2 = await js(win, `window.pp.getConfig()`)
    check('关闭自启保留托盘默认', cfg2.launchAtLogin === false && cfg2.startMinimized === true, {
      launchAtLogin: cfg2.launchAtLogin,
      startMinimized: cfg2.startMinimized
    })
    await shot(win, '021-01-settings')
    await js(win, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    await sleep(400)
    check('设置弹窗已关闭', (await js(win, `!document.querySelector('.overlay')`)) === true)

    console.log('\n→ 1. Ctrl+B 侧栏开合零位移')
    const metrics = () =>
      js(win, `(() => {
        const c = document.querySelector('.card')?.getBoundingClientRect()
        const g = document.querySelector('.gallery-wrap')?.getBoundingClientRect()
        const side = document.querySelector('.sidebar')
        const sr = side?.getBoundingClientRect()
        const cards = [...document.querySelectorAll('.card')].map(x => x.getBoundingClientRect())
        const after = sr ? cards.filter(r => r.left >= sr.right - 0.5).map(r => r.left) : []
        const sc = document.querySelector('.gallery-scroll')
        const scr = sc?.getBoundingClientRect()
        const maxRight = cards.length ? Math.max(...cards.map(r => r.right)) : 0
        return {
          x: c?.left ?? 0, y: c?.top ?? 0, w: c?.width ?? 0,
          gx: g?.left ?? 0, gw: g?.width ?? 0, iw: innerWidth,
          cols: document.querySelector('.vrow')?.children.length ?? 0,
          pos: side ? getComputedStyle(side).position : '',
          sideRight: sr?.right ?? 0,
          gap: after.length ? Math.min(...after) - (sr?.right ?? 0) : -1,
          straddle: sr ? cards.filter(r => r.left < sr.right - 0.5 && r.right > sr.right + 0.5).length : 0,
          rightPad: sc ? sc.clientWidth - (maxRight - scr.left) : -1
        }
      })()`)
    const m0 = await metrics()
    await js(win, `document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true, cancelable: true }))`)
    await sleep(500)
    const collapsed = await js(win, `document.querySelector('.main').classList.contains('sidebar-collapsed')`)
    const m1 = await metrics()
    check('Ctrl+B 收起侧栏', collapsed)
    check('侧栏为浮层抽屉（absolute）', m0.pos === 'absolute', m0.pos)
    check('画廊满宽铺在侧栏下方（无预留空白条）', Math.abs(m0.gx) <= 0.5 && Math.abs(m0.gw - m0.iw) <= 1, {
      gx: m0.gx, gw: m0.gw, iw: m0.iw
    })
    check('展开时侧栏不切半张卡片', m0.straddle === 0, { sideRight: m0.sideRight, straddle: m0.straddle })
    check('侧栏右缘与首张可见卡片无缝贴合（无空隙白条）', Math.abs(m0.gap) <= 0.5, {
      sideRight: m0.sideRight,
      gap: m0.gap
    })
    check('画廊铺满右侧（只剩 18px 内边距，无大块空白）', Math.abs(m0.rightPad - 18) <= 1.5, {
      rightPad: m0.rightPad
    })
    check('收起后卡片位置不变', Math.abs(m1.x - m0.x) <= 0.5 && Math.abs(m1.y - m0.y) <= 0.5, { m0, m1 })
    check('收起后卡片宽度不变', Math.abs(m1.w - m0.w) <= 0.5, { w0: m0.w, w1: m1.w })
    check('收起后画布位置与宽度不变', Math.abs(m1.gx - m0.gx) <= 0.5 && Math.abs(m1.gw - m0.gw) <= 0.5, { m0, m1 })
    check('收起后侧栏完全滑出、无左侧空白遮挡', m1.sideRight <= 0.5 && Math.abs(m1.gx) <= 0.5 && Math.abs(m1.gw - m1.iw) <= 1, {
      sideRight: m1.sideRight, gx: m1.gx, gw: m1.gw, iw: m1.iw
    })
    check('收起后列数不变（不重排）', m1.cols === m0.cols, { c0: m0.cols, c1: m1.cols })
    await shot(win, '021-02-sidebar-collapsed')
    await js(win, `document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true, cancelable: true }))`)
    await sleep(450)
    const m2 = await metrics()
    check('展开后卡片位置不变', Math.abs(m2.x - m0.x) <= 0.5 && Math.abs(m2.y - m0.y) <= 0.5 && m2.cols === m0.cols, { m0, m2 })

    console.log('\n→ 1b. 不同卡片宽度下侧栏仍然无缝对齐（不切卡 / 不留白条）')
    const alignments = await js(win, `(async () => {
      const sc = document.querySelector('.gallery-scroll')
      const wheel = (dy) => sc.dispatchEvent(new WheelEvent('wheel', { deltaY: dy, ctrlKey: true, bubbles: true, cancelable: true }))
      const sleep = (ms) => new Promise(r => setTimeout(r, ms))
      const measure = () => {
        const s = document.querySelector('.sidebar').getBoundingClientRect()
        const sc = document.querySelector('.gallery-scroll')
        const scr = sc.getBoundingClientRect()
        const cards = [...document.querySelectorAll('.card')].map(x => x.getBoundingClientRect())
        const vis = cards.filter(r => r.left >= s.right - 0.5)
        const maxRight = cards.length ? Math.max(...cards.map(r => r.right)) : 0
        return {
          thumb: Math.round(cards[0]?.width ?? 0),
          side: Math.round(s.right),
          gap: vis.length ? Math.round((Math.min(...vis.map(r => r.left)) - s.right) * 10) / 10 : null,
          straddle: cards.filter(r => r.left < s.right - 0.5 && r.right > s.right + 0.5).length,
          rightPad: Math.round((sc.clientWidth - (maxRight - scr.left)) * 10) / 10
        }
      }
      const out = []
      for (let i = 0; i < 4; i++) wheel(100)
      await sleep(300)
      for (let i = 0; i < 14; i++) {
        out.push(measure())
        wheel(-100)
        await sleep(260)
      }
      for (let i = 0; i < 9; i++) wheel(100)
      await sleep(500)
      return out
    })()`)
    const badAlign = alignments.filter((a) => a.gap == null || Math.abs(a.gap) > 0.5 || a.straddle !== 0)
    // 演示库只有 9 条：目标 120px 时列数 11 > 9，右侧空列属于「内容不够」，不算布局留白
    const badFill = alignments.filter((a) => a.thumb >= 130 && Math.abs(a.rightPad - 18) > 1.5)
    check('120–380px 全部卡片宽度都无缝贴合（14 档）', alignments.length === 14 && badAlign.length === 0, badAlign.slice(0, 4))
    check('120–380px 全部档位都铺满右侧（无大块空白）', badFill.length === 0, badFill.slice(0, 4))
    check('测试后缩略图恢复 200px（配置）', (await js(win, `window.pp.getConfig().then(c => c.thumbSize)`)) === 200, alignments[alignments.length - 1])
    await js(win, `document.querySelector('[title="瀑布流（按图片原始比例）"]')?.click()`)
    await sleep(450)
    const mm = await metrics()
    check('瀑布流也铺满右侧（rightPad≈18、侧栏无缝）', Math.abs(mm.rightPad - 18) <= 1.5 && Math.abs(mm.gap) <= 0.5 && mm.straddle === 0, mm)
    await js(win, `document.querySelector('[title="对齐网格"]')?.click()`)
    await sleep(350)

    // 露边卡片测试需要滚动：缩窄到 1040 后先把目标卡片调大（380），产生 3 行；测完恢复 200
    await js(win, `(async () => {
      const sc = document.querySelector('.gallery-scroll')
      for (let i = 0; i < 9; i++) sc.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, ctrlKey: true, bubbles: true, cancelable: true }))
      await new Promise(r => setTimeout(r, 450))
      return true
    })()`)
    console.log('\n→ 2. 点击底部露边卡片不滚动跳动')
    // 缩窄到最小窗宽 → 9 条演示记录排 3 行，出现可滚动区域，便于制造「底部仅露边卡片」
    win.setSize(1040, 900)
    await sleep(900)
    const partial = await js(win, `(() => {
      const sc = document.querySelector('.gallery-scroll')
      const scrollToPartial = () => {
        for (let k = 0; k < 40; k++) {
          const sr = sc.getBoundingClientRect()
          const hit = [...document.querySelectorAll('.card')].find(c => {
            const r = c.getBoundingClientRect()
            return r.top < sr.bottom - 24 && r.bottom > sr.bottom + 24
          })
          if (hit) return hit
          sc.scrollTop += 90
        }
        return null
      }
      const hit = scrollToPartial()
      if (!hit) return { ok: false }
      const r = hit.getBoundingClientRect()
      return { ok: true, id: hit.dataset.id, scrollTop: sc.scrollTop, x: r.left + r.width / 2, y: Math.min(r.top + 40, innerHeight - 40), top: r.top }
    })()`)
    check('找到底部仅露边的卡片', partial.ok && !!partial.id, partial)
    if (partial.ok) {
      await js(win, `document.querySelector('.card[data-id="${partial.id}"]')?.click()`)
      await sleep(450)
      const after = await js(win, `(() => {
        const sc = document.querySelector('.gallery-scroll')
        const c = document.querySelector('.card[data-id="${partial.id}"]')
        const r = c?.getBoundingClientRect()
        return {
          scrollTop: sc.scrollTop,
          top: r?.top ?? 0,
          sel: !!c?.classList.contains('sel'),
          viewer: !!document.querySelector('.viewer')
        }
      })()`)
      check('点击后滚动位置不变（不强行滚进视野）', Math.abs(after.scrollTop - partial.scrollTop) <= 1, {
        before: partial.scrollTop,
        after: after.scrollTop
      })
      check('点击后卡片位置不跳动', Math.abs(after.top - partial.top) <= 0.5, { before: partial.top, after: after.top })
      check('单击只选中不打开查看器', after.sel === true && after.viewer === false, after)
    }
    // 恢复 200px 卡片再测其它项
    await js(win, `(async () => {
      const sc = document.querySelector('.gallery-scroll')
      for (let i = 0; i < 9; i++) sc.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, ctrlKey: true, bubbles: true, cancelable: true }))
      await new Promise(r => setTimeout(r, 450))
      return true
    })()`)

    console.log('\n→ 4. 底部悬浮栏大小可调')
    win.setSize(1440, 900)
    await sleep(500)
    await sleep(350)
    const bar0 = await js(win, `(() => {
      const bar = document.querySelector('.batchbar')
      if (!bar) return null
      const cs = getComputedStyle(bar)
      const btn = bar.querySelector('.bb-btn')
      return {
        scale: cs.getPropertyValue('--bb-scale').trim(),
        font: btn ? getComputedStyle(btn).fontSize : '',
        btnH: btn ? Math.round(btn.getBoundingClientRect().height) : 0,
        pct: bar.querySelector('.bb-pct')?.textContent,
        hasSizeBtns: bar.querySelectorAll('.bb-size-btn').length
      }
    })()`)
    check('选中后出现底部悬浮栏', !!bar0, bar0)
    check('默认大小 115%', bar0 && bar0.scale === '1.15' && bar0.pct === '115%', bar0)
    check('栏内提供大小调节按钮', bar0 && bar0.hasSizeBtns === 2, bar0)
    const beforeBtnH = bar0?.btnH ?? 0
    await js(win, `document.querySelector('.bb-size-btn[data-bb-scale="up"]')?.click()`)
    await sleep(350)
    const bar1 = await js(win, `(() => {
      const bar = document.querySelector('.batchbar')
      const btn = bar?.querySelector('.bb-btn')
      return {
        scale: bar ? getComputedStyle(bar).getPropertyValue('--bb-scale').trim() : '',
        btnH: btn ? Math.round(btn.getBoundingClientRect().height) : 0,
        pct: bar?.querySelector('.bb-pct')?.textContent
      }
    })()`)
    const cfgBar = await js(win, `window.pp.getConfig()`)
    check('A＋ 放大并写入配置', Math.abs((cfgBar.batchBarScale ?? 0) - 1.2) < 0.001 && bar1.pct === '120%', {
      cfg: cfgBar.batchBarScale,
      bar: bar1
    })
    check('放大后按钮实际变高', bar1.btnH > beforeBtnH, { beforeBtnH, after: bar1.btnH })
    await js(win, `document.querySelector('.bb-size-btn[data-bb-scale="down"]')?.click()`)
    await sleep(260)
    await js(win, `document.querySelector('.bb-size-btn[data-bb-scale="down"]')?.click()`)
    await sleep(350)
    const cfgBar2 = await js(win, `window.pp.getConfig()`)
    check('A− 缩小并写入配置', Math.abs((cfgBar2.batchBarScale ?? 0) - 1.1) < 0.001, cfgBar2.batchBarScale)
    await js(win, `document.querySelector('.tb-actions [title^="设置"]')?.click()`)
    await sleep(450)
    const settingsBar = await js(win, `(() => {
      const el = document.getElementById('set-appearance')
      const inp = el?.querySelector('#batchbar-scale-input')
      return inp ? { min: inp.min, max: inp.max, value: inp.value } : null
    })()`)
    check('设置页有底部悬浮栏大小滑杆', !!settingsBar && settingsBar.min === '80' && settingsBar.max === '160' && Number(settingsBar.value) === 110, settingsBar)
    await js(win, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    await sleep(300)
    await shot(win, '021-03-batchbar')

    console.log('\n→ 5. 详情右栏模块与显示')
    await js(win, `(() => {
      document.querySelector('.batchbar .icon-btn')?.click()
      return true
    })()`)
    await sleep(250)
    // 用库里的 Midjourney 条目打开查看器
    const mjEntry = await js(win, `window.pp.getState().then(s => {
      const isMj = (m) => {
        const n = String(m || '').trim().toLowerCase().replace(/\\s+/g, ' ')
        return n === 'midjourney' || n === 'mj' || n.startsWith('midjourney ') || /^mj(\\s|$|[-_.])/.test(n)
      }
      const e = s.data.entries.find(x => isMj(x.params?.model) && x.assetIds.length > 0)
      return e ? { id: e.id, model: e.params.model } : null
    })`)
    check('演示库里有 Midjourney 条目', !!mjEntry, mjEntry)
    // 虚拟列表只渲染视口附近的卡片：确保目标卡片进入 DOM
    await js(win, `(() => {
      const sc = document.querySelector('.gallery-scroll')
      const t = document.querySelector('.card[data-id="${mjEntry.id}"]')
      if (t) { t.scrollIntoView({ block: 'center' }); return true }
      sc.scrollTop = 0
      return true
    })()`)
    await sleep(300)
    for (let i = 0; i < 20; i++) {
      if (await js(win, `!!document.querySelector('.card[data-id="${mjEntry.id}"]')`)) break
      await js(win, `document.querySelector('.gallery-scroll').scrollTop += 250`)
      await sleep(150)
    }
    await js(win, `document.querySelector('.card[data-id="${mjEntry.id}"]')?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }))`)
    for (let i = 0; i < 30; i++) {
      if (await js(win, `!!document.querySelector('.viewer-shell')`)) break
      await sleep(150)
    }
    await sleep(600)
    const v0 = await js(win, `(() => {
      const titles = [...document.querySelectorAll('.v-fold')].map(s => s.querySelector('h4')?.textContent?.trim())
      const state = Object.fromEntries([...document.querySelectorAll('.v-fold')].map(s => [
        s.querySelector('h4')?.textContent?.trim(),
        s.classList.contains('open')
      ]))
      const rel = document.querySelector('.v-rel')?.getBoundingClientRect()
      const relGrid = document.querySelector('.v-rel-grid')?.getBoundingClientRect()
      const pe = document.querySelector('.v-info .pe')
      const labels = [...document.querySelectorAll('.v-info .pe-field > span')].map(x => x.textContent.replace(/\\s+/g, ' ').trim())
      return {
        titles,
        state,
        hasRaw: !!document.querySelector('.v-info .pe-raw'),
        hasGeneric: !!document.querySelector('.v-info [data-pe-generic]'),
        labels,
        mjChips: document.querySelectorAll('.v-info .mj-copy-row .mj-chip').length,
        rel: rel ? { w: Math.round(rel.width), h: Math.round(rel.height) } : null,
        relGrid: relGrid ? { w: Math.round(relGrid.width) } : null,
        relImgs: document.querySelectorAll('.v-rel img').length,
        relCount: document.querySelectorAll('.v-rel').length
      }
    })()`)
    console.log('viewer:', JSON.stringify(v0))
    const expectedOrder = '提示词 → 生成参数 → 备注 → 负向提示词 → 标签和集合 → 关联推荐 → 产物文件与来源 → 配色分析'
    check('模块顺序符合要求', v0.titles.join(' → ') === expectedOrder, v0.titles.join(' → '))
    check('提示词 / 生成参数 / 关联推荐默认展开', v0.state['提示词'] === true && v0.state['生成参数'] === true && v0.state['关联推荐'] === true, v0.state)
    check('备注 / 负向提示词 / 标签和集合 / 产物 / 配色默认折叠', v0.state['备注'] === false && v0.state['负向提示词'] === false && v0.state['标签和集合'] === false && v0.state['产物文件与来源'] === false && v0.state['配色分析'] === false, v0.state)
    check('Midjourney 模型显示 MJ 专属模块', v0.hasRaw === true && v0.hasGeneric === false && v0.labels.some((x) => x.includes('版本')) && v0.labels.some((x) => x.includes('P 值')), v0.labels)
    check('Midjourney 模型显示 MJ 复制档位', v0.mjChips >= 3, v0.mjChips)
    check('关联推荐为大图卡片', v0.relCount > 0 && v0.relImgs > 0 && v0.rel && v0.rel.w >= 160 && v0.rel.h >= 110, v0.rel)
    await shot(win, '021-04-viewer-mj')

    // 展开负向提示词
    await js(win, `(() => {
      const btn = [...document.querySelectorAll('.v-fold-btn')].find(b => b.querySelector('h4')?.textContent?.trim() === '负向提示词')
      btn?.click()
      return true
    })()`)
    await sleep(300)
    const neg = await js(win, `(() => {
      const ta = document.querySelector('.v-info textarea[data-field="negative"]')
      return ta ? { rows: ta.rows, value: ta.value } : null
    })()`)
    check('负向提示词可展开并编辑', !!neg, neg)

    // 切换为非 Midjourney 模型：MJ 模块隐藏，通用参数显示
    await js(win, `document.querySelector('.v-info .mp-trigger')?.click()`)
    await sleep(300)
    const switched = await js(win, `(() => {
      const item = [...document.querySelectorAll('.mp-pop .mp-item')].find(x => x.dataset.model === 'Seedream')
      item?.click()
      return !!item
    })()`)
    await sleep(550)
    const v1 = await js(win, `(() => {
      return {
        model: document.querySelector('.v-info .mp-trigger .ellipsis')?.textContent,
        hasRaw: !!document.querySelector('.v-info .pe-raw'),
        hasGeneric: !!document.querySelector('.v-info [data-pe-generic]'),
        hasMjChips: !!document.querySelector('.v-info .mj-copy-row'),
        labels: [...document.querySelectorAll('.v-info .pe-field > span')].map(x => x.textContent.replace(/\\s+/g, ' ').trim())
      }
    })()`)
    check('可切换到非 Midjourney 模型', switched && v1.model === 'Seedream', v1.model)
    check('非 MJ 模型隐藏 MJ 专属参数', v1.hasRaw === false && v1.hasGeneric === true && v1.hasMjChips === false, v1)
    check('非 MJ 模型只显示通用参数', v1.labels.some((x) => x.includes('Seed')) && !v1.labels.some((x) => x.includes('版本')) && !v1.labels.some((x) => x.includes('P 值')) && !v1.labels.some((x) => x.includes('Sref')) && !v1.labels.some((x) => x.includes('Stylize')) && !v1.labels.some((x) => x.includes('Chaos')), v1.labels)
    await shot(win, '021-05-viewer-generic')

    check('渲染层无报错', errors.length === 0, errors.slice(0, 3))
  } catch (e) {
    failed++
    console.error('✗ 验收异常：', e)
  }
  console.log(failed ? `\n✗ 失败 ${failed} 项` : '\n✓ 全部通过')
  app.quit()
  setTimeout(() => process.exit(failed ? 1 : 0), 300)
})
