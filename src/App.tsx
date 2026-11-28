import { useState } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { arrivedForPassword, configOk } from './lib/supabase'
import { BASE } from './lib/base'
import { SetPassword } from './pages/SetPassword'
import { Layout } from './components/Layout'
import { Login } from './pages/Login'
import { Placeholder } from './pages/Placeholder'
import { Settings } from './pages/Settings'
import { Import } from './pages/Import'

function Routed() {
  const { session, loading } = useAuth()
  const [setPw, setSetPw] = useState(arrivedForPassword)
  if (loading) return <div className="center muted">Laden…</div>
  if (!session) return <Login />
  if (setPw) return <SetPassword onDone={() => setSetPw(false)} />
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Placeholder title="Vandaag" line="Nog geen data. Koppel Polar via Instellingen zodra die mijlpaal klaar is." />} />
        <Route path="sessies" element={<Placeholder title="Sessies" line="Hier komen je trainingen uit Polar." />} />
        <Route path="trends" element={<Placeholder title="Trends" line="Trends verschijnen zodra er een paar easy runs binnen zijn." />} />
        <Route path="week" element={<Placeholder title="Week" line="Nog geen weekplan." />} />
        <Route path="instellingen" element={<Settings />} />
        <Route path="import" element={<Import />} />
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
