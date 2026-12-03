import { useEffect, useState } from 'react'
import { loadRooms } from './rooms'
import type { Session } from '@supabase/supabase-js'
import {
  Bed, Sparkle, Presentation, Images, GearSix, SignOut, Receipt, CalendarDots, ClockCounterClockwise, Ticket, ChartBar, DoorOpen, List,
} from '@phosphor-icons/react'
import type { Icon } from '@phosphor-icons/react'
import { supabase, isProduction, isDemoMode } from './supabase'
import { Toaster } from './toast'
import Login, { SetPassword } from './Login'
import Kamar from './modules/Kamar'
import Signature from './modules/Signature'
import Meeting from './modules/Meeting'
import Galeri from './modules/Galeri'
import Pengaturan from './modules/Pengaturan'
import Booking from './modules/Booking'
import Kalender from './modules/Kalender'
import Riwayat from './modules/Riwayat'
import Voucher from './modules/Voucher'
import Laporan from './modules/Laporan'
import HariIni from './modules/HariIni'
import Notifikasi from './Notifikasi'
import { useLang, LangSwitch } from './i18n'

// read before the Supabase client strips the reset link's hash from the URL
const LINK = new URLSearchParams(window.location.hash.slice(1))
const RESET_LINK = LINK.get('type') === 'recovery'
const LINK_ERROR = LINK.has('error_code') || LINK.has('error')

const OWNER_ONLY = new Set(['galeri', 'meeting', 'signature'])

type P = [string, string] // [Indonesian, English]
const TABS: { key: string; label: P; desc: P; icon: Icon; el: React.ReactNode }[] = [
  { key: 'kalender', label: ['Kalender', 'Calendar'], desc: ['Harga & jatah per tanggal', 'Rates & allotment by date'], icon: CalendarDots, el: <Kalender /> },
  { key: 'hari-ini', label: ['Hari Ini', 'Today'], desc: ['Check-in, check-out, kamar', 'Arrivals, departures, room board'], icon: DoorOpen, el: <HariIni /> },
  { key: 'riwayat', label: ['Riwayat', 'Audit Log'], desc: ['Siapa mengubah apa', 'Who changed what'], icon: ClockCounterClockwise, el: <Riwayat /> },
  { key: 'voucher', label: ['Voucher', 'Vouchers'], desc: ['Kode diskon & referral', 'Discount & referral codes'], icon: Ticket, el: <Voucher /> },
  { key: 'laporan', label: ['Laporan', 'Reports'], desc: ['Pembayaran & perilaku tamu', 'Payments & guest behaviour'], icon: ChartBar, el: <Laporan /> },
  { key: 'booking', label: ['Booking', 'Reservations'], desc: ['Pesanan & link bayar', 'Bookings & payment links'], icon: Receipt, el: <Booking /> },
  { key: 'kamar', label: ['Kamar', 'Rooms'], desc: ['Tipe, nomor & isi kamar', 'Room types, numbers & content'], icon: Bed, el: <Kamar /> },
  { key: 'signature', label: ['Signature', 'Signature'], desc: ['Experiences', 'Experiences'], icon: Sparkle, el: <Signature /> },
  { key: 'meeting', label: ['Meeting', 'Meetings'], desc: ['Paket meeting', 'Meeting packages'], icon: Presentation, el: <Meeting /> },
  { key: 'galeri', label: ['Galeri', 'Gallery'], desc: ['Foto website', 'Website photos'], icon: Images, el: <Galeri /> },
  { key: 'pengaturan', label: ['Pengaturan', 'Settings'], desc: ['Aturan booking, add-on, libur', 'Booking rules, add-ons, holidays'], icon: GearSix, el: <Pengaturan /> },
]

type Tab = { key: string; label: string; desc: string; icon: Icon; el: React.ReactNode }

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <img src="/logo-mark.svg" alt="" className="h-9 w-auto max-md:h-8" />
      <div className="leading-tight">
        <div className="font-serif text-[13px] font-semibold tracking-[0.08em] text-ink">H One Resort</div>
        <div className={`flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide ${isDemoMode ? 'text-amber-600' : isProduction ? 'text-emerald-600' : 'text-amber-600'}`}>
          <span className={`size-1.5 rounded-full ${isDemoMode ? 'bg-amber-500' : isProduction ? 'bg-emerald-500' : 'bg-amber-500'}`} />{isDemoMode ? 'Mode Demo' : isProduction ? 'Production' : 'Staging'}
        </div>
      </div>
    </div>
  )
}

/** the menu, shared by the desktop sidebar and the phone drawer */
function NavList({ tabs, tab, onSelect }: { tabs: Tab[]; tab: string; onSelect: (key: string) => void }) {
  return (
    <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-2">
      {tabs.map((t) => {
        const on = tab === t.key
        const Ico = t.icon
        return (
          <button
            key={t.key}
            onClick={() => onSelect(t.key)}
            className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
              on ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100'
            }`}
          >
            <Ico size={19} weight={on ? 'fill' : 'regular'} className={on ? 'text-gold-soft' : 'text-stone-400 group-hover:text-stone-600'} />
            <span className="flex-1">
              <span className="block text-sm font-medium leading-tight">{t.label}</span>
              <span className="block text-[11px] leading-tight text-stone-400">{t.desc}</span>
            </span>
          </button>
        )
      })}
    </nav>
  )
}

function Account({ email, withLang = false }: { email: string; withLang?: boolean }) {
  const { tr } = useLang()
  return (
    <div className="border-t border-stone-200 p-3">
      {withLang && <div className="mb-2 px-2"><LangSwitch /></div>}
      <div className="mb-2 truncate px-2 text-[11px] text-stone-400">{email}</div>
      <button
        onClick={() => supabase.auth.signOut()}
        className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-stone-600 transition-colors hover:bg-stone-100 md:min-h-0"
      >
        <SignOut size={18} /> {tr('Keluar', 'Sign out')}
      </button>
    </div>
  )
}

export default function App() {
  const { tr } = useLang()
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)
  const [tab, setTab] = useState('kalender')
  const [menuOpen, setMenuOpen] = useState(false) // phone drawer
  // opened from the reset-password email: ask for a new password before anything else
  const [recovery, setRecovery] = useState(RESET_LINK)
  // expired / already used reset link: say so instead of silently opening the admin
  const [linkError, setLinkError] = useState(LINK_ERROR)
  // room types (menu Kamar) are needed by most modules, so load them before showing any
  const [rooms, setRooms] = useState<'loading' | 'ok' | string>('loading')
  const userId = session?.user.id
  // role decides which menus show (the database enforces the same rules; non-admins are blocked)
  const [role, setRole] = useState<string | null>(null)
  const [roleReady, setRoleReady] = useState(false)
  useEffect(() => {
    if (!userId) {
      setRole(null)
      setRoleReady(false)
      setRooms('loading')
      return
    }
    let cancelled = false
    setRoleReady(false)
    loadRooms().then(() => { if (!cancelled) setRooms('ok') }).catch((e) => { if (!cancelled) setRooms(e.message ?? '') })
    supabase.rpc('admin_role').then(({ data }) => {
      if (!cancelled) {
        setRole((data as string | null) ?? null)
        setRoleReady(true)
      }
    })
    return () => { cancelled = true }
  }, [userId])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((e, s) => { setSession(s); if (e === 'PASSWORD_RECOVERY') setRecovery(true) })
    if (LINK_ERROR) window.history.replaceState(null, '', window.location.pathname)
    return () => sub.subscription.unsubscribe()
  }, [])

  // phone drawer: Escape closes, page behind doesn't scroll, and it closes when the screen grows to desktop
  useEffect(() => {
    if (!menuOpen) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false) }
    const wide = window.matchMedia('(min-width: 768px)')
    const grow = () => { if (wide.matches) setMenuOpen(false) }
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', esc)
    wide.addEventListener('change', grow)
    return () => { document.body.style.overflow = prev; document.removeEventListener('keydown', esc); wide.removeEventListener('change', grow) }
  }, [menuOpen])

  if (!ready)
    return <div className="grid h-full place-items-center text-sm text-stone-400">{tr('Memuat…', 'Loading…')}</div>
  if (linkError)
    return (<><Login initialLupa notice={tr('Link reset password sudah kedaluwarsa atau sudah dipakai. Link hanya berlaku sekali, dan hanya link dari email TERBARU yang dapat digunakan. Silakan minta link baru di bawah.', 'The password reset link has expired or has already been used. A link works only once, and only the link from the LATEST email can be used. Please request a new link below.')} onBack={session ? () => setLinkError(false) : undefined} /><Toaster /></>)
  if (session && recovery) return (<><SetPassword onDone={() => setRecovery(false)} /><Toaster /></>)
  if (!session) return (<><Login /><Toaster /></>)

  if (rooms !== 'ok' || !roleReady)
    return <div className="grid h-full place-items-center text-sm text-stone-400">{rooms === 'loading' || !roleReady ? tr('Memuat…', 'Loading…') : rooms || tr('Gagal memuat tipe kamar', 'Failed to load room types')}</div>

  if (!role) {
    return (
      <div className="grid h-full place-items-center bg-stone-100 p-4">
        <div className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 text-center shadow-xl ring-1 ring-stone-200/70">
          <h1 className="font-serif text-lg font-semibold text-ink">{tr('Akses ditolak', 'Access denied')}</h1>
          <p className="text-sm text-stone-600">{tr('Akun ini tidak terdaftar sebagai admin H One Resort. Hubungi owner untuk mendaftarkan peran Anda.', 'This account is not registered as an H One Resort admin. Contact the owner to assign your role.')}</p>
          <button
            type="button"
            onClick={() => supabase.auth.signOut()}
            className="w-full rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-stone-800"
          >
            {tr('Keluar', 'Sign out')}
          </button>
        </div>
      </div>
    )
  }

  // website content menus (Galeri, Meeting, Signature) are for the owner only
  const visibleTabs: Tab[] = TABS.filter((t) => role === 'owner' || !OWNER_ONLY.has(t.key)).map((t) => ({ ...t, label: tr(...t.label), desc: tr(...t.desc) }))
  const active = visibleTabs.find((t) => t.key === tab) ?? visibleTabs[0]
  const email = session.user.email ?? ''
  const select = (key: string) => { setTab(key); setMenuOpen(false) }
  const inset = (side: 'top' | 'bottom' | 'left' | 'right') => `env(safe-area-inset-${side})`

  return (
    <div className="flex h-full flex-col md:flex-row">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-stone-200 bg-white md:flex">
        <div className="px-5 py-5"><Brand /></div>
        <NavList tabs={visibleTabs} tab={tab} onSelect={select} />
        <Account email={email} withLang />
      </aside>

      {/* phone / tablet: sticky top bar + slide-in drawer with the same menu as the desktop sidebar */}
      <header className="sticky top-0 z-30 shrink-0 border-b border-stone-200 bg-white md:hidden"
        style={{ paddingTop: inset('top'), paddingLeft: inset('left'), paddingRight: inset('right') }}>
        <div className="flex items-center gap-1 px-2 pt-1.5">
          <button type="button" aria-label={tr('Buka menu', 'Open menu')} aria-expanded={menuOpen} aria-controls="mobile-drawer" onClick={() => setMenuOpen(true)}
            className="grid size-11 shrink-0 place-items-center rounded-xl text-stone-700 transition-colors hover:bg-stone-100 active:bg-stone-100">
            <List size={24} />
          </button>
          <Brand />
          <div className="ml-auto flex items-center gap-1"><LangSwitch /><Notifikasi email={email} /></div>
        </div>
        <div className="px-4 pb-3 pt-1">
          <h1 className="font-serif text-base font-semibold tracking-[0.12em] text-ink">{active.label}</h1>
          <p className="text-[11px] uppercase tracking-[0.18em] text-neutral-400">{active.desc}</p>
        </div>
      </header>

      <div aria-hidden onClick={() => setMenuOpen(false)}
        className={`fixed inset-0 z-40 bg-black/40 transition-opacity duration-200 motion-reduce:transition-none md:hidden ${menuOpen ? 'opacity-100' : 'pointer-events-none opacity-0'}`} />
      <aside id="mobile-drawer" inert={!menuOpen} aria-label={tr('Menu', 'Menu')}
        className={`fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-white shadow-2xl transition-transform duration-200 motion-reduce:transition-none md:hidden ${menuOpen ? 'translate-x-0' : '-translate-x-full'}`}
        style={{ paddingTop: inset('top'), paddingBottom: inset('bottom'), paddingLeft: inset('left') }}>
        <div className="px-5 py-5"><Brand /></div>
        <NavList tabs={visibleTabs} tab={tab} onSelect={select} />
        <Account email={email} />
      </aside>

      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="hidden items-center justify-between border-b border-stone-200 bg-white/80 px-7 py-4 backdrop-blur md:flex">
          <div>
            <h1 className="font-serif text-lg font-semibold tracking-[0.12em] text-ink">{active.label}</h1>
            <p className="text-[11px] uppercase tracking-[0.18em] text-neutral-400">{active.desc}</p>
          </div>
          <Notifikasi email={email} />
        </header>
        <div className="flex-1 overflow-auto px-4 py-4 md:px-7 md:py-6">
          <div key={tab} className="animate-fade mx-auto max-w-5xl">{active.el}</div>
        </div>
      </main>

      <Toaster />
    </div>
  )
}
