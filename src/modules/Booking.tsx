import { useEffect, useState } from 'react'
import { Copy, WhatsappLogo, LinkSimple, X } from '@phosphor-icons/react'
import { supabase } from '../supabase'
import { toast } from '../toast'
import { useLang, trNow, type Lang } from '../i18n'
import { Button, Card, Input } from '../ui'
import { ROOMS, roomName } from '../rooms'
import BookingList from './BookingList'
import DateRange from '../DateRange'
import { fetchCalendarRange, fetchHariLibur } from './kalender/api'
import type { CalendarCell } from './kalender/types'
import type { Libur } from './kalender/helpers'

const WEB_URL = (import.meta.env.VITE_WEB_URL || 'https://hone-resort-website.vercel.app').replace(/\/$/, '')
// roomName: src/rooms.ts
const rupiahL = (n: number, locale: string) => 'Rp' + Number(n).toLocaleString(locale)
const tglL = (s: string, locale: string) => new Date(s + 'T00:00:00').toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
const linkFor = (kode: string) => `${WEB_URL}/checkout/${kode}`
const waNumber = (wa: string) => wa.replace(/\D/g, '').replace(/^0/, '62')

// [Indonesia, English]; error codes themselves are never translated
const ERRORS: Record<string, [string, string]> = {
  STOK_HABIS: ['Kamar tidak tersedia atau ditutup pada salah satu malam. Silakan periksa Kalender.', 'Room sold out or closed on at least one night. Please check the Calendar.'],
  HARGA_BELUM_ADA: ['Tarif untuk salah satu malam belum tersedia. Silakan isi tarifnya di Kalender.', 'No rate is set for at least one night. Please set it in the Calendar.'],
  TANGGAL_LEWAT: ['Tanggal check-in sudah terlewat.', 'The check-in date has already passed.'],
  TANGGAL_TIDAK_VALID: ['Tanggal tidak valid (maksimal 30 malam).', 'Invalid dates (maximum 30 nights).'],
  DATA_TAMU_TIDAK_LENGKAP: ['Mohon isi nama dan nomor WhatsApp tamu.', 'Please enter the guest name and WhatsApp number.'],
  WA_TIDAK_VALID: ['Nomor WhatsApp tamu belum benar. Gunakan nomor HP aktif (08…/62…), atau + kode negara untuk tamu luar negeri.', 'Invalid guest WhatsApp number. Use an active mobile number (08…/62…), or + country code for international guests.'],
  JUMLAH_KAMAR_TIDAK_VALID: ['Jumlah kamar tidak valid (Suite maksimal 1).', 'Invalid number of rooms (Suite: maximum 1).'],
  UNAUTHORIZED: ['Sesi login telah berakhir atau peran Anda tidak diizinkan membuat link pembayaran.', 'Your session has expired or your role is not permitted to create payment links.'],
  DISKON_MELEBIHI: ['Diskon melebihi batas peran Anda (maks {n}%).', 'Discount exceeds your role limit (max {n}%).'],
  TOTAL_TIDAK_VALID: ['Total pesanan Rp0 atau kurang. Mohon kurangi diskon.', 'Order total is Rp0 or less. Please reduce the discount.'],
  DISKON_GANDA: ['Pilih salah satu: voucher ATAU diskon manual.', 'Choose one: voucher OR manual discount.'],
  VOUCHER_TIDAK_ADA: ['Voucher tidak ditemukan atau sudah nonaktif.', 'Voucher not found or inactive.'],
  VOUCHER_TIDAK_BERLAKU: ['Voucher ini tidak berlaku untuk tanggal menginap yang dipilih.', 'This voucher is not valid for the selected stay dates.'],
  VOUCHER_KAMAR: ['Voucher ini tidak berlaku untuk tipe kamar yang dipilih.', 'This voucher is not valid for the selected room type.'],
  VOUCHER_MIN_MALAM: ['Voucher ini berlaku untuk minimal {n} malam.', 'This voucher requires a minimum stay of {n} nights.'],
  VOUCHER_HABIS: ['Kuota voucher ini sudah habis.', 'The quota for this voucher has been fully used.'],
  VOUCHER_BELUM_MULAI: ['Voucher ini baru dapat digunakan mulai {n} WIB.', 'This voucher can be used from {n} WIB.'],
  VOUCHER_BERAKHIR: ['Masa penggunaan voucher ini sudah berakhir.', 'The redemption period for this voucher has ended.'],
  VOUCHER_BATAS_TAMU: ['Tamu ini sudah menggunakan voucher ini (maks {n}× per nomor WhatsApp).', 'This guest has already used this voucher (max {n}× per WhatsApp number).'],
  KAPASITAS_LEBIH: ['Jumlah tamu melebihi kapasitas (2 orang per kamar + maks 2 extra bed). Silakan tambah kamar atau extra bed.', 'Guest count exceeds capacity (2 guests per room + max 2 extra beds). Please add a room or an extra bed.'],
  EXTRA_BED_MAKS: ['Extra bed maksimal {n} untuk jumlah kamar ini.', 'Maximum {n} extra beds for this number of rooms.'],
  ADDON_TIDAK_VALID: ['Add-on tidak valid atau sudah nonaktif.', 'Invalid or inactive add-on.'],
  ADDON_H2: ['Romantic Dinner dan Romantic Towel hanya dapat dipesan paling lambat H-2 sebelum check-in.', 'Romantic Dinner and Romantic Towel can only be booked no later than 2 days (H-2) before check-in.'],
  ADDON_HABIS: ['Kuota harian {n} sudah penuh untuk tanggal check-in tersebut.', 'The daily quota for {n} is full on that check-in date.'],
  DI_LUAR_JENDELA: ['Tanggal berada di luar jendela pemesanan.', 'Date is outside the booking window.'],
  TERLALU_DEKAT: ['Terlalu dekat dengan tanggal check-in.', 'Too close to the check-in date.'],
  CHECKIN_DILARANG: ['Check-in ditutup pada tanggal ini di Kalender.', 'Check-in is closed on this date in the Calendar.'],
  CHECKOUT_DILARANG: ['Check-out ditutup pada tanggal ini di Kalender.', 'Check-out is closed on this date in the Calendar.'],
  MIN_MALAM: ['Kurang dari minimal menginap untuk tanggal ini (min {n} malam).', 'Below the minimum stay for this date (min {n} nights).'],
  MAKS_MALAM: ['Melebihi maksimal menginap (maks {n} malam).', 'Exceeds the maximum stay (max {n} nights).'],
  JUMLAH_TAMU_TIDAK_VALID: ['Jumlah tamu tidak valid.', 'Invalid number of guests.'],
  KAMAR_TIDAK_VALID: ['Tipe kamar tidak valid.', 'Invalid room type.'],
  TERLALU_BANYAK_HOLD: ['Terlalu banyak reservasi yang belum dibayar untuk nomor ini. Mohon tunggu atau batalkan yang lama.', 'Too many unpaid reservations for this number. Please wait or cancel the older ones.'],
  BOOKING_TIDAK_ADA: ['Reservasi tidak ditemukan.', 'Reservation not found.'],
}
const errMsg = (e: { message: string; details?: string | null }, lang: Lang) =>
  (ERRORS[e.message]?.[lang === 'en' ? 1 : 0] ?? e.message).replace('{n}', e.details ?? '')

type Addon = { kode: string; nama: string; harga: number; satuan: string; per_malam: boolean; maks: number }
type Quote = { total: number; tanpa_harga: string[]; subtotal: number; diskon: number; pajak: number; pajak_persen: number; addon_total: number; kamar_total: number
  voucher: { kode: string; diskon: number } | null }
type Voucher = { kode: string; jenis: 'persen' | 'nominal'; nilai: number; berlaku_mulai: string; berlaku_sampai: string; kamar: string[] | null
  min_malam: number; kuota: number | null; terpakai: number; aktif: boolean; pesan_mulai: string | null; pesan_sampai: string | null; maks_per_tamu: number | null }
type DiskonMode = 'none' | 'voucher' | 'manual'

function copy(text: string) {
  navigator.clipboard.writeText(text).then(() => toast(trNow('Link disalin', 'Link copied')), () => toast(trNow('Gagal menyalin, silakan salin secara manual', 'Copy failed, please copy it manually'), 'err'))
}

// message SALES send to the guest, follows the selected admin language
function waMessage(b: { nama: string; kode: string; room_code: string; checkin: string; checkout: string; jumlah_kamar: number; total: number; expires_at: string }, lang: Lang, locale: string) {
  const batas = new Date(b.expires_at).toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  const room = `${roomName(b.room_code)} × ${b.jumlah_kamar}`
  const ci = tglL(b.checkin, locale), co = tglL(b.checkout, locale), total = rupiahL(b.total, locale)
  return lang === 'en'
    ? `Dear ${b.nama},\n\nThank you for choosing H One Resort.\n\nPlease find your reservation details below (${b.kode}):\n${room}\nCheck-in ${ci}, check-out ${co}\nTotal ${total}\n\nKindly complete your payment through the link below before ${batas} WIB:\n${linkFor(b.kode)}\n\nYour room will be held until that time.`
    : `Yth. ${b.nama},\n\nTerima kasih telah memilih H One Resort.\n\nBerikut rincian reservasi Anda (${b.kode}):\n${room}\nCheck-in ${ci}, check-out ${co}\nTotal ${total}\n\nMohon menyelesaikan pembayaran melalui tautan berikut sebelum ${batas} WIB:\n${linkFor(b.kode)}\n\nKamar Anda kami tahan hingga batas waktu tersebut.`
}

function NewLink({ onCreated }: { onCreated: () => void }) {
  const { tr, lang, locale } = useLang()
  const rupiah = (n: number) => rupiahL(n, locale)
  const tgl = (d: string) => tglL(d, locale)
  const empty = { room: 'dlx_sv', checkin: '', checkout: '', qty: 1, dewasa: 2, anak: 0, nama: '', wa: '', email: '', catatan: '', diskon: 0, jam: 24,
    mode: 'none' as DiskonMode, voucher: '' }
  const [f, setF] = useState(empty)
  const [addonQty, setAddonQty] = useState<Record<string, number>>({})
  const [addons, setAddons] = useState<Addon[]>([])
  const [rules, setRules] = useState({ kap: 2, eb: 2, maxDiskon: 10 })
  const [quote, setQuote] = useState<Quote | null>(null)
  const [quoteErr, setQuoteErr] = useState('')
  const [vouchers, setVouchers] = useState<Voucher[]>([])
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<any>(null)
  // prices + stock per night for the date picker, loaded the first time it opens (a year ahead)
  const [cal, setCal] = useState<Map<string, CalendarCell> | null>(null)
  const [libur, setLibur] = useState<Map<string, Libur>>(new Map())
  const loadCal = () => {
    if (cal) return
    const d = new Date(), from = d.toISOString().slice(0, 10)
    d.setFullYear(d.getFullYear() + 1)
    fetchCalendarRange(from, d.toISOString().slice(0, 10))
      .then(rows => setCal(new Map(rows.map(c => [`${c.tanggal}|${c.room_code}`, c]))))
      .catch(() => {}) // leave null: nothing is blocked, the server still checks stock
    fetchHariLibur().then(setLibur).catch(() => {})
  }
  const cell = (d: string) => cal?.get(`${d}|${f.room}`)
  const priceOf = (d: string) => cell(d)?.harga_efektif
  const isOpenNight = (d: string) => {
    if (!cal) return true // not loaded yet: don't block, the server still checks
    const c = cell(d)
    return !!c && c.harga_efektif != null && !c.stop_sell && c.sisa >= f.qty
  }

  useEffect(() => {
    supabase.from('addon').select('kode,nama,harga,satuan,per_malam,maks').eq('aktif', true).order('urutan')
      .then(({ data }) => setAddons((data ?? []) as Addon[]))
    supabase.rpc('voucher_list').then(({ data }) => setVouchers((data ?? []) as Voucher[]))
    Promise.all([supabase.from('booking_setting').select('kapasitas_kamar,extra_bed_maks,diskon_sales_maks').eq('id', 1).single(), supabase.rpc('admin_role')])
      .then(([s, r]) => {
        if (!s.data) return
        setRules({ kap: s.data.kapasitas_kamar, eb: s.data.extra_bed_maks, maxDiskon: r.data === 'owner' ? 100 : Number(s.data.diskon_sales_maks) })
      })
  }, [])

  // extra beds needed for the guest count are added automatically (2 guests per room by default)
  const ebNeeded = Math.max(0, f.dewasa + f.anak - rules.kap * f.qty)
  const addonList = addons
    .map(a => ({ kode: a.kode, qty: a.kode === 'extra_bed' ? Math.max(addonQty.extra_bed ?? 0, ebNeeded) : (addonQty[a.kode] ?? 0) }))
    .filter(a => a.qty > 0)
  const addonKey = JSON.stringify(addonList)

  // exactly one discount source goes to the server: a voucher code or a manual %
  const diskon = f.mode === 'manual' ? f.diskon : 0
  const voucher = f.mode === 'voucher' ? f.voucher || null : null
  useEffect(() => {
    setQuote(null); setQuoteErr('')
    if (!f.checkin || !f.checkout || f.checkout <= f.checkin) return
    supabase.rpc('booking_quote_staff', { p_room: f.room, p_checkin: f.checkin, p_checkout: f.checkout, p_qty: f.qty, p_addons: addonList, p_diskon: diskon, p_voucher: voucher })
      .then(({ data, error }) => { if (error) setQuoteErr(errMsg(error, lang)); else setQuote(data) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.room, f.checkin, f.checkout, f.qty, diskon, voucher, addonKey])

  // vouchers a sales link can use right now (the server re-checks dates, room, quota and per-guest limit)
  const now = Date.now(), todayStr = new Date().toISOString().slice(0, 10)
  const usable = vouchers.filter((v) => v.aktif && v.berlaku_sampai >= todayStr && (v.kuota == null || v.terpakai < v.kuota)
    && (!v.pesan_sampai || new Date(v.pesan_sampai).getTime() > now) && (!v.pesan_mulai || new Date(v.pesan_mulai).getTime() <= now))
  const vLabel = (v: Voucher) => `${v.kode} · ${v.jenis === 'persen' ? `${v.nilai}%` : rupiah(v.nilai)} · ${tr('malam', 'nights')} ${tgl(v.berlaku_mulai)}–${tgl(v.berlaku_sampai)}`
    + (v.kamar?.length ? ` · ${v.kamar.map(roomName).join(', ')}` : '') + (v.kuota != null ? ` · ${tr('sisa', 'left')} ${v.kuota - v.terpakai}` : '')

  const submit = async () => {
    setBusy(true)
    const { data, error } = await supabase.rpc('booking_create_sales', {
      p: {
        room_code: f.room, checkin: f.checkin, checkout: f.checkout, jumlah_kamar: f.qty, dewasa: f.dewasa, anak: f.anak,
        nama: f.nama, wa: f.wa, email: f.email || null, catatan: f.catatan || null,
        diskon_persen: diskon, voucher, addons: addonList, hold_minutes: Math.round(f.jam * 60),
      },
    })
    setBusy(false)
    if (error) return toast(errMsg(error, lang), 'err')
    setDone({ ...data, wa: f.wa }); setF(empty); setAddonQty({}); onCreated()   // booking_get() omits wa, keep it for the WhatsApp button
  }

  if (done) return (
    <Card className="p-5">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-sm font-semibold text-stone-800">{tr('Link pembayaran siap', 'Payment link ready')} · {done.kode}</div>
          <div className="mt-1 text-xs text-stone-500">{roomName(done.room_code)} × {done.jumlah_kamar} · {tgl(done.checkin)} → {tgl(done.checkout)} · {rupiah(done.total)}{done.voucher_kode ? ` · voucher ${done.voucher_kode}` : done.diskon ? ` · ${tr('diskon', 'discount')} ${rupiah(done.diskon)}` : ''}</div>
        </div>
        <Button variant="ghost" onClick={() => setDone(null)} aria-label={tr('Tutup', 'Close')}><X size={16} /></Button>
      </div>
      <div className="mt-3 flex gap-2">
        <Input readOnly value={linkFor(done.kode)} onFocus={e => e.currentTarget.select()} />
        <Button variant="ghost" onClick={() => copy(linkFor(done.kode))}><Copy size={16} /> {tr('Salin', 'Copy')}</Button>
      </div>
      <a className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#25D366] px-3.5 py-2 text-sm font-medium text-white"
         href={`https://wa.me/${waNumber(done.wa ?? '')}?text=${encodeURIComponent(waMessage(done, lang, locale))}`} target="_blank" rel="noreferrer">
        <WhatsappLogo size={16} weight="fill" /> {tr('Kirim ke tamu via WhatsApp', 'Send to guest via WhatsApp')}
      </a>
    </Card>
  )

  const field = 'mt-1.5'
  const lab = 'block text-[10px] font-semibold uppercase tracking-[0.22em] text-neutral-400'
  const priced = quote && !quote.tanpa_harga.length ? quote : null
  return (
    <Card className="p-5">
      <div className="mb-4 flex items-center gap-2 font-serif text-[13px] font-semibold tracking-[0.08em] text-ink"><LinkSimple size={16} className="text-gold" /> {tr('Buat link pembayaran untuk tamu hotline', 'Create a payment link for phone guests')}</div>
      <div className="grid gap-3 md:grid-cols-4">
        <label className="md:col-span-2"><span className={lab}>{tr('Kamar', 'Room')}</span>
          <select value={f.room} onChange={e => setF({ ...f, room: e.target.value, qty: e.target.value === 'suite_sv' ? 1 : f.qty })}
            className="mt-1.5 w-full rounded-[10px] border border-neutral-200 bg-white px-3 py-2.5 text-sm text-neutral-800 outline-none focus:border-gold focus:ring-2 focus:ring-gold/20">
            {ROOMS.map(r => <option key={r.code} value={r.code}>{r.name}</option>)}
          </select>
        </label>
        <div className="md:col-span-2">
          <DateRange value={{ from: f.checkin, to: f.checkout }} onChange={r => setF({ ...f, checkin: r.from, checkout: r.to })}
            priceOf={priceOf} isOpenNight={isOpenNight} libur={libur} onOpen={loadCal} />
        </div>
        <label><span className={lab}>{tr('Jumlah kamar', 'Rooms')}</span><Input className={field} type="number" min={1} max={f.room === 'suite_sv' ? 1 : 10} value={f.qty} onChange={e => setF({ ...f, qty: Math.max(1, Number(e.target.value) || 1) })} /></label>
        <label><span className={lab}>{tr('Dewasa', 'Adults')}</span><Input className={field} type="number" min={1} value={f.dewasa} onChange={e => setF({ ...f, dewasa: Math.max(1, Number(e.target.value) || 1) })} /></label>
        <label><span className={lab}>{tr('Anak', 'Children')}</span><Input className={field} type="number" min={0} value={f.anak} onChange={e => setF({ ...f, anak: Math.max(0, Number(e.target.value) || 0) })} /></label>
        <label><span className={lab}>{tr('Link berlaku (jam)', 'Link valid for (hours)')}</span><Input className={field} type="number" min={1} max={72} value={f.jam} onChange={e => setF({ ...f, jam: Math.min(72, Math.max(1, Number(e.target.value) || 24)) })} /></label>
        <label className="md:col-span-2"><span className={lab}>{tr('Nama tamu', 'Guest name')}</span><Input className={field} value={f.nama} onChange={e => setF({ ...f, nama: e.target.value })} /></label>
        <label><span className={lab}>{tr('WhatsApp tamu', 'Guest WhatsApp')}</span><Input className={field} inputMode="tel" value={f.wa} onChange={e => setF({ ...f, wa: e.target.value })} placeholder="08xx" /></label>
        <label><span className={lab}>{tr('Email (opsional)', 'Email (optional)')}</span><Input className={field} type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></label>
        <div className="md:col-span-2">
          <span className={lab}>{tr('Diskon', 'Discount')}</span>
          <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-[10px] bg-stone-100 p-1">
            {([['none', tr('Tanpa diskon', 'No discount')], ['voucher', 'Voucher'], ['manual', 'Manual %']] as const).map(([k, t]) => (
              <button key={k} type="button" onClick={() => setF({ ...f, mode: k })}
                className={`rounded-lg px-2 py-1.5 text-xs font-medium transition-colors ${f.mode === k ? 'bg-ink text-gold' : 'text-stone-600 hover:bg-white'}`}>{t}</button>
            ))}
          </div>
          {f.mode === 'voucher' && (
            <select value={f.voucher} onChange={e => setF({ ...f, voucher: e.target.value })}
              className="mt-2 w-full rounded-[10px] border border-neutral-200 bg-white px-3 py-2.5 text-sm text-neutral-800 outline-none focus:border-gold focus:ring-2 focus:ring-gold/20">
              <option value="">{usable.length ? tr('Pilih voucher…', 'Select a voucher…') : tr('Belum ada voucher yang berlaku (buat di menu Voucher)', 'No valid vouchers yet (create one in the Voucher menu)')}</option>
              {usable.map(v => <option key={v.kode} value={v.kode}>{vLabel(v)}</option>)}
            </select>
          )}
          {f.mode === 'manual' && (
            <div className="mt-2 flex items-center gap-2">
              <Input type="number" min={0} max={rules.maxDiskon} step={1} value={f.diskon}
                onChange={e => setF({ ...f, diskon: Math.min(rules.maxDiskon, Math.max(0, Number(e.target.value) || 0)) })} />
              <span className="shrink-0 text-xs text-stone-500">{tr(`% sebelum pajak, maks ${rules.maxDiskon}%`, `% before tax, max ${rules.maxDiskon}%`)}</span>
            </div>
          )}
        </div>
        <label className="md:col-span-2"><span className={lab}>{tr('Catatan', 'Notes')}</span><Input className={field} value={f.catatan} onChange={e => setF({ ...f, catatan: e.target.value })} /></label>
      </div>
      {addons.length > 0 && (
        <div className="mt-4">
          <div className="mb-1.5 text-xs text-stone-500">Add-on {ebNeeded > 0 && <span className="text-amber-700">· {f.dewasa + f.anak} {tr('tamu', 'guests')} → {tr('minimal', 'minimum')} {ebNeeded} extra bed</span>}</div>
          <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-4">
            {addons.map(a => {
              const isBed = a.kode === 'extra_bed'
              const min = isBed ? ebNeeded : 0
              const max = isBed ? rules.eb * f.qty : a.maks
              const v = addonList.find(x => x.kode === a.kode)?.qty ?? 0
              return (
                <label key={a.kode} className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs ring-1 ring-stone-200">
                  <span className="min-w-0 truncate text-stone-700" title={`${rupiah(a.harga)} / ${a.satuan}`}>{a.nama}</span>
                  <input type="number" min={min} max={max} value={v}
                    onChange={e => setAddonQty(q => ({ ...q, [a.kode]: Math.max(min, Math.min(max, Number(e.target.value) || 0)) }))}
                    className="w-14 rounded-md px-1.5 py-1 text-right ring-1 ring-stone-200" />
                </label>
              )
            })}
          </div>
        </div>
      )}
      <div className="mt-4 flex items-center gap-3">
        <span className="text-xs text-stone-500">
          {quoteErr ? <span className="text-red-600">{quoteErr}</span>
            : priced ? <>{tr('Kamar', 'Room')} {rupiah(priced.kamar_total)}{priced.addon_total ? ` + add-on ${rupiah(priced.addon_total)}` : ''}{priced.diskon ? ` − ${priced.voucher ? `voucher ${priced.voucher.kode}` : tr('diskon', 'discount')} ${rupiah(priced.diskon)}` : ''} + {tr('pajak & service', 'tax & service')} {priced.pajak_persen}% {rupiah(priced.pajak)} = <b className="text-stone-800">{rupiah(priced.total)}</b></>
            : quote ? tr('Sebagian tanggal belum memiliki tarif. Silakan isi tarifnya di Kalender.', 'Some dates have no rate yet. Please set the rate in the Calendar.') : tr('Pilih tanggal untuk melihat harga.', 'Select dates to see the price.')}
        </span>
        <Button className="ml-auto" loading={busy} disabled={!f.checkin || !f.checkout || !f.nama || !f.wa || !!quoteErr || (f.mode === 'voucher' && !f.voucher)} onClick={submit}>{tr('Buat link pembayaran', 'Create payment link')}</Button>
      </div>
    </Card>
  )
}

export default function Booking() {
  const { tr, lang, locale } = useLang()
  const [reloadKey, setReloadKey] = useState(0)

  const cancel = async (r: { kode: string }, alasan: string) => {
    if (!alasan.trim()) { toast(tr('Mohon tulis alasan pembatalan terlebih dahulu', 'Please enter a cancellation reason first'), 'err'); return false }
    const { error } = await supabase.rpc('admin_cancel', { p_kode: r.kode, p_alasan: alasan.trim(), p_refund: null })
    if (error) {
      const msg: Record<string, string> = {
        UNAUTHORIZED: tr('Peran Anda tidak diizinkan membatalkan reservasi.', 'Your role is not permitted to cancel reservations.'),
        STATUS_TIDAK_VALID: tr('Reservasi ini tidak dapat dibatalkan lagi (sudah check-in, selesai, atau dibatalkan).', 'This reservation can no longer be cancelled (already checked in, completed or cancelled).'),
        ALASAN_WAJIB: tr('Mohon tulis alasan pembatalan terlebih dahulu.', 'Please enter a cancellation reason first.'),
      }
      toast(msg[error.message] ?? error.message, 'err')
      return false
    }
    toast(tr(`${r.kode} dibatalkan`, `${r.kode} cancelled`))
    return true
  }

  return (
    <div className="space-y-5">
      <NewLink onCreated={() => setReloadKey((k) => k + 1)} />
      <BookingList reloadKey={reloadKey} onCopyLink={(kode) => copy(linkFor(kode))} waMessage={(r) => waMessage(r, lang, locale)} onCancel={cancel} />
    </div>
  )
}
