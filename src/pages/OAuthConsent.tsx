import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { BottomLine } from '../components/BottomLine'

interface Details { authorization_id: string; redirect_uri: string; client: { name: string; uri: string }; scope?: string }

/**
 * OAuth consent screen (Supabase Auth OAuth 2.1 server). Claude's connector
 * sends you here once; approving gives that client access to your data
 * through the MCP server, limited by RLS to your own account.
 */
export function OAuthConsent() {
  const id = new URLSearchParams(window.location.search).get('authorization_id')
  const [d, setD] = useState<Details | null>(null)
  const [err, setErr] = useState<string | null>(id ? null : 'Er ontbreekt een autorisatie-ID in de link.')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!id) return
    supabase.auth.oauth.getAuthorizationDetails(id).then(({ data, error }) => {
      if (error || !data) return setErr('Dit koppelverzoek is ongeldig of verlopen. Start het koppelen opnieuw vanuit Claude.')
      if (!('authorization_id' in data)) { window.location.href = data.redirect_url; return } // consent given before
      setD(data as unknown as Details)
    })
  }, [id])

  const host = (() => { try { return d ? new URL(d.redirect_uri).hostname : '' } catch { return '' } })()
  const trusted = /(^|\.)claude\.(ai|com)$/.test(host) || host === 'localhost' || host === '127.0.0.1'

  async function decide(approve: boolean) {
    setBusy(true)
    const { data, error } = approve ? await supabase.auth.oauth.approveAuthorization(id!) : await supabase.auth.oauth.denyAuthorization(id!)
    if (error || !data) { setErr('Dat lukte niet. Probeer het opnieuw vanuit Claude.'); setBusy(false); return }
    window.location.href = data.redirect_url
  }

  return (
    <div className="login">
      <h1>Toegang geven?</h1>
      {err && <BottomLine tone="alert">{err}</BottomLine>}
      {d && (
        <div className="stack">
          <BottomLine tone={trusted ? 'info' : 'alert'}>
            {trusted ? `${d.client.name || 'Claude'} wil als je coach bij je trainingsgegevens kunnen.`
              : `Let op: deze app stuurt je terug naar ${host}, niet naar Claude. Weiger als je dit niet zelf hebt gestart.`}
          </BottomLine>
          <div className="card stack">
            <div><strong>App:</strong> {d.client.name || 'onbekend'}</div>
            <div className="small muted">Terug naar: {d.redirect_uri}</div>
            <div className="small">De coach kan je trainingen, herstel, plannen, doelen, schoenen en coachprofiel lezen, en notities, weekplannen, je coachprofiel en sessielogs schrijven. Alleen jouw eigen gegevens.</div>
            <div className="small muted">Intrekken kan altijd via Instellingen → Gekoppelde apps.</div>
          </div>
          <button className="btn primary" disabled={busy} onClick={() => decide(true)}>Toestaan</button>
          <button className="btn" disabled={busy} onClick={() => decide(false)}>Weigeren</button>
        </div>
      )}
      {!d && !err && <p className="muted">Laden…</p>}
    </div>
  )
}
