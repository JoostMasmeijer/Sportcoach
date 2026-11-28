import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

interface Grant { client: { id: string; name: string }; scopes: string[]; granted_at: string }

export function GrantsSection() {
  const [grants, setGrants] = useState<Grant[] | null>(null)
  const load = () => supabase.auth.oauth.listGrants().then(({ data }) => setGrants((data ?? []) as Grant[]))
  useEffect(() => { load() }, [])
  return (
    <div className="card"><h2>Gekoppelde apps (Claude-connector)</h2><div className="stack">
      {grants?.length === 0 && <p className="muted small" style={{ margin: 0 }}>Nog geen apps gekoppeld. Voeg de connector toe in Claude (zie README).</p>}
      {grants?.map((g) => (
        <div key={g.client.id} className="row-between">
          <div><strong>{g.client.name || 'Onbekende app'}</strong><div className="muted small">sinds {new Date(g.granted_at).toLocaleDateString('nl-NL')}</div></div>
          <button className="btn" onClick={async () => {
            if (!confirm(`Toegang van ${g.client.name || 'deze app'} intrekken?`)) return
            await supabase.auth.oauth.revokeGrant({ clientId: g.client.id }); load()
          }}>Intrekken</button>
        </div>
      ))}
    </div></div>
  )
}
