// pdf.js setup. The legacy build also runs on older iPads.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { findOffset, parseContents, toLines, toModels, type Model } from './contents'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

const res = (dir: string) => new URL(`pdfjs/${dir}/`, document.baseURI).href

export type { PDFDocumentProxy }

export async function openPdf(blob: Blob): Promise<PDFDocumentProxy> {
  const data = new Uint8Array(await blob.arrayBuffer())
  return pdfjs.getDocument({
    data,
    standardFontDataUrl: res('standard_fonts'),
    wasmUrl: res('wasm'),
    iccUrl: res('iccs'),
  }).promise
}

async function pageLines(doc: PDFDocumentProxy, n: number): Promise<string[]> {
  const page = await doc.getPage(n)
  const tc = await page.getTextContent()
  const items = tc.items.flatMap((it) =>
    'str' in it ? [{ str: it.str, x: it.transform[4] as number, y: it.transform[5] as number, w: it.width }] : [])
  return toLines(items)
}

/** Looks for a contents page in the first pages and turns it into models. */
export async function readModels(doc: PDFDocumentProxy): Promise<Model[]> {
  const n = doc.numPages
  for (let p = 1; p <= Math.min(5, n); p++) {
    const entries = parseContents(await pageLines(doc, p))
    if (entries.length < 2) continue
    const texts = new Map<number, string>()
    for (const e of entries.slice(0, 6)) {
      for (const d of [-2, -1, 0, 1, 2]) {
        const q = e.page + d
        if (q >= 1 && q <= n && q !== p && !texts.has(q)) texts.set(q, (await pageLines(doc, q)).join(' '))
      }
    }
    const offset = findOffset(entries, (q) => texts.get(q))
    return toModels(entries, n, offset)
  }
  return []
}
