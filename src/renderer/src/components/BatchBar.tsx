import React, { useEffect, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { assetMap, groupMap, selectEntries, thumbUrl, useStore } from '../store'
import { Icon, Modal, Stars } from './ui'
import AiTagModal from './AiTagModal'

export default function BatchBar(): React.ReactElement | null {
  const selectedIds = useStore((s) => s.selectedIds)
  const panel = useStore((s) => s.panel)
  const data = useStore((s) => s.data)
  const clearSelection = useStore((s) => s.clearSelection)
  const selectMany = useStore((s) => s.selectMany)
  const patchEntries = useStore((s) => s.patchEntries)
  const removeEntries = useStore((s) => s.removeEntries)
  const exportPack = useStore((s) => s.exportPack)
  const refresh = useStore((s) => s.refresh)
  const toast = useStore((s) => s.toast)
  const openCompare = useStore((s) => s.openCompare)
  const applyConfig = useStore((s) => s.applyConfig)

  const groups = useMemo(() => groupMap(data), [data.tagGroups])
  const assetsById = useMemo(() => assetMap(data), [data.assets])
  const tagModal = useStore((s) => s.batchTagModal)
  const setTagModal = useStore((s) => s.setBatchTagModal)
  const config = useStore((s) => s.config)
  const [aiOpen, setAiOpen] = useState(false)
  const [collModal, setCollModal] = useState(false)
  const [q, setQ] = useState('')
  const [newTag, setNewTag] = useState('')

  const entries = useStore(useShallow(selectEntries))

  // 注意：这个 useMemo 必须在任何条件返回之前，否则选中数从 0→1 时 hook 数量不一致
  const filteredTags = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return data.tags
      .filter((t) => (needle ? t.name.toLowerCase().includes(needle) : true))
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'))
      .slice(0, 120)
  }, [data.tags, q])

  // 选中项被删空时，把没关掉的弹层一起收掉，避免下次选中时突然弹出来
  useEffect(() => {
    if ((selectedIds.length < 1 || panel === 'tags') && tagModal !== 'none') setTagModal('none')
  }, [selectedIds.length, panel, tagModal, setTagModal])

  // 详情打开时底部条改为收窄换行，避免盖住详情；详情本身也有星标/收藏/复制操作
  if (selectedIds.length < 1 || panel === 'tags') return null

  const total = entries.length
  const allSelected = selectedIds.length > 0 && selectedIds.length === total
  const selectedEntries = data.entries.filter((e) => selectedIds.includes(e.id))
  const allFavorite = selectedEntries.length > 0 && selectedEntries.every((e) => e.favorite)
  const thumbSlots = selectedEntries.slice(0, 3).map((e) => {
    const a = assetsById.get(e.assetIds[0] ?? '')
    return { id: e.id, src: a ? thumbUrl(a) : '', kind: a?.kind }
  })
  // 0.21.0：底部悬浮栏自定义大小（80%–160%，默认 115%）
  const bbScale = Math.max(0.8, Math.min(1.6, config.batchBarScale ?? 1.15))
  const bbPct = Math.round(bbScale * 100)
  const adjustBarScale = (delta: number): void => {
    const next = Math.max(0.8, Math.min(1.6, Math.round((bbScale + delta) * 100) / 100))
    if (next !== bbScale) void applyConfig({ batchBarScale: next })
  }
  // 0.22.3：托盘材质与透度（磨砂玻璃 / 半透明共用同一个百分比；不透明忽略透度）
  const barMaterial = config.batchBarMaterial ?? 'glass'
  const barTransparency = Math.max(20, Math.min(80, Math.round(config.batchBarTransparency ?? 30)))
  const trayAlpha = barMaterial === 'opaque' ? 1 : 1 - barTransparency / 100

  const applyTags = async (tagIds: string[]): Promise<void> => {
    if (!tagIds.length) return
    if (tagModal === 'add') await patchEntries(selectedIds, { addTagIds: tagIds })
    else await patchEntries(selectedIds, { removeTagIds: tagIds })
    setTagModal('none')
    setQ('')
  }

  const createAndApply = async (): Promise<void> => {
    const name = newTag.trim()
    if (!name) return
    try {
      const t = await window.pp.createTag(name, '')
      setNewTag('')
      await refresh()
      await applyTags([t.id])
    } catch (e) {
      toast((e as Error).message, 'err')
    }
  }

  return (
    <>
      <div
        className="batchbar"
        data-bb-material={barMaterial}
        data-bb-transparency={barMaterial === 'opaque' ? 'off' : String(barTransparency)}
        style={
          {
            '--bb-scale': String(bbScale),
            '--tray-alpha': String(trayAlpha)
          } as React.CSSProperties
        }
        role="region"
        aria-label="批量操作"
      >
        <div className="bb-grip" aria-hidden="true" />
        <div className="bb-head">
          <div className="bb-thumbs" aria-hidden="true">
            {thumbSlots.map((t) =>
              t.src ? (
                <img key={t.id} src={t.src} alt="" draggable={false} />
              ) : (
                <span key={t.id} className="bb-thumb-ph">
                  <Icon name={t.kind === 'video' ? 'video' : 'text'} size={13} />
                </span>
              )
            )}
          </div>
          <div className="bb-head-text">
            <div className="bb-count">
              已选择 <b>{selectedIds.length}</b> 条记录
            </div>
            <div className="bb-sub">批量操作 · 可选择更多卡片继续加入</div>
          </div>
          <div className="bb-head-tools">
            <div className="bb-rate" title="批量评分">
              <span className="bb-rate-label">评分</span>
              <Stars
                value={0}
                size={13}
                onChange={(v) =>
                  void patchEntries(selectedIds, { rating: v }, { optimistic: true, quiet: true })
                }
              />
            </div>
            <div className="bb-size" title="调整底部操作托盘大小（记住比例）">
              <button
                type="button"
                className="bb-size-btn"
                data-bb-scale="down"
                title="缩小操作托盘"
                aria-label="缩小操作托盘"
                onClick={() => adjustBarScale(-0.05)}
              >
                A−
              </button>
              <span className="bb-pct">{bbPct}%</span>
              <button
                type="button"
                className="bb-size-btn"
                data-bb-scale="up"
                title="放大操作托盘"
                aria-label="放大操作托盘"
                onClick={() => adjustBarScale(0.05)}
              >
                A＋
              </button>
            </div>
            <button
              type="button"
              className="icon-btn bb-close"
              onClick={clearSelection}
              title="取消选择 (Esc)"
            >
              <Icon name="close" size={15} strokeWidth={2.2} />
            </button>
          </div>
        </div>

        <div className="bb-tiles">
          <button
            type="button"
            className="bb-btn bb-tile"
            data-batch-selectall
            onClick={() => {
              if (allSelected) clearSelection()
              else selectMany(entries.map((e) => e.id))
            }}
          >
            <Icon name={allSelected ? 'close' : 'check'} size={19} />
            <span>{allSelected ? '取消全选' : '全选'}</span>
          </button>
          <button type="button" className="bb-btn bb-tile" onClick={() => setTagModal('add')}>
            <Icon name="plus" size={19} />
            <span>加标签</span>
          </button>
          <button type="button" className="bb-btn bb-tile" onClick={() => setTagModal('remove')}>
            <Icon name="minus" size={19} />
            <span>移标签</span>
          </button>
          {config.aiEnabled && config.aiApiKey.trim() && (
            <button type="button" className="bb-btn bb-tile" onClick={() => setAiOpen(true)}>
              <Icon name="sparkles" size={19} />
              <span>AI 打标</span>
            </button>
          )}
          <button type="button" className="bb-btn bb-tile" onClick={() => setCollModal(true)}>
            <Icon name="folder" size={19} />
            <span>归入集合</span>
          </button>
          {selectedIds.length === 2 && (
            <button
              type="button"
              className="bb-btn bb-tile"
              data-batch-compare
              onClick={() => {
                const [ea, eb] = selectedEntries
                if (!ea || !eb) return
                const firstImage = (e: typeof ea): string | undefined =>
                  e.assetIds.find((id) => data.assets.find((a) => a.id === id)?.kind === 'image')
                const a = firstImage(ea)
                const b = firstImage(eb)
                if (!a || !b) {
                  toast('两条记录都需要至少一张图片才能对比')
                  return
                }
                openCompare({ entryId: ea.id, assetId: a }, { entryId: eb.id, assetId: b })
              }}
              title="把选中的两条记录并排 / 滑杆对比"
            >
              <Icon name="swap" size={19} />
              <span>对比</span>
            </button>
          )}
          <button
            type="button"
            className="bb-btn bb-tile"
            onClick={() =>
              void patchEntries(
                selectedIds,
                { favorite: !allFavorite },
                { optimistic: true, quiet: true }
              )
            }
          >
            <Icon name="heart" size={19} />
            <span>{allFavorite ? '取消收藏' : '收藏'}</span>
          </button>
          <button
            type="button"
            className="bb-btn accent bb-tile"
            onClick={() => void exportPack(selectedIds, true)}
          >
            <Icon name="package" size={19} />
            <span>导出分享包</span>
          </button>
          <button
            type="button"
            className="bb-btn danger bb-tile"
            onClick={() => {
              if (window.confirm(`删除选中的 ${selectedIds.length} 条记录？\n不再被引用的媒体文件会被一起清理。`))
                void removeEntries(selectedIds)
            }}
          >
            <Icon name="trash" size={19} />
            <span>删除</span>
          </button>
        </div>
      </div>

      <Modal
        open={tagModal !== 'none'}
        onClose={() => setTagModal('none')}
        width={440}
        label="批量标签"
      >
        <div className="mini-modal-head">
          <div className="mm-title">{tagModal === 'add' ? '批量加标签' : '批量移标签'}</div>
          <div className="mm-sub">将应用到选中的 {selectedIds.length} 条记录</div>
        </div>
        <div className="mini-modal-body">
          <div className="tp-input">
            <Icon name="tag" size={13} />
            <input
              autoFocus
              value={q}
              placeholder="搜索已有标签…"
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && filteredTags[0]) void applyTags([filteredTags[0].id])
              }}
            />
          </div>

          {tagModal === 'add' && (
            <div className="tp-input" style={{ marginTop: 8 }}>
              <Icon name="plus" size={13} />
              <input
                value={newTag}
                placeholder="没有的话，直接新建一个标签名"
                onChange={(e) => setNewTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void createAndApply()
                }}
              />
              {newTag.trim() && (
                <button type="button" className="tp-create" onClick={() => void createAndApply()}>
                  新建并应用
                </button>
              )}
            </div>
          )}

          <div className="tag-pick-list">
            {filteredTags.map((t) => {
              const color = groups.get(t.groupId)?.color ?? '#8b95a8'
              const cnt = selectedIds.filter((id) => {
                const e = data.entries.find((x) => x.id === id)
                return e?.tagIds.includes(t.id)
              }).length
              return (
                <button
                  key={t.id}
                  type="button"
                  className="tag-pick-row"
                  onClick={() => void applyTags([t.id])}
                >
                  <span className="gdot" style={{ background: color }} />
                  <span className="ellipsis">{t.name}</span>
                  {cnt > 0 && (
                    <em>
                      已含 {cnt}/{selectedIds.length}
                    </em>
                  )}
                  <Icon name={tagModal === 'add' ? 'plus' : 'minus'} size={12} />
                </button>
              )
            })}
            {filteredTags.length === 0 && <div className="muted pad">没有匹配的标签</div>}
          </div>
        </div>
      </Modal>

      <Modal open={collModal} onClose={() => setCollModal(false)} width={420} label="归入集合">
        <div className="mini-modal-head">
          <div className="mm-title">归入集合</div>
          <div className="mm-sub">选中的 {selectedIds.length} 条会加入所选集合</div>
        </div>
        <div className="mini-modal-body">
          {data.collections.length === 0 && (
            <div className="muted pad">还没有集合。先在左侧「集合」里新建。</div>
          )}
          {data.collections.map((c) => (
            <button
              key={c.id}
              type="button"
              className="tag-pick-row"
              onClick={async () => {
                await patchEntries(selectedIds, { addCollectionIds: [c.id] })
                setCollModal(false)
              }}
            >
              <span className="gdot" style={{ background: c.color }} />
              <span className="ellipsis">{c.name}</span>
              <Icon name="plus" size={12} />
            </button>
          ))}
        </div>
      </Modal>

      <AiTagModal open={aiOpen} onClose={() => setAiOpen(false)} entryIds={selectedIds} />
    </>
  )
}
