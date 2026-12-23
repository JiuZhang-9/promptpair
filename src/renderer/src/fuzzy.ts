/**
 * 侧栏模糊搜索（0.22.0）。
 *
 * 面向中文风格 / 标签 / 集合名：
 * - 去分隔符归一化后再匹配：`现代都市·电影人文` 可以被 `现代都市电影` 直接命中
 * - 支持空格分词（所有词都要命中）、前缀 / 子串、以及中文字符子序列（`现都` → `现代都市`）
 * - 英文词（≥4 字符）允许 1 个编辑距离的拼写容错
 * - 分数用于排序；命中段用于高亮
 */

const SEP = /[\s·・/\\\-_,，。.、;；:：()（）[\]【】"'“”‘’|]+/g

export function normalizeQuery(s: string): string {
  return String(s ?? '').toLowerCase().replace(SEP, '')
}

function isSubsequence(needle: string, hay: string): boolean {
  let i = 0
  for (let j = 0; j < hay.length && i < needle.length; j++) {
    if (hay[j] === needle[i]) i++
  }
  return i === needle.length
}

/** 编辑距离（提前剪枝到 max） */
function withinEditDistance(a: string, b: string, max = 1): boolean {
  if (Math.abs(a.length - b.length) > max) return false
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0]
    dp[0] = i
    let rowMin = dp[0]
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j]
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost)
      prev = tmp
      rowMin = Math.min(rowMin, dp[j])
    }
    if (rowMin > max) return false
  }
  return dp[b.length] <= max
}

/** 返回匹配分数；不匹配返回 null */
export function fuzzyScore(query: string, text: string): number | null {
  const q = String(query ?? '').trim().toLowerCase()
  if (!q) return 0
  const raw = String(text ?? '').toLowerCase()
  const hay = normalizeQuery(raw)
  if (!hay) return null
  const tokens = q.split(/\s+/).filter(Boolean)
  let total = 0
  for (const tokRaw of tokens) {
    const tok = normalizeQuery(tokRaw)
    if (!tok) continue
    let s: number | null = null
    const idx = hay.indexOf(tok)
    if (hay === tok) s = 1200
    else if (idx === 0) s = 950 - Math.min(200, (hay.length - tok.length) * 2)
    else if (idx > 0) s = 760 - Math.min(200, idx * 4)
    else if (isSubsequence(tok, hay)) {
      let gaps = 0
      let pos = 0
      for (const ch of tok) {
        const at = hay.indexOf(ch, pos)
        if (at < 0) break
        gaps += at - pos
        pos = at + 1
      }
      s = Math.max(120, 470 - gaps * 6 - Math.max(0, hay.length - tok.length) * 1.5)
    } else if (/^[a-z0-9]+$/.test(tokRaw) && tokRaw.length >= 4) {
      for (const word of raw.split(/[^a-z0-9]+/)) {
        if (word.length >= 3 && withinEditDistance(tokRaw, word, 1)) {
          s = Math.max(s ?? 0, 180)
        }
      }
    }
    if (s == null) return null
    total += s
  }
  return total
}

/** 搜索排序用：分数 + 使用次数微调 */
export function fuzzyRankedScore(query: string, text: string, usage = 0): number | null {
  const s = fuzzyScore(query, text)
  if (s == null) return null
  return s + Math.min(120, Math.log1p(Math.max(0, usage)) * 14)
}

export interface HighlightPart {
  text: string
  hit: boolean
}

/** 把命中部分切成高亮片段；支持连续子串与子序列两种命中 */
export function highlightParts(text: string, query: string): HighlightPart[] {
  const str = String(text ?? '')
  const q = String(query ?? '').trim().toLowerCase()
  if (!q || !str) return [{ text: str, hit: false }]
  const mask = new Array<boolean>(str.length).fill(false)

  // 归一化字符 → 原串下标映射（跳过分隔符）
  const normIdx: number[] = []
  const normChars: string[] = []
  for (let i = 0; i < str.length; i++) {
    const lower = str[i].toLowerCase()
    if (SEP.test(lower)) {
      SEP.lastIndex = 0
      continue
    }
    SEP.lastIndex = 0
    normChars.push(lower)
    normIdx.push(i)
  }
  const hay = normChars.join('')

  for (const tokRaw of q.split(/\s+/).filter(Boolean)) {
    const tok = normalizeQuery(tokRaw)
    if (!tok) continue
    // 连续子串优先（在归一化串上定位，再映射回原字符）
    let start = hay.indexOf(tok)
    if (start >= 0) {
      for (let k = start; k < start + tok.length; k++) mask[normIdx[k]] = true
      continue
    }
    // 子序列
    let pos = 0
    for (const ch of tok) {
      const at = hay.indexOf(ch, pos)
      if (at < 0) break
      mask[normIdx[at]] = true
      pos = at + 1
    }
  }

  const parts: HighlightPart[] = []
  let begin = 0
  for (let i = 1; i <= str.length; i++) {
    if (i === str.length || mask[i] !== mask[begin]) {
      parts.push({ text: str.slice(begin, i), hit: mask[begin] })
      begin = i
    }
  }
  return parts.filter((p) => p.text)
}
