import { useState } from 'react'
import { Lock, EnvelopeSimple, Eye, EyeSlash, CheckCircle, Circle } from '@phosphor-icons/react'
import { supabase, isProduction, isDemoMode } from './supabase'
import { DEMO_ADMIN_ACCOUNTS, DEMO_ADMIN_PASSWORD, type DemoAdminRole } from './demoSupabase'
import { Button } from './ui'
import { toast } from './toast'
import { useLang, LangSwitch } from './i18n'

type Msg = [string, string] // [Indonesian, English]
type LoginProps = { notice?: string; initialLupa?: boolean; onBack?: () => void }

export default function Login({ notice, initialLupa = false, onBack }: LoginProps = {}) {
  const { tr } = useLang()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [err, setErr] = useState<Msg | null>(null)
  const [loading, setLoading] = useState(false)
  const [lupa, setLupa] = useState(initialLupa)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setErr(null)
    setLoading(true)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setLoading(false)
    if (error) setErr(error.status === 400
      ? ['Email atau password salah.', 'Incorrect email or password.']
      : ['Gagal masuk. Periksa koneksi internet Anda lalu coba lagi.', 'Unable to sign in. Check your internet connection and try again.'])
  }

  async function signInDemo(role: DemoAdminRole) {
    const acc = DEMO_ADMIN_ACCOUNTS.find((a) => a.role === role)
    if (!acc) return
    setErr(null)
    setLoading(true)
    const { error } = await supabase.auth.signInWithPassword({ email: acc.email, password: DEMO_ADMIN_PASSWORD })
    setLoading(false)
    if (error) setErr(['Gagal masuk mode demo.', 'Unable to sign in to demo mode.'])
  }

  // reset link goes to the login address
  async function kirimReset(e: React.FormEvent) {
    e.preventDefault()
    setErr(null)
    setLoading(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + '/' })
    setLoading(false)
    if (error) return setErr(error.status === 429
      ? ['Terlalu sering mencoba. Silakan coba lagi beberapa menit lagi.', 'Too many attempts. Please try again in a few minutes.']
      : ['Gagal mengirim link reset. Silakan coba lagi.', 'Unable to send the reset link. Please try again.'])
    toast(tr('Link reset password telah dikirim ke email tersebut. Periksa kotak masuk Anda (termasuk folder Spam).', 'A password reset link has been sent to that email. Check your inbox (including the Spam folder).'))
    if (onBack) return onBack()
    setLupa(false)
  }

  return (
    <div className="grid h-full place-items-center bg-stone-100 p-4">
      <div className="animate-fade w-full max-w-sm">
        <div className="mb-3 flex justify-end"><LangSwitch /></div>
        <div className="mb-6 flex flex-col items-center gap-3">
          <img src="/logo.png" alt="H One Resort" className="h-28 w-auto" />
          <div className="text-center">
            <h1 className="text-sm font-semibold uppercase tracking-[0.2em] text-stone-500">{tr('Panel Admin', 'Admin Panel')}</h1>
            <p className={`mt-0.5 flex items-center justify-center gap-1 text-[11px] font-medium uppercase tracking-wide ${isDemoMode ? 'text-amber-600' : isProduction ? 'text-red-600' : 'text-amber-600'}`}>
              <span className={`size-1.5 rounded-full ${isDemoMode ? 'bg-amber-500' : isProduction ? 'bg-red-500' : 'bg-amber-500'}`} /> {isDemoMode ? tr('Mode Demo Interaktif · Data Sintetis', 'Interactive Demo Mode · Synthetic Data') : isProduction ? tr('Production — Website Live', 'Production — Live Website') : tr('Lingkungan Staging', 'Staging Environment')}
            </p>
          </div>
        </div>

        {notice && <p className="mb-3 rounded-xl bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-800 ring-1 ring-amber-200">{notice}</p>}
        {lupa ? (
          <form onSubmit={kirimReset} className="space-y-3 rounded-2xl bg-white p-6 shadow-xl shadow-stone-900/5 ring-1 ring-stone-200/70">
            <p className="text-sm text-stone-600">{tr('Masukkan email login Anda. Kami akan mengirimkan link untuk membuat password baru.', 'Enter your login email. We will send you a link to create a new password.')}</p>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nama@hone-resort.id"
              className="w-full rounded-lg border border-stone-200 bg-stone-50/50 px-3 py-2.5 text-sm outline-none focus:border-gold focus:bg-white focus:ring-2 focus:ring-gold/15" />
            {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{tr(...err)}</p>}
            <Button type="submit" loading={loading} className="w-full py-2.5">{tr('Kirim link reset', 'Send reset link')}</Button>
            <button type="button" onClick={() => { if (onBack) return onBack(); setLupa(false); setErr(null) }} className="w-full text-center text-xs text-stone-500 hover:text-stone-800">{onBack ? tr('Kembali ke admin', 'Back to admin') : tr('Kembali ke login', 'Back to sign in')}</button>
          </form>
        ) : (
        <form onSubmit={submit} className="space-y-3 rounded-2xl bg-white p-6 shadow-xl shadow-stone-900/5 ring-1 ring-stone-200/70">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-stone-500">{tr('Email', 'Email')}</span>
            <div className="relative">
              <EnvelopeSimple size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
              <input
                className="w-full rounded-lg border border-stone-200 bg-stone-50/50 py-2.5 pl-9 pr-3 text-sm outline-none transition focus:border-gold focus:bg-white focus:ring-2 focus:ring-gold/15"
                type="email" value={email} onChange={(e) => setEmail(e.target.value)} required
              />
            </div>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-stone-500">{tr('Password', 'Password')}</span>
            <div className="relative">
              <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
              <input
                className="w-full rounded-lg border border-stone-200 bg-stone-50/50 py-2.5 pl-9 pr-9 text-sm outline-none transition focus:border-gold focus:bg-white focus:ring-2 focus:ring-gold/15"
                type={showPassword ? 'text' : 'password'} placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} required
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? tr('Sembunyikan password', 'Hide password') : tr('Tampilkan password', 'Show password')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 transition-colors"
              >
                {showPassword ? <EyeSlash size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>
          {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{tr(...err)}</p>}
          <Button type="submit" loading={loading} className="w-full py-2.5">{tr('Masuk', 'Sign in')}</Button>
          {!isDemoMode && (
            <button type="button" onClick={() => { setLupa(true); setErr(null) }} className="w-full text-center text-xs text-stone-500 hover:text-stone-800">{tr('Lupa password?', 'Forgot password?')}</button>
          )}
          {isDemoMode && (
            <div className="mt-4 space-y-2 border-t border-stone-200 pt-4">
              <p className="text-xs font-semibold text-stone-700">{tr('Masuk Cepat Demo (1-Klik)', 'Quick Demo Sign-In (1-Click)')}</p>
              {DEMO_ADMIN_ACCOUNTS.map((acc) => (
                <button
                  key={acc.role}
                  type="button"
                  disabled={loading}
                  onClick={() => void signInDemo(acc.role)}
                  className="flex w-full items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-left transition hover:border-gold hover:bg-amber-50/40 disabled:opacity-50"
                >
                  <span>
                    <span className="block text-xs font-semibold text-stone-900">{tr(...acc.label)}</span>
                    <span className="block text-[11px] text-stone-500">{tr(...acc.desc)}</span>
                  </span>
                  <span className="ml-2 shrink-0 rounded-lg bg-stone-900 px-2 py-1 text-[10px] font-semibold text-gold-soft">{tr('Masuk', 'Enter')}</span>
                </button>
              ))}
            </div>
          )}
        </form>
        )}
        <p className="mt-4 text-center text-[11px] text-stone-400">{isDemoMode ? tr('Data demo sintetis — aman untuk eksplorasi fitur', 'Synthetic demo data — safe for exploring all features') : isProduction ? tr('Perubahan di sini langsung tayang di website live', 'Changes made here go live on the website immediately') : tr('Data staging — bukan data website live', 'Staging data — not live website data')}</p>
      </div>
    </div>
  )
}

function PasswordField({ label, value, onChange, show, onToggle }: { label: string; value: string; onChange: (v: string) => void; show: boolean; onToggle: () => void }) {
  const { tr } = useLang()
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-stone-500">{label}</span>
      <div className="relative">
        <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
        <input
          className="w-full rounded-lg border border-stone-200 bg-stone-50/50 py-2.5 pl-9 pr-9 text-sm outline-none transition focus:border-gold focus:bg-white focus:ring-2 focus:ring-gold/15"
          type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="new-password" required
        />
        <button type="button" onClick={onToggle} aria-label={show ? tr('Sembunyikan password', 'Hide password') : tr('Tampilkan password', 'Show password')}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 transition-colors hover:text-stone-600">
          {show ? <EyeSlash size={16} /> : <Eye size={16} />}
        </button>
      </div>
    </label>
  )
}

const Syarat = ({ ok, children }: { ok: boolean; children: React.ReactNode }) => (
  <li className={`flex items-center gap-1.5 ${ok ? 'text-emerald-700' : 'text-stone-400'}`}>
    {ok ? <CheckCircle size={14} weight="fill" /> : <Circle size={14} />} {children}
  </li>
)

/** Shown after the reset-password link: the link signs the user in; the password only changes when they press Simpan. */
export function SetPassword({ onDone }: { onDone: () => void }) {
  const { tr } = useLang()
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [show1, setShow1] = useState(false)
  const [show2, setShow2] = useState(false)
  const [err, setErr] = useState<Msg | null>(null)
  const [loading, setLoading] = useState(false)
  const [selesai, setSelesai] = useState(false)
  // same rules as Supabase Auth "Password requirements" (lower, upper, digit, symbol) + min length
  const syarat: { ok: boolean; label: Msg }[] = [
    { ok: pw.length >= 8, label: ['Minimal 8 karakter', 'At least 8 characters'] },
    { ok: /[A-Z]/.test(pw), label: ['Ada huruf besar (A–Z)', 'Contains an uppercase letter (A–Z)'] },
    { ok: /[a-z]/.test(pw), label: ['Ada huruf kecil (a–z)', 'Contains a lowercase letter (a–z)'] },
    { ok: /[0-9]/.test(pw), label: ['Ada angka (0–9)', 'Contains a number (0–9)'] },
    { ok: /[^A-Za-z0-9\s]/.test(pw), label: ['Ada simbol, misalnya ! @ # ?', 'Contains a symbol, e.g. ! @ # ?'] },
  ]
  const kuatOk = syarat.every((x) => x.ok)
  const samaOk = pw2.length > 0 && pw === pw2

  async function simpan(e: React.FormEvent) {
    e.preventDefault()
    if (!kuatOk) return setErr(['Password belum memenuhi semua persyaratan di bawah.', 'The password does not meet all the requirements below.'])
    if (!samaOk) return setErr(['Kedua password tidak sama.', 'The two passwords do not match.'])
    setErr(null)
    setLoading(true)
    const { error } = await supabase.auth.updateUser({ password: pw })
    setLoading(false)
    // same_password: the user typed their current password, so the goal (log in with this password) is already met
    if (error && error.code !== 'same_password') {
      if (error.code === 'weak_password') return setErr(['Password baru wajib berisi huruf kecil, huruf besar, angka, dan simbol (misalnya ! @ # .).', 'The new password must contain lowercase and uppercase letters, a number and a symbol (e.g. ! @ # .).'])
      if (error.status === 401 || error.status === 403) return setErr(['Sesi reset telah berakhir. Silakan minta link reset baru.', 'The reset session has expired. Please request a new reset link.'])
      return setErr(['Gagal menyimpan password. Silakan coba lagi, atau minta link reset baru.', 'Unable to save the password. Please try again, or request a new reset link.'])
    }
    window.history.replaceState(null, '', window.location.pathname)
    setSelesai(true)
  }

  // the reset link signed the user in; signing out lands on the login form
  async function keLogin() {
    window.history.replaceState(null, '', window.location.pathname)
    await supabase.auth.signOut()
    onDone()
  }
  const tombolLogin = <button type="button" onClick={keLogin} className="w-full text-center text-xs text-stone-500 hover:text-stone-800">{tr('Kembali ke halaman login', 'Back to the sign-in page')}</button>

  return (
    <div className="grid h-full place-items-center bg-stone-100 p-4">
      <div className="animate-fade w-full max-w-sm">
        <div className="mb-3 flex justify-end"><LangSwitch /></div>
        <div className="mb-6 flex flex-col items-center gap-3">
          <img src="/logo-mark.svg" alt="H One Resort" className="h-14 w-auto" />
          <h1 className="text-xl font-semibold tracking-tight text-stone-900">{selesai ? tr('Password berhasil diganti', 'Password changed successfully') : tr('Buat password baru', 'Create a new password')}</h1>
        </div>
        {selesai ? (
          <div className="space-y-4 rounded-2xl bg-white p-6 text-center shadow-xl shadow-stone-900/5 ring-1 ring-stone-200/70">
            <CheckCircle size={44} weight="fill" className="mx-auto text-emerald-600" />
            <p className="text-sm text-stone-600">{tr('Mulai sekarang, masuk dengan password baru yang telah Anda simpan.', 'From now on, sign in with the new password you have just saved.')}</p>
            <Button onClick={onDone} className="w-full py-2.5">{tr('OK, lanjut ke admin', 'OK, continue to admin')}</Button>
            {tombolLogin}
          </div>
        ) : (
          <form onSubmit={simpan} className="space-y-3 rounded-2xl bg-white p-6 shadow-xl shadow-stone-900/5 ring-1 ring-stone-200/70">
            <PasswordField label={tr('Password baru', 'New password')} value={pw} onChange={setPw} show={show1} onToggle={() => setShow1((v) => !v)} />
            <PasswordField label={tr('Ulangi password baru', 'Confirm new password')} value={pw2} onChange={setPw2} show={show2} onToggle={() => setShow2((v) => !v)} />
            <ul className="space-y-1 text-xs">
              {syarat.map((x) => <Syarat key={x.label[0]} ok={x.ok}>{tr(...x.label)}</Syarat>)}
              <Syarat ok={samaOk}>{tr('Kedua password sama', 'Both passwords match')}</Syarat>
            </ul>
            {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{tr(...err)}</p>}
            <Button type="submit" loading={loading} disabled={!kuatOk || !samaOk} className="w-full py-2.5">{tr('Simpan password baru', 'Save new password')}</Button>
            {tombolLogin}
            <p className="text-center text-[11px] leading-relaxed text-stone-400">{tr('Anda boleh menggunakan kembali password lama selama memenuhi persyaratan di atas. Password lama tetap berlaku sampai tombol simpan ditekan.', 'You may reuse your old password as long as it meets the requirements above. Your old password remains valid until you press save.')}</p>
          </form>
        )}
      </div>
    </div>
  )
}
