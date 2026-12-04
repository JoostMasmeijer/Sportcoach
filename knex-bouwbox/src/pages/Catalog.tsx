import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { CATALOG, CATEGORIES, searchCatalog, type Category, type CatalogItem } from '../data/catalog'
import { addFromCatalog, addFromLink, catalogBookId } from '../lib/books'
import { db } from '../lib/db'
import { go } from '../lib/route'

export function Catalog() {
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<Category | 'all'>('all')
  const [link, setLink] = useState('')
  const [msg, setMsg] = useState('')
  const mine = useLiveQuery(() => db.books.toArray(), [])
  const have = new Set((mine ?? []).map((b) => b.id))
  const list = searchCatalog(CATALOG, q, cat)

  const open = async (item: CatalogItem) => go({ name: 'book', id: await addFromCatalog(item) })

  const addLink = async (e: React.FormEvent) => {
    e.preventDefault()
    const u = link.trim()
    if (!/^https:\/\/\S+$/i.test(u)) { setMsg('Een link begint met https://'); return }
    go({ name: 'book', id: await addFromLink(u) })
  }

  return (
    <>
      <input className="search" type="search" placeholder="Naam of setnummer (5 cijfers)" aria-label="Zoek een boekje"
        value={q} onChange={(e) => setQ(e.target.value)} inputMode="search" />
      <div className="chips">
        {CATEGORIES.map((c) => (
          <button key={c.id} className="chip" aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>{c.label}</button>
        ))}
      </div>
      <ul className="rows">
        {list.map((it) => {
          const owned = have.has(catalogBookId(it.code))
          return (
            <li key={it.code}>
              <span className="code">{it.code}</span>
              <span className="rname">{it.name}{it.mb && <small>{it.mb.toLocaleString('nl-NL')} MB</small>}</span>
              {it.broken ? (
                <a className="btn sm" href="https://knex.parts/knex-instructions/" target="_blank" rel="noreferrer">Link werkt niet ↗</a>
              ) : (
                <button className={'btn sm' + (owned ? '' : ' pri')} onClick={() => open(it)}>{owned ? '✓ Openen' : 'Openen'}</button>
              )}
            </li>
          )
        })}
        {!list.length && <li className="mute">Niets gevonden. Kijk bij de sites hieronder.</li>}
      </ul>

      <section className="box">
        <h2>Staat jullie boekje er niet bij?</h2>
        <p>Zoek de vijfcijferige code op de doos of het boekje, en zoek op een van deze sites:</p>
        <ul>
          <li><a href="https://www.basicfun.com/knex-instructions/" target="_blank" rel="noreferrer">Basic Fun (officieel)</a></li>
          <li><a href="https://shop.knexusergroup.org.uk/pages/instruction-books-for-knex-sets" target="_blank" rel="noreferrer">K'NEX User Group</a>: ook oude sets</li>
          <li><a href="https://knex.parts/knex-instructions/" target="_blank" rel="noreferrer">knex.parts</a></li>
          <li><a href="https://www.manualslib.com/brand/k-nex/toy.html" target="_blank" rel="noreferrer">ManualsLib</a></li>
        </ul>
        <form className="row2" onSubmit={addLink}>
          <input className="f" type="url" placeholder="Plak hier de link naar de PDF" value={link} onChange={(e) => setLink(e.target.value)} />
          <button className="btn">Toevoegen</button>
        </form>
        {msg && <p className="msg">{msg}</p>}
        <p className="mute small">Lukt de link niet? Bewaar de PDF in Bestanden en kies hem bij Mijn boekjes → Eigen PDF.</p>
      </section>
    </>
  )
}
