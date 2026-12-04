import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CATALOG, searchCatalog } from '../src/data/catalog'

describe('catalogue', () => {
  it('matches catalogus.csv', () => {
    const rows = readFileSync('catalogus.csv', 'utf8').trim().split('\n').slice(1).map((l) => {
      const [code, , category] = l.split(',')
      const url = l.slice(l.lastIndexOf(',') + 1)
      return { code, category, url }
    })
    expect(CATALOG.map(({ code, category, url }) => ({ code, category, url }))).toEqual(rows)
  })

  it('only links to https', () => {
    for (const it of CATALOG) expect(it.url.startsWith('https://')).toBe(true)
  })

  it('searches by name and by set number', () => {
    expect(searchCatalog(CATALOG, 'achtbaan').map((i) => i.code)).toEqual(['15146', '17038', '27146'])
    expect(searchCatalog(CATALOG, '1241').map((i) => i.code)).toEqual(['12418', '12417'])
    expect(searchCatalog(CATALOG, 'value tub').length).toBe(2)
    expect(searchCatalog(CATALOG, '', 'education').length).toBe(3)
    expect(searchCatalog(CATALOG, '35')[0].code).toBe('12418')
  })
})
