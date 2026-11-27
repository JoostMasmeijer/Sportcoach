import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { configOk } from './lib/supabase'
import { Layout } from './components/Layout'
import { Login } from './pages/Login'
import { Placeholder } from './pages/Placeholder'
import { Settings } from './pages/Settings'

function Routed() {
  const { session, loading } = useAuth()
  if (loading) return <div className="center muted">Laden…</div>
  if (!session) return <Login />
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Placeholder title="Vandaag" line="Nog geen data. Koppel Polar via Instellingen zodra die mijlpaal klaar is." />} />
        <Route path="sessies" element={<Placeholder title="Sessies" line="Hier komen je trainingen uit Polar." />} />
        <Route path="trends" element={<Placeholder title="Trends" line="Trends verschijnen zodra er een paar easy runs binnen zijn." />} />
        <Route path="week" element={<Placeholder title="Week" line="Nog geen weekplan." />} />
        <Route path="instellingen" element={<Settings />} />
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
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Routed />
      </BrowserRouter>
    </AuthProvider>
  )
}
