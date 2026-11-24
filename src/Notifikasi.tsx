import { useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import {
  Bell, Bed, SignIn, SignOut, Warning, XCircle, CheckCircle, Receipt, CreditCard, CalendarDots, PencilSimple, Ticket, X, Checks,
} from '@phosphor-icons/react'
import type { Icon } from '@phosphor-icons/react'
import { supabase } from './supabase'
import { toast } from './toast'
import { useLang, trNow, currentLang } from './i18n'

/** Notification center: the latest 30 booking_events for every staff account, live via Realtime.
 *  ponytail: one module-level store (ref-counted) so the phone bell and the desktop bell share a single
 *  channel and a single set of toasts; each bell only owns its own open/closed panel. */

type D = Record<string, unknown>
type Ev = { id: string; booking_id: string | null; jenis: string; data: D | null; oleh: string | null; created_at: string }
type Who = Record<string, { kode: string; nama: string }>
type Snap = { events: Ev[]; seen: number; who: Who }

const LIMIT = 30
const COLS = 'id,booking_id,jenis,data,oleh,created_at'

let snap: Snap = { events: [], seen: 0, who: {} }
const subs = new Set<() => void>()
let refs = 0
let gen = 0
let me = ''
let channel: ReturnType<typeof supabase.channel> | null = null
const pending = new Set<string>()

const emit = (p: Partial<Snap>) => { snap = { ...snap, ...p }; subs.forEach((f) => f()) }
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }
const getSnap = () => snap

const seenKey = (email: string) => `hone-notif-seen:${email}`
const readSeen = (email: string): number | null => {
  try { const v = localStorage.getItem(seenKey(email)); return v ? Number(v) : null } catch { return null }
}
const writeSeen = (email: string, v: number) => { try { localStorage.setItem(seenKey(email), String(v)) } catch { /* private mode: badge just resets on reload */ } }

const ts = (e: Ev) => Date.parse(e.created_at)
const merge = (list: Ev[]) => {
  const all = new Map<string, Ev>()
  for (const e of [...snap.events, ...list]) all.set(e.id, e)
  return [...all.values()].sort((a, b) => ts(b) - ts(a)).slice(0, LIMIT)
}

// server timestamps only, so a wrong clock on the phone cannot hide or invent unread items
function markSeen() {
  const top = snap.events[0]
  const v = top ? Math.max(ts(top), snap.seen) : snap.seen
  if (v === snap.seen) return
  writeSeen(me, v)
  emit({ seen: v })
}

// booking name + code for events that only carry booking_id
async function need(ids: (string | null)[]) {
  const miss = [...new Set(ids.filter((i): i is string => !!i && !snap.who[i] && !pending.has(i)))]
  if (!miss.length) return
  miss.forEach((i) => pending.add(i))
  const { data } = await supabase.from('booking').select('id,kode,nama').in('id', miss)
  miss.forEach((i) => pending.delete(i))
  if (data?.length) emit({ who: { ...snap.who, ...Object.fromEntries(data.map((b) => [b.id as string, { kode: b.kode as string, nama: b.nama as string }])) } })
}

const txt = (d: D | null, k: string): string | null => {
  const v = d?.[k]
  return typeof v === 'string' && v ? v : typeof v === 'number' ? String(v) : null
}
const num = (d: D | null, k: string): number | null => {
  const v = d?.[k]
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
  return Number.isFinite(n) ? n : null
}
const obj = (d: D | null, k: string): D | null => {
  const v = d?.[k]
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as D) : null
}

type P = [string, string] // [Indonesian, English]
type T = (id: string, en: string) => string
const TABEL: Record<string, P> = {
  room_type: ['Tipe kamar', 'Room type'], rooms: ['Nomor kamar', 'Room number'], kamar: ['Isi kamar', 'Room content'], galeri: ['Foto galeri', 'Gallery photo'],
  signature_experiences: ['Signature experience', 'Signature experience'], meeting_packages: ['Paket meeting', 'Meeting package'], hari_libur: ['Hari libur', 'Holiday'],
  pengaturan: ['Pengaturan situs', 'Website settings'], booking_setting: ['Aturan booking', 'Booking rules'], addon: ['Add-on', 'Add-on'],
}
const aksiText = (a: string | null, tr: T) =>
  /insert|buat|tambah|create/i.test(a ?? '') ? tr('ditambahkan', 'added') : /delete|hapus/i.test(a ?? '') ? tr('dihapus', 'deleted') : tr('diperbarui', 'updated')
const rp = (n: number, locale: string) => `Rp${n.toLocaleString(locale)}`
const actor = (e: Ev) => (e.oleh ? e.oleh.split('@')[0] : 'Website')

function describe(e: Ev, who: Who, tr: T, locale: string): string {
  const d = e.data
  const b = e.booking_id ? who[e.booking_id] : undefined
  const tamu = b ? `${tr('Tamu', 'Guest')} ${b.nama.trim().split(/\s+/)[0]}` : tr('Tamu', 'Guest')
  const kode = b?.kode ?? null
  const booking = kode ? `Booking ${kode}` : 'Booking'
  switch (e.jenis) {
    case 'papan_kamar': {
      const no = txt(d, 'nomor') ?? '?'
      const st = txt(d, 'status')
      if (st === 'terisi') { const n = num(d, 'malam') ?? 1; return tr(`Kamar ${no} ditandai Terisi · ${n} malam`, `Room ${no} marked Occupied · ${n} night${n === 1 ? '' : 's'}`) }
      if (st === 'no_show') return tr(`Kamar ${no} ditandai No-show`, `Room ${no} marked No-show`)
      return tr(`Kamar ${no} dikosongkan`, `Room ${no} set to Vacant`)
    }
    case 'checkin': {
      const no = txt(d, 'nomor')
      return tr(`${tamu} check-in${no ? ` di kamar ${no}` : ''}`, `${tamu} checked in${no ? ` to room ${no}` : ''}`)
    }
    case 'checkout': return tr(`${tamu} check-out${kode ? ` · ${kode}` : ''}`, `${tamu} checked out${kode ? ` · ${kode}` : ''}`)
    case 'no_show': return tr(`${booking} ditandai no-show`, `${booking} marked as no-show`)
    case 'batal': {
      const alasan = txt(d, 'alasan')
      return tr(`${booking} dibatalkan${alasan ? ` · ${alasan}` : ''}`, `${booking} cancelled${alasan ? ` · ${alasan}` : ''}`)
    }
    case 'tandai': {
      const f = txt(d, 'field')
      const label = f === 'info_kedatangan' ? tr('info kedatangan terkirim', 'arrival info sent') : f === 'apoa' ? tr('APOA dilaporkan', 'APOA reported') : (f ?? tr('diperbarui', 'updated')).replace(/_/g, ' ')
      return tr(`${booking} ditandai: ${label}`, `${booking} marked: ${label}`)
    }
    case 'dibuat': {
      const total = num(d, 'total')
      const from = txt(d, 'sumber') === 'sales' ? 'Sales' : 'Website'
      return tr(`Booking baru${kode ? ` ${kode}` : ''} dari ${from}${total ? ` · ${rp(total, locale)}` : ''}`, `New booking${kode ? ` ${kode}` : ''} from ${from}${total ? ` · ${rp(total, locale)}` : ''}`)
    }
    case 'pembayaran': {
      const inv = txt(d, 'invoice') ?? kode
      const st = txt(d, 'status')
      if (d?.baru_lunas === true || st === 'lunas') return tr(`Pembayaran${inv ? ` ${inv}` : ''} lunas`, `Payment${inv ? ` ${inv}` : ''} settled`)
      return tr(`Pembayaran${inv ? ` ${inv}` : ''}${st ? ` berstatus ${st}` : ' diperbarui'}`, `Payment${inv ? ` ${inv}` : ''}${st ? ` status: ${st}` : ' updated'}`)
    }
    case 'kalender': {
      const sel = num(d, 'sel_diubah')
      return tr(`Kalender diperbarui${sel ? ` · ${sel} sel` : ''}`, `Calendar updated${sel ? ` · ${sel} cell${sel === 1 ? '' : 's'}` : ''}`)
    }
    case 'perubahan':
    case 'pengaturan': {
      const t = txt(d, 'tabel')
      const nama = txt(d, 'nama')
      const label = t && TABEL[t] ? tr(...TABEL[t]) : t ?? tr('Data', 'Data')
      return `${label}${nama ? ` ${nama}` : ''} ${aksiText(txt(d, 'aksi'), tr)}`
    }
    case 'rule_set':
    case 'voucher': {
      const x = obj(d, 'baru') ?? obj(d, 'lama')
      const nama = txt(x, 'kode') ?? txt(x, 'nama')
      return `${e.jenis === 'voucher' ? 'Voucher' : tr('Rule-set harga', 'Rate rule-set')}${nama ? ` ${nama}` : ''} ${aksiText(txt(d, 'aksi'), tr)}`
    }
    default: return e.jenis.replace(/_/g, ' ')
  }
}

// which events are worth an immediate toast when someone else causes them
function notifies(e: Ev) {
  switch (e.jenis) {
    case 'papan_kamar': case 'checkin': case 'checkout': case 'no_show': case 'batal': case 'dibuat': return true
    case 'pembayaran': return e.data?.baru_lunas === true
    case 'perubahan': return ['rooms', 'room_type'].includes(txt(e.data, 'tabel') ?? '')
    default: return false
  }
}

async function onInsert(e: Ev, g: number) {
  if (snap.events.some((x) => x.id === e.id)) return
  emit({ events: merge([e]) })
  if (e.oleh === me || !notifies(e)) return
  await need([e.booking_id]).catch(() => {})
  if (g !== gen) return
  toast(`${describe(e, snap.who, trNow, currentLang() === 'en' ? 'en-GB' : 'id-ID')}${e.oleh ? trNow(` (oleh ${actor(e)})`, ` (by ${actor(e)})`) : ''}`)
}

function start(email: string) {
  if (refs++ > 0) return
  me = email
  const g = ++gen
  const stored = readSeen(email)
  emit({ events: [], seen: stored ?? 0, who: {} })
  supabase.from('booking_events').select(COLS).order('created_at', { ascending: false }).limit(LIMIT).then(({ data }) => {
    if (g !== gen) return
    emit({ events: merge((data ?? []) as Ev[]) })
    if (stored === null) markSeen() // first visit on this device: history is not "unread"
    need(snap.events.map((e) => e.booking_id))
  })
  channel = supabase.channel('notifikasi')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'booking_events' }, (p) => { onInsert(p.new as Ev, g) })
    .subscribe()
}

function stop() {
  if (--refs > 0) return
  gen++
  if (channel) supabase.removeChannel(channel)
  channel = null
}

const ICON: Record<string, Icon> = {
  papan_kamar: Bed, checkin: SignIn, checkout: SignOut, no_show: Warning, batal: XCircle, tandai: CheckCircle, dibuat: Receipt,
  pembayaran: CreditCard, kalender: CalendarDots, perubahan: PencilSimple, pengaturan: PencilSimple, rule_set: Ticket, voucher: Ticket,
}

function rel(iso: string, now: number, tr: T, locale: string) {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000))
  if (s < 45) return tr('baru saja', 'just now')
  if (s < 3600) { const n = Math.max(1, Math.round(s / 60)); return tr(`${n} mnt lalu`, `${n} min ago`) }
  if (s < 86400) { const n = Math.round(s / 3600); return tr(`${n} jam lalu`, `${n} h ago`) }
  if (s < 7 * 86400) { const n = Math.round(s / 86400); return tr(`${n} hari lalu`, `${n} d ago`) }
  return new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
}

const wide = () => window.matchMedia('(min-width: 768px)')
function useDesktop() {
  return useSyncExternalStore((f) => { const m = wide(); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, () => wide().matches)
}

export default function Notifikasi({ email }: { email: string }) {
  const { tr } = useLang()
  const s = useSyncExternalStore(subscribe, getSnap)
  const [open, setOpen] = useState(false)
  const [since, setSince] = useState(0) // rows newer than this are highlighted while the panel is open
  const desktop = useDesktop()

  useEffect(() => { start(email); return stop }, [email])

  const unread = s.events.filter((e) => e.oleh !== email && ts(e) > s.seen).length
  const fresh = (e: Ev) => e.oleh !== email && ts(e) > since
  const freshCount = open ? s.events.filter(fresh).length : 0

  // panel open: everything that arrives meanwhile counts as seen
  const topId = s.events[0]?.id
  useEffect(() => { if (open) markSeen() }, [open, topId])

  const openPanel = () => { setSince(s.seen); setOpen(true) }
  const close = () => setOpen(false)
  const readAll = () => { setSince(Number.MAX_SAFE_INTEGER); markSeen() }

  return (
    <>
      <button type="button" onClick={() => (open ? close() : openPanel())} aria-label={unread ? tr(`Notifikasi, ${unread} belum dibaca`, `Notifications, ${unread} unread`) : tr('Notifikasi', 'Notifications')} aria-expanded={open}
        className="relative grid size-11 shrink-0 place-items-center rounded-xl text-stone-700 transition-colors duration-150 hover:bg-stone-100 active:bg-stone-100 motion-reduce:transition-none md:size-10">
        <Bell size={22} weight={unread ? 'fill' : 'regular'} className={unread ? 'text-gold-dark' : ''} />
        {unread > 0 && (
          <span className="absolute right-1 top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-gold px-1 text-[10px] font-bold tabular-nums leading-none text-ink ring-2 ring-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && createPortal(<Panel s={s} desktop={desktop} fresh={fresh} freshCount={freshCount} onClose={close} onReadAll={readAll} />, document.body)}
    </>
  )
}

function Panel({ s, desktop, fresh, freshCount, onClose, onReadAll }: {
  s: Snap; desktop: boolean; fresh: (e: Ev) => boolean; freshCount: number; onClose: () => void; onReadAll: () => void
}) {
  const { tr, locale } = useLang()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30000)
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', esc)
    const prev = document.body.style.overflow
    if (!desktop) document.body.style.overflow = 'hidden'
    return () => { clearInterval(t); document.removeEventListener('keydown', esc); document.body.style.overflow = prev }
  }, [desktop, onClose])

  return (
    <div className="fixed inset-0 z-[60]">
      <div aria-hidden onClick={onClose} className={`absolute inset-0 ${desktop ? '' : 'animate-backdrop bg-black/40'}`} />
      <section role="dialog" aria-label={tr('Notifikasi', 'Notifications')}
        className={desktop
          ? 'animate-fade absolute right-7 top-[4.5rem] flex max-h-[min(34rem,calc(100dvh-6rem))] w-[26rem] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-stone-200'
          : 'animate-sheet absolute inset-x-0 bottom-0 flex max-h-[85dvh] flex-col overflow-hidden rounded-t-[20px] bg-white shadow-[0_-10px_40px_rgba(0,0,0,0.15)]'}
        style={desktop ? undefined : { paddingBottom: 'env(safe-area-inset-bottom)' }}>
        {!desktop && <div aria-hidden className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-stone-200" />}
        <div className="flex shrink-0 items-center gap-1 border-b border-stone-100 py-1 pl-4 pr-2">
          <h2 className="flex-1 font-serif text-sm font-semibold tracking-[0.12em] text-ink">{tr('Notifikasi', 'Notifications')}</h2>
          <button type="button" onClick={onReadAll} disabled={!freshCount}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-stone-600 transition-colors duration-150 hover:bg-stone-100 disabled:opacity-40 disabled:hover:bg-transparent motion-reduce:transition-none md:min-h-9">
            <Checks size={16} /> {tr('Tandai sudah dibaca', 'Mark all as read')}
          </button>
          <button type="button" onClick={onClose} aria-label={tr('Tutup', 'Close')}
            className="grid size-11 place-items-center rounded-lg text-stone-500 transition-colors duration-150 hover:bg-stone-100 motion-reduce:transition-none md:size-9"><X size={18} /></button>
        </div>
        {s.events.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-stone-400">{tr('Belum ada aktivitas.', 'No activity yet.')}</p>
        ) : (
          <ul className="min-h-0 flex-1 divide-y divide-stone-100 overflow-y-auto overscroll-contain">
            {s.events.map((e) => {
              const Ico = ICON[e.jenis] ?? PencilSimple
              const f = fresh(e)
              return (
                <li key={e.id} className={`flex gap-3 px-4 py-3 transition-colors duration-200 motion-reduce:transition-none ${f ? 'bg-gold/10' : ''}`}>
                  <span className={`grid size-9 shrink-0 place-items-center rounded-full ${f ? 'bg-gold/20 text-gold-dark' : 'bg-stone-100 text-stone-500'}`}><Ico size={18} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-snug text-stone-800">{describe(e, s.who, tr, locale)}</p>
                    <p className="mt-0.5 text-[11px] text-stone-400">{actor(e)} · {rel(e.created_at, now, tr, locale)}</p>
                  </div>
                  {f && <span aria-label={tr('Baru', 'New')} className="mt-1.5 size-2 shrink-0 rounded-full bg-gold" />}
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
