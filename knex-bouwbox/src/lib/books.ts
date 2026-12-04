import type { CatalogItem } from '../data/catalog'
import { askPersistent, db, newId, saveFile, type Book } from './db'
import { downloadPdf } from './download'

export const catalogBookId = (code: string) => 'cat-' + code

/** Adds a catalogue booklet to "Mijn boekjes" (once) and returns its id. */
export async function addFromCatalog(item: CatalogItem): Promise<string> {
  const id = catalogBookId(item.code)
  if (!(await db.books.get(id))) {
    await db.books.add({ id, title: item.name, code: item.code, sourceUrl: item.url, lastPage: 1, addedAt: Date.now() })
  }
  return id
}

export async function addFromLink(url: string, title?: string): Promise<string> {
  const id = 'b-' + newId()
  let name = title?.trim()
  if (!name) {
    try { name = decodeURIComponent(new URL(url).pathname.split('/').pop() || '') } catch { /* ignore */ }
    name = (name || 'Boekje').replace(/\.pdf$/i, '').replace(/[-_]+/g, ' ').trim()
  }
  await db.books.add({ id, title: name, sourceUrl: url, lastPage: 1, addedAt: Date.now() })
  return id
}

export async function addFromFile(file: File): Promise<string> {
  const id = 'b-' + newId()
  const fileId = await saveFile(file)
  const title = file.name.replace(/\.pdf$/i, '').replace(/[-_]+/g, ' ').trim() || 'Eigen boekje'
  const code = title.match(/\b\d{5}\b/)?.[0]
  await db.books.add({ id, title, code, fileId, size: file.size, lastPage: 1, addedAt: Date.now() })
  askPersistent()
  return id
}

/** Attach a file the family downloaded themselves to an existing booklet. */
export async function attachFile(book: Book, file: File) {
  const fileId = await saveFile(file)
  if (book.fileId) await db.files.delete(book.fileId)
  await db.books.update(book.id, { fileId, size: file.size, models: undefined, pageCount: undefined, cover: undefined })
}

/** The PDF of a booklet: from this device, or fetched once and stored. */
export async function getPdfBlob(book: Book, onProgress?: (f: number) => void, signal?: AbortSignal): Promise<Blob> {
  if (book.fileId) {
    const f = await db.files.get(book.fileId)
    if (f) return f.blob
  }
  if (!book.sourceUrl) throw new Error('no-source')
  const blob = await downloadPdf(book.sourceUrl, onProgress, signal)
  const fileId = await saveFile(blob)
  await db.books.update(book.id, { fileId, size: blob.size })
  askPersistent()
  return blob
}
