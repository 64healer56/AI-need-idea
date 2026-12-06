/** 应用外壳：顶部导航 + 底部导航 + 电影感背景 */
import { useEffect } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { Home, AudioLines, BookOpen, LibraryBig, Archive, User, Settings, Sun, Moon } from 'lucide-react'
import { useStore } from '../store/useStore'

const NAV_ITEMS = [
  { path: '/', label: '首页', en: 'HOME', icon: Home },
  { path: '/record', label: '听力', en: 'LISTEN', icon: AudioLines },
  { path: '/learn', label: '学习', en: 'LEARN', icon: BookOpen },
  { path: '/books', label: '书本', en: 'BOOKS', icon: LibraryBig },
  { path: '/history', label: '档案', en: 'ARCHIVE', icon: Archive },
  { path: '/profile', label: '我的', en: 'PROFILE', icon: User },
]

export default function AppShell() {
  const location = useLocation()
  const { loadSettings, refreshStatus, settings, updateSetting } = useStore()
  const isWarm = settings.theme === 'warm'
  const toggleTheme = () => updateSetting('theme', isWarm ? 'cinematic' : 'warm')

  useEffect(() => {
    loadSettings()
    refreshStatus()
    const timer = setInterval(refreshStatus, 3000)
    return () => clearInterval(timer)
  }, [loadSettings, refreshStatus])

  // 响应式字体大小
  useEffect(() => {
    const size = Number(settings.font_size) || 16
    document.documentElement.style.setProperty('--reading-size', `${size}px`)
  }, [settings.font_size])

  return (
    <div className="cinematic-bg min-h-screen">
      {/* 顶部导航 —— 桌面端 */}
      <header className="hidden md:flex fixed top-0 left-0 right-0 z-40 h-20 items-center justify-between px-10 lg:px-16"
        style={{ background: 'var(--nav-gradient)' }}>
        <NavLink to="/" className="flex items-center gap-3 group">
          <span className="display-title text-2xl tracking-[0.18em] text-white group-hover:text-accent transition-colors">
            LISTENAI
          </span>
          <span className="w-1 h-1 rounded-full bg-accent" />
          <span className="eyebrow" style={{ color: 'var(--text-muted)' }}>EST. 2026</span>
        </NavLink>

        <nav className="flex items-center gap-10">
          {NAV_ITEMS.slice(0, 5).map(({ path, en }) => (
            <NavLink key={path} to={path} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              {en}
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-5">
          <button onClick={toggleTheme} title={isWarm ? '切换到冷色电影版' : '切换到暖色东方版'}
            className="text-text-muted hover:text-accent transition-colors flex items-center gap-2">
            {isWarm ? <Moon size={16} strokeWidth={1.4} /> : <Sun size={16} strokeWidth={1.4} />}
            <span className="eyebrow hidden lg:inline">{isWarm ? 'WARM' : 'CINEMATIC'}</span>
          </button>
          <NavLink to="/profile" className="text-text-muted hover:text-silver transition-colors">
            <Settings size={17} strokeWidth={1.4} />
          </NavLink>
          <NavLink to="/profile" className="w-9 h-9 rounded-full border border-hairline-strong flex items-center justify-center text-xs text-silver hover:border-accent transition-colors">
            L
          </NavLink>
        </div>
      </header>

      {/* 页面内容 */}
      <main className={`relative z-10 ${location.pathname === '/' ? '' : 'pt-20 md:pt-24 pb-28 md:pb-16'}`}>
        <Outlet />
      </main>

      {/* 底部导航 —— 移动端 */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-20 flex items-center justify-around px-2"
        style={{ background: 'var(--mobile-nav-bg)', backdropFilter: 'blur(20px)', borderTop: '1px solid var(--hairline)' }}>
        {NAV_ITEMS.map(({ path, label, icon: Icon }) => (
          <NavLink key={path} to={path}
            className={({ isActive }) => `flex flex-col items-center gap-1.5 px-3 py-2 transition-colors ${isActive ? 'text-white' : 'text-text-muted'}`}>
            {({ isActive }) => (
              <>
                <Icon size={20} strokeWidth={isActive ? 1.8 : 1.3} />
                <span className="text-[10px] tracking-wider">{label}</span>
                {isActive && <span className="absolute bottom-1 w-4 h-px bg-accent" />}
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
