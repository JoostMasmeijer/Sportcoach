import { describe, expect, it } from 'vitest'
import { findOffset, modelAt, parseContents, toLines, toModels } from '../src/lib/contents'

const lines = [
  '(EN)',
  'CONTENTS',
  'Ice Cream Cone/Fish ...... 4',
  'Coconut Tree ................. 5',
  'Tyrannosaurus .............. 10',
  'Ferris Wheel ................. 12',
  'Excavator...................... 17',
  'Building Ideas ..............20',
  'Parts List',
]

describe('parseContents', () => {
  it('reads name and page, also without spaces around the dots', () => {
    expect(parseContents(lines)).toEqual([
      { name: 'Ice Cream Cone/Fish', page: 4 },
      { name: 'Coconut Tree', page: 5 },
      { name: 'Tyrannosaurus', page: 10 },
      { name: 'Ferris Wheel', page: 12 },
      { name: 'Excavator', page: 17 },
      { name: 'Building Ideas', page: 20 },
    ])
  })

  it('keeps the first language when two columns share a line', () => {
    expect(parseContents(['Plane ....... 6 Avion ........ 6', 'Skier ..... 7 Skieur ..... 7'])).toEqual([
      { name: 'Plane', page: 6 },
      { name: 'Skier', page: 7 },
    ])
  })

  it('reads a page number that came out as separate digits', () => {
    expect(parseContents(['SCOOTER ...................... 1 3', 'FAN.................15'])).toEqual([
      { name: 'SCOOTER', page: 13 },
      { name: 'FAN', page: 15 },
    ])
  })

  it('ignores ordinary text and numbers', () => {
    expect(parseContents(['Ages 7+', '35 MODEL ULTIMATE', 'Before you start building, compare the parts.'])).toEqual([])
  })
})

describe('toModels', () => {
  it('gives each model an end page and marks the ideas pages', () => {
    const models = toModels(parseContents(lines), 24)
    expect(models[2]).toEqual({ name: 'Tyrannosaurus', page: 10, endPage: 11 })
    expect(models[4]).toEqual({ name: 'Excavator', page: 17, endPage: 19 })
    expect(models[5]).toEqual({ name: 'Bouwideeën', page: 20, endPage: 23, ideasOnly: true })
  })

  it('turns names in capitals into normal names', () => {
    expect(toModels([{ name: 'PICK-UP TRUCK', page: 6 }, { name: 'GIRAFFE, FENCE & TREE', page: 8 }], 20).map((m) => m.name))
      .toEqual(['Pick-Up Truck', 'Giraffe, Fence & Tree'])
  })

  it('applies an offset and drops pages outside the booklet', () => {
    const models = toModels([{ name: 'Boat', page: 3 }, { name: 'Car', page: 30 }], 10, 1)
    expect(models).toEqual([{ name: 'Boat', page: 4, endPage: 10 }])
  })

  it('finds the model for a page', () => {
    const models = toModels(parseContents(lines), 24)
    expect(modelAt(models, 11)?.name).toBe('Tyrannosaurus')
    expect(modelAt(models, 2)).toBeUndefined()
  })
})

describe('findOffset', () => {
  it('is 0 when printed and PDF pages match', () => {
    const pages: Record<number, string> = { 4: 'Ice Cream Cone', 5: 'Coconut Tree', 10: 'Tyrannosaurus' }
    expect(findOffset(parseContents(lines), (p) => pages[p])).toBe(0)
  })
  it('detects an extra cover page', () => {
    const pages: Record<number, string> = { 5: 'Ice Cream Cone', 6: 'Coconut Tree', 11: 'Tyrannosaurus' }
    expect(findOffset(parseContents(lines), (p) => pages[p])).toBe(1)
  })
})

describe('toLines', () => {
  it('splits a line at a wide gap, so a side column does not stick to the name', () => {
    expect(toLines([
      { str: 'Start Building', x: 10, y: 400, w: 80 },
      { str: 'APPLE.......... 5', x: 300, y: 400, w: 120 },
    ])).toEqual(['Start Building', 'APPLE.......... 5'])
  })

  it('joins pieces on the same height, top line first', () => {
    expect(toLines([
      { str: '4', x: 200, y: 500 },
      { str: 'Coconut Tree', x: 10, y: 480 },
      { str: 'Fish ......', x: 10, y: 501 },
      { str: '5', x: 200, y: 479 },
      { str: '..........', x: 100, y: 480 },
    ])).toEqual(['Fish ...... 4', 'Coconut Tree .......... 5'])
  })
})
