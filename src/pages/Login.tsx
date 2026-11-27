import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'

/**
 * Login with an e-mailed one-time code. A code (instead of only a link) is
 * required for the iPhone home-screen app: links open in Safari, which does
 * not share its login with the installed app.
 */
export function Login() {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function sendCode(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: {
        shouldCreateUser: false, // no sign-ups: only the existing account can log in
        emailRedirectTo: window.location.origin + import.meta.env.BASE_URL,
      },
    })
    setBusy(false)
    if (error) setError('Versturen lukte niet. Controleer het e-mailadres en probeer het over een minuut opnieuw.')
    else setStep('code')
  }

  async function verify(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' })
    setBusy(false)
    if (error) setError('Deze code klopt niet of is verlopen. Vraag een nieuwe aan.')
  }

  return (
    <div className="login">
      <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={72} height={72} />
      <h1>Coach</h1>
      {step === 'email' ? (
        <form onSubmit={sendCode} className="stack">
          <label className="field">
            <span>E-mailadres</span>
            <input type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <button className="btn primary" disabled={busy}>{busy ? 'Bezig…' : 'Stuur inlogcode'}</button>
        </form>
      ) : (
        <form onSubmit={verify} className="stack">
          <p className="muted">Er is een e-mail onderweg naar {email}. Vul de code uit die e-mail in, of tik op de link als je in de browser zit.</p>
          <label className="field">
            <span>Code</span>
            <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,10}" required value={code} onChange={(e) => setCode(e.target.value)} />
          </label>
          <button className="btn primary" disabled={busy}>{busy ? 'Bezig…' : 'Inloggen'}</button>
          <button type="button" className="btn ghost" onClick={() => { setStep('email'); setCode('') }}>Ander e-mailadres</button>
        </form>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}
