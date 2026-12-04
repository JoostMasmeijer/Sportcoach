// Maths for the booklet reader: fitting a page, zooming around a point,
// keeping the page on screen, and staying under the iOS canvas limit.

export interface View { zoom: number; x: number; y: number }
export interface Size { w: number; h: number }

export const MIN_ZOOM = 1
export const MAX_ZOOM = 6
/** iOS Safari refuses canvases larger than 16,777,216 pixels; stay under it. */
export const MAX_CANVAS_PIXELS = 16_000_000

/** Scale at which the whole page fits the stage. */
export function fitScale(page: Size, stage: Size): number {
  return Math.min(stage.w / page.w, stage.h / page.h)
}

const clampN = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Keeps a zoomed page covering the stage, and centres it when smaller. */
export function clampView(v: View, page: Size, stage: Size): View {
  const zoom = clampN(v.zoom, MIN_ZOOM, MAX_ZOOM)
  const s = fitScale(page, stage) * zoom
  const w = page.w * s
  const h = page.h * s
  const x = w <= stage.w ? (stage.w - w) / 2 : clampN(v.x, stage.w - w, 0)
  const y = h <= stage.h ? (stage.h - h) / 2 : clampN(v.y, stage.h - h, 0)
  return { zoom, x, y }
}

/** Zooms to `zoom` while keeping the point (px, py) on the stage still. */
export function zoomAround(v: View, zoom: number, px: number, py: number): View {
  const z = clampN(zoom, MIN_ZOOM, MAX_ZOOM)
  const k = z / v.zoom
  return { zoom: z, x: px - (px - v.x) * k, y: py - (py - v.y) * k }
}

/** Device pixel ratio to render at, lowered when the canvas would get too big. */
export function renderRatio(cssW: number, cssH: number, dpr: number): number {
  const area = cssW * cssH * dpr * dpr
  return area <= MAX_CANVAS_PIXELS ? dpr : Math.sqrt(MAX_CANVAS_PIXELS / (cssW * cssH))
}

/**
 * Phone held upright, booklet page in landscape: the whole page would be tiny.
 * Then show the page in two halves at full height. Returns the zoom for that,
 * or null when the page fits well enough as it is.
 */
export function splitZoom(page: Size, stage: Size): number | null {
  if (page.w / page.h < 1.15 || stage.w / stage.h > 0.9) return null
  const z = stage.h / (page.h * fitScale(page, stage))
  return z >= 1.3 ? Math.min(z, MAX_ZOOM) : null
}

/** View on the left (0) or right (1) half of a page at the given zoom. */
export function halfView(page: Size, stage: Size, zoom: number, half: 0 | 1): View {
  return clampView({ zoom, x: half === 0 ? 0 : -1e9, y: 0 }, page, stage)
}
