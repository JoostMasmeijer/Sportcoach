import { NavLink, Outlet } from 'react-router-dom'

// Four tabs with clear roles (4B). Active tab shows a filled icon (H6B).
const tabs = [
  { to: '/', label: 'Vandaag', icon: <><circle className="fill" cx="12" cy="12" r="9" /><path d="M5 12h3l2-4 3 8 2-4h4" /></> },
  { to: '/training', label: 'Training', icon: <><rect className="fill" x="4" y="5" width="16" height="15" rx="3" /><path d="M4 10h16M9 3v4M15 3v4" /></> },
  { to: '/inzichten', label: 'Inzichten', icon: <><path className="fill" d="M4 20V14h4v6zM10 20V9h4v11zM16 20V4h4v16z" /></> },
  { to: '/ik', label: 'Ik', icon: <><circle className="fill" cx="12" cy="8" r="4" /><path className="fill" d="M4 21c0-4 4-6 8-6s8 2 8 6z" /></> },
]

export function Layout() {
  return (
    <div className="app">
      <main className="content">
        <Outlet />
      </main>
      <nav className="tabbar" aria-label="Hoofdmenu">
        {tabs.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({ isActive }) => (isActive ? 'tab active' : 'tab')}>
            <svg viewBox="0 0 24 24" aria-hidden="true">{t.icon}</svg>
            <span>{t.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
