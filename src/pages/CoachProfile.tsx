import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BottomLine, type Tone } from '../components/BottomLine'
import { getCoachProfile, saveCoachProfile } from '../lib/queries'

export function CoachProfile() {
  const [text, setText] = useState<string | null>(null)
  const [orig, setOrig] = useState('')
  const [meta, setMeta] = useState<{ version: number; updated_at: string | null }>({ version: 0, updated_at: null })
  const [line, setLine] = useState<[Tone, string] | null>(null)
  const [busy, setBusy] = useState(false)
  const load = () => getCoachProfile().then((p) => { setText(p.markdown); setOrig(p.markdown); setMeta(p) })
  useEffect(() => { load().catch(() => setLine(['alert', 'Laden lukte niet.'])) }, [])

  const dirty = text != null && text !== orig
  return (
    <section>
      <Link className="back" to="/instellingen">‹ Instellingen</Link>
      <h1>Coachprofiel</h1>
      <BottomLine tone={line?.[0] ?? (text ? 'ok' : 'info')}>
        {line?.[1] ?? (text ? `Versie ${meta.version}, laatst gewijzigd ${meta.updated_at ? new Date(meta.updated_at).toLocaleString('nl-NL', { dateStyle: 'medium', timeStyle: 'short' }) : '–'}.`
          : 'Plak hier je coachprofiel (markdown). De coach leest dit aan het begin van elk gesprek.')}
      </BottomLine>
      <textarea className="md" value={text ?? ''} disabled={text == null} spellCheck={false}
        onChange={(e) => { setText(e.target.value); setLine(null) }} placeholder="# Coachprofiel&#10;&#10;Plak hier de tekst uit je coachprofiel.md" />
      <p className="muted small">Wordt alleen in je eigen database bewaard. Bij elke wijziging blijft de vorige versie bewaard.</p>
      <button className="btn primary wide" disabled={!dirty || busy} onClick={async () => {
        setBusy(true)
        try { await saveCoachProfile(text!); await load(); setLine(['ok', 'Coachprofiel opgeslagen.']) } catch { setLine(['alert', 'Opslaan lukte niet.']) }
        setBusy(false)
      }}>{busy ? 'Opslaan…' : dirty ? 'Opslaan' : 'Opgeslagen'}</button>
    </section>
  )
}
