import { NavLink, Outlet } from 'react-router-dom'

const tabs = [
  { to: '/', label: 'Vandaag', icon: 'M3 12h4l3-8 4 16 3-8h4' },
  { to: '/sessies', label: 'Sessies', icon: 'M4 6h16M4 12h16M4 18h10' },
  { to: '/trends', label: 'Trends', icon: 'M3 17l6-6 4 4 8-8M15 7h6v6' },
  { to: '/week', label: 'Week', icon: 'M4 5h16v15H4zM4 10h16M9 3v4M15 3v4' },
  { to: '/instellingen', label: 'Instellingen', icon: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19 12h2M3 12h2M12 3v2M12 19v2M17 7l1.5-1.5M5.5 18.5L7 17M17 17l1.5 1.5M5.5 5.5L7 7' },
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
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={t.icon} /></svg>
            <span>{t.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
