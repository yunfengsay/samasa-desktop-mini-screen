import { useEffect } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useStore } from '../lib/store'

const links = [
  { to: '/', label: 'Dashboard' },
  { to: '/slideshow', label: 'Slideshow' },
  { to: '/editor', label: 'Editor' },
  { to: '/video', label: 'Video' },
  { to: '/api-docs', label: 'API Docs' },
  { to: '/settings', label: 'Settings' },
]

export function Layout() {
  const { connected, deviceIp, status, connect } = useStore()

  // Auto-reconnect on app load if we have a saved IP
  useEffect(() => {
    if (deviceIp && !connected) {
      connect(deviceIp)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="flex h-screen bg-gray-950 text-gray-100">
      {/* Sidebar */}
      <aside className="w-56 shrink-0 border-r border-gray-800 flex flex-col">
        <div className="p-4 border-b border-gray-800">
          <h1 className="text-lg font-bold tracking-tight">Samansa</h1>
          {connected ? (
            <p className="text-xs text-green-400 mt-1">{deviceIp} - {status?.mode || '...'}</p>
          ) : (
            <p className="text-xs text-red-400 mt-1">Not connected</p>
          )}
        </div>
        <nav className="flex-1 p-2 space-y-0.5">
          {links.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `block px-3 py-2 rounded text-sm ${
                  isActive
                    ? 'bg-gray-800 text-white font-medium'
                    : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800/50'
                }`
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
      </aside>

      {/* Main content */}
      <main className="flex-1 overflow-auto p-6">
        <Outlet />
      </main>
    </div>
  )
}
