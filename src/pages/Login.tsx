import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { appUrl, BASE } from '../lib/base'

/**
 * E-mail + password. On iPhone the password is stored in the keychain and
 * filled in with Face ID, which also works inside the home-screen app.
 * Supabase's free plan does not allow custom e-mail templates (no login
 * codes), and e-mail links open in Safari instead of the installed app.
 */
export function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState<'login' | 'reset' | 'sent'>('login')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function login(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (error) setError('Inloggen lukte niet. Controleer je e-mailadres en wachtwoord.')
  }

  async function reset(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: appUrl() })
    setBusy(false)
    if (error) setError('Versturen lukte niet. Probeer het over een paar minuten opnieuw (er geldt een limiet per uur).')
    else setMode('sent')
  }

  return (
    <div className="login">
      <img src={`${BASE}icon.svg`} alt="" width={72} height={72} />
      <h1>Coach</h1>
      {mode === 'login' && (
        <form onSubmit={login} className="stack">
          <label className="field"><span>E-mailadres</span>
            <input type="email" name="email" autoComplete="username" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="field"><span>Wachtwoord</span>
            <input type="password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <button className="btn primary" disabled={busy}>{busy ? 'Bezig…' : 'Inloggen'}</button>
          <button type="button" className="btn ghost" onClick={() => { setMode('reset'); setError(null) }}>Wachtwoord instellen of vergeten</button>
        </form>
      )}
      {mode === 'reset' && (
        <form onSubmit={reset} className="stack">
          <p className="muted">Je krijgt een e-mail met een link. Open die link op dit apparaat en kies daar je wachtwoord.</p>
          <label className="field"><span>E-mailadres</span>
            <input type="email" autoComplete="username" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <button className="btn primary" disabled={busy}>{busy ? 'Bezig…' : 'Stuur link'}</button>
          <button type="button" className="btn ghost" onClick={() => setMode('login')}>Terug</button>
        </form>
      )}
      {mode === 'sent' && (
        <div className="stack">
          <p>Kijk in je mail (ook bij spam). De e-mail komt van Supabase en heet <em>Reset Your Password</em>. Tik op de link en kies een wachtwoord.</p>
          <button className="btn ghost" onClick={() => setMode('login')}>Terug naar inloggen</button>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}
