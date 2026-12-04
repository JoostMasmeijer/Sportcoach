import { describe, expect, it } from 'vitest'
import { clampView, fitScale, renderRatio, zoomAround, MAX_CANVAS_PIXELS } from '../src/lib/view'

const page = { w: 792, h: 612 } // landscape booklet page
const phone = { w: 390, h: 700 }

describe('reader maths', () => {
  it('fits a landscape page to the width of a portrait phone', () => {
    expect(fitScale(page, phone)).toBeCloseTo(390 / 792)
  })

  it('centres the page at zoom 1', () => {
    const v = clampView({ zoom: 1, x: 999, y: -999 }, page, phone)
    expect(v.x).toBeCloseTo(0)
    expect(v.y).toBeCloseTo((700 - 612 * (390 / 792)) / 2)
  })

  it('keeps the point under the fingers still while zooming', () => {
    const v = zoomAround({ zoom: 1, x: 0, y: 100 }, 2, 195, 300)
    // the page point under (195,300) before: ((195-0)/1, (300-100)/1); after: same screen point
    expect((195 - v.x) / 2).toBeCloseTo(195)
    expect((300 - v.y) / 2).toBeCloseTo(200)
  })

  it('does not let a zoomed page slide off screen', () => {
    const v = clampView({ zoom: 3, x: 500, y: 500 }, page, phone)
    expect(v.x).toBe(0)
    const w = 792 * fitScale(page, phone) * 3
    const v2 = clampView({ zoom: 3, x: -99999, y: 0 }, page, phone)
    expect(v2.x).toBeCloseTo(390 - w)
  })

  it('limits zoom between 1 and 6', () => {
    expect(clampView({ zoom: 20, x: 0, y: 0 }, page, phone).zoom).toBe(6)
    expect(clampView({ zoom: 0.2, x: 0, y: 0 }, page, phone).zoom).toBe(1)
  })

  it('lowers the pixel ratio for huge canvases (iOS limit)', () => {
    expect(renderRatio(390, 300, 3)).toBe(3)
    const r = renderRatio(2400, 1850, 3)
    expect(2400 * 1850 * r * r).toBeLessThanOrEqual(MAX_CANVAS_PIXELS + 1)
  })
})

import { halfView, splitZoom } from '../src/lib/view'

describe('half pages on an upright phone', () => {
  it('splits a landscape page on a portrait phone', () => {
    const z = splitZoom(page, phone)!
    expect(z).toBeGreaterThan(1.3)
    // at that zoom the page fills the height
    expect(612 * fitScale(page, phone) * z).toBeCloseTo(700)
  })

  it('does not split on a tablet in landscape or for portrait pages', () => {
    expect(splitZoom(page, { w: 1180, h: 680 })).toBeNull()
    expect(splitZoom({ w: 612, h: 792 }, phone)).toBeNull()
  })

  it('shows the left and the right edge', () => {
    const z = splitZoom(page, phone)!
    const w = 792 * fitScale(page, phone) * z
    expect(halfView(page, phone, z, 0).x).toBe(0)
    expect(halfView(page, phone, z, 1).x).toBeCloseTo(390 - w)
  })
})
