import { db, type Book } from './db'
import { readModels, type PDFDocumentProxy } from './pdf'

/** One-time work after the first open: page count, cover picture and models. */
export async function enrich(book: Book, doc: PDFDocumentProxy) {
  const patch: Partial<Book> = {}
  if (book.pageCount !== doc.numPages) patch.pageCount = doc.numPages
  if (!book.cover) {
    try { patch.cover = await renderCover(doc) } catch { /* not essential */ }
  }
  if (book.models === undefined) {
    try { patch.models = await readModels(doc) } catch { patch.models = [] }
  }
  if (Object.keys(patch).length) await db.books.update(book.id, patch)
}

async function renderCover(doc: PDFDocumentProxy): Promise<Blob | undefined> {
  const page = await doc.getPage(1)
  const base = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: 480 / base.width })
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(viewport.width)
  canvas.height = Math.round(viewport.height)
  await page.render({ canvas, viewport }).promise
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? undefined), 'image/jpeg', 0.8))
}
