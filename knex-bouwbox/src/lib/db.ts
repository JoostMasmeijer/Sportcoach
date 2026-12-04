import Dexie, { type EntityTable } from 'dexie'
import type { Model } from './contents'

export interface Book {
  id: string
  title: string
  /** Set number of the booklet, if known. */
  code?: string
  /** Where the booklet came from; always kept, also for an uploaded copy. */
  sourceUrl?: string
  /** Id in `files` once the PDF is stored on this device. */
  fileId?: string
  size?: number
  pageCount?: number
  /** Bookmark: the page you were on (1-based). */
  lastPage: number
  /** Models read from the contents page; undefined = not looked yet. */
  models?: Model[]
  /** Small picture of the cover, made on this device. */
  cover?: Blob
  addedAt: number
  openedAt?: number
}

export interface StoredFile {
  id: string
  blob: Blob
  type: string
  size: number
  savedAt: number
}

export const db = new Dexie('knex-bouwbox') as Dexie & {
  books: EntityTable<Book, 'id'>
  files: EntityTable<StoredFile, 'id'>
}

db.version(1).stores({
  books: 'id, code, openedAt, addedAt',
  files: 'id',
})

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

export async function saveFile(blob: Blob): Promise<string> {
  const id = 'f-' + newId()
  await db.files.put({ id, blob, type: blob.type || 'application/pdf', size: blob.size, savedAt: Date.now() })
  return id
}

/** Removes the stored PDF but keeps the booklet, its bookmark and models. */
export async function forgetFile(book: Book) {
  await db.transaction('rw', db.books, db.files, async () => {
    if (book.fileId) await db.files.delete(book.fileId)
    await db.books.update(book.id, { fileId: undefined, size: undefined })
  })
}

export async function deleteBook(book: Book) {
  await db.transaction('rw', db.books, db.files, async () => {
    if (book.fileId) await db.files.delete(book.fileId)
    await db.books.delete(book.id)
  })
}

/** Ask the browser not to clear our data when space runs low. */
export async function askPersistent(): Promise<boolean | undefined> {
  try {
    if (!navigator.storage?.persist) return undefined
    if (await navigator.storage.persisted()) return true
    return await navigator.storage.persist()
  } catch {
    return undefined
  }
}
