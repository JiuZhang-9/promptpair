/**
 * 画廊与左侧覆盖抽屉的几何约定（0.21.3）。
 *
 * 约束：
 * - 卡片宽度以「缩略图大小」为目标，但列宽会吸收余量：在「当前列数」和「多一列」之间
 *   选择更接近目标宽度的一种，铺满画布左右（仅保留 18px 边距），右侧不再留大块空白。
 * - Ctrl+B 开合侧栏不改变画布宽度 / 列数 / 卡片位置，因此不会重排。
 * - 侧栏宽度永远等于 `18 + k × (实际卡片宽 + 14)`，右边缘正好落在卡片列边界：
 *   展开时覆盖整数列、不切半张卡、不留下任何细缝；收起后直接露出。
 */
export const GRID_PAD = 18
export const GRID_GAP = 14
/** 侧栏最小合理宽度（避免卡片很小时侧栏过窄） */
export const SIDEBAR_MIN = 220

export interface GalleryMetrics {
  /** 实际卡片宽度（px），由可用宽度和列数摊平得到，铺满画布 */
  cardW: number
  /** 列数 */
  cols: number
  /** 侧栏宽度（px），右边缘永远对齐某列卡片左边缘 */
  sidebarW: number
  /** 侧栏盖住的完整列数（至少 1） */
  colsUnder: number
  /** 画廊左起点（固定为 GRID_PAD） */
  leftPad: number
}

/** 给定可用宽度（已扣除左右边距）与目标宽度，选列数并摊平卡片宽度 */
function fitColumns(available: number, target: number): { cols: number; cardW: number } {
  const avail = Math.max(1, available)
  const want = Math.max(90, target)
  const base = Math.max(1, Math.floor((avail + GRID_GAP) / (want + GRID_GAP)))
  const widthFor = (n: number): number => (avail - (n - 1) * GRID_GAP) / n
  const wBase = widthFor(base)
  const wUp = widthFor(base + 1)
  if (wUp >= 80 && Math.abs(wUp - want) < Math.abs(wBase - want)) {
    return { cols: base + 1, cardW: wUp }
  }
  return { cols: base, cardW: wBase }
}

export function galleryMetrics(viewportW: number, thumbSize: number): GalleryMetrics {
  const cardTarget = Math.max(90, thumbSize)
  const { cols, cardW } = fitColumns(viewportW - GRID_PAD * 2, cardTarget)
  const band = cardW + GRID_GAP
  const colsUnder = Math.max(1, Math.ceil((SIDEBAR_MIN - GRID_PAD) / band))
  const sidebarW = GRID_PAD + colsUnder * band
  return {
    cardW,
    cols,
    sidebarW,
    colsUnder,
    leftPad: GRID_PAD
  }
}
