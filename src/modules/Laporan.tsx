import { useCallback, useEffect, useRef, useState } from 'react'
import { ChartBar, DownloadSimple } from '@phosphor-icons/react'
import { supabase } from '../supabase'
import { toast } from '../toast'
import { useLang, type Lang } from '../i18n'
import { Card, Skeleton, EmptyState } from '../ui'
import LaporanPerilaku, { type Perilaku } from './LaporanPerilaku'
import { downloadCsv, metodeBayar } from '../csv'
import { roomName } from '../rooms'

/** Payment behaviour report (laporan_pembayaran). Refreshes itself through Supabase Realtime whenever a
 *  booking, payment attempt or guest event changes, so it stays live without reloading the page. */

type Laporan = {
  ringkas: {
    dibuat: number; dibuat_web: number; dibuat_sales: number; lunas: number; menunggu: number; kedaluwarsa: number; batal: number
    tidak_klik_bayar: number; klik_tidak_bayar: number; bayar_ulang: number; pendapatan: number
    rata_menit_bayar: number | null; median_menit_bayar: number | null; tercepat_menit: number | null; terlama_menit: number | null
    median_menit_dari_klik: number | null
  }
  sebaran_waktu: Record<'kurang_5' | '5_10' | '10_15' | 'lebih_15', number>
  metode: Record<string, number>
  funnel: { checkout_dibuka: number; isi_data: number; booking_dibuat: number; klik_bayar: number; lunas: number }
  perilaku: { buka_halaman_status: number; cek_status: number; timer_habis: number; bukti_diunduh: number; bayar_ulang: number }
  harian: { tanggal: string; dibuat: number; lunas: number }[]
  terbaru: { kode: string; nama: string; sumber: string; status: string; total: number; dibuat_pada: string; klik: number; dibayar_pada: string | null; menit_bayar: number | null; metode: string | null }[]
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const rpL = (n: number, locale: string) => `Rp${Number(n).toLocaleString(locale)}`
const menitL = (m: number | null, lang: Lang, locale: string) =>
  (m == null ? '–' : m < 1 ? `${Math.round(m * 60)} ${lang === 'en' ? 'sec' : 'detik'}` : `${m.toLocaleString(locale)} ${lang === 'en' ? 'min' : 'menit'}`)
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '–')
const STATUS: Record<string, [string, string]> = {
  menunggu_bayar: ['Menunggu pembayaran', 'Pending payment'], lunas: ['Lunas', 'Paid'], kedaluwarsa: ['Tidak dibayar', 'Expired'], batal: ['Dibatalkan', 'Cancelled'],
  checked_in: ['Menginap', 'Checked in'], checked_out: ['Selesai', 'Checked out'], no_show: ['No-show', 'No-show'],
}
const stLabel = (st: string, lang: Lang) => STATUS[st]?.[lang === 'en' ? 1 : 0] ?? st

const RANGES = [
  { key: 'hari', label: ['Hari ini', 'Today'], days: 0 },
  { key: '7', label: ['7 hari', '7 days'], days: 6 },
  { key: '30', label: ['30 hari', '30 days'], days: 29 },
  { key: '90', label: ['90 hari', '90 days'], days: 89 },
] as const

// every number on the page as rows: bagian | metrik | nilai (nested lists get their name, e.g. per_kamar › dlx_sv › adr)
function flat(v: unknown, path: string[], out: unknown[][]) {
  if (Array.isArray(v)) {
    v.forEach((x, i) => {
      const id = x && typeof x === 'object' ? Object.values(x).find((y) => typeof y === 'string') : undefined
      flat(x, [...path, String(id ?? i + 1)], out)
    })
  } else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) flat(x, [...path, k], out)
  } else out.push([path[0], path.slice(1).join(' › '), v ?? ''])
}

// Supabase returns at most 1000 rows per request: page through
async function allRows<T>(q: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const rows: T[] = []
  for (let i = 0; ; i += 1000) {
    const { data, error } = await q(i, i + 999)
    if (error) throw new Error(error.message)
    rows.push(...(data ?? []))
    if (!data || data.length < 1000) return rows
  }
}

export default function Laporan() {
  const { tr, lang, locale } = useLang()
  const rp = (n: number) => rpL(n, locale)
  const menit = (m: number | null) => menitL(m, lang, locale)
  const [range, setRange] = useState<(typeof RANGES)[number]['key']>('30')
  const [data, setData] = useState<Laporan | null>(null)
  const [perilaku, setPerilaku] = useState<Perilaku | null>(null)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const [live, setLive] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  const load = useCallback(async () => {
    const days = RANGES.find((r) => r.key === range)!.days
    const to = new Date(), from = new Date(Date.now() - days * 864e5)
    const args = { p_from: ymd(from), p_to: ymd(to) }
    const [lap, per] = await Promise.all([supabase.rpc('laporan_pembayaran', args), supabase.rpc('laporan_perilaku', args)])
    if (lap.error) return toast(lap.error.message, 'err')
    if (per.error) toast(per.error.message, 'err')
    setData(lap.data as Laporan)
    setPerilaku((per.data as Perilaku) ?? null)
    setUpdatedAt(new Date())
  }, [range])

  useEffect(() => { setData(null); setPerilaku(null); load() }, [load])

  const [exporting, setExporting] = useState(false)
  const period = () => {
    const days = RANGES.find((r) => r.key === range)!.days
    const from = ymd(new Date(Date.now() - days * 864e5)), to = ymd(new Date())
    const end = new Date(to + 'T00:00:00+07:00'); end.setDate(end.getDate() + 1)
    return { from, to, start: `${from}T00:00:00+07:00`, end: end.toISOString() }
  }
  const exportCsv = async (jenis: 'ringkasan' | 'booking' | 'perilaku') => {
    const p = period()
    const name = `laporan-${jenis}-${p.from}_${p.to}`
    setExporting(true)
    try {
      if (jenis === 'ringkasan') {
        const out: unknown[][] = []
        const { terbaru: _raw, ...pembayaran } = data ?? ({} as Laporan)
        void _raw
        flat(pembayaran, ['pembayaran'], out)
        if (perilaku) for (const [k, v] of Object.entries(perilaku)) flat(v, [k], out)
        downloadCsv(name, [tr('Bagian', 'Section'), tr('Metrik', 'Metric'), tr('Nilai', 'Value')], out)
      } else if (jenis === 'booking') {
        type B = { id: string; kode: string; created_at: string; sumber: string; status: string; expires_at: string | null; room_code: string; checkin: string; checkout: string
          jumlah_kamar: number; dewasa: number; anak: number; nama: string; wa: string; email: string | null; total: number; pajak: number | null; diskon: number | null
          voucher_kode: string | null; paid_at: string | null; pg_payload: unknown; dibuat_oleh: string | null; alasan_batal: string | null }
        const rows = await allRows<B>((a, b) => supabase.from('booking')
          .select('id,kode,created_at,sumber,status,expires_at,room_code,checkin,checkout,jumlah_kamar,dewasa,anak,nama,wa,email,total,pajak,diskon,voucher_kode,paid_at,pg_payload,dibuat_oleh,alasan_batal')
          .gte('created_at', p.start).lt('created_at', p.end).order('created_at').range(a, b))
        const att = rows.length ? await allRows<{ booking_id: string; created_at: string; raw: unknown }>((a, b) => supabase.from('payment_attempts')
          .select('booking_id,created_at,raw').in('booking_id', rows.map((r) => r.id)).order('created_at').range(a, b)) : []
        const room = roomName
        const sec = (a: string, b: string | null) => (b ? Math.round((new Date(b).getTime() - new Date(a).getTime()) / 1000) : '')
        downloadCsv(name, lang === 'en'
          ? ['Code', 'Booked', 'Source', 'Status', 'Room', 'Rooms', 'Check-in', 'Check-out', 'Nights', 'Adults', 'Children', 'Name', 'WhatsApp', 'Email',
            'Total', 'Tax & service', 'Discount', 'Voucher', 'Payment page opens (x)', 'Method', 'Paid', 'Time to pay (sec)', 'Cancellation reason']
          : ['Kode', 'Dipesan', 'Sumber', 'Status', 'Kamar', 'Jumlah kamar', 'Check-in', 'Check-out', 'Malam', 'Dewasa', 'Anak', 'Nama', 'WhatsApp', 'Email',
            'Total', 'Pajak & service', 'Diskon', 'Voucher', 'Klik bayar (x)', 'Metode', 'Dibayar', 'Waktu bayar (detik)', 'Alasan batal'],
        rows.map((r) => {
          const mine = att.filter((x) => x.booking_id === r.id)
          const st = r.status === 'menunggu_bayar' && r.expires_at && new Date(r.expires_at) < new Date() ? 'kedaluwarsa' : r.status
          return [r.kode, r.created_at, r.sumber === 'web' ? 'Website' : `Sales ${r.dibuat_oleh ?? ''}`, stLabel(st, lang), room(r.room_code), r.jumlah_kamar,
            r.checkin, r.checkout, Math.round((new Date(r.checkout).getTime() - new Date(r.checkin).getTime()) / 864e5), r.dewasa, r.anak, r.nama, r.wa, r.email ?? '',
            r.total, r.pajak ?? '', r.diskon ?? '', r.voucher_kode ?? '', mine.length, metodeBayar(r.pg_payload) || metodeBayar(mine.at(-1)?.raw),
            r.paid_at ?? '', sec(r.created_at, r.paid_at), r.alasan_batal ?? '']
        }))
      } else {
        const rows = await allRows<{ created_at: string; sesi: string; jenis: string; kode: string | null; data: Record<string, unknown> | null }>((a, b) =>
          supabase.from('funnel_event').select('created_at,sesi,jenis,kode,data').gte('created_at', p.start).lt('created_at', p.end).order('created_at').range(a, b))
        // one column per detail field that appears (kamar, checkin, alasan, asal, voucher, ...)
        const keys = [...new Set(rows.flatMap((r) => Object.keys(r.data ?? {})))].sort()
        downloadCsv(name, [tr('Waktu', 'Time'), tr('Kunjungan (sesi)', 'Visit (session)'), tr('Kejadian', 'Event'), tr('Kode reservasi', 'Reservation code'), ...keys],
          rows.map((r) => [r.created_at, r.sesi, r.jenis, r.kode ?? '', ...keys.map((k) => {
            const v = r.data?.[k]
            return v != null && typeof v === 'object' ? JSON.stringify(v) : v ?? ''
          })]))
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : tr('Gagal membuat CSV', 'Failed to create CSV'), 'err')
    } finally {
      setExporting(false)
    }
  }

  // realtime: any change -> reload (debounced); a slow poll covers timers that expire without a DB write
  useEffect(() => {
    const kick = () => { clearTimeout(timer.current); timer.current = window.setTimeout(load, 800) }
    const ch = supabase.channel('laporan-pembayaran')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'booking' }, kick)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_attempts' }, kick)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'funnel_event' }, kick)
      .subscribe((s) => setLive(s === 'SUBSCRIBED'))
    const poll = window.setInterval(load, 60_000)
    return () => { clearTimeout(timer.current); clearInterval(poll); supabase.removeChannel(ch) }
  }, [load])

  if (!data)
    return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div>

  const r = data.ringkas
  const tidakBayar = r.kedaluwarsa + r.batal
  const sebaran = [
    { label: tr('< 5 menit', '< 5 min'), n: data.sebaran_waktu.kurang_5 },
    { label: tr('5–10 menit', '5–10 min'), n: data.sebaran_waktu['5_10'] },
    { label: tr('10–15 menit', '10–15 min'), n: data.sebaran_waktu['10_15'] },
    { label: tr('> 15 menit', '> 15 min'), n: data.sebaran_waktu.lebih_15 },
  ]
  const sebaranMax = Math.max(1, ...sebaran.map((s) => s.n))
  const harianMax = Math.max(1, ...data.harian.map((h) => h.dibuat))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {RANGES.map((x) => (
          <button key={x.key} onClick={() => setRange(x.key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${range === x.key ? 'bg-stone-900 text-white' : 'bg-white text-stone-600 ring-1 ring-stone-200'}`}>{tr(x.label[0], x.label[1])}</button>
        ))}
        <details className="relative ml-auto">
          <summary className={`flex cursor-pointer list-none items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-stone-700 ring-1 ring-stone-200 hover:bg-stone-50 ${exporting ? 'pointer-events-none opacity-50' : ''}`}>
            <DownloadSimple size={14} /> {exporting ? tr('Menyiapkan…', 'Preparing…') : tr('Unduh CSV', 'Download CSV')}
          </summary>
          <div className="absolute right-0 z-20 mt-1 w-64 overflow-hidden rounded-xl bg-white text-left shadow-lg ring-1 ring-stone-200">
            {([
              ['ringkasan', tr('Ringkasan', 'Summary'), tr('Semua angka di halaman ini', 'All figures on this page')],
              ['booking', tr('Reservasi', 'Reservations'), tr('Satu baris per reservasi: tamu, kamar, total, metode, lama pembayaran', 'One row per reservation: guest, room, total, method, time to pay')],
              ['perilaku', tr('Perilaku tamu', 'Guest behaviour'), tr('Satu baris per kejadian di website (membuka pricelist, gagal memesan, dll.)', 'One row per website event (pricelist opened, failed booking, etc.)')],
            ] as const).map(([k, t, d]) => (
              <button key={k} type="button" disabled={exporting}
                onClick={(e) => { (e.currentTarget.closest('details') as HTMLDetailsElement).open = false; exportCsv(k) }}
                className="block w-full px-3 py-2 text-left hover:bg-stone-50">
                <span className="block text-xs font-medium text-stone-800">{t}</span>
                <span className="block text-[11px] text-stone-500">{d}</span>
              </button>
            ))}
            <p className="border-t border-stone-100 px-3 py-1.5 text-[10px] text-stone-400">{tr('Mengikuti rentang yang dipilih. Buka dengan Excel / Google Sheets.', 'Follows the selected range. Open with Excel / Google Sheets.')}</p>
          </div>
        </details>
        <span className="flex items-center gap-1.5 text-[11px] text-stone-400">
          <span className={`size-1.5 rounded-full ${live ? 'animate-pulse bg-emerald-500' : 'bg-stone-300'}`} />
          {live ? 'Realtime' : tr('Menyambung…', 'Connecting…')}{updatedAt && ` · ${tr('diperbarui', 'updated')} ${updatedAt.toLocaleTimeString(locale)}`}
        </span>
      </div>

      {r.dibuat === 0 && data.funnel.checkout_dibuka === 0 ? (
        <EmptyState icon={<ChartBar size={40} />} title={tr('Belum ada data pada rentang ini', 'No data in this range')} hint={tr('Laporan terisi otomatis begitu tamu membuka halaman pemesanan atau membuat reservasi.', 'The report fills in automatically once guests open the booking page or make a reservation.')} />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label={tr('Reservasi dibuat', 'Reservations created')} value={r.dibuat} hint={tr(`${r.dibuat_web} website · ${r.dibuat_sales} link sales`, `${r.dibuat_web} website · ${r.dibuat_sales} sales links`)} />
            <Stat label={tr('Lunas', 'Paid')} value={r.lunas} hint={`${tr('Konversi', 'Conversion')} ${pct(r.lunas, r.dibuat)} · ${rp(r.pendapatan)}`} tone="ok" />
            <Stat label={tr('Tidak dibayar', 'Unpaid')} value={tidakBayar} hint={tr(`${r.tidak_klik_bayar} tidak membuka halaman pembayaran · ${r.klik_tidak_bayar} membuka tetapi tidak membayar`, `${r.tidak_klik_bayar} never opened the payment page · ${r.klik_tidak_bayar} opened it but did not pay`)} tone="bad" />
            <Stat label={tr('Menunggu pembayaran', 'Pending payment')} value={r.menunggu} hint={r.bayar_ulang ? tr(`${r.bayar_ulang} reservasi membuka halaman pembayaran lebih dari sekali`, `${r.bayar_ulang} reservations opened the payment page more than once`) : tr('Timer masih berjalan', 'Timer still running')} />
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <Card className="p-4">
              <h3 className="text-sm font-semibold text-stone-900">{tr('Waktu hingga pembayaran', 'Time to payment')}</h3>
              <p className="mb-3 text-xs text-stone-500">{tr('Dari reservasi dibuat hingga pembayaran diterima.', 'From reservation created until payment received.')}</p>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <Mini label="Median" value={menit(r.median_menit_bayar)} />
                <Mini label={tr('Rata-rata', 'Average')} value={menit(r.rata_menit_bayar)} />
                <Mini label={tr('Tercepat', 'Fastest')} value={menit(r.tercepat_menit)} />
                <Mini label={tr('Terlama', 'Slowest')} value={menit(r.terlama_menit)} />
              </div>
              <div className="mt-4 space-y-1.5">
                {sebaran.map((s) => <Bar key={s.label} label={s.label} n={s.n} max={sebaranMax} />)}
              </div>
            </Card>

            <Card className="p-4">
              <h3 className="mb-3 text-sm font-semibold text-stone-900">{tr('Metode pembayaran', 'Payment method')}</h3>
              {Object.keys(data.metode).length === 0 ? <p className="text-xs text-stone-400">{tr('Belum ada pembayaran.', 'No payments yet.')}</p> : (
                <div className="space-y-1.5">
                  {Object.entries(data.metode).sort((a, b) => b[1] - a[1]).map(([m, n]) => <Bar key={m} label={m} n={n} max={r.lunas || 1} />)}
                </div>
              )}
            </Card>

            <Card className="p-4">
              <h3 className="mb-3 text-sm font-semibold text-stone-900">{tr('Perilaku di halaman pembayaran', 'Behaviour on the payment page')}</h3>
              <dl className="divide-y divide-stone-100 text-sm">
                <Row label={tr('Membuka halaman status', 'Opened the status page')} value={data.perilaku.buka_halaman_status} />
                <Row label={tr("Menekan 'Saya sudah bayar, cek status'", "Clicked 'I have paid, check status'")} value={data.perilaku.cek_status} />
                <Row label={tr('Timer 15 menit habis di layar', '15-minute timer ran out on screen')} value={data.perilaku.timer_habis} />
                <Row label={tr('Membuka ulang halaman pembayaran', 'Reopened the payment page')} value={data.perilaku.bayar_ulang} />
                <Row label={tr('Menyimpan bukti pembayaran (PDF)', 'Saved the payment receipt (PDF)')} value={data.perilaku.bukti_diunduh} />
              </dl>
            </Card>
          </div>

          {data.harian.length > 1 && (
            <Card className="p-4">
              <h3 className="mb-3 text-sm font-semibold text-stone-900">{tr('Per hari', 'Per day')}</h3>
              <div className="flex h-32 items-end gap-1 overflow-x-auto">
                {data.harian.map((h) => (
                  <div key={h.tanggal} className="flex min-w-6 flex-1 flex-col items-center justify-end gap-1" title={tr(`${h.tanggal}: ${h.dibuat} dibuat, ${h.lunas} lunas`, `${h.tanggal}: ${h.dibuat} created, ${h.lunas} paid`)}>
                    <div className="relative w-full rounded-t bg-stone-200" style={{ height: `${(h.dibuat / harianMax) * 100}%` }}>
                      <div className="absolute inset-x-0 bottom-0 rounded-t bg-emerald-500" style={{ height: `${h.dibuat ? (h.lunas / h.dibuat) * 100 : 0}%` }} />
                    </div>
                    <span className="text-[9px] text-stone-400">{h.tanggal.slice(8)}</span>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-stone-400"><span className="text-emerald-600">■</span> {tr('lunas', 'paid')} <span className="ml-2 text-stone-300">■</span> {tr('dibuat', 'created')}</p>
            </Card>
          )}

          <Card className="overflow-hidden">
            <h3 className="px-4 pt-4 text-sm font-semibold text-stone-900">{tr('Reservasi terbaru', 'Latest reservations')}</h3>
            <div className="overflow-x-auto">
              <table className="mt-2 w-full min-w-[640px] text-left text-xs">
                <thead className="text-stone-400"><tr>
                  <th className="px-4 py-2 font-medium">{tr('Kode', 'Code')}</th><th className="px-2 font-medium">{tr('Tamu', 'Guest')}</th><th className="px-2 font-medium">Status</th>
                  <th className="px-2 font-medium">{tr('Klik bayar', 'Payment clicks')}</th><th className="px-2 font-medium">{tr('Waktu bayar', 'Time to pay')}</th><th className="px-2 font-medium">{tr('Metode', 'Method')}</th>
                  <th className="px-4 text-right font-medium">Total</th>
                </tr></thead>
                <tbody className="divide-y divide-stone-100 text-stone-700">
                  {data.terbaru.map((t) => (
                    <tr key={t.kode}>
                      <td className="px-4 py-2 font-mono">{t.kode}</td>
                      <td className="px-2">{t.nama}<span className="ml-1 text-stone-400">{t.sumber === 'web' ? '' : '· sales'}</span></td>
                      <td className="px-2">{stLabel(t.status, lang)}</td>
                      <td className="px-2">{t.klik}×</td>
                      <td className="px-2">{menit(t.menit_bayar)}</td>
                      <td className="px-2">{t.metode ?? '–'}</td>
                      <td className="px-4 text-right tabular-nums">{rp(t.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {perilaku && <LaporanPerilaku d={perilaku} />}
    </div>
  )
}

function Stat({ label, value, hint, tone }: { label: string; value: number; hint: string; tone?: 'ok' | 'bad' }) {
  return (
    <Card className="p-4">
      <div className="text-xs text-stone-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${tone === 'ok' ? 'text-emerald-700' : tone === 'bad' ? 'text-rose-700' : 'text-stone-900'}`}>{value}</div>
      <div className="mt-1 text-[11px] text-stone-400">{hint}</div>
    </Card>
  )
}
const Mini = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-lg bg-stone-50 px-3 py-2"><div className="text-[11px] text-stone-500">{label}</div><div className="font-semibold text-stone-800">{value}</div></div>
)
const Row = ({ label, value }: { label: string; value: number }) => (
  <div className="flex justify-between py-1.5"><dt className="text-stone-600">{label}</dt><dd className="font-semibold tabular-nums text-stone-900">{value}</dd></div>
)
function Bar({ label, n, max, note }: { label: string; n: number; max: number; note?: string }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-36 shrink-0 truncate text-stone-600">{label}</span>
      <div className="h-4 flex-1 overflow-hidden rounded bg-stone-100">
        <div className="h-full rounded bg-gold" style={{ width: `${(n / max) * 100}%` }} />
      </div>
      <span className="w-16 shrink-0 text-right tabular-nums text-stone-700">{n}{note && <span className="ml-1 text-stone-400">{note}</span>}</span>
    </div>
  )
}
