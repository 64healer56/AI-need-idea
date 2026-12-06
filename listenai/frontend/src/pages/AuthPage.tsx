/** 登录 / 注册页 —— 每个用户独立空间与独立 LLM 配置 */
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Loader2, Lock, User as UserIcon } from 'lucide-react'
import { listenAPI, setToken } from '../api/client'

export default function AuthPage() {
  const navigate = useNavigate()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async () => {
    setError('')
    if (!username.trim() || !password) {
      setError('请填写用户名和密码')
      return
    }
    setBusy(true)
    try {
      const res = mode === 'login'
        ? await listenAPI.login(username.trim(), password)
        : await listenAPI.register(username.trim(), password, displayName.trim() || undefined)
      setToken(res.token)
      navigate('/', { replace: true })
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="cinematic-bg min-h-screen flex items-center justify-center px-6">
      <div className="w-full max-w-md">
        <div className="mb-10 text-center">
          <h1 className="display-title text-4xl tracking-[0.2em] text-white">LISTENAI</h1>
          <p className="eyebrow mt-3" style={{ color: 'var(--text-muted)' }}>YOUR PRIVATE LISTENING SPACE</p>
        </div>

        <div className="glass-panel p-8 md:p-10">
          <div className="flex gap-6 mb-8 border-b" style={{ borderColor: 'var(--hairline)' }}>
            {(['login', 'register'] as const).map((m) => (
              <button key={m} onClick={() => { setMode(m); setError('') }}
                className="pb-3 text-xs tracking-[0.15em] transition-colors"
                style={{ color: mode === m ? 'var(--accent)' : 'var(--text-muted)' }}>
                {m === 'login' ? '登录 SIGN IN' : '注册 SIGN UP'}
              </button>
            ))}
          </div>

          <label className="block mb-5">
            <span className="eyebrow mb-2 block" style={{ color: 'var(--text-muted)' }}>用户名</span>
            <div className="flex items-center gap-3 border-b py-2" style={{ borderColor: 'var(--hairline)' }}>
              <UserIcon size={15} style={{ color: 'var(--text-muted)' }} />
              <input value={username} onChange={(e) => setUsername(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') submit() }}
                placeholder="2-50 个字符" autoComplete="username"
                className="flex-1 bg-transparent outline-none text-sm" style={{ color: 'var(--white)' }} />
            </div>
          </label>

          {mode === 'register' && (
            <label className="block mb-5">
              <span className="eyebrow mb-2 block" style={{ color: 'var(--text-muted)' }}>显示名称（可选）</span>
              <div className="flex items-center gap-3 border-b py-2" style={{ borderColor: 'var(--hairline)' }}>
                <input value={displayName} onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="别人看到的名字" className="flex-1 bg-transparent outline-none text-sm" style={{ color: 'var(--white)' }} />
              </div>
            </label>
          )}

          <label className="block mb-8">
            <span className="eyebrow mb-2 block" style={{ color: 'var(--text-muted)' }}>密码</span>
            <div className="flex items-center gap-3 border-b py-2" style={{ borderColor: 'var(--hairline)' }}>
              <Lock size={15} style={{ color: 'var(--text-muted)' }} />
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') submit() }}
                placeholder={mode === 'register' ? '至少 6 位' : '密码'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                className="flex-1 bg-transparent outline-none text-sm" style={{ color: 'var(--white)' }} />
            </div>
          </label>

          {error && <p className="text-xs mb-6" style={{ color: 'var(--status-danger, #e07a5f)' }}>{error}</p>}

          <button onClick={submit} disabled={busy}
            className="w-full py-3 flex items-center justify-center gap-2 text-xs tracking-[0.18em] transition-opacity disabled:opacity-50"
            style={{ background: 'var(--accent)', color: 'var(--bg-base)' }}>
            {busy ? <Loader2 size={15} className="animate-spin" /> : <ArrowRight size={15} />}
            {mode === 'login' ? '进入 LISTENAI' : '创建账号并进入'}
          </button>

          {mode === 'register' && (
            <p className="text-[11px] leading-relaxed mt-6" style={{ color: 'var(--text-muted)' }}>
              第一个注册的账号会接管本机已有的历史录音与书本；之后注册的账号从空白空间开始。
            </p>
          )}
        </div>

        <p className="text-center text-[10px] tracking-[0.12em] mt-8" style={{ color: 'var(--text-muted)' }}>
          PRIVATE · LOCAL-FIRST · EACH USER HAS THEIR OWN AI KEY
        </p>
      </div>
    </div>
  )
}
