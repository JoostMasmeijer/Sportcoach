// Reads the CONTENTS page of a K'NEX booklet ("Tyrannosaurus ...... 10") and
// turns it into a list of models with their pages. Plain TypeScript, no pdf.js,
// so it can be unit-tested.

export interface Model {
  name: string
  /** First page of the model (1-based PDF page). */
  page: number
  /** Last page of the model (inclusive). */
  endPage: number
  /** "Building ideas": photos only, no step-by-step instructions in this booklet. */
  ideasOnly?: boolean
}

export interface TextItem { str: string; x: number; y: number; /** width, when known */ w?: number }

/**
 * Groups loose text pieces into lines, top to bottom, left to right.
 * A wide gap on a line starts a new piece, so a column next to the contents
 * ("Start Building ...   APPLE ..... 5") does not stick to the model name.
 */
export function toLines(items: TextItem[], tolerance = 3, columnGap = 28): string[] {
  const rows: { y: number; items: TextItem[] }[] = []
  for (const it of items) {
    if (!it.str.trim()) continue
    const row = rows.find((r) => Math.abs(r.y - it.y) <= tolerance)
    if (row) row.items.push(it)
    else rows.push({ y: it.y, items: [it] })
  }
  // PDF y grows upwards, so the top line has the largest y.
  rows.sort((a, b) => b.y - a.y)
  const out: string[] = []
  for (const r of rows) {
    r.items.sort((a, b) => a.x - b.x)
    let seg: string[] = []
    let end = -Infinity
    for (const it of r.items) {
      if (seg.length && it.w !== undefined && it.x - end > columnGap) {
        out.push(seg.join(' '))
        seg = []
      }
      seg.push(it.str)
      end = it.w !== undefined ? it.x + it.w : it.x
    }
    if (seg.length) out.push(seg.join(' '))
  }
  return out.map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean)
}

// A page number can come out of the PDF as "1 3" (13), so allow single spaces between digits.
const ENTRY = /([^\d.…]*?[\p{L}][^.…]*?)\s*(?:\.\s*){2,}\s*(\d(?: ?\d){0,2})(?![\d])/gu
const IDEAS = /building ideas|bonus|idées|ideas/i

/** Finds "name ..... page" entries. Returns them in page order, one per page. */
export function parseContents(lines: string[]): { name: string; page: number }[] {
  const found: { name: string; page: number }[] = []
  for (const line of lines) {
    for (const m of line.matchAll(ENTRY)) {
      const name = m[1].replace(/^[\s\-–•:]+|[\s\-–•:]+$/g, '').replace(/\s+/g, ' ')
      const page = Number(m[2].replace(/ /g, ''))
      if (name.length < 2 || page < 1) continue
      // Two languages side by side give the same page twice: keep the first (English).
      if (found.some((f) => f.page === page)) continue
      found.push({ name, page })
    }
  }
  return found.sort((a, b) => a.page - b.page)
}

/** Turns contents entries into models with an end page, given the page count and a page offset. */
export function toModels(entries: { name: string; page: number }[], pageCount: number, offset = 0): Model[] {
  const models: Model[] = []
  entries.forEach((e, i) => {
    const page = e.page + offset
    if (page < 1 || page > pageCount) return
    const next = entries[i + 1]
    const ideasOnly = IDEAS.test(e.name)
    // The last real model ends where the ideas start; the ideas run at most 4 pages.
    const end = next ? next.page + offset - 1 : Math.min(pageCount, ideasOnly ? page + 3 : pageCount)
    models.push({ name: tidyName(e.name), page, endPage: Math.max(page, Math.min(end, pageCount)), ideasOnly: ideasOnly || undefined })
  })
  return models
}

function tidyName(name: string): string {
  if (/^building ideas$/i.test(name)) return 'Bouwideeën'
  // "HOT ROD" -> "Hot Rod"; names with lower case letters stay as they are.
  if (!/\p{Ll}/u.test(name)) {
    return name.toLowerCase().replace(/(^|[\s/&(-])(\p{L})/gu, (_, sep: string, c: string) => sep + c.toUpperCase())
  }
  return name
}

/**
 * The printed page number can differ from the PDF page (an unnumbered cover, for example).
 * Checks which offset puts the model names on their pages. pageText(p) returns the text of PDF page p;
 * leave out the contents page itself, as it holds every name.
 */
export function findOffset(entries: { name: string; page: number }[], pageText: (p: number) => string | undefined): number {
  const firstWord = (s: string) => s.split(/[\s/]+/)[0].toLowerCase()
  let best = 0
  let bestHits = -1
  for (const offset of [0, 1, -1, 2, -2]) {
    let hits = 0
    for (const e of entries.slice(0, 6)) {
      const t = pageText(e.page + offset)
      if (t && t.toLowerCase().includes(firstWord(e.name))) hits++
    }
    if (hits > bestHits) { best = offset; bestHits = hits }
  }
  return best
}

/** The model a page belongs to, if any. */
export function modelAt(models: Model[], page: number): Model | undefined {
  return models.find((m) => page >= m.page && page <= m.endPage)
}
