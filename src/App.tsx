import { useState } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { arrivedForPassword, configOk } from './lib/supabase'
import { BASE } from './lib/base'
import { SetPassword } from './pages/SetPassword'
import { Layout } from './components/Layout'
import { Login } from './pages/Login'
import { Placeholder } from './pages/Placeholder'
import { Today } from './pages/Today'
import { Sessions } from './pages/Sessions'
import { SessionDetail } from './pages/SessionDetail'
import { Trends } from './pages/Trends'
import { Week } from './pages/Week'
import { CoachProfile } from './pages/CoachProfile'
import { OAuthConsent } from './pages/OAuthConsent'
import { Settings } from './pages/Settings'
import { Import } from './pages/Import'

function Routed() {
  const { session, loading } = useAuth()
  const [setPw, setSetPw] = useState(arrivedForPassword)
  if (loading) return <div className="center muted">Laden…</div>
  if (!session) return <Login />
  if (setPw) return <SetPassword onDone={() => setSetPw(false)} />
  if (/\/oauth\/consent\/?$/.test(window.location.pathname)) return <OAuthConsent />
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Today />} />
        <Route path="sessies" element={<Sessions />} />
        <Route path="sessies/:id" element={<SessionDetail />} />
        <Route path="trends" element={<Trends />} />
        <Route path="week" element={<Week />} />
        <Route path="instellingen" element={<Settings />} />
        <Route path="import" element={<Import />} />
        <Route path="instellingen/coachprofiel" element={<CoachProfile />} />
        <Route path="*" element={<Placeholder title="Niet gevonden" line="Deze pagina bestaat niet." />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  if (!configOk) {
    return <div className="center"><p>De app is nog niet geconfigureerd (Supabase-adres ontbreekt).</p></div>
  }
  return (
    <AuthProvider>
      <BrowserRouter basename={BASE}>
        <Routed />
      </BrowserRouter>
    </AuthProvider>
  )
}
