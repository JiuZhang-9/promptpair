/**
 * 关联推荐（0.19.0）
 *
 * 纯函数：给定当前条目和整库数据，按「共同标签 / 同模型 / 同集合 / 同来源 /
 * 同提示词」打分。标签用 IDF 加权，稀有标签比大众标签更能说明相似。
 * 只推荐有产物的记录；分数低于 1 的不进列表，避免把「同任务」也算成相似。
 */
import type { LibraryData, PromptEntry } from '../../shared/types'

export interface RelatedItem {
  entry: PromptEntry
  score: number
  /** 最多两条人话理由，例如 ['胶片 / 人像', '同模型'] */
  reasons: string[]
}

const normalize = (s: string | undefined): string =>
  String(s ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')

export function relatedEntries(
  data: LibraryData,
  seed: PromptEntry,
  limit = 6
): RelatedItem[] {
  const entries = data.entries
  if (!entries.length) return []

  const df = new Map<string, number>()
  for (const e of entries) {
    for (const id of new Set(e.tagIds)) df.set(id, (df.get(id) || 0) + 1)
  }
  const total = Math.max(1, entries.length)
  const tagName = new Map(data.tags.map((t) => [t.id, t.name]))
  const seedTags = new Set(seed.tagIds)
  const seedColl = new Set(seed.collectionIds)
  const seedModel = normalize(seed.params?.model)
  const seedPlatform = normalize(seed.source?.platform)
  const seedPrompt = normalize(seed.positive)

  const out: RelatedItem[] = []
  for (const e of entries) {
    if (e.id === seed.id) continue
    if (!e.assetIds.length) continue

    let score = 0
    const tagReasons: string[] = []
    for (const id of e.tagIds) {
      if (!seedTags.has(id)) continue
      const name = tagName.get(id)
      if (!name) continue
      // 稀有标签权重高：N/df 越大越稀有
      score += Math.log(1 + total / (df.get(id) || 1)) * 2.2
      tagReasons.push(name)
    }

    const otherReasons: string[] = []
    if (seedModel && normalize(e.params?.model) === seedModel) {
      score += 1.6
      otherReasons.push('同模型')
    }
    if (e.collectionIds.some((id) => seedColl.has(id))) {
      score += 1.2
      otherReasons.push('同集合')
    }
    if (seedPlatform && normalize(e.source?.platform) === seedPlatform) {
      score += 0.6
      otherReasons.push('同来源')
    }
    if (seedPrompt && normalize(e.positive) === seedPrompt) {
      score += 3
      otherReasons.unshift('同提示词')
    }

    if (score < 1) continue
    score += Math.min(5, Math.max(0, e.rating)) * 0.05 + (e.favorite ? 0.1 : 0)

    out.push({
      entry: e,
      score,
      reasons: [...tagReasons.slice(0, 2), ...otherReasons].slice(0, 2)
    })
  }

  out.sort(
    (a, b) =>
      b.score - a.score ||
      b.entry.rating - a.entry.rating ||
      Date.parse(b.entry.updatedAt) - Date.parse(a.entry.updatedAt)
  )
  return out.slice(0, limit)
}
