import { NavLink } from 'react-router-dom'
import { Home, Swords, Camera, BookOpen, Settings } from 'lucide-react'

function BottomNav() {
  const navItems = [
    { to: '/monsters', icon: Home, label: '怪獸' },
    { to: '/battle', icon: Swords, label: '戰鬥' },
    { to: '/scan', icon: Camera, label: '掃描' },
    { to: '/pokedex', icon: BookOpen, label: '圖鑑' },
    { to: '/settings', icon: Settings, label: '設定' },
  ]

  return (
    <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 safe-area-inset-bottom">
      <div className="max-w-lg mx-auto">
        <div className="flex justify-around items-center h-16">
          {navItems.map(({ to, icon: Icon, label }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center flex-1 h-full transition-colors ${
                  isActive
                    ? 'text-blue-500'
                    : 'text-gray-500 hover:text-gray-700'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon size={24} className={isActive ? 'scale-110' : ''} />
                  <span className="text-xs mt-1">{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </div>
    </nav>
  )
}

export default BottomNav
