import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { BottomLine } from '../components/BottomLine'

export function Settings() {
  const { session } = useAuth()
  return (
    <section>
      <h1>Instellingen</h1>
      <BottomLine>Je bent ingelogd. Polar-koppeling, zones en regels komen in de volgende mijlpalen.</BottomLine>
      <div className="card">
        <h2>Account</h2>
        <p className="muted">{session?.user.email}</p>
        <button className="btn" onClick={() => supabase.auth.signOut()}>Uitloggen</button>
      </div>
      <p className="muted small">Versie {__APP_VERSION__}</p>
    </section>
  )
}
