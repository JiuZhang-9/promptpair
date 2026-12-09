import React, { useEffect, useMemo, useRef, useState } from 'react'
import type {
  PaletteEntrySummary,
  PaletteGroup,
  PaletteMeta,
  PaletteSearchResult
} from '../../../shared/types'
import type { PaletteCopyVariantId } from '../../../shared/copyVariants'

type Mode = 'search' | 'capture'

type Variant = { id: PaletteCopyVariantId; label: string }

/** 面板里能选的复制档位：普通条目只有完整信息 / 仅提示词 */
function variantsOf(e: PaletteEntrySummary): Variant[] {
  const list: Variant[] = [
    { id: 'full', label: '完整信息' },
    { id: 'prompt', label: '仅提示词' }
  ]
  if (e.mj) {
    list.push(
      { id: 'promptParams', label: '提示词+参数' },
      { id: 'mjParams', label: '仅参数' },
      { id: 'codeParams', label: '风格码+参数' }
    )
  }
  return list
}

/** 与主进程 copyVariants 的拼法一致；这里只做显示与前端选择 */
function variantText(e: PaletteEntrySummary, id: PaletteCopyVariantId): string {
  const params = (e.params || '').trim()
  const codes = (e.codes || '').trim()
  const positive = (e.positive || '').trim()
  const negative = (e.negative || '').trim()
  const full = positive + (negative ? '\n\nNegative: ' + negative : '') + (params ? '\n\n' + params : '')
  const rest = codes && params ? params.split(codes).join(' ').replace(/\s+/g, ' ').trim() : params
  switch (id) {
    case 'prompt':
      return positive
    case 'promptParams':
      return [positive, params].filter(Boolean).join(' ').trim()
    case 'mjParams':
      return params || positive
    case 'codeParams':
      return codes ? [codes, rest].filter(Boolean).join(' ').trim() : positive
    case 'full':
    default:
      return full.trim() || positive
  }
}

interface Draft {
  text: string
  title: string
  note: string
  tagIds: string[]
  collectionIds: string[]
  fromClip: boolean
}

const emptyDraft = (): Draft => ({
  text: '',
  title: '',
  note: '',
  tagIds: [],
  collectionIds: [],
  fromClip: false
})

function esc(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function hl(text: string, query: string): string {
  const safe = esc(text)
  const q = query.trim()
  if (!q) return safe
  const tokens = q
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  if (!tokens.length) return safe
  try {
    return safe.replace(new RegExp('(' + tokens.join('|') + ')', 'ig'), '<mark>$1</mark>')
  } catch {
    return safe
  }
}

function deriveTitle(text: string): string {
  const first = String(text || '').split('\n').map((x) => x.trim()).find(Boolean) || ''
  const clause = first.split(/[，,。.；;]/)[0].trim()
  const base = clause.length >= 6 ? clause : first
  const clean = base.replace(/\s--\S+(?:\s+[^\s-]+)?/g, '').replace(/[，。,.!?！？；;：:]+$/, '').trim()
  const t = clean || '未命名提示词'
  return t.length > 28 ? t.slice(0, 28) + '…' : t
}

function timeLabel(iso?: string): string {
  if (!iso) return ''
  const t = Date.parse(iso)
  if (!t) return ''
  const min = Math.floor((Date.now() - t) / 60000)
  if (min < 2) return '刚刚'
  if (min < 60) return min + ' 分钟前'
  const h = Math.floor(min / 60)
  if (h < 24) return h + ' 小时前'
  const d = Math.floor(h / 24)
  if (d === 1) return '昨天'
  if (d < 7) return d + ' 天前'
  if (d < 30) return Math.floor(d / 7) + ' 周前'
  return Math.floor(d / 30) + ' 个月前'
}

function thumbUrl(entry: PaletteEntrySummary): string {
  return entry.assetId ? `ppmedia://thumb/${entry.assetId}` : ''
}

function shortAccel(accel: string): string {
  return accel.replace(/\bSuper\b/gi, 'Win')
}

export default function PaletteApp(): React.ReactElement {
  const [mode, setMode] = useState<Mode>('search')
  const [query, setQuery] = useState('')
  const [groups, setGroups] = useState<PaletteGroup[]>([])
  const [total, setTotal] = useState(0)
  const [selected, setSelected] = useState(0)
  const [meta, setMeta] = useState<PaletteMeta>({ tags: [], collections: [] })
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const [duplicate, setDuplicate] = useState<PaletteEntrySummary | null>(null)
  const [saving, setSaving] = useState(false)
  const [success, setSuccess] = useState<string | null>(null)
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'err' | 'info' } | null>(null)
  const [hotkeys, setHotkeys] = useState({ search: 'Shift+F5', capture: 'Shift+F6' })
  const [autoPaste, setAutoPaste] = useState(true)
  const [copyVariant, setCopyVariant] = useState<PaletteCopyVariantId>('full')
  const searchRef = useRef<HTMLInputElement>(null)
  const capRef = useRef<HTMLTextAreaElement>(null)
  const prefillRef = useRef(true)
  const draftRef = useRef(draft)
  draftRef.current = draft

  const visible = useMemo(() => groups.flatMap((g) => g.items), [groups])
  const current = visible[selected]
  const variants = current ? variantsOf(current) : []
  const variant: PaletteCopyVariantId = variants.some((v) => v.id === copyVariant)
    ? copyVariant
    : 'full'

  const showToast = (text: string, kind: 'ok' | 'err' | 'info' = 'info'): void => {
    setToast({ text, kind })
    window.setTimeout(() => setToast((t) => (t?.text === text ? null : t)), 2200)
  }

  /* 初始状态 + 主进程唤出事件 */
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const [state, m] = await Promise.all([window.pp.paletteState(), window.pp.paletteMeta()])
        if (!alive) return
        setMode(state.mode)
        setMeta(m)
        setHotkeys(state.hotkeys)
        setAutoPaste(state.autoPaste !== false)
      } catch {
        /* ignore */
      }
    })()
    const off = window.pp.on('palette:show', (payload: any) => {
      const next: Mode = payload?.mode === 'capture' ? 'capture' : 'search'
      setMode(next)
      setQuery('')
      setSelected(0)
      setCopyVariant('full')
      setDuplicate(null)
      setToast(null)
      setSuccess(null)
      window.setTimeout(() => {
        if (next === 'search') searchRef.current?.focus()
        else capRef.current?.focus()
      }, 30)
    })
    return () => {
      alive = false
      off()
    }
  }, [])

  /* 搜索（60ms 防抖） */
  useEffect(() => {
    let alive = true
    const run = async (): Promise<void> => {
      try {
        const r: PaletteSearchResult = await window.pp.paletteSearch(query)
        if (!alive) return
        setGroups(r.groups)
        setTotal(r.total || 0)
        setSelected(0)
      } catch {
        if (alive) setGroups([])
      }
    }
    const timer = window.setTimeout(() => void run(), query.trim() ? 70 : 0)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [query])

  /* 模式切换：聚焦 + 录入时读剪贴板 */
  useEffect(() => {
    if (mode === 'search') {
      window.setTimeout(() => searchRef.current?.focus(), 30)
      return
    }
    window.setTimeout(() => capRef.current?.focus(), 30)
    if (draftRef.current.text.trim() || !prefillRef.current) return
    let alive = true
    void (async () => {
      try {
        const text = await window.pp.paletteClipboard()
        if (!alive || !text || draftRef.current.text.trim()) return
        prefillRef.current = false
        setDraft((d) => ({ ...d, text, fromClip: true }))
      } catch {
        /* ignore */
      }
    })()
    return () => {
      alive = false
    }
  }, [mode])

  /* 快捷键 */
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.isComposing || e.keyCode === 229) return
      if (e.key === 'Escape') {
        e.preventDefault()
        if (mode === 'capture' && draftRef.current.text.trim()) showToast('草稿已保留，下次打开继续编辑', 'info')
        void window.pp.paletteHide()
        return
      }
      if (e.key === 'Tab' && e.ctrlKey) {
        e.preventDefault()
        setMode((m) => (m === 'search' ? 'capture' : 'search'))
        setDuplicate(null)
        return
      }
      if (mode === 'search') {
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          if (visible.length) setSelected((i) => (i + 1) % visible.length)
          return
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          if (visible.length) setSelected((i) => (i - 1 + visible.length) % visible.length)
          return
        }
        if (e.key === 'Home') {
          e.preventDefault()
          setSelected(0)
          return
        }
        if (e.key === 'End') {
          e.preventDefault()
          if (visible.length) setSelected(visible.length - 1)
          return
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          void copyCurrent(e.ctrlKey || e.metaKey)
          return
        }
        if (e.key === 'Tab' && !e.shiftKey) {
          e.preventDefault()
          setMode('capture')
          setDuplicate(null)
          return
        }
      } else if (e.key === 'Enter' && e.ctrlKey) {
        e.preventDefault()
        void saveCapture(false)
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [mode, visible, selected, draft, copyVariant, autoPaste])

  const copyCurrent = async (fill = false): Promise<void> => {
    const entry = visible[selected]
    if (!entry) return
    const v = variantsOf(entry).some((x) => x.id === copyVariant) ? copyVariant : 'full'
    if (fill && autoPaste) {
      const r = await window.pp.paletteFill(entry.id, v)
      if (!r.ok) {
        showToast('填入失败，已尝试复制', 'err')
        return
      }
      showToast(
        r.pasted ? '已发送 Ctrl+V · 没填入就手动粘贴' : '已复制 · 回到当前软件按 Ctrl+V',
        r.pasted ? 'info' : 'ok'
      )
      return
    }
    const r = await window.pp.paletteCopy(entry.id, v)
    if (!r.ok) {
      showToast('复制失败', 'err')
      return
    }
    showToast('已复制 · 回到当前软件按 Ctrl+V', 'ok')
    window.setTimeout(() => void window.pp.paletteHide(), 420)
  }

  const setDraftField = <K extends keyof Draft>(key: K, value: Draft[K]): void => {
    setDraft((d) => ({ ...d, [key]: value }))
    if (key === 'text') {
      prefillRef.current = false
      setDuplicate(null)
    }
  }

  const toggleTag = (id: string): void => {
    setDraft((d) => ({
      ...d,
      tagIds: d.tagIds.includes(id) ? d.tagIds.filter((x) => x !== id) : [...d.tagIds, id]
    }))
  }

  const toggleCollection = (id: string): void => {
    setDraft((d) => ({
      ...d,
      collectionIds: d.collectionIds.includes(id)
        ? d.collectionIds.filter((x) => x !== id)
        : [...d.collectionIds, id]
    }))
  }

  const saveCapture = async (force: boolean): Promise<void> => {
    const text = draftRef.current.text.trim()
    if (!text) {
      showToast('先输入或粘贴一段提示词', 'err')
      capRef.current?.focus()
      return
    }
    if (saving) return
    setSaving(true)
    try {
      const r = await window.pp.paletteSave(
        {
          text,
          title: draftRef.current.title,
          note: draftRef.current.note,
          tagIds: draftRef.current.tagIds,
          collectionIds: draftRef.current.collectionIds
        },
        force
      )
      if (!r.ok) {
        showToast(r.error || '保存失败', 'err')
        return
      }
      if (r.duplicateOf) {
        setDuplicate(r.duplicateOf)
        return
      }
      if (r.entry) {
        setDuplicate(null)
        setSuccess(r.entry.title)
        window.setTimeout(() => {
          setSuccess(null)
          setDraft(emptyDraft())
          prefillRef.current = true
          void window.pp.paletteHide()
        }, 900)
      }
    } finally {
      setSaving(false)
    }
  }

  const discard = (): void => {
    setDraft(emptyDraft())
    setDuplicate(null)
    prefillRef.current = false
    void window.pp.paletteHide()
  }

  const openSettings = (): void => {
    void window.pp.paletteOpenSettings()
  }

  const close = (): void => {
    void window.pp.paletteHide()
  }

  const isSearch = mode === 'search'
  const footer = isSearch
    ? '↑↓ 选择 · Enter 复制' +
      (autoPaste ? ' · Ctrl+Enter 填入' : '') +
      ' · Tab 录入 · Esc 关闭'
    : 'Ctrl+Enter 保存 · Ctrl+Tab 回取用 · Esc 收起（保留草稿）'

  return (
    <div className="qp-wrap">
      <div className="qp-panel" role="dialog" aria-label="PromptPair 快速面板" aria-modal="true">
        <div className="qp-head">
          <span className="qp-mark">
            <i />
          </span>
          <b className="qp-brand">PromptPair</b>
          <span className="qp-mode-label">{isSearch ? '取用' : '录入'}</span>
          <div className="qp-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              className={isSearch ? 'on' : ''}
              onClick={() => {
                setMode('search')
                setDuplicate(null)
              }}
            >
              取用
              <span className="qp-tkey">{shortAccel(hotkeys.search)}</span>
            </button>
            <button
              type="button"
              role="tab"
              className={!isSearch ? 'on' : ''}
              onClick={() => {
                setMode('capture')
                setDuplicate(null)
              }}
            >
              录入
              <span className="qp-tkey">{shortAccel(hotkeys.capture)}</span>
            </button>
          </div>
          <div className="qp-head-right">
            <span className="qp-hk-hint">{shortAccel(isSearch ? hotkeys.search : hotkeys.capture)}</span>
            <button type="button" className="qp-icon-btn" onClick={openSettings} title="快捷键设置">
              ⚙
            </button>
            <button type="button" className="qp-icon-btn" onClick={close} title="关闭">
              ✕
            </button>
          </div>
        </div>

        {isSearch ? (
          <div className="qp-mode qp-search">
            <div className="qp-search-row">
              <span className="qp-search-ico">⌕</span>
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索提示词、标签、集合、模型…"
                autoComplete="off"
                spellCheck={false}
              />
              {query ? (
                <button type="button" className="qp-clear" onClick={() => setQuery('')} title="清空">
                  ✕
                </button>
              ) : null}
              <span className="qp-count">
                {query.trim() ? (visible.length ? visible.length + ' 条' : '') : total ? total + ' 条' : ''}
              </span>
            </div>
            <div className="qp-grid">
              <div className="qp-list" role="listbox" aria-label="搜索结果">
                {groups.length === 0 ? (
                  <div className="qp-empty">
                    <b>没有找到匹配的提示词</b>
                    换个关键词，或按 Tab 记一条新的。
                  </div>
                ) : (
                  groups.map((g) => (
                    <div key={g.key}>
                      <div className="qp-group">
                        {g.label}
                        <span>{g.items.length}</span>
                      </div>
                      {g.items.map((entry) => {
                        const idx = visible.indexOf(entry)
                        return (
                          <div
                            key={entry.id}
                            className={'qp-row' + (idx === selected ? ' on' : '')}
                            role="option"
                            aria-selected={idx === selected}
                            onMouseEnter={() => setSelected(idx)}
                            onClick={() => setSelected(idx)}
                            onDoubleClick={() => {
                              setSelected(idx)
                              void copyCurrent()
                            }}
                          >
                            <div className="qp-thumb">
                              {entry.assetId ? (
                                <img src={thumbUrl(entry)} alt="" loading="lazy" />
                              ) : (
                                <span className="qp-quote">“</span>
                              )}
                            </div>
                            <div className="qp-row-main">
                              <div className="qp-row-title">
                                <span
                                  className="qp-row-title-text"
                                  dangerouslySetInnerHTML={{ __html: hl(entry.title, query) }}
                                />
                                {entry.favorite ? <span className="qp-star">★</span> : null}
                              </div>
                              <div
                                className="qp-row-snippet"
                                dangerouslySetInnerHTML={{ __html: hl(entry.positive, query) }}
                              />
                              <div className="qp-row-meta">
                                {entry.tags.slice(0, 2).map((t) => (
                                  <span key={t} className="qp-mini-tag">
                                    {t}
                                  </span>
                                ))}
                                {entry.model ? <span>· {entry.model}</span> : null}
                                {entry.collection ? <span>· {entry.collection}</span> : null}
                              </div>
                            </div>
                            <div className="qp-row-side">
                              <span>用过 {entry.useCount} 次</span>
                              <span>{timeLabel(entry.lastUsedAt || entry.updatedAt)}</span>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  ))
                )}
              </div>
              <div className="qp-preview">
                {current ? (
                  <>
                    <div className="qp-pv-top">
                      <div className="qp-pv-title">{current.title}</div>
                      <span className={'qp-pv-badge' + (current.favorite ? ' fav' : '')}>
                        {current.favorite ? '★ 收藏' : current.textOnly ? '纯提示词' : '有产物'}
                      </span>
                    </div>
                    <div className="qp-pv-img">
                      {current.assetId ? (
                        <img src={thumbUrl(current)} alt="" />
                      ) : (
                        <div className="qp-pv-textcover">
                          <span>“</span>
                          <p>{current.positive.slice(0, 150)}</p>
                        </div>
                      )}
                    </div>
                    <div className="qp-pv-label">正向提示词</div>
                    <div className="qp-pv-prompt">{current.positive}</div>
                    {current.negative ? (
                      <>
                        <div className="qp-pv-label neg">负向提示词</div>
                        <div className="qp-pv-prompt neg">{current.negative}</div>
                      </>
                    ) : null}
                    <div className="qp-pv-tags">
                      {current.tags.map((t) => (
                        <span key={t} className="qp-pill">
                          {t}
                        </span>
                      ))}
                    </div>
                    <div className="qp-variants">
                      <div className="qp-variants-label">
                        复制内容
                        <span>{variantText(current, variant).length} 字</span>
                      </div>
                      <div className="qp-variant-row">
                        {variants.map((v) => (
                          <button
                            key={v.id}
                            type="button"
                            className={'qp-vchip' + (v.id === variant ? ' on' : '')}
                            onClick={() => setCopyVariant(v.id)}
                          >
                            {v.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="qp-pv-meta">
                      {current.collection || '未归集合'}
                      {current.model ? ' · ' + current.model : ''}
                      {' · 用过 ' + current.useCount + ' 次'}
                      {current.lastUsedAt ? ' · ' + timeLabel(current.lastUsedAt) : ''}
                    </div>
                    <div className="qp-pv-actions">
                      <button type="button" className="qp-btn primary" onClick={() => void copyCurrent()}>
                        复制
                        <span className="qp-btn-key">Enter</span>
                      </button>
                      {autoPaste ? (
                        <button
                          type="button"
                          className="qp-btn fill"
                          title="隐藏面板，在当前输入框模拟 Ctrl+V；不保证所有软件接受"
                          onClick={() => void copyCurrent(true)}
                        >
                          填入
                          <span className="qp-btn-key">Ctrl+↵</span>
                        </button>
                      ) : null}
                    </div>
                    <div className="qp-pv-hint">
                      {autoPaste
                        ? '填入 = 隐藏面板后模拟 Ctrl+V；失败时内容仍在剪贴板'
                        : 'Enter 复制，回到当前软件 Ctrl+V'}
                    </div>
                  </>
                ) : (
                  <div className="qp-empty">选一条提示词</div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="qp-mode qp-capture">
            <div className="qp-cap-grid">
              <div className="qp-cap-main">
                <div className="qp-cap-label">
                  <span>提示词正文</span>
                  {draft.fromClip && draft.text ? (
                    <span className="qp-clip-chip">
                      <i />
                      来自剪贴板
                      <button
                        type="button"
                        title="清空"
                        onClick={() => {
                          setDraft((d) => ({ ...d, text: '', fromClip: false }))
                          prefillRef.current = false
                          setDuplicate(null)
                          capRef.current?.focus()
                        }}
                      >
                        ✕
                      </button>
                    </span>
                  ) : null}
                </div>
                <textarea
                  ref={capRef}
                  value={draft.text}
                  onChange={(e) => setDraftField('text', e.target.value)}
                  placeholder="粘贴或输入提示词…&#10;&#10;Ctrl+Enter 保存 · Esc 收起并保留草稿"
                  spellCheck={false}
                />
                <div className="qp-cap-extra">
                  <label>
                    标题
                    <input
                      value={draft.title}
                      onChange={(e) => setDraftField('title', e.target.value)}
                      placeholder="留空自动取首行"
                    />
                  </label>
                  <label>
                    备注
                    <input
                      value={draft.note}
                      onChange={(e) => setDraftField('note', e.target.value)}
                      placeholder="可选"
                    />
                  </label>
                </div>
              </div>
              <div className="qp-cap-side">
                <div className="qp-cap-side-title">保存到画廊</div>
                <div className="qp-cap-label">标签</div>
                <div className="qp-chip-row">
                  {meta.tags.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={'qp-chip' + (draft.tagIds.includes(t.id) ? ' on' : '')}
                      onClick={() => toggleTag(t.id)}
                    >
                      <span className="qp-gdot" style={{ background: t.color }} />
                      {t.name}
                    </button>
                  ))}
                </div>
                <div className="qp-cap-label">集合</div>
                <div className="qp-chip-row">
                  {meta.collections.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={'qp-chip' + (draft.collectionIds.includes(c.id) ? ' on' : '')}
                      onClick={() => toggleCollection(c.id)}
                    >
                      <span className="qp-gdot" style={{ background: c.color }} />
                      {c.name}
                    </button>
                  ))}
                </div>
                <div className="qp-cap-meta">
                  来源：快速录入 · 模型：未指定
                  <br />
                  {draft.title.trim()
                    ? '标题：' + draft.title.trim()
                    : '标题将自动生成：' + deriveTitle(draft.text)}
                  <br />
                  {draft.text.trim() ? draft.text.length + ' 字' : '还没有内容'}
                </div>
              </div>
            </div>
            {duplicate ? (
              <div className="qp-dup">
                <div>
                  <b>这条提示词已在库中</b>
                  <span>「{duplicate.title}」</span>
                </div>
                <button
                  type="button"
                  className="qp-btn tiny"
                  onClick={() => void window.pp.paletteOpenEntry(duplicate.id)}
                >
                  打开现有
                </button>
                <button type="button" className="qp-btn tiny" onClick={() => void saveCapture(true)}>
                  仍然新建
                </button>
              </div>
            ) : null}
            <div className="qp-cap-actions">
              <span className="qp-cap-draft">
                {draft.text.trim() ? (draft.fromClip ? '来自剪贴板 · 尚未保存' : '草稿 · 尚未保存') : ''}
              </span>
              <button type="button" className="qp-btn ghost" onClick={discard}>
                丢弃
              </button>
              <button
                type="button"
                className="qp-btn primary"
                disabled={saving}
                onClick={() => void saveCapture(false)}
              >
                {saving ? '保存中…' : '保存'}
                <span className="qp-btn-key">Ctrl+Enter</span>
              </button>
            </div>
          </div>
        )}

        <div className="qp-foot">{footer}</div>

        {toast ? <div className={'qp-toast ' + toast.kind}>{toast.text}</div> : null}

        {success ? (
          <div className="qp-success">
            <div className="qp-success-ico">✓</div>
            <div>
              <b>已保存到提示词画廊</b>
              <span>「{success}」已加入画廊</span>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}
