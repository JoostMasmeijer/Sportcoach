import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BottomLine } from '../components/BottomLine'
import { addAgreement, getCoachMemory, setAgreementStatus, type Agreement, type CoachNote } from '../lib/queries'
import { fmtDay } from '../lib/ui'

const TYPE_TONE: Record<string, string> = { advies: 'info', besluit: 'ok', observatie: 'warn' }

function Note({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  const long = text.length > 220
  return (
    <>
      <p className={long && !open ? 'note-clamp' : ''} style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>{text}</p>
      {long && <button className="btn ghost" style={{ paddingLeft: 0, minHeight: 36 }} onClick={() => setOpen(!open)}>{open ? 'Minder' : 'Meer'}</button>}
    </>
  )
}

/** What the coach remembers: running agreements (tick off) and all coach notes. */
export function CoachMemory() {
  const [data, setData] = useState<{ agreements: Agreement[]; notes: CoachNote[] } | null>(null)
  const [text, setText] = useState('')
  const [showClosed, setShowClosed] = useState(false)
  const load = () => getCoachMemory().then(setData).catch(() => setData({ agreements: [], notes: [] }))
  useEffect(() => { load() }, [])
  const open = data?.agreements.filter((a) => a.status === 'open') ?? []
  const closed = data?.agreements.filter((a) => a.status !== 'open') ?? []

  return (
    <section>
      <Link className="back" to="/ik">‹ Ik</Link>
      <h1>Wat de coach onthoudt</h1>
      <BottomLine tone="info">{data ? `${open.length} lopende afspra${open.length === 1 ? 'ak' : 'ken'} en ${data.notes.length} notities. Je coach leest dit aan het begin van elk gesprek.` : 'Laden…'}</BottomLine>

      <div className="card stack">
        <h2>Lopende afspraken</h2>
        {data && !open.length && <p className="muted small" style={{ margin: 0 }}>Nog geen afspraken. Je coach legt ze vast als jullie iets afspreken, of je zet er zelf een bij.</p>}
        {open.map((a) => (
          <label key={a.id} className="check agreement">
            <input type="checkbox" checked={false} onChange={async () => { await setAgreementStatus(a.id, 'done'); load() }} aria-label="Afgerond" />
            <span><span>{a.text}</span><span className="muted small" style={{ display: 'block' }}>
              {a.source === 'coach' ? 'van de coach' : 'door jou'} · {fmtDay(a.created_at.slice(0, 10), { day: 'numeric', month: 'short' })}{a.review_on ? ` · bekijken op ${fmtDay(a.review_on, { day: 'numeric', month: 'short' })}` : ''}</span></span>
          </label>
        ))}
        <form className="row-between" style={{ gap: 8 }} onSubmit={async (e) => { e.preventDefault(); if (!text.trim()) return; await addAgreement(text.trim()); setText(''); load() }}>
          <input value={text} placeholder="Eigen afspraak, bijv. max 9 km per run" onChange={(e) => setText(e.target.value)} />
          <button className="btn primary" style={{ flex: 'none' }}>Voeg toe</button>
        </form>
        {closed.length > 0 && <button className="btn ghost" style={{ paddingLeft: 0 }} onClick={() => setShowClosed(!showClosed)}>{showClosed ? 'Verberg afgeronde' : `Afgeronde afspraken (${closed.length})`}</button>}
        {showClosed && closed.map((a) => (
          <div key={a.id} className="row-between small">
            <span className="muted" style={{ textDecoration: 'line-through' }}>{a.text}</span>
            <button className="btn ghost" onClick={async () => { await setAgreementStatus(a.id, 'open'); load() }}>Heropen</button>
          </div>
        ))}
      </div>

      <div className="card">
        <h2>Notities van de coach</h2>
        {data && !data.notes.length && <p className="muted small">Nog geen notities. De coach legt adviezen en besluiten vast tijdens jullie gesprekken.</p>}
        <ul className="list">
          {data?.notes.map((n) => (
            <li key={n.id} style={{ padding: '10px 0' }}>
              <div className="row-between"><span className={`pill ${TYPE_TONE[n.type] ?? 'info'}`}>{n.type}</span><span className="muted small">{fmtDay(n.created_at.slice(0, 10), { day: 'numeric', month: 'short', year: 'numeric' })}</span></div>
              <Note text={n.text} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
