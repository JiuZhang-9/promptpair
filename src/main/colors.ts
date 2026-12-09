/**
 * 配色分析 / LUT（0.19.0）
 *
 * - 取色：nativeImage 解码 → 缩到 ≤320px → 采样 → median cut 取 6 个主色
 * - 统计：Lab 明度 / 彩度 / 冷暖（b*）/ 对比度（L 标准差）
 * - LUT：33³ .cube，按图片的 Lab 均值/标准差做颜色迁移（Reinhard 思路）
 *
 * 注意：单张图无法反推「原本用了哪个 LUT」。这里生成的是把中性画面
 * 推向这张图色调的 LUT，不是还原原始 LUT；界面文案必须写清楚。
 *
 * 零依赖：只用 Electron nativeImage + Node 标准库。
 */
import fs from 'node:fs'
import path from 'node:path'
import { nativeImage } from 'electron'
import type { Asset, ColorAnalysis, ColorStats, ColorSwatch, Id } from '../shared/types'
import type { Library } from './library'

interface Lab {
  L: number
  a: number
  b: number
}

interface Profile {
  meanL: number
  stdL: number
  meanA: number
  stdA: number
  meanB: number
  stdB: number
}

interface AnalysisInternal extends ColorAnalysis {
  profile: Profile
}

const cache = new Map<Id, AnalysisInternal>()

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))

function srgbToLinear(v: number): number {
  const c = v / 255
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

function linearToSrgb(v: number): number {
  const c = clamp(v, 0, 1)
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055
}

function rgbToLab(r: number, g: number, b: number): Lab {
  const R = srgbToLinear(r)
  const G = srgbToLinear(g)
  const B = srgbToLinear(b)
  const x = R * 0.4124564 + G * 0.3575761 + B * 0.1804375
  const y = R * 0.2126729 + G * 0.7151522 + B * 0.072175
  const z = R * 0.0193339 + G * 0.119192 + B * 0.9503041
  const Xn = 0.95047
  const Yn = 1
  const Zn = 1.08883
  const f = (t: number): number =>
    t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116
  const fx = f(x / Xn)
  const fy = f(y / Yn)
  const fz = f(z / Zn)
  return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) }
}

function labToRgb(L: number, a: number, b: number): [number, number, number] {
  const fy = (L + 16) / 116
  const fx = fy + a / 500
  const fz = fy - b / 200
  const finv = (t: number): number =>
    t * t * t > 0.008856 ? t * t * t : (t - 16 / 116) / 7.787
  const Xn = 0.95047
  const Yn = 1
  const Zn = 1.08883
  const x = Xn * finv(fx)
  const y = Yn * finv(fy)
  const z = Zn * finv(fz)
  const R = x * 3.2404542 + y * -1.5371385 + z * -0.4985314
  const G = x * -0.969266 + y * 1.8760108 + z * 0.041556
  const B = x * 0.0556434 + y * -0.2040259 + z * 1.0572252
  return [
    Math.round(linearToSrgb(R) * 255),
    Math.round(linearToSrgb(G) * 255),
    Math.round(linearToSrgb(B) * 255)
  ]
}

interface Sample extends Lab {
  r: number
  g: number
  /** RGB 蓝通道；Lab 的 b* 沿用 Sample.b */
  bl: number
}

interface Box {
  items: Sample[]
}

function boxSpread(box: Box): { range: number; channel: 'r' | 'g' | 'bl' } {
  let rMin = 255
  let rMax = 0
  let gMin = 255
  let gMax = 0
  let bMin = 255
  let bMax = 0
  for (const p of box.items) {
    if (p.r < rMin) rMin = p.r
    if (p.r > rMax) rMax = p.r
    if (p.g < gMin) gMin = p.g
    if (p.g > gMax) gMax = p.g
    if (p.bl < bMin) bMin = p.bl
    if (p.bl > bMax) bMax = p.bl
  }
  const rr = rMax - rMin
  const gr = gMax - gMin
  const br = bMax - bMin
  if (rr >= gr && rr >= br) return { range: rr, channel: 'r' }
  if (gr >= br) return { range: gr, channel: 'g' }
  return { range: br, channel: 'bl' }
}

/** median cut；返回按像素数降序的主色 */
function medianCut(samples: Sample[], count: number): ColorSwatch[] {
  if (!samples.length) return []
  let boxes: Box[] = [{ items: samples }]
  while (boxes.length < count) {
    let target = -1
    let targetScore = 0
    let targetChannel: 'r' | 'g' | 'bl' = 'r'
    boxes.forEach((box, i) => {
      if (box.items.length < 2) return
      const { range, channel } = boxSpread(box)
      // 范围越大、像素越多的盒子优先切；用 log 压一下数量优势
      const score = range * Math.log(1 + box.items.length)
      if (score > targetScore) {
        target = i
        targetScore = score
        targetChannel = channel
      }
    })
    if (target < 0) break
    const box = boxes[target]
    box.items.sort((p, q) => p[targetChannel] - q[targetChannel])
    const mid = Math.floor(box.items.length / 2)
    boxes = boxes
      .slice(0, target)
      .concat([{ items: box.items.slice(0, mid) }, { items: box.items.slice(mid) }], boxes.slice(target + 1))
  }

  const total = samples.length
  return boxes
    .filter((b) => b.items.length)
    .map((box) => {
      let r = 0
      let g = 0
      let bl = 0
      for (const p of box.items) {
        r += p.r
        g += p.g
        bl += p.bl
      }
      const n = box.items.length
      const hex =
        '#' +
        [r, g, bl]
          .map((v) =>
            Math.round(v / n)
              .toString(16)
              .padStart(2, '0')
          )
          .join('')
      return { hex: hex.toUpperCase(), weight: n / total }
    })
    .sort((a, b) => b.weight - a.weight)
}

function computeProfile(samples: Sample[]): Profile {
  const n = samples.length || 1
  let sL = 0
  let sL2 = 0
  let sA = 0
  let sA2 = 0
  let sB = 0
  let sB2 = 0
  for (const p of samples) {
    sL += p.L
    sL2 += p.L * p.L
    sA += p.a
    sA2 += p.a * p.a
    sB += p.b
    sB2 += p.b * p.b
  }
  const meanL = sL / n
  const meanA = sA / n
  const meanB = sB / n
  return {
    meanL,
    stdL: Math.sqrt(Math.max(0, sL2 / n - meanL * meanL)),
    meanA,
    stdA: Math.sqrt(Math.max(0, sA2 / n - meanA * meanA)),
    meanB,
    stdB: Math.sqrt(Math.max(0, sB2 / n - meanB * meanB))
  }
}

function statsOf(samples: Sample[], profile: Profile): ColorStats {
  let chroma = 0
  for (const p of samples) chroma += Math.sqrt(p.a * p.a + p.b * p.b)
  const meanChroma = chroma / (samples.length || 1)
  return {
    l: Math.round(clamp(profile.meanL, 0, 100)),
    chroma: Math.round(clamp(meanChroma * 1.6, 0, 100)),
    warm: Math.round(clamp(profile.meanB * 2.2, -100, 100)),
    contrast: Math.round(clamp(profile.stdL * 3.2, 0, 100))
  }
}

function sourcePath(lib: Library, asset: Asset): { abs: string; source: 'image' | 'thumb' } | null {
  if (asset.kind === 'image') return { abs: lib.abs(asset.relPath), source: 'image' }
  if (asset.thumbRel) return { abs: lib.abs(asset.thumbRel), source: 'thumb' }
  return null
}

function analyze(lib: Library, assetId: Id): AnalysisInternal {
  const cached = cache.get(assetId)
  if (cached) return cached
  const asset = lib.getAsset(assetId)
  if (!asset) throw new Error('找不到这条产物')
  const src = sourcePath(lib, asset)
  if (!src) throw new Error('视频没有封面帧，先运行「修复缩略图」')
  if (!fs.existsSync(src.abs)) throw new Error('媒体文件不存在')

  const original = nativeImage.createFromPath(src.abs)
  if (original.isEmpty()) throw new Error('图片解码失败')
  const { width, height } = original.getSize()
  if (!width || !height) throw new Error('图片尺寸异常')
  const max = 320
  const img =
    Math.max(width, height) > max
      ? width >= height
        ? original.resize({ width: max, quality: 'good' })
        : original.resize({ height: max, quality: 'good' })
      : original
  const size = img.getSize()
  const buf = img.toBitmap()
  if (!size.width || !size.height || !buf.length) throw new Error('图片解码失败')

  const step = Math.max(1, Math.floor(Math.sqrt((size.width * size.height) / 24000)))
  const samples: Sample[] = []
  for (let y = 0; y < size.height; y += step) {
    for (let x = 0; x < size.width; x += step) {
      const i = (y * size.width + x) * 4
      if (i + 3 >= buf.length) continue
      const a = buf[i + 3]
      if (a < 16) continue
      const bl = buf[i]
      const g = buf[i + 1]
      const r = buf[i + 2]
      const lab = rgbToLab(r, g, bl)
      samples.push({ r, g, bl, ...lab })
    }
  }
  if (!samples.length) throw new Error('这张图没有可分析的像素')

  const profile = computeProfile(samples)
  const result: AnalysisInternal = {
    assetId,
    source: src.source,
    colors: medianCut(samples, 6),
    stats: statsOf(samples, profile),
    profile
  }
  cache.set(assetId, result)
  return result
}

/** 对外：只把界面需要的字段送进渲染进程 */
export function analyzeAsset(lib: Library, assetId: Id): ColorAnalysis {
  const { assetId: id, source, colors, stats } = analyze(lib, assetId)
  return { assetId: id, source, colors, stats }
}

/**
 * 33³ .cube。输入中性参考（L 50 / a 0 / b 0，标准差 20 / 8 / 8），
 * 输出对齐到这张图的 Lab 统计。红通道变化最快（.cube 规范）。
 */
export function buildCube(profile: Profile, size = 33): string {
  const refL = 50
  const refLStd = 20
  const refAStd = 8
  const refBStd = 8
  const lines: string[] = [
    '# PromptPair color look',
    '# Generated from image statistics (Lab color transfer), not a recovered source LUT.',
    `# source L mean ${profile.meanL.toFixed(2)} std ${profile.stdL.toFixed(2)}`,
    `LUT_3D_SIZE ${size}`,
    'DOMAIN_MIN 0 0 0',
    'DOMAIN_MAX 1 1 1'
  ]
  const n = size - 1
  for (let bi = 0; bi < size; bi++) {
    for (let gi = 0; gi < size; gi++) {
      for (let ri = 0; ri < size; ri++) {
        const r = (ri / n) * 255
        const g = (gi / n) * 255
        const b = (bi / n) * 255
        const lab = rgbToLab(r, g, b)
        const L = clamp(profile.meanL + ((lab.L - refL) * profile.stdL) / refLStd, 0, 100)
        const A = clamp(profile.meanA + (lab.a * profile.stdA) / refAStd, -128, 127)
        const B = clamp(profile.meanB + (lab.b * profile.stdB) / refBStd, -128, 127)
        const [rr, gg, bb] = labToRgb(L, A, B)
        lines.push(`${(rr / 255).toFixed(6)} ${(gg / 255).toFixed(6)} ${(bb / 255).toFixed(6)}`)
      }
    }
  }
  return lines.join('\n') + '\n'
}

export function writeCube(
  lib: Library,
  assetId: Id,
  target: string
): { path: string; bytes: number } {
  const analysis = analyze(lib, assetId)
  const cube = buildCube(analysis.profile, 33)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, cube, 'utf8')
  return { path: target, bytes: Buffer.byteLength(cube, 'utf8') }
}
