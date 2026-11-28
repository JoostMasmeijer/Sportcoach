import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'

export function SetPassword({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  async function save(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (pw !== pw2) return setError('De twee wachtwoorden zijn niet gelijk.')
    if (pw.length < 12 || !/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/[0-9]/.test(pw)) {
      return setError('Gebruik minstens 12 tekens, met een hoofdletter, een kleine letter en een cijfer.')
    }
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password: pw })
    setBusy(false)
    if (error) setError('Opslaan lukte niet. Vraag een nieuwe link aan en probeer het opnieuw.')
    else setDone(true)
  }

  return (
    <div className="login">
      <h1>Wachtwoord kiezen</h1>
      {done ? (
        <div className="stack">
          <p>Je wachtwoord is opgeslagen. Laat je iPhone het bewaren in de sleutelhanger als dat gevraagd wordt.</p>
          <p className="muted">Gebruik je de app vanaf je beginscherm? Open hem daar en log in met je e-mailadres en dit wachtwoord.</p>
          <button className="btn primary" onClick={onDone}>Verder</button>
        </div>
      ) : (
        <form onSubmit={save} className="stack">
          <label className="field"><span>Nieuw wachtwoord</span>
            <input type="password" autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} />
          </label>
          <label className="field"><span>Nog een keer</span>
            <input type="password" autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} />
          </label>
          <p className="muted small">Tip: laat je iPhone een sterk wachtwoord voorstellen.</p>
          <button className="btn primary" disabled={busy}>{busy ? 'Opslaan…' : 'Opslaan'}</button>
        </form>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}
