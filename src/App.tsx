import { useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { arrivedForPassword, configOk } from './lib/supabase'
import { BASE } from './lib/base'
import { SetPassword } from './pages/SetPassword'
import { Layout } from './components/Layout'
import { Login } from './pages/Login'
import { Placeholder } from './pages/Placeholder'
import { Today } from './pages/Today'
import { SessionDetail } from './pages/SessionDetail'
import { Insights } from './pages/Insights'
import { Training } from './pages/Training'
import { CoachProfile } from './pages/CoachProfile'
import { OAuthConsent } from './pages/OAuthConsent'
import { CoachMemory } from './pages/CoachMemory'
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
        <Route path="training" element={<Training />} />
        <Route path="sessies/:id" element={<SessionDetail />} />
        <Route path="inzichten" element={<Insights />} />
        <Route path="ik" element={<Settings />} />
        <Route path="import" element={<Import />} />
        <Route path="ik/coachprofiel" element={<CoachProfile />} />
        <Route path="ik/coach" element={<CoachMemory />} />
        {/* old addresses */}
        <Route path="sessies" element={<Navigate to="/training?tab=sessies" replace />} />
        <Route path="week" element={<Navigate to="/training" replace />} />
        <Route path="trends" element={<Navigate to="/inzichten" replace />} />
        <Route path="instellingen" element={<Navigate to="/ik" replace />} />
        <Route path="instellingen/coachprofiel" element={<Navigate to="/ik/coachprofiel" replace />} />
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
