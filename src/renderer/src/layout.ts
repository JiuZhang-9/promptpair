/**
 * 画廊与左侧覆盖抽屉的几何约定（0.21.2）。
 *
 * 约束：Ctrl+B 开合侧栏时，画廊宽度、卡片坐标和列数完全不变；
 * 侧栏展开时正好盖住整数列卡片，右边缘与下一列卡片左边缘对齐——
 * 既不切半张卡，也不在侧栏和卡片之间留下任何空白条。
 */
export const GRID_PAD = 18
export const GRID_GAP = 14
/** 默认卡片 200px 时：18 + 200 + 14 = 232，正好是第一列右边 + 间隙 */
export const SIDEBAR_BASE = GRID_PAD + 200 + GRID_GAP

export interface SidebarMetrics {
  /** 侧栏宽度（px），右边缘永远对齐某一列卡片的左边缘 */
  sidebarW: number
  /** 网格左起点（px）；卡片宽度变化时微调，使列边界仍与侧栏右边缘重合 */
  leftPad: number
  /** 侧栏盖住的完整列数（至少 0；默认卡片为 1） */
  colsUnder: number
}

export function sidebarMetrics(cardW: number): SidebarMetrics {
  const band = cardW + GRID_GAP
  const colsUnder = Math.floor((SIDEBAR_BASE - GRID_PAD) / band)
  if (colsUnder >= 1) {
    return {
      sidebarW: SIDEBAR_BASE,
      leftPad: SIDEBAR_BASE - colsUnder * band,
      colsUnder
    }
  }
  // 卡片比侧栏还宽：侧栏加宽到正好一列，仍然不切卡、不留缝
  return {
    sidebarW: GRID_PAD + band,
    leftPad: GRID_PAD,
    colsUnder: 0
  }
}
