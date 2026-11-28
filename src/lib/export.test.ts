import { describe, expect, it, vi } from 'vitest'
vi.mock('./supabase', () => ({ supabase: {} }))
import { toCsv } from './export'

describe('CSV export', () => {
  it('quotes values and serialises objects', () => {
    expect(toCsv([{ a: 1, b: 'x,y', c: { k: 'v' } }, { a: null, b: 'he said "hi"' }]))
      .toBe('a,b,c\n1,"x,y","{""k"":""v""}"\n,"he said ""hi""",\n')
    expect(toCsv([])).toBe('')
  })
})
