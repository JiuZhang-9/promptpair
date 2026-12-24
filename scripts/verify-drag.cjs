/**
 * 0.22.4 验收：任意位置框选 + Alt 拖出提示词
 *   1. 普通左键从卡片上直接拖 → 框选（跨多张卡），松手保留选中
 *   2. 按住 Alt：卡片挂 alt-draggable / draggable，提示「拖出提示词」，hover 提示可见
 *   3. Alt + 左键拖单张卡片 → text/plain 为该条提示词正文，附内部标记与拖影
 *   4. 多选后拖已选卡片 → 一次带出全部已选提示词（空行分隔，拖影标条数）；拖未选卡片只带这一张
 *   5. 卡片按钮不触发拖出；Alt 松开复位；内部拖拽拖回画廊不误触发导入/Toast
 *
 * 用法：node scripts/demo-seed.mjs && npm run build && npx electron scripts/verify-drag.cjs
 * 只改 .smoke/userdata-drag，不碰真实库。
 */
const path = require('node:path')
const fs = require('node:fs')
const { app, BrowserWindow } = require('electron')

const ROOT = path.resolve('.')
const UD = path.resolve('.smoke/userdata-drag')
const LIB_DIR = path.resolve('.smoke/lib')
const OUT = path.resolve('build/shots-drag')
fs.rmSync(UD, { recursive: true, force: true })
fs.rmSync(OUT, { recursive: true, force: true })
fs.mkdirSync(UD, { recursive: true })
fs.mkdirSync(OUT, { recursive: true })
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
const js = (win, code) => win.webContents.executeJavaScript(code)
async function shot(win, name) {
  await sleep(300)
  fs.writeFileSync(path.join(OUT, name + '.png'), (await win.webContents.capturePage()).toPNG())
  console.log('  · ' + name + '.png')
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
    try {
      win.webContents.setBackgroundThrottling(false)
      win.show()
      win.focus()
    } catch {
      /* ignore */
    }
    win.setSize(1440, 900)
    await sleep(800)
    for (let i = 0; i < 60; i++) {
      if (await js(win, `document.querySelectorAll('.card').length >= 4`)) break
      await sleep(200)
    }
    // 收起覆盖式侧栏，避免首列卡片被侧栏挡住（侧栏浮层位于画廊之上）
    await js(
      win,
      `document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true, cancelable: true }))`
    )
    await sleep(500)
    const snap = await js(win, `window.pp.getState()`)
    const entries = snap.data.entries
    const cards = await js(
      win,
      `(() => [...document.querySelectorAll('.card')].slice(0, 6).map(c => {
        const r = c.getBoundingClientRect()
        const t = c.querySelector('.card-thumb')?.getBoundingClientRect()
        return {
          id: c.dataset.id,
          cx: r.left + r.width / 2,
          cy: r.top + r.height / 2,
          tx: t ? t.left + t.width / 2 : r.left + r.width / 2,
          ty: t ? t.top + Math.min(t.height / 2, 70) : r.top + 40,
          left: r.left, top: r.top, width: r.width, height: r.height
        }
      }))()`
    )
    const positive = (id) => (entries.find((e) => e.id === id)?.positive || '').trim()
    console.log('cards:', cards.map((c) => c.id).join(', '))

    console.log('\n→ 1. 从卡片上直接拖 = 框选')
    const r0 = cards[0]
    const r2 = cards[2]
    await js(
      win,
      `(() => {
        const t = document.elementFromPoint(${r0.tx}, ${r0.ty})
        const opt = { bubbles: true, cancelable: true, pointerId: 11, pointerType: 'mouse', button: 0, clientX: ${r0.tx}, clientY: ${r0.ty}, altKey: false }
        t.dispatchEvent(new PointerEvent('pointerdown', opt))
        window.dispatchEvent(new PointerEvent('pointermove', { ...opt, clientX: ${r2.tx}, clientY: ${r0.ty} }))
        return !!t.closest('.card')
      })()`
    )
    await sleep(320)
    const marquee = await js(
      win,
      `({
        box: !!document.querySelector('.marquee'),
        sel: [...document.querySelectorAll('.card.sel')].map(c => c.dataset.id),
        altHeld: !!document.querySelector('.gallery-wrap.alt-held')
      })`
    )
    await shot(win, '01-marquee-from-card')
    await js(
      win,
      `window.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, pointerId: 11, pointerType: 'mouse', button: 0,
        clientX: ${r2.tx}, clientY: ${r0.ty}
      }))`
    )
    await sleep(320)
    const afterMarquee = await js(
      win,
      `({ box: !!document.querySelector('.marquee'), sel: document.querySelectorAll('.card.sel').length })`
    )
    check(
      '从首张卡片上拖到第 3 张：出现选择框并选中 3 张',
      marquee.box && marquee.sel.includes(r0.id) && marquee.sel.includes(r2.id) && marquee.sel.length >= 3,
      marquee
    )
    check('松手后选择框消失、选中保留', !afterMarquee.box && afterMarquee.sel >= 3, afterMarquee)

    // 清空选中
    await js(win, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    await sleep(300)

    console.log('\n→ 2. Alt 悬停提示与状态')
    await js(win, `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt', bubbles: true }))`)
    await sleep(180)
    const altState = await js(
      win,
      `(() => {
        const wrap = document.querySelector('.gallery-wrap')
        const card = document.querySelector('.card')
        const hint = card?.querySelector('.card-drag-hint')
        return {
          wrapAlt: wrap?.classList.contains('alt-held'),
          cardAltClass: card?.classList.contains('alt-draggable'),
          draggable: card?.getAttribute('draggable'),
          hintText: hint?.textContent?.trim() || ''
        }
      })()`
    )
    check(
      '按住 Alt：卡片进入可拖出状态并显示「拖出提示词」提示',
      altState.wrapAlt && altState.cardAltClass && altState.draggable === 'true' && altState.hintText === '拖出提示词',
      altState
    )
    // 真实鼠标移到卡片上，检查 hover 提示 opacity（窗口失焦时可能取不到 :hover，仅作参考）
    win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(r0.cx), y: Math.round(r0.cy) })
    await sleep(320)
    const hoverHint = await js(
      win,
      `(() => {
        const card = document.querySelector('.card[data-id="${r0.id}"]')
        const hint = card?.querySelector('.card-drag-hint')
        return {
          hover: card?.matches(':hover') || false,
          opacity: hint ? getComputedStyle(hint).opacity : '',
          cursor: card ? getComputedStyle(card).cursor : ''
        }
      })()`
    )
    await shot(win, '02-alt-hover')
    check(
      '悬停显示提示（opacity=1）且光标为抓取',
      hoverHint.hover && hoverHint.opacity === '1' && hoverHint.cursor === 'grab',
      hoverHint
    )

    console.log('\n→ 3. Alt + 左键拖单张卡片')
    const single = await js(
      win,
      `(() => {
        const card = document.querySelector('.card[data-id="${r0.id}"]')
        const thumb = card.querySelector('.card-thumb')
        const r = card.getBoundingClientRect()
        thumb.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true, cancelable: true, pointerId: 21, pointerType: 'mouse', button: 0,
          altKey: true, clientX: r.left + 20, clientY: r.top + 20
        }))
        const dt = new DataTransfer()
        const ev = new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt, altKey: true })
        card.dispatchEvent(ev)
        return {
          prevented: ev.defaultPrevented,
          text: dt.getData('text/plain'),
          marker: dt.getData('application/x-promptpair-prompt'),
          types: [...dt.types],
          effect: dt.effectAllowed,
          ghost: document.querySelector('.drag-ghost')?.textContent || '',
          marquee: !!document.querySelector('.marquee')
        }
      })()`
    )
    check(
      'Alt 拖拽单张卡片：写入提示词正文 + 内部标记 + 拖影，不启动框选',
      !single.prevented &&
        single.text === positive(r0.id) &&
        single.marker === '1' &&
        single.types.includes('text/plain') &&
        single.types.includes('application/x-promptpair-prompt') &&
        single.ghost.includes('拖出提示词') &&
        !single.marquee,
      single
    )
    await js(
      win,
      `document.querySelector('.card[data-id="${r0.id}"]')?.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true }))`
    )
    await sleep(400)
    check('拖拽结束后清理拖影', !(await js(win, `!!document.querySelector('.drag-ghost')`)))

    console.log('\n→ 4. 多选后拖已选卡片 / 拖未选卡片')
    await js(
      win,
      `(() => {
        const cards = [...document.querySelectorAll('.card')]
        cards[0].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
        cards[1].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }))
        cards[2].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }))
        return true
      })()`
    )
    await sleep(320)
    const selIds = await js(
      win,
      `[...document.querySelectorAll('.card.sel')].map(c => c.dataset.id)`
    )
    const multi = await js(
      win,
      `(() => {
        const card = document.querySelector('.card[data-id="${r0.id}"]')
        const thumb = card.querySelector('.card-thumb')
        const r = card.getBoundingClientRect()
        const hint = card.querySelector('.card-drag-hint')?.textContent?.trim() || ''
        thumb.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true, cancelable: true, pointerId: 22, pointerType: 'mouse', button: 0,
          altKey: true, clientX: r.left + 20, clientY: r.top + 20
        }))
        const dt = new DataTransfer()
        const ev = new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt, altKey: true })
        card.dispatchEvent(ev)
        return {
          prevented: ev.defaultPrevented,
          text: dt.getData('text/plain'),
          marker: dt.getData('application/x-promptpair-prompt'),
          ghost: document.querySelector('.drag-ghost')?.textContent || '',
          hint
        }
      })()`
    )
    const expectedMulti = selIds.map(positive).join('\n\n')
    check(
      '多选后拖已选卡片：一次带出全部已选提示词（空行分隔）',
      selIds.length === 3 &&
        !multi.prevented &&
        multi.text === expectedMulti &&
        multi.marker === '3' &&
        multi.ghost.includes('拖出 3 条提示词') &&
        multi.hint === '拖出 3 条',
      { selIds, expectedCount: expectedMulti.split('\n\n').length, multi }
    )
    await js(
      win,
      `document.querySelector('.card[data-id="${r0.id}"]')?.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true }))`
    )
    await sleep(300)

    const r4 = cards[4]
    const singleUnselected = await js(
      win,
      `(() => {
        const card = document.querySelector('.card[data-id="${r4.id}"]')
        const thumb = card.querySelector('.card-thumb')
        const r = card.getBoundingClientRect()
        thumb.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true, cancelable: true, pointerId: 23, pointerType: 'mouse', button: 0,
          altKey: true, clientX: r.left + 20, clientY: r.top + 20
        }))
        const dt = new DataTransfer()
        const ev = new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt, altKey: true })
        card.dispatchEvent(ev)
        return {
          prevented: ev.defaultPrevented,
          text: dt.getData('text/plain'),
          marker: dt.getData('application/x-promptpair-prompt'),
          selectedAfter: document.querySelectorAll('.card.sel').length
        }
      })()`
    )
    check(
      '多选状态下拖未选卡片：只带这一张，原选中不变',
      !singleUnselected.prevented &&
        singleUnselected.text === positive(r4.id) &&
        singleUnselected.marker === '1' &&
        singleUnselected.selectedAfter === 3,
      singleUnselected
    )
    await js(
      win,
      `document.querySelector('.card[data-id="${r4.id}"]')?.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true }))`
    )
    await sleep(300)

    console.log('\n→ 5. 按钮排除 / Alt 复位 / 内部拖回保护')
    const buttonDrag = await js(
      win,
      `(() => {
        const card = document.querySelector('.card[data-id="${r0.id}"]')
        const btn = card.querySelector('.mini-btn')
        const r = card.getBoundingClientRect()
        btn.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true, cancelable: true, pointerId: 24, pointerType: 'mouse', button: 0,
          altKey: true, clientX: r.left + 140, clientY: r.top + 150
        }))
        const dt = new DataTransfer()
        const ev = new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt, altKey: true })
        card.dispatchEvent(ev)
        return { prevented: ev.defaultPrevented, text: dt.getData('text/plain'), marquee: !!document.querySelector('.marquee') }
      })()`
    )
    check(
      '从卡片按钮开始 Alt 拖：不触发拖出、不框选',
      buttonDrag.prevented && buttonDrag.text === '' && !buttonDrag.marquee,
      buttonDrag
    )

    await js(win, `window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Alt', bubbles: true }))`)
    await sleep(220)
    const altOff = await js(
      win,
      `({
        wrapAlt: !!document.querySelector('.gallery-wrap.alt-held'),
        draggable: document.querySelector('.card')?.getAttribute('draggable')
      })`
    )
    check('松开 Alt：提示状态复位、卡片恢复不可原生拖', !altOff.wrapAlt && altOff.draggable === 'false', altOff)

    const internalDrop = await js(
      win,
      `(() => {
        const wrap = document.querySelector('.gallery-wrap')
        const dt = new DataTransfer()
        dt.setData('application/x-promptpair-prompt', '1')
        dt.setData('text/plain', 'hello')
        const before = document.querySelectorAll('.toast').length
        wrap.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt }))
        const over = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt })
        wrap.dispatchEvent(over)
        const drop = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })
        wrap.dispatchEvent(drop)
        return {
          overPrevented: over.defaultPrevented,
          dropPrevented: drop.defaultPrevented,
          dropzone: !!document.querySelector('.dropzone'),
          toasts: document.querySelectorAll('.toast').length - before,
          toastText: document.querySelector('.toast')?.textContent || ''
        }
      })()`
    )
    await sleep(400)
    check(
      '内部提示词拖回画廊：不显示导入蒙层、不弹「没有识别到文件」错误',
      internalDrop.overPrevented &&
        internalDrop.dropPrevented &&
        !internalDrop.dropzone &&
        internalDrop.toasts === 0 &&
        !internalDrop.toastText.includes('没有识别到本地文件路径'),
      internalDrop
    )

    // 清空选中并验证普通点卡片仍只选中（不启动拖出/不误清空）
    await js(win, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`)
    await sleep(250)
    await js(win, `document.querySelector('.card[data-id="${r0.id}"]')?.click()`)
    await sleep(250)
    const clickSel = await js(win, `[...document.querySelectorAll('.card.sel')].map(c => c.dataset.id)`)
    check('普通点击卡片仍正常单选', clickSel.length === 1 && clickSel[0] === r0.id, clickSel)

    await shot(win, '03-final-selected')
    check('渲染层无报错', errors.length === 0, errors.slice(0, 3))
  } catch (e) {
    failed++
    console.error('✗ 验收异常：', e)
  }
  console.log(failed ? `\n✗ 失败 ${failed} 项` : '\n✓ 0.22.4 拖拽与框选验收全部通过')
  app.quit()
  setTimeout(() => process.exit(failed ? 1 : 0), 300)
})
