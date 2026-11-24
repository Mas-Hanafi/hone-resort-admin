import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Receipt, Copy, WhatsappLogo, CalendarBlank, Users, MagnifyingGlass, DownloadSimple, Timer, CreditCard } from '@phosphor-icons/react'
import { supabase } from '../supabase'
import { downloadCsv } from '../csv'
import { toast } from '../toast'
import { useLang, type Lang } from '../i18n'
import { Button, Card, EmptyState, Input, Skeleton } from '../ui'
import { ROOMS, roomName } from '../rooms'
import DateField from '../DateField'

/** Every booking (website + sales links) with payment status and how long the guest took to pay.
 *  Search, filters and sorting run in the browser; the list refreshes itself through Realtime. */

export type Row = {
  id: string; kode: string; sumber: string; room_code: string; checkin: string; checkout: string
  jumlah_kamar: number; dewasa: number; anak: number; nama: string; wa: string; email: string | null
  catatan: string | null; total: number; status: string; expires_at: string; dibuat_oleh: string | null
  catatan_admin: string | null; pg_provider: string | null; paid_at: string | null; created_at: string
  pg_payload: Record<string, any> | null; alasan_batal: string | null
}
type Attempt = { booking_id: string; status: string; created_at: string; channel: string | null; service: string | null; acquirer: string | null }

const LIMIT = 1000 // ponytail: newest 1000 bookings in the browser; move filters server-side if it ever grows past that
// roomName: src/rooms.ts
const rupiahL = (n: number, locale: string) => 'Rp' + Number(n).toLocaleString(locale)
const tglL = (s: string, locale: string) => new Date(s + 'T00:00:00').toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
const jamL = (iso: string, locale: string) => new Date(iso).toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const waNumber = (wa: string) => wa.replace(/\D/g, '').replace(/^0/, '62')
const durasi = (ms: number, lang: Lang) => {
  const en = lang === 'en'
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s} ${en ? 'sec' : 'detik'}`
  const m = Math.floor(s / 60)
  if (m < 60) return en ? `${m} min ${s % 60} sec` : `${m} mnt ${s % 60} dtk`
  return en ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${Math.floor(m / 60)} jam ${m % 60} mnt`
}
const SERVICE = (lang: Lang): Record<string, string> => ({
  VIRTUAL_ACCOUNT: 'Virtual Account', EMONEY: 'E-Wallet', QRIS: 'QRIS', CREDIT_CARD: lang === 'en' ? 'Card' : 'Kartu',
  ONLINE_TO_OFFLINE: lang === 'en' ? 'Retail outlet' : 'Gerai', PEER_TO_PEER: 'Paylater', DIRECT_DEBIT: 'Direct debit',
})
// same label as private.metode_bayar() in the DB (receipt + Laporan)
const metode = (p: Row['pg_payload'], lang: Lang) => {
  if (!p) return null
  if (p.mock) return lang === 'en' ? 'Simulation (staging)' : 'Simulasi (staging)'
  const svc = p.service?.id as string | undefined
  // notification bodies carry acquirer.id only; channel id ends with the bank (VIRTUAL_ACCOUNT_BANK_MANDIRI)
  const ch = typeof p.channel?.id === 'string' && svc && p.channel.id.startsWith(`${svc}_`) ? p.channel.id.slice(svc.length + 1).replace(/^BANK_/, '').replace(/_/g, ' ') : null
  return [svc ? SERVICE(lang)[svc] ?? svc : null, svc === 'QRIS' ? null : p.acquirer?.name ?? p.acquirer?.id ?? ch].filter(Boolean).join(' ') || null
}

export const effective = (r: Pick<Row, 'status' | 'expires_at'>) =>
  (r.status === 'menunggu_bayar' && new Date(r.expires_at).getTime() <= Date.now() ? 'kedaluwarsa' : r.status)
export const STATUS: Record<string, { label: [string, string]; cls: string }> = {
  menunggu_bayar: { label: ['Menunggu pembayaran', 'Pending payment'], cls: 'bg-amber-100 text-amber-800' },
  lunas: { label: ['Lunas', 'Paid'], cls: 'bg-emerald-100 text-emerald-800' },
  kedaluwarsa: { label: ['Tidak dibayar', 'Expired'], cls: 'bg-stone-200 text-stone-600' },
  batal: { label: ['Dibatalkan', 'Cancelled'], cls: 'bg-red-100 text-red-700' },
  checked_in: { label: ['Menginap', 'Checked in'], cls: 'bg-sky-100 text-sky-800' },
  checked_out: { label: ['Selesai', 'Checked out'], cls: 'bg-stone-100 text-stone-600' },
  no_show: { label: ['No-show', 'No-show'], cls: 'bg-rose-100 text-rose-700' },
}
const stLabel = (st: string, lang: Lang) => STATUS[st]?.label[lang === 'en' ? 1 : 0] ?? st
const PAID = new Set(['lunas', 'checked_in', 'checked_out', 'no_show'])

const SORTS = {
  pesan_baru: ['Dipesan terbaru', 'Newest reservations'],
  pesan_lama: ['Dipesan terlama', 'Oldest reservations'],
  checkin_dekat: ['Check-in terdekat', 'Earliest check-in'],
  checkin_jauh: ['Check-in terjauh', 'Latest check-in'],
  bayar_cepat: ['Waktu bayar tercepat', 'Fastest time to pay'],
  bayar_lama: ['Waktu bayar terlama', 'Slowest time to pay'],
  total_besar: ['Total terbesar', 'Highest total'],
} as const
type SortKey = keyof typeof SORTS

export default function BookingList({
  reloadKey, onCopyLink, waMessage, onCancel,
}: {
  reloadKey: number
  onCopyLink: (kode: string) => void
  waMessage: (r: Row) => string
  onCancel: (r: Row, alasan: string) => Promise<boolean>
}) {
  const { tr, lang, locale } = useLang()
  const rupiah = (n: number) => rupiahL(n, locale)
  const tgl = (d: string) => tglL(d, locale)
  const jam = (iso: string) => jamL(iso, locale)
  const dur = (ms: number) => durasi(ms, lang)
  const [rows, setRows] = useState<Row[]>([])
  const [attempts, setAttempts] = useState<Map<string, Attempt[]>>(new Map())
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('semua')
  const [sumber, setSumber] = useState('semua')
  const [room, setRoom] = useState('semua')
  const [dateBy, setDateBy] = useState<'checkin' | 'created_at'>('checkin')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [sort, setSort] = useState<SortKey>('pesan_baru')
  const [confirming, setConfirming] = useState<string | null>(null)
  const [alasan, setAlasan] = useState('')
  const timer = useRef<number | undefined>(undefined)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('booking').select('*').order('created_at', { ascending: false }).limit(LIMIT)
    if (error) { toast(error.message, 'err'); setLoading(false); return }
    const list = data as Row[]
    setRows(list)
    setLoading(false)
    const oldest = list.at(-1)?.created_at
    if (!oldest) return setAttempts(new Map())
    const at = await supabase.from('payment_attempts').select('booking_id,status,created_at,channel:raw->channel->>id,service:raw->service->>id,acquirer:raw->acquirer->>name').gte('created_at', oldest).order('created_at')
    const m = new Map<string, Attempt[]>()
    for (const a of (at.data ?? []) as Attempt[]) m.set(a.booking_id, [...(m.get(a.booking_id) ?? []), a])
    setAttempts(m)
  }, [])

  useEffect(() => { load() }, [load, reloadKey])
  // live: new bookings, payments and cancellations show up without reloading the page
  useEffect(() => {
    const kick = () => { clearTimeout(timer.current); timer.current = window.setTimeout(load, 700) }
    const ch = supabase.channel('booking-list')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'booking' }, kick)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_attempts' }, kick)
      .subscribe()
    return () => { clearTimeout(timer.current); supabase.removeChannel(ch) }
  }, [load])

  const info = useCallback((r: Row) => {
    const at = attempts.get(r.id) ?? []
    const created = new Date(r.created_at).getTime()
    const klik = at[0] ? new Date(at[0].created_at).getTime() : null
    const paid = r.paid_at ? new Date(r.paid_at).getTime() : null
    return {
      klikCount: at.length,
      keKlik: klik != null ? klik - created : null,     // opened the payment page after …
      bayar: paid != null ? paid - created : null,      // booking made -> money in
      dariKlik: paid != null && klik != null ? paid - klik : null,
      gagal: at.some((a) => a.status === 'FAILED'),
      // paid: from the settled payload; unpaid: the channel the guest picked at DOKU, if any
      metode: metode(r.pg_payload, lang) ?? (() => {
        const a = [...at].reverse().find((x) => x.service || x.channel)
        return a ? metode({ service: { id: a.service ?? a.channel }, acquirer: a.acquirer ? { name: a.acquirer } : undefined }, lang) : null
      })(),
    }
  }, [attempts, lang])

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase()
    const digits = term.replace(/\D/g, '')
    const list = rows.filter((r) => {
      const st = effective(r)
      if (status !== 'semua' && (status === 'lunas' ? !PAID.has(st) : st !== status)) return false
      if (sumber !== 'semua' && (sumber === 'web' ? r.sumber !== 'web' : r.sumber === 'web')) return false
      if (room !== 'semua' && r.room_code !== room) return false
      const d = dateBy === 'checkin' ? r.checkin : r.created_at.slice(0, 10)
      if (from && d < from) return false
      if (to && d > to) return false
      if (term && !(r.nama.toLowerCase().includes(term) || r.kode.toLowerCase().includes(term)
        || (r.email ?? '').toLowerCase().includes(term) || (digits.length >= 4 && waNumber(r.wa).includes(digits.replace(/^0/, '62'))))) return false
      return true
    })
    const bayar = (r: Row) => info(r).bayar
    const cmp: Record<SortKey, (a: Row, b: Row) => number> = {
      pesan_baru: (a, b) => b.created_at.localeCompare(a.created_at),
      pesan_lama: (a, b) => a.created_at.localeCompare(b.created_at),
      checkin_dekat: (a, b) => a.checkin.localeCompare(b.checkin),
      checkin_jauh: (a, b) => b.checkin.localeCompare(a.checkin),
      // unpaid bookings sink to the bottom of both "waktu bayar" sorts
      bayar_cepat: (a, b) => (bayar(a) ?? Infinity) - (bayar(b) ?? Infinity),
      bayar_lama: (a, b) => (bayar(b) ?? -1) - (bayar(a) ?? -1),
      total_besar: (a, b) => Number(b.total) - Number(a.total),
    }
    return [...list].sort(cmp[sort])
  }, [rows, q, status, sumber, room, dateBy, from, to, sort, info])

  const count = (s: string) => rows.filter((r) => (s === 'lunas' ? PAID.has(effective(r)) : effective(r) === s)).length
  const paidShown = shown.map((r) => info(r).bayar).filter((x): x is number => x != null).sort((a, b) => a - b)
  const median = paidShown.length ? paidShown[Math.floor(paidShown.length / 2)] : null

  const exportCsv = () => {
    const head = lang === 'en'
      ? ['Code', 'Source', 'Name', 'WhatsApp', 'Email', 'Room', 'Rooms', 'Check-in', 'Check-out', 'Adults', 'Children',
        'Total', 'Status', 'Booked', 'Payment page opens (x)', 'Opened payment page after (sec)', 'Paid', 'Time to pay (sec)', 'Method', 'Cancellation reason']
      : ['Kode', 'Sumber', 'Nama', 'WhatsApp', 'Email', 'Kamar', 'Jumlah kamar', 'Check-in', 'Check-out', 'Dewasa', 'Anak',
        'Total', 'Status', 'Dipesan', 'Klik bayar (x)', 'Buka halaman bayar setelah (detik)', 'Dibayar', 'Waktu bayar (detik)', 'Metode', 'Alasan batal']
    const sec = (ms: number | null) => (ms == null ? '' : String(Math.round(ms / 1000)))
    const lines = shown.map((r) => {
      const i = info(r)
      return [r.kode, r.sumber === 'web' ? 'Website' : `Sales ${r.dibuat_oleh ?? ''}`, r.nama, r.wa, r.email ?? '', roomName(r.room_code), r.jumlah_kamar,
        r.checkin, r.checkout, r.dewasa, r.anak, r.total, stLabel(effective(r), lang), r.created_at, i.klikCount, sec(i.keKlik),
        r.paid_at ?? '', sec(i.bayar), i.metode ?? '', r.alasan_batal ?? '']
    })
    downloadCsv(`booking-${new Date().toISOString().slice(0, 10)}`, head, lines)
  }

  const sel = 'rounded-lg border border-stone-200 bg-white px-2.5 py-2 text-sm text-stone-700'
  return (
    <div className="space-y-3">
      <Card className="space-y-3 p-3">
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-56 flex-1">
            <MagnifyingGlass size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
            <Input className="pl-8" placeholder={tr('Cari nama, kode reservasi, WhatsApp, atau email', 'Search name, reservation code, WhatsApp or email')} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select className={sel} value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label={tr('Urutkan', 'Sort by')}>
            {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{tr(v[0], v[1])}</option>)}
          </select>
          <Button variant="ghost" onClick={exportCsv} disabled={!shown.length}><DownloadSimple size={15} /> CSV</Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select className={sel} value={room} onChange={(e) => setRoom(e.target.value)} aria-label={tr('Kamar', 'Room')}>
            <option value="semua">{tr('Semua kamar', 'All rooms')}</option>
            {ROOMS.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}
          </select>
          <select className={sel} value={sumber} onChange={(e) => setSumber(e.target.value)} aria-label={tr('Sumber', 'Source')}>
            <option value="semua">{tr('Website + sales', 'Website + sales')}</option>
            <option value="web">{tr('Website saja', 'Website only')}</option>
            <option value="sales">{tr('Link sales saja', 'Sales links only')}</option>
          </select>
          <select className={sel} value={dateBy} onChange={(e) => setDateBy(e.target.value as 'checkin' | 'created_at')} aria-label={tr('Filter tanggal berdasarkan', 'Filter dates by')}>
            <option value="checkin">{tr('Tanggal check-in', 'Check-in date')}</option>
            <option value="created_at">{tr('Tanggal pemesanan', 'Booking date')}</option>
          </select>
          <DateField compact clearable placeholder={tr('Dari', 'From')} value={from} onChange={setFrom} aria-label={tr('Dari tanggal', 'From date')} />
          <span className="text-xs text-stone-400">{tr('s/d', 'to')}</span>
          <DateField compact clearable placeholder={tr('Sampai', 'To')} value={to} min={from || undefined} onChange={setTo} aria-label={tr('Sampai tanggal', 'To date')} />
          {(q || room !== 'semua' || sumber !== 'semua' || from || to || status !== 'semua') && (
            <button className="text-xs font-medium text-amber-700 hover:underline"
              onClick={() => { setQ(''); setRoom('semua'); setSumber('semua'); setFrom(''); setTo(''); setStatus('semua') }}>{tr('Reset filter', 'Reset filters')}</button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {['semua', 'menunggu_bayar', 'lunas', 'kedaluwarsa', 'batal'].map((s) => (
            <button key={s} onClick={() => setStatus(s)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${status === s ? 'bg-stone-900 text-white' : 'bg-white text-stone-600 ring-1 ring-stone-200'}`}>
              {s === 'semua' ? tr('Semua', 'All') : stLabel(s, lang)} <span className="opacity-60">{s === 'semua' ? rows.length : count(s)}</span>
            </button>
          ))}
        </div>
        <p className="text-[11px] text-stone-400">
          {tr(`${shown.length} reservasi ditampilkan`, `${shown.length} reservations shown`)}{median != null && ` · ${tr('median waktu bayar', 'median time to pay')} ${dur(median)}`} · {tr('diperbarui otomatis', 'updates automatically')}
        </p>
      </Card>

      {loading ? <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-24 w-full" />)}</div>
        : !shown.length ? <EmptyState icon={<Receipt size={40} />} title={rows.length ? tr('Tidak ada yang cocok', 'No matching results') : tr('Belum ada reservasi', 'No reservations yet')}
            hint={rows.length ? tr('Ubah kata kunci atau filter.', 'Change the search term or filters.') : tr('Reservasi dari website dan link sales akan tampil di sini.', 'Reservations from the website and sales links will appear here.')} />
        : shown.map((r) => {
          const st = effective(r)
          const i = info(r)
          return (
            <Card key={r.id} className="p-4">
              <div className="flex flex-wrap items-start gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-stone-800">{r.kode}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS[st]?.cls ?? ''}`}>{stLabel(st, lang)}</span>
                    <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] text-stone-500">{r.sumber === 'web' ? 'Website' : `Sales · ${r.dibuat_oleh ?? ''}`}</span>
                  </div>
                  <div className="mt-1 text-sm text-stone-700">{r.nama} · <a className="underline" href={`https://wa.me/${waNumber(r.wa)}`} target="_blank" rel="noreferrer">{r.wa}</a>{r.email ? ` · ${r.email}` : ''}</div>
                </div>
                <div className="ml-auto text-right">
                  <div className="text-base font-semibold tabular-nums text-stone-900">{rupiah(r.total)}</div>
                  <div className="text-[11px] text-stone-400">{tr('Dipesan', 'Booked')} {jam(r.created_at)}</div>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-500">
                <span className="flex items-center gap-1"><CalendarBlank size={13} />{roomName(r.room_code)} × {r.jumlah_kamar} · {tgl(r.checkin)} → {tgl(r.checkout)}</span>
                <span className="flex items-center gap-1"><Users size={13} />{r.dewasa} {tr('dewasa', r.dewasa === 1 ? 'adult' : 'adults')}, {r.anak} {tr('anak', r.anak === 1 ? 'child' : 'children')}</span>
              </div>

              {/* payment behaviour */}
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 rounded-lg bg-stone-50 px-3 py-2 text-xs text-stone-600">
                {r.paid_at && i.bayar != null ? (
                  <span className="flex items-center gap-1 font-medium text-emerald-700"><Timer size={13} />{tr('Dibayar dalam', 'Paid within')} {dur(i.bayar)}
                    {i.dariKlik != null && i.keKlik != null && i.keKlik > 30_000 && <span className="font-normal text-stone-500">({dur(i.dariKlik)} {tr('sejak membuka halaman pembayaran', 'since opening the payment page')})</span>}
                  </span>
                ) : st === 'menunggu_bayar' ? (
                  <span className="flex items-center gap-1 text-amber-700"><Timer size={13} />{tr('Batas pembayaran', 'Payment deadline')} {jam(r.expires_at)}</span>
                ) : st === 'kedaluwarsa' ? (
                  <span className="flex items-center gap-1 text-stone-600"><Timer size={13} />{i.klikCount ? tr('Sudah membuka halaman pembayaran, tetapi tidak menyelesaikan pembayaran', 'Opened the payment page but did not complete payment') : tr('Tidak pernah membuka halaman pembayaran', 'Never opened the payment page')}</span>
                ) : st === 'batal' ? (
                  <span className="text-red-700">{tr('Dibatalkan', 'Cancelled')}{r.alasan_batal ? `: ${r.alasan_batal}` : ''}</span>
                ) : null}
                <span>{tr('Membuka halaman pembayaran', 'Payment page opened')} {i.klikCount}×{i.keKlik != null && ` · ${tr('pertama', 'first')} ${dur(i.keKlik)} ${tr('setelah pemesanan', 'after booking')}`}</span>
                {i.gagal && !r.paid_at && <span className="text-red-600">{tr('Terdapat percobaan pembayaran yang gagal', 'There was a failed payment attempt')}</span>}
                {i.metode && <span className="flex items-center gap-1"><CreditCard size={13} />{r.paid_at ? i.metode : `${tr('Memilih', 'Selected')} ${i.metode}`}</span>}
                {r.paid_at && <span>{tr('Dibayar', 'Paid')} {jam(r.paid_at)}</span>}
              </div>

              {r.catatan && <p className="mt-2 text-sm text-stone-600">{tr('Catatan tamu', 'Guest notes')}: {r.catatan}</p>}
              {r.catatan_admin && <p className="mt-1 whitespace-pre-line text-sm font-medium text-red-700">{r.catatan_admin}</p>}
              {(st === 'menunggu_bayar' || st === 'lunas') && (
                <div className="mt-3 flex flex-wrap gap-2 border-t border-stone-100 pt-3">
                  {st === 'menunggu_bayar' && <Button variant="ghost" onClick={() => onCopyLink(r.kode)}><Copy size={15} /> {tr('Salin link pembayaran', 'Copy payment link')}</Button>}
                  {st === 'menunggu_bayar' && (
                    <a className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium text-[#128C4B] hover:bg-stone-100"
                       href={`https://wa.me/${waNumber(r.wa)}?text=${encodeURIComponent(waMessage(r))}`} target="_blank" rel="noreferrer"><WhatsappLogo size={15} /> {tr('Kirim ulang', 'Resend')}</a>
                  )}
                  {confirming === r.id ? (
                    <span className="ml-auto flex flex-wrap items-center justify-end gap-2 text-xs text-stone-600">
                      {st === 'lunas' ? tr('Sudah dibayar, pengembalian dana dilakukan manual.', 'Already paid, refund is processed manually.') : tr('Yakin ingin membatalkan?', 'Are you sure you want to cancel?')}
                      <input autoFocus value={alasan} onChange={(e) => setAlasan(e.target.value)} placeholder={tr('Alasan pembatalan', 'Cancellation reason')}
                        className="w-48 rounded-lg border border-stone-200 px-2 py-1.5 text-xs outline-none focus:border-gold" />
                      <Button variant="ghost" onClick={() => { setConfirming(null); setAlasan('') }}>{tr('Tidak', 'No')}</Button>
                      <Button className="bg-red-600 hover:bg-red-700"
                        onClick={async () => { if (await onCancel(r, alasan)) { setConfirming(null); setAlasan(''); load() } }}>{tr('Ya, batalkan', 'Yes, cancel')}</Button>
                    </span>
                  ) : (
                    <Button variant="ghost" className="ml-auto text-red-600" onClick={() => setConfirming(r.id)}>{tr('Batalkan', 'Cancel')}</Button>
                  )}
                </div>
              )}
            </Card>
          )
        })}
    </div>
  )
}
