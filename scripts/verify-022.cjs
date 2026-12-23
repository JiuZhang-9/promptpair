/**
 * 0.22.0 / 0.22.2 / 0.22.3 验收：
 *   1. 左侧栏拖拽 / 方向键调宽，持久化，双击恢复自动
 *   2. 侧栏分区与分组逐个折叠；风格 / 标签、集合的模糊搜索与高亮
 *   3. 底部操作托盘（提亮实色底 / 头部缩略图与计数 / 大号磁贴 / 无渐变导出块）+ 选中卡片强调色
 *   3b. 托盘材质：默认磨砂玻璃 30%、不透明禁用透度、半透明与磨砂玻璃共享透度并持久化
 *   4. 全局微交互动效（托盘弹入 / 右键菜单 / 选中弹入 / 按钮 press）
 *   5. 卡片右键菜单「复制图片」写入系统剪贴板
 *
 * 用法：node scripts/demo-seed.mjs && npm run build && npx electron scripts/verify-022.cjs
 * 只改 .smoke/lib 与 .smoke/userdata-022，不碰真实库。
 */
const path = require('node:path')
const fs = require('node:fs')
const { app, BrowserWindow, clipboard } = require('electron')

const OUT = path.resolve('build/shots-022')
const UD = path.resolve('.smoke/userdata-022')
const LIB_DIR = path.resolve('.smoke/lib')
const LIB = path.join(LIB_DIR, 'library.json')
fs.mkdirSync(OUT, { recursive: true })
fs.rmSync(UD, { recursive: true, force: true })
fs.mkdirSync(UD, { recursive: true })

if (!fs.existsSync(LIB)) {
  console.error('✗ 找不到 .smoke/lib/library.json，请先运行：node scripts/demo-seed.mjs')
  process.exit(1)
}
const lib = JSON.parse(fs.readFileSync(LIB, 'utf8'))
const now = new Date().toISOString()

// 造大数据量：风格 900 + 要素 400 个标签、100 个集合
if (!lib.tagGroups.some((g) => g.id === 'g-big-style')) {
  lib.tagGroups.push(
    { id: 'g-big-style', name: '风格', color: '#9a9aa2', order: 0 },
    { id: 'g-big-elem', name: '要素', color: '#8a8a92', order: 1 }
  )
  const styleNames = [
    '现代都市·电影人文',
    '东方赛博·武侠朋克',
    '科幻·赛博城市',
    '国风暗黑·志怪恐怖',
    '赛博朋克雨夜',
    '胶片人像·暖调',
    '极简产品摄影',
    '水墨山水·留白',
    '蒸汽波·霓虹复古',
    '暗黑奇幻·史诗',
    '电影感夜景·霓虹',
    '日系清透·生活流'
  ]
  const allIds = []
  for (let i = 0; i < 900; i++) {
    const id = `big-style-${i}`
    const name = i < styleNames.length ? styleNames[i] : `风格样本 ${String(i).padStart(3, '0')}`
    lib.tags.push({ id, name, groupId: 'g-big-style' })
    allIds.push(id)
  }
  for (let i = 0; i < 400; i++) {
    const id = `big-elem-${i}`
    lib.tags.push({ id, name: `构图元素 ${String(i).padStart(3, '0')}`, groupId: 'g-big-elem' })
    allIds.push(id)
  }
  const e0 = lib.entries[0]
  e0.tagIds = [...new Set([...(e0.tagIds || []), ...allIds])]
  const collIds = new Set(lib.collections.map((c) => c.name))
  for (let i = 0; i < 100; i++) {
    let name
    if (i === 0) name = '赛博朋克·霓虹合集'
    else if (i === 1) name = '电影感·夜景合集'
    else if (i === 2) name = 'MJ码图·风格设定'
    else name = `批量集合 ${String(i).padStart(3, '0')}`
    if (collIds.has(name)) continue
    lib.collections.push({
      id: `big-coll-${i}`,
      name,
      color: '#c7c7cc',
      createdAt: now
    })
  }
  fs.writeFileSync(LIB, JSON.stringify(lib, null, 2))
}

fs.writeFileSync(
  path.join(UD, 'config.json'),
  JSON.stringify(
    {
      libraryPath: LIB_DIR,
      theme: 'dark',
      thumbSize: 200,
      uiScale: 1,
      galleryLayout: 'grid',
      sidebarCollapsed: false,
      startupDefaultVersion: 2,
      startMinimized: true,
      minimizeToTray: false,
      viewerPaneWidth: 480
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
  await sleep(300)
  fs.writeFileSync(path.join(OUT, name + '.png'), (await win.webContents.capturePage()).toPNG())
  console.log('  · ' + name + '.png')
}
const js = (win, code) => win.webContents.executeJavaScript(code)
async function setInput(win, selector, value) {
  await js(
    win,
    `(() => {
      const el = document.querySelector(${JSON.stringify(selector)})
      if (!el) return false
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)})
      el.dispatchEvent(new Event('input', { bubbles: true }))
      return true
    })()`
  )
  await sleep(380)
}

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
  await sleep(800)
  try {
    for (let i = 0; i < 50; i++) {
      if (await js(win, `document.querySelectorAll('.card').length > 0`)) break
      await sleep(200)
    }

    console.log('\n→ 2. 侧栏分区 / 分组折叠 + 模糊搜索')
    const base = await js(win, `(() => {
      const tagSec = document.querySelector('.sb-search[data-sidebar-search="搜索风格和标签"]')
      const collSec = document.querySelector('.sb-search[data-sidebar-search="搜索集合"]')
      const styleGroup = document.querySelector('[data-tag-group="g-big-style"]')
      const elemGroup = document.querySelector('[data-tag-group="g-big-elem"]')
      return {
        tagSearch: !!tagSec,
        collSearch: !!collSec,
        styleCollapsed: !!styleGroup && !styleGroup.querySelector('.tag-list'),
        elemCollapsed: !!elemGroup && !elemGroup.querySelector('.tag-list'),
        styleCount: styleGroup?.querySelector('.tag-group-name em')?.textContent,
        collRows: document.querySelectorAll('.sb-section .nav-item[data-coll]').length
      }
    })()`)
    check('侧栏风格/标签搜索框存在', base.tagSearch, base)
    check('侧栏集合搜索框存在', base.collSearch, base)
    check('大风格分组默认折叠、独立折叠', base.styleCollapsed && base.elemCollapsed, base)
    check('集合默认只显示前 12 个（不铺开 100 个）', base.collRows === 12, base.collRows)

    // 单独展开一个分组，另一个保持折叠
    await js(win, `document.querySelector('[data-tag-group="g-big-style"] .tag-group-name')?.click()`)
    await sleep(300)
    const expanded = await js(win, `(() => {
      const s = document.querySelector('[data-tag-group="g-big-style"]')
      const e = document.querySelector('[data-tag-group="g-big-elem"]')
      return {
        styleOpen: !!s?.querySelector('.tag-list'),
        styleShown: s?.querySelectorAll('.tagchip').length,
        loadMore: !!s?.querySelector('.sb-loadmore'),
        elemOpen: !!e?.querySelector('.tag-list')
      }
    })()`)
    check('点击分组单独展开（其余保持折叠）', expanded.styleOpen && !expanded.elemOpen, expanded)
    check('大分组只渲染前 60 个 + 显示更多', expanded.styleShown === 60 && expanded.loadMore, expanded)
    await shot(win, '022-01-sidebar-expanded')

    // 模糊搜索：去标点连续匹配
    await setInput(win, '.sb-search[data-sidebar-search="搜索风格和标签"] input', '现代都市电影')
    let t = await js(win, `(() => {
      const chips = [...document.querySelectorAll('.tag-group .tagchip')].map(x => x.textContent.replace(/\\d+$/, '').trim())
      return {
        chips: chips.slice(0, 8),
        marks: document.querySelectorAll('.tag-group .tagchip .fz-hit').length,
        meta: document.querySelector('.sb-search-meta')?.textContent || '',
        empty: !!document.querySelector('.sb-empty')
      }
    })()`)
    check('模糊搜索：去标点「现代都市电影」命中', t.chips.includes('现代都市·电影人文'), t)
    check('命中结果高亮 + 显示命中数', t.marks > 0 && t.meta.includes('找到'), t)

    // 中文子序列
    await setInput(win, '.sb-search[data-sidebar-search="搜索风格和标签"] input', '现都')
    t = await js(win, `[...document.querySelectorAll('.tag-group .tagchip')].map(x => x.textContent.replace(/\\d+$/, '').trim())`)
    check('中文子序列「现都」命中「现代都市·电影人文」', t.includes('现代都市·电影人文'), t.slice(0, 5))

    // 空格分词
    await setInput(win, '.sb-search[data-sidebar-search="搜索风格和标签"] input', '赛博 城市')
    t = await js(win, `[...document.querySelectorAll('.tag-group .tagchip')].map(x => x.textContent.replace(/\\d+$/, '').trim())`)
    check('空格分词「赛博 城市」命中「科幻·赛博城市」', t.includes('科幻·赛博城市'), t.slice(0, 5))

    await setInput(win, '.sb-search[data-sidebar-search="搜索风格和标签"] input', '不存在的风格xyz')
    t = await js(win, `({ empty: !!document.querySelector('.sb-empty'), chips: document.querySelectorAll('.tag-group .tagchip').length })`)
    check('无结果时有明确空态', t.empty && t.chips === 0, t)
    await shot(win, '022-02-tag-search')

    // 清除搜索
    await js(win, `document.querySelector('.sb-search[data-sidebar-search="搜索风格和标签"] .sb-search-clear')?.click()`)
    await sleep(350)
    t = await js(win, `(() => {
      const inp = document.querySelector('.sb-search[data-sidebar-search="搜索风格和标签"] input')
      const s = document.querySelector('[data-tag-group="g-big-style"]')
      return { value: inp?.value, collapsed: !!s && !s.querySelector('.tag-list') }
    })()`)
    check('清除搜索回到折叠态', t.value === '' && t.collapsed, t)

    // 集合模糊搜索
    await setInput(win, '.sb-search[data-sidebar-search="搜索集合"] input', '赛博 合集')
    t = await js(win, `(() => {
      const rows = [...document.querySelectorAll('.nav-item[data-coll]')].map(x => x.querySelector('.nav-label')?.textContent?.trim())
      return { rows, marks: document.querySelectorAll('.nav-item[data-coll] .fz-hit').length, meta: document.querySelector('.sb-search-meta')?.textContent || '' }
    })()`)
    check('集合模糊搜索「赛博 合集」命中', t.rows.includes('赛博朋克·霓虹合集'), t)
    check('集合结果高亮与计数', t.marks > 0 && t.meta.includes('找到'), t)
    await js(win, `document.querySelector('.sb-search[data-sidebar-search="搜索集合"] .sb-search-clear')?.click()`)
    await sleep(350)

    // 视图区块折叠
    await js(win, `(() => {
      const sec = [...document.querySelectorAll('.sb-section')].find(s => (s.querySelector('.sb-title')?.textContent || '').trim() === '视图')
      sec?.querySelector('.sb-title')?.click()
      return true
    })()`)
    await sleep(300)
    const viewFolded = await js(win, `(() => {
      const sec = [...document.querySelectorAll('.sb-section')].find(s => (s.querySelector('.sb-title')?.textContent || '').trim() === '视图')
      return !sec?.querySelector('.sb-body')
    })()`)
    await js(win, `(() => {
      const sec = [...document.querySelectorAll('.sb-section')].find(s => (s.querySelector('.sb-title')?.textContent || '').trim() === '视图')
      sec?.querySelector('.sb-title')?.click()
      return true
    })()`)
    await sleep(300)
    const viewReopened = await js(win, `(() => {
      const sec = [...document.querySelectorAll('.sb-section')].find(s => (s.querySelector('.sb-title')?.textContent || '').trim() === '视图')
      return !!sec?.querySelector('.sb-body')
    })()`)
    check('视图分区可单独折叠 / 再展开', viewFolded && viewReopened, { viewFolded, viewReopened })

    console.log('\n→ 1. 左侧栏宽度拖拽 / 键盘 / 双击复位')
    const beforeSide = await js(win, `(() => {
      const s = document.querySelector('.sidebar').getBoundingClientRect()
      const c = document.querySelector('.card').getBoundingClientRect()
      return { w: Math.round(s.width), x: c.left, y: c.top, cw: c.width }
    })()`)
    const drag = await js(win, `(() => {
      const h = document.querySelector('[data-sidebar-resize]')
      if (!h) return false
      const r = h.getBoundingClientRect()
      const x = r.left + r.width / 2
      const y = r.top + 200
      h.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerId: 7, clientX: x, clientY: y }))
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 7, clientX: x + 84, clientY: y }))
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 7, clientX: x + 84, clientY: y }))
      return true
    })()`)
    await sleep(500)
    const afterSide = await js(win, `(() => {
      const s = document.querySelector('.sidebar').getBoundingClientRect()
      const c = document.querySelector('.card').getBoundingClientRect()
      return { w: Math.round(s.width), x: c.left, y: c.top, cw: c.width }
    })()`)
    const cfgW = await js(win, `window.pp.getConfig()`)
    check('拖动侧栏把手调整宽度', drag && afterSide.w - beforeSide.w >= 70, { beforeSide, afterSide })
    check('拖动宽度写入配置', Math.abs((cfgW.sidebarWidth ?? 0) - afterSide.w) <= 1, cfgW.sidebarWidth)
    check('拖宽侧栏不改变卡片位置', Math.abs(afterSide.x - beforeSide.x) <= 0.5 && Math.abs(afterSide.y - beforeSide.y) <= 0.5, { beforeSide, afterSide })
    await shot(win, '022-03-sidebar-resized')

    await js(win, `document.querySelector('[data-sidebar-resize]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }))`)
    await sleep(450)
    const afterKey = await js(win, `({ w: Math.round(document.querySelector('.sidebar').getBoundingClientRect().width), cfg: null })`)
    const cfgKey = await js(win, `window.pp.getConfig()`)
    check('方向键微调侧栏宽度（-24px）', afterSide.w - afterKey.w === 24 && Math.abs(cfgKey.sidebarWidth - afterKey.w) <= 1, { afterKey, cfg: cfgKey.sidebarWidth })

    await js(win, `(() => {
      const h = document.querySelector('[data-sidebar-resize]')
      h?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }))
      return true
    })()`)
    await sleep(550)
    const afterReset = await js(win, `({ w: Math.round(document.querySelector('.sidebar').getBoundingClientRect().width), cfg: null })`)
    const cfgReset = await js(win, `window.pp.getConfig()`)
    check('双击把手恢复自动宽度', cfgReset.sidebarWidth == null && afterReset.w !== afterKey.w, {
      afterReset,
      sidebarWidth: cfgReset.sidebarWidth
    })

    console.log('\n→ 3/4. 底部操作托盘、选中态与动效')
    await js(win, `document.querySelector('.card')?.click()`)
    await sleep(450)
    const style = await js(win, `(() => {
      const bar = document.querySelector('.batchbar')
      const sel = document.querySelector('.card.sel')
      if (!bar || !sel) return null
      const bcs = getComputedStyle(bar)
      const count = bar.querySelector('.bb-count b')
      const exportBtn = bar.querySelector('.bb-btn.accent')
      const btn = bar.querySelector('.bb-btn')
      const tile = bar.querySelector('.bb-tile')
      const r = bar.getBoundingClientRect()
      const scale = Number(getComputedStyle(bar).getPropertyValue('--bb-scale')) || 1
      return {
        material: bar.dataset.bbMaterial,
        transparency: bar.dataset.bbTransparency,
        alpha: getComputedStyle(bar).getPropertyValue('--tray-alpha').trim(),
        bg: bcs.backgroundColor,
        bgImage: bcs.backgroundImage,
        backdrop: bcs.backdropFilter || bcs.webkitBackdropFilter,
        color: bcs.color,
        radius: parseFloat(bcs.borderTopLeftRadius),
        tileBg: tile ? getComputedStyle(tile).backgroundColor : '',
        countBg: count ? getComputedStyle(count).backgroundImage : '',
        countColor: count ? getComputedStyle(count).color : '',
        exportBg: exportBtn ? getComputedStyle(exportBtn).backgroundColor : '',
        exportBgImage: exportBtn ? getComputedStyle(exportBtn).backgroundImage : '',
        exportColor: exportBtn ? getComputedStyle(exportBtn).color : '',
        exportBorder: exportBtn ? getComputedStyle(exportBtn).borderColor : '',
        tiles: bar.querySelectorAll('.bb-tile').length,
        tileH: tile ? Math.round(tile.getBoundingClientRect().height) : 0,
        grip: !!bar.querySelector('.bb-grip'),
        thumbs: bar.querySelectorAll('.bb-thumbs img, .bb-thumb-ph').length,
        title: bar.querySelector('.bb-count')?.textContent || '',
        sub: bar.querySelector('.bb-sub')?.textContent || '',
        width: Math.round(r.width),
        expectedW: Math.round(Math.min(760 * scale, innerWidth - 32)),
        bottomGap: Math.round(innerHeight - r.bottom),
        selShadow: getComputedStyle(sel).boxShadow,
        selBorder: getComputedStyle(sel).borderColor,
        barAnim: bcs.animationName,
        selAnim: getComputedStyle(sel).animationName,
        btnTrans: btn ? getComputedStyle(btn).transitionProperty : ''
      }
    })()`)
    check(
      '默认磨砂玻璃 30%：透底底色 + 模糊 + 无渐变/纯白',
      style &&
        style.material === 'glass' &&
        style.transparency === '30' &&
        style.alpha === '0.7' &&
        style.bg === 'rgba(39, 45, 60, 0.7)' &&
        style.bgImage === 'none' &&
        style.backdrop.includes('blur(24px)') &&
        style.color === 'rgb(248, 250, 255)' &&
        style.radius >= 16,
      style
    )
    check(
      '磨砂玻璃磁贴为半透明白叠层',
      style && style.tileBg.startsWith('rgba(255, 255, 255'),
      style
    )
    check(
      '托盘头部包含握柄、已选缩略图与计数',
      style && style.grip && style.thumbs >= 1 && style.title.includes('已选择 1 条记录') && style.sub.includes('批量操作'),
      style
    )
    check(
      '操作区为磁贴布局（默认 7 项以上）',
      style && style.tiles >= 7 && style.tileH >= 70,
      style
    )
    check(
      '导出磁贴使用软强调色块（无渐变）',
      style &&
        style.countBg === 'none' &&
        style.countColor === 'rgb(219, 230, 255)' &&
        style.exportBg === 'rgba(126, 166, 255, 0.23)' &&
        style.exportBgImage === 'none' &&
        style.exportColor === 'rgb(219, 230, 255)' &&
        style.exportBorder.includes('156, 187, 255'),
      style
    )
    check(
      '托盘尺寸随 --bb-scale、居中悬浮不贴边',
      style && Math.abs(style.width - style.expectedW) <= 2 && style.bottomGap === 16,
      style
    )
    check('选中卡片使用强调色描边与光晕', style && style.selBorder === 'rgb(122, 162, 255)' && style.selShadow.includes('122, 162, 255'), style)
    check('托盘 / 选中卡片 / 磁贴具备动效', style && style.barAnim.includes('bbIn') && style.selAnim.includes('cardSel') && style.btnTrans.includes('scale'), style)
    await shot(win, '022-04-batchbar-bright')

    console.log('\n→ 3b. 0.22.3 托盘材质与共享透度')
    await js(win, `document.querySelector('.tb-actions [title^="设置"]')?.click()`)
    await sleep(420)
    await js(win, `(() => {
      const b = [...document.querySelectorAll('.settings-nav button')].find(x => x.textContent.trim() === '外观')
      b?.click()
      return !!b
    })()`)
    await sleep(320)
    const materialUi = await js(win, `(() => {
      const opts = [...document.querySelectorAll('#set-appearance [data-bb-material-option]')].map(b => ({
        v: b.dataset.bbMaterialOption,
        text: b.textContent.trim(),
        on: b.classList.contains('on')
      }))
      const input = document.querySelector('#batchbar-transparency-input')
      return {
        opts,
        slider: input ? { value: input.value, min: input.min, max: input.max, disabled: input.disabled } : null
      }
    })()`)
    check(
      '设置页提供三种托盘材质，默认磨砂玻璃',
      materialUi.opts.length === 3 &&
        materialUi.opts.find((o) => o.v === 'glass')?.on === true &&
        materialUi.opts.map((o) => o.text).join('/') === '不透明/磨砂玻璃/半透明',
      materialUi
    )
    check(
      '透度滑杆默认 30%（20–80）且可调',
      materialUi.slider &&
        materialUi.slider.value === '30' &&
        materialUi.slider.min === '20' &&
        materialUi.slider.max === '80' &&
        !materialUi.slider.disabled,
      materialUi.slider
    )
    await js(win, `document.querySelector('#set-appearance [data-bb-material-option="opaque"]')?.click()`)
    await sleep(350)
    const opaque = await js(win, `(() => {
      const bar = document.querySelector('.batchbar')
      const cs = getComputedStyle(bar)
      const s = document.querySelector('#batchbar-transparency-input')
      return {
        material: bar?.dataset.bbMaterial,
        bg: cs.backgroundColor,
        bgImage: cs.backgroundImage,
        backdrop: cs.backdropFilter || cs.webkitBackdropFilter,
        color: cs.color,
        alpha: getComputedStyle(bar).getPropertyValue('--tray-alpha').trim(),
        tileBg: getComputedStyle(bar.querySelector('.bb-tile')).backgroundColor,
        sliderDisabled: !!s?.disabled
      }
    })()`)
    check(
      '不透明模式：实色提亮托盘 + 无模糊 + 禁用透度',
      opaque &&
        opaque.material === 'opaque' &&
        opaque.bg === 'rgb(39, 45, 60)' &&
        opaque.bgImage === 'none' &&
        opaque.backdrop === 'none' &&
        opaque.alpha === '1' &&
        opaque.tileBg === 'rgb(51, 58, 75)' &&
        opaque.sliderDisabled,
      opaque
    )
    await js(win, `document.querySelector('#set-appearance [data-bb-material-option="translucent"]')?.click()`)
    await sleep(350)
    const tr30 = await js(win, `(() => {
      const bar = document.querySelector('.batchbar')
      const cs = getComputedStyle(bar)
      const s = document.querySelector('#batchbar-transparency-input')
      return {
        material: bar?.dataset.bbMaterial,
        bg: cs.backgroundColor,
        backdrop: cs.backdropFilter || cs.webkitBackdropFilter,
        sliderDisabled: !!s?.disabled
      }
    })()`)
    check(
      '半透明模式：共用 30% 透度 + 不模糊',
      tr30 &&
        tr30.material === 'translucent' &&
        tr30.bg === 'rgba(39, 45, 60, 0.7)' &&
        !tr30.backdrop.includes('blur') &&
        !tr30.sliderDisabled,
      tr30
    )
    await setInput(win, '#batchbar-transparency-input', '60')
    await sleep(350)
    const tr60 = await js(win, `(() => {
      const bar = document.querySelector('.batchbar')
      const cs = getComputedStyle(bar)
      return {
        bg: cs.backgroundColor,
        alpha: getComputedStyle(bar).getPropertyValue('--tray-alpha').trim(),
        data: bar.dataset.bbTransparency,
        backdrop: cs.backdropFilter || cs.webkitBackdropFilter
      }
    })()`)
    const cfgTr = await js(win, `window.pp.getConfig()`)
    check(
      '调整透度到 60% 写入配置并改变半透明底色',
      cfgTr.batchBarMaterial === 'translucent' &&
        cfgTr.batchBarTransparency === 60 &&
        tr60.bg === 'rgba(39, 45, 60, 0.4)' &&
        tr60.alpha === '0.4' &&
        tr60.data === '60',
      { tr60, material: cfgTr.batchBarMaterial, transparency: cfgTr.batchBarTransparency }
    )
    await js(win, `document.querySelector('#set-appearance [data-bb-material-option="glass"]')?.click()`)
    await sleep(350)
    const gl60 = await js(win, `(() => {
      const bar = document.querySelector('.batchbar')
      const cs = getComputedStyle(bar)
      const s = document.querySelector('#batchbar-transparency-input')
      return {
        material: bar?.dataset.bbMaterial,
        bg: cs.backgroundColor,
        backdrop: cs.backdropFilter || cs.webkitBackdropFilter,
        sliderValue: s?.value,
        alpha: getComputedStyle(bar).getPropertyValue('--tray-alpha').trim()
      }
    })()`)
    check(
      '切回磨砂玻璃沿用同一 60% 透度并恢复模糊',
      gl60 &&
        gl60.material === 'glass' &&
        gl60.bg === 'rgba(39, 45, 60, 0.4)' &&
        gl60.backdrop.includes('blur') &&
        gl60.sliderValue === '60' &&
        gl60.alpha === '0.4',
      gl60
    )
    await setInput(win, '#batchbar-transparency-input', '30')
    await sleep(300)
    await js(win, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    await sleep(320)
    const cfgMatReset = await js(win, `window.pp.getConfig()`)
    check(
      '恢复磨砂玻璃 30% 并关闭设置',
      cfgMatReset.batchBarMaterial === 'glass' && cfgMatReset.batchBarTransparency === 30,
      { material: cfgMatReset.batchBarMaterial, transparency: cfgMatReset.batchBarTransparency }
    )

    console.log('\n→ 5. 右键菜单「复制图片」')
    clipboard.clear()
    const ctx = await js(win, `(() => {
      const c = document.querySelector('.card')
      const r = c.getBoundingClientRect()
      c.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 30, clientY: r.top + 30 }))
      return true
    })()`)
    await sleep(350)
    const menu = await js(win, `(() => {
      const b = document.querySelector('[data-ctx-copy-image]')
      return b ? { exists: true, disabled: b.disabled, text: b.textContent.trim(), menuAnim: getComputedStyle(b.closest('.ctx-menu')).animationName } : { exists: false }
    })()`)
    check('卡片右键菜单出现「复制图片」', ctx && menu.exists && !menu.disabled && menu.text.includes('复制图片'), menu)
    check('右键菜单有弹入动效', menu.exists && menu.menuAnim.includes('ctxIn'), menu)
    await js(win, `document.querySelector('[data-ctx-copy-image]')?.click()`)
    await sleep(700)
    const clipOk = !clipboard.readImage().isEmpty()
    const toastText = await js(win, `document.querySelector('.toast')?.textContent || ''`)
    check('点击后图片写入系统剪贴板', clipOk, { clipOk, toastText })
    check('有「已复制图片」反馈', toastText.includes('已复制图片'), toastText)

    check('渲染层无报错', errors.length === 0, errors.slice(0, 3))
  } catch (e) {
    failed++
    console.error('✗ 验收异常：', e)
  }
  console.log(failed ? `\n✗ 失败 ${failed} 项` : '\n✓ 0.22.3 / 0.22.2 / 0.22.0 相关验收全部通过')
  app.quit()
  setTimeout(() => process.exit(failed ? 1 : 0), 300)
})
