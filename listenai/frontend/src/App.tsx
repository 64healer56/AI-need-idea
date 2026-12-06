/** ListenAI 应用路由（未登录时只显示登录页） */
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import AppShell from './components/AppShell'
import FloatingControl from './components/FloatingControl'
import AuthPage from './pages/AuthPage'
import Home from './pages/Home'
import Record from './pages/Record'
import Transcript from './pages/Transcript'
import Learn from './pages/Learn'
import Books from './pages/Books'
import History from './pages/History'
import Profile from './pages/Profile'
import { getToken } from './api/client'

export default function App() {
  const location = useLocation()
  const authed = !!getToken()
  void location // 路由变化触发重算（登录/退出后 token 状态刷新）

  return (
    <>
      <Routes>
        <Route path="/login" element={authed ? <Navigate to="/" replace /> : <AuthPage />} />
        {authed ? (
          <Route element={<AppShell />}>
            <Route path="/" element={<Home />} />
            <Route path="/record" element={<Record />} />
            <Route path="/transcript/:id" element={<Transcript />} />
            <Route path="/transcript" element={<Navigate to="/history" replace />} />
            <Route path="/learn" element={<Learn />} />
            <Route path="/books" element={<Books />} />
            <Route path="/history" element={<History />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        ) : (
          <Route path="*" element={<Navigate to="/login" replace />} />
        )}
      </Routes>
      {authed && <FloatingControl />}
    </>
  )
}
