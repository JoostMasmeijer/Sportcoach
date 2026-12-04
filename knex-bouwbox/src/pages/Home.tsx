import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { Cover } from '../components/Cover'
import { addFromFile } from '../lib/books'
import { modelAt } from '../lib/contents'
import { db, type Book } from '../lib/db'
import { go, href } from '../lib/route'

export function Home() {
  const books = useLiveQuery(() => db.books.toArray())
  const fileRef = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState('')

  if (!books) return null
  const sorted = [...books].sort((a, b) => (b.openedAt ?? b.addedAt) - (a.openedAt ?? a.addedAt))
  const last = sorted.find((b) => b.openedAt)

  const onFile = async (f?: File) => {
    if (!f) return
    if (!/pdf$/i.test(f.type) && !/\.pdf$/i.test(f.name)) { setMsg('Kies een PDF-bestand.'); return }
    const id = await addFromFile(f)
    go({ name: 'book', id })
  }

  return (
    <>
      {last && <ContinueCard book={last} />}

      {!books.length ? (
        <div className="empty">
          <h1>Nog geen boekjes</h1>
          <p>Zoek het boekje van jullie set en open het. Daarna staat het hier, ook zonder internet.</p>
          <a className="btn pri big" href="#/zoeken">Boekje zoeken</a>
        </div>
      ) : (
        <>
          <h2 className="section">Mijn boekjes</h2>
          <div className="grid">
            {sorted.map((b) => (
              <a key={b.id} className="card" href={href({ name: 'book', id: b.id })}>
                <Cover book={b} />
                <div className="cbody">
                  <h3>{b.title}</h3>
                  <div className="meta">
                    {b.code && <span className="code">{b.code}</span>}
                    {b.fileId ? <span className="ok">✓ Offline</span> : <span className="mute">Nog ophalen</span>}
                  </div>
                </div>
              </a>
            ))}
          </div>
        </>
      )}

      <div className="actions">
        {books.length > 0 && <a className="btn" href="#/zoeken">+ Boekje zoeken</a>}
        <button className="btn" onClick={() => fileRef.current?.click()}>+ Eigen PDF</button>
        <input ref={fileRef} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => onFile(e.target.files?.[0])} />
      </div>
      {msg && <p className="msg">{msg}</p>}
    </>
  )
}

function ContinueCard({ book }: { book: Book }) {
  const model = book.models ? modelAt(book.models, book.lastPage) : undefined
  return (
    <a className="continue" href={href({ name: 'book', id: book.id })}>
      <Cover book={book} />
      <div>
        <div className="kicker">Verder bouwen</div>
        <h2>{model && !model.ideasOnly ? model.name : book.title}</h2>
        <div className="meta">
          {model && !model.ideasOnly ? `${book.title} · ` : ''}bladzijde {book.lastPage}
          {book.pageCount ? ` van ${book.pageCount}` : ''}
        </div>
      </div>
      <span className="go" aria-hidden="true">▶</span>
    </a>
  )
}
