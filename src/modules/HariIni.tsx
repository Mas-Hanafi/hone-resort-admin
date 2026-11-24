import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { SignIn, SignOut, CalendarBlank, CaretLeft, CaretRight, WhatsappLogo, Bed, Warning, CheckCircle, Minus, Plus, X } from '@phosphor-icons/react'
import { supabase } from '../supabase'
import { toast } from '../toast'
import { Button, Card, Input, Skeleton } from '../ui'
import { ROOMS, roomName, loadRooms } from '../rooms'
import DateField from '../DateField'
import { useLang } from '../i18n'

type P = [string, string] // [Indonesian, English]
type T = (id: string, en: string) => string

/** Front office "today" screen: arrivals to check in (room number + guarantee), departures to check out
 *  (guarantee returned), guests in house, overdue arrivals (no-show) and the room board. Uses the
 *  admin_checkin / admin_checkout / admin_no_show / admin_mark RPCs; refreshes live via Realtime. */

type B = {
  id: string; kode: string; nama: string; wa: string; email: string | null; sumber: string
  room_code: string; jumlah_kamar: number; checkin: string; checkout: string; dewasa: number; anak: number
  status: string; room_id: string | null; deposit_jenis: string | null; deposit: number | null
  checked_in_at: string | null; catatan: string | null; catatan_admin: string | null
  info_kedatangan_at: string | null; apoa_reported_at: string | null; kewarganegaraan: string | null
}
type Room = { id: string; nomor: string; room_code: string; aktif: boolean }
type Ms = { status: 'terisi' | 'no_show'; catatan: string | null; oleh: string | null }
type Pre = { booking_id: string; jam_tiba: string | null; jumlah_tamu: number | null; kendaraan: string | null; permintaan: string | null; kewarganegaraan: string | null }

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const todayWib = () => new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Jakarta' }))
const addDays = (s: string, n: number) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return ymd(d) }
const tgl = (s: string, locale: string) => new Date(s + 'T00:00:00').toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const tglPendek = (s: string, locale: string) => new Date(s + 'T00:00:00').toLocaleDateString(locale, { day: 'numeric', month: 'short' })
// roomName: src/rooms.ts
const malamTxt = (n: number, tr: T) => tr(`${n} malam`, `${n} night${n === 1 ? '' : 's'}`)
const waNumber = (wa: string) => wa.replace(/\D/g, '').replace(/^0/, '62')
const malam = (b: B) => Math.round((new Date(b.checkout).getTime() - new Date(b.checkin).getTime()) / 864e5)
const asing = (b: B, p?: Pre) => {
  const k = (p?.kewarganegaraan ?? b.kewarganegaraan ?? '').trim().toLowerCase()
  return !!k && !['indonesia', 'wni', 'id', 'indonesian'].includes(k)
}

const ERR: Record<string, P> = {
  UNAUTHORIZED: ['Peran Anda tidak diperbolehkan melakukan tindakan ini.', 'Your role is not permitted to perform this action.'],
  STATUS_TIDAK_VALID: ['Status booking telah berubah. Silakan muat ulang halaman.', 'The booking status has changed. Please reload the page.'],
  ID_BELUM_DIVERIFIKASI: ['Harap centang bahwa identitas tamu telah diperiksa.', 'Please confirm that the guest ID has been checked.'],
  JAMINAN_WAJIB: ['Pilih jaminan: deposit uang atau titip identitas.', 'Select a guarantee: cash deposit or ID card held.'],
  KAMAR_TIDAK_COCOK: ['Nomor kamar tidak sesuai dengan tipe kamar pada booking.', 'The room number does not match the booked room type.'],
  KAMAR_TERISI: ['Kamar {n} masih ditempati tamu lain. Lakukan check-out tamu tersebut terlebih dahulu.', 'Room {n} is still occupied by another guest. Check that guest out first.'],
  JAMINAN_BELUM_KEMBALI: ['Harap centang bahwa jaminan telah dikembalikan kepada tamu.', 'Please confirm that the guarantee has been returned to the guest.'],
  BELUM_JAM_NO_SHOW: ['No-show baru dapat ditandai mulai pukul {n}.', 'A no-show can only be marked from {n}.'],
  BOOKING_TIDAK_ADA: ['Booking tidak ditemukan.', 'Booking not found.'],
}
const errMsg = (e: { message: string; details?: string | null }, tr: T) => (ERR[e.message] ? tr(...ERR[e.message]) : e.message).replace('{n}', e.details ?? '')
// room board (rpc room_status_set) words the same codes differently
const BOARD_ERR: Record<string, P> = {
  UNAUTHORIZED: ['Sesi Anda tidak berhak mengubah papan kamar. Silakan masuk kembali.', 'Your session is not authorised to change the room board. Please sign in again.'],
  STATUS_TIDAK_VALID: ['Status yang dipilih tidak valid.', 'The selected status is not valid.'],
  KAMAR_TIDAK_ADA: ['Kamar tidak ditemukan. Silakan muat ulang halaman.', 'Room not found. Please reload the page.'],
  KAMAR_NONAKTIF: ['Kamar {n} sedang tidak aktif. Aktifkan kembali di menu Kamar.', 'Room {n} is currently inactive. Reactivate it in the Rooms menu.'],
  KAMAR_DITEMPATI_BOOKING: ['Kamar ini sedang ditempati tamu dengan booking {n}. Gunakan Check-out untuk mengosongkannya.', 'This room is occupied by the guest of booking {n}. Use Check-out to vacate it.'],
}
const boardErr = (e: { message: string; details?: string | null }, tr: T) => {
  const m = BOARD_ERR[e.message] ?? ERR[e.message]
  return (m ? tr(...m) : e.message).replace('{n}', e.details ?? '')
}

export default function HariIni() {
  const { tr, locale } = useLang()
  const [tanggal, setTanggal] = useState(() => ymd(todayWib()))
  const [rows, setRows] = useState<B[]>([])
  const [rooms, setRooms] = useState<Room[]>([])
  const [manual, setManual] = useState<Map<string, Ms>>(new Map())
  const [picked, setPicked] = useState<string | null>(null) // room id whose action sheet is open
  const [pre, setPre] = useState<Map<string, Pre>>(new Map())
  const [deposit, setDeposit] = useState(100000)
  const [loading, setLoading] = useState(true)
  const timer = useRef<number | undefined>(undefined)
  const typeDirty = useRef(false)

  const load = useCallback(async () => {
    const [bk, rm, st, ms] = await Promise.all([
      supabase.from('booking')
        .select('id,kode,nama,wa,email,sumber,room_code,jumlah_kamar,checkin,checkout,dewasa,anak,status,room_id,deposit_jenis,deposit,checked_in_at,catatan,catatan_admin,info_kedatangan_at,apoa_reported_at,kewarganegaraan')
        .in('status', ['lunas', 'checked_in', 'checked_out', 'no_show'])
        // stays touching this date, plus anyone still checked in (forgotten check-outs keep their room busy)
        .or(`status.eq.checked_in,and(checkin.lte.${tanggal},checkout.gte.${addDays(tanggal, -1)})`)
        .order('checkin'),
      supabase.from('rooms').select('id,nomor,room_code,aktif').order('nomor'),
      supabase.from('booking_setting').select('deposit_nominal').eq('id', 1).single(),
      supabase.from('room_status').select('room_id,status,catatan,oleh').eq('tanggal', tanggal),
    ])
    if (bk.error) { toast(bk.error.message, 'err'); setLoading(false); return }
    const list = bk.data as B[]
    setRows(list)
    setRooms((rm.data ?? []) as Room[])
    setManual(new Map(((ms.data ?? []) as (Ms & { room_id: string })[]).map((r) => [r.room_id, r])))
    if (st.data?.deposit_nominal != null) setDeposit(Number(st.data.deposit_nominal))
    if (list.length) {
      const pc = await supabase.from('pre_checkin').select('booking_id,jam_tiba,jumlah_tamu,kendaraan,permintaan,kewarganegaraan').in('booking_id', list.map((b) => b.id))
      setPre(new Map(((pc.data ?? []) as Pre[]).map((p) => [p.booking_id, p])))
    } else setPre(new Map())
    setLoading(false)
  }, [tanggal])

  useEffect(() => { setLoading(true); load() }, [load])
  useEffect(() => {
    // bookings, room numbers, room types and manual board states all change the board; a new room type
    // (menu Kamar) needs ROOMS reloaded first
    const kick = (type = false) => {
      if (type) typeDirty.current = true
      clearTimeout(timer.current)
      timer.current = window.setTimeout(async () => {
        if (typeDirty.current) { typeDirty.current = false; try { await loadRooms() } catch { /* keep the previous types */ } }
        load()
      }, 500)
    }
    const ch = supabase.channel('hari-ini')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'booking' }, () => kick())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms' }, () => kick())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_status' }, () => kick())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_type' }, () => kick(true))
      .subscribe()
    return () => { clearTimeout(timer.current); supabase.removeChannel(ch) }
  }, [load])

  const isToday = tanggal === ymd(todayWib())
  const tiba = rows.filter((b) => b.checkin === tanggal && ['lunas', 'checked_in', 'no_show'].includes(b.status))
  const pulang = rows.filter((b) => (b.checkout === tanggal && ['checked_in', 'checked_out'].includes(b.status)) || (b.status === 'checked_in' && b.checkout < tanggal))
  const menginap = rows.filter((b) => b.status === 'checked_in' && b.checkin < tanggal && b.checkout > tanggal)
  const terlambat = rows.filter((b) => b.status === 'lunas' && b.checkin < tanggal)
  const terisi = useMemo(() => new Map(rows.filter((b) => b.status === 'checked_in' && b.room_id).map((b) => [b.room_id!, b])), [rows])
  // guests shown on the board for the selected date (a checked-in stay cannot start after that date)
  const guests = useMemo(() => new Map([...terisi].filter(([, b]) => b.checkin <= tanggal)), [terisi, tanggal])
  const pickedRoom = picked ? rooms.find((r) => r.id === picked) : undefined

  const call = async (fn: string, args: Record<string, unknown>, ok: string) => {
    const { error } = await supabase.rpc(fn, args)
    if (error) { toast(errMsg(error, tr), 'err'); return false }
    toast(ok)
    load()
    return true
  }

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center gap-2 p-3">
        <button onClick={() => setTanggal((t) => addDays(t, -1))} aria-label={tr('Hari sebelumnya', 'Previous day')} className="rounded-lg p-1.5 text-stone-500 ring-1 ring-stone-200 hover:bg-stone-50"><CaretLeft size={15} /></button>
        <DateField compact value={tanggal} onChange={(v) => v && setTanggal(v)} aria-label={tr('Tanggal', 'Date')} />
        <button onClick={() => setTanggal((t) => addDays(t, 1))} aria-label={tr('Hari berikutnya', 'Next day')} className="rounded-lg p-1.5 text-stone-500 ring-1 ring-stone-200 hover:bg-stone-50"><CaretRight size={15} /></button>
        {!isToday && <button onClick={() => setTanggal(ymd(todayWib()))} className="rounded-lg px-2.5 py-1.5 text-sm font-medium text-stone-600 ring-1 ring-stone-200 hover:bg-stone-50">{tr('Hari ini', 'Today')}</button>}
        <span className="text-sm font-semibold text-stone-800">{tgl(tanggal, locale)}</span>
      </Card>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label={tr('Tiba', 'Arrivals')} value={tiba.length} hint={tr(`${tiba.filter((b) => b.status === 'checked_in').length} sudah check-in`, `${tiba.filter((b) => b.status === 'checked_in').length} checked in`)} />
        <Stat label={tr('Pulang', 'Departures')} value={pulang.length} hint={tr(`${pulang.filter((b) => b.status === 'checked_out').length} sudah check-out`, `${pulang.filter((b) => b.status === 'checked_out').length} checked out`)} />
        <Stat label={tr('Sedang menginap', 'In-house')} value={terisi.size} hint={tr('kamar terisi', 'rooms occupied')} />
        <Stat label={tr('Kamar kosong', 'Vacant rooms')} value={rooms.filter((r) => r.aktif && !terisi.has(r.id) && !manual.has(r.id)).length} hint={tr(`dari ${rooms.filter((r) => r.aktif).length} kamar`, `of ${rooms.filter((r) => r.aktif).length} rooms`)} />
      </div>

      {loading ? <Skeleton className="h-40 w-full" /> : (
        <>
          {terlambat.length > 0 && (
            <Section title={tr('Belum datang (melewati tanggal check-in)', 'Overdue arrivals (past check-in date)')} icon={<Warning size={16} className="text-rose-600" />}>
              {terlambat.map((b) => (
                <Guest key={b.id} b={b} p={pre.get(b.id)}>
                  <Button variant="ghost" className="text-rose-700" onClick={() => confirm(tr(`Tandai ${b.nama} (${b.kode}) sebagai no-show?`, `Mark ${b.nama} (${b.kode}) as a no-show?`)) && call('admin_no_show', { p_kode: b.kode }, tr(`${b.kode} ditandai no-show`, `${b.kode} marked as no-show`))}>{tr('Tandai no-show', 'Mark as no-show')}</Button>
                </Guest>
              ))}
            </Section>
          )}

          <Section title={tr(`Tiba ${isToday ? 'hari ini' : tglPendek(tanggal, locale)}`, `Arrivals ${isToday ? 'today' : tglPendek(tanggal, locale)}`)} icon={<SignIn size={16} className="text-emerald-600" />} empty={tr('Tidak ada tamu yang tiba.', 'No arrivals.')}>
            {tiba.map((b) => (
              <Guest key={b.id} b={b} p={pre.get(b.id)} roomNomor={rooms.find((r) => r.id === b.room_id)?.nomor}>
                {b.status === 'lunas' && (
                  <>
                    <CheckInForm b={b} p={pre.get(b.id)} deposit={deposit}
                      rooms={rooms.filter((r) => r.aktif && r.room_code === b.room_code)} terisi={terisi}
                      onSubmit={(args) => call('admin_checkin', { p_kode: b.kode, ...args }, tr(`${b.nama} check-in`, `${b.nama} checked in`))} />
                    {!b.info_kedatangan_at && (
                      <Button variant="ghost" onClick={() => call('admin_mark', { p_kode: b.kode, p_field: 'info_kedatangan' }, tr('Info kedatangan ditandai terkirim', 'Arrival info marked as sent'))}>{tr('Info kedatangan sudah dikirim', 'Arrival info sent')}</Button>
                    )}
                    {isToday && (
                      <Button variant="ghost" className="text-rose-700" onClick={() => confirm(tr(`Tandai ${b.nama} (${b.kode}) sebagai no-show?`, `Mark ${b.nama} (${b.kode}) as a no-show?`)) && call('admin_no_show', { p_kode: b.kode }, tr(`${b.kode} ditandai no-show`, `${b.kode} marked as no-show`))}>No-show</Button>
                    )}
                  </>
                )}
              </Guest>
            ))}
          </Section>

          <Section title={tr(`Pulang ${isToday ? 'hari ini' : tglPendek(tanggal, locale)}`, `Departures ${isToday ? 'today' : tglPendek(tanggal, locale)}`)} icon={<SignOut size={16} className="text-amber-600" />} empty={tr('Tidak ada tamu yang pulang.', 'No departures.')}>
            {pulang.map((b) => (
              <Guest key={b.id} b={b} p={pre.get(b.id)} roomNomor={rooms.find((r) => r.id === b.room_id)?.nomor}>
                {b.status === 'checked_in' && (
                  <CheckOutForm b={b} deposit={deposit} onSubmit={(kembali) => call('admin_checkout', { p_kode: b.kode, p_jaminan_kembali: kembali }, tr(`${b.nama} check-out`, `${b.nama} checked out`))} />
                )}
              </Guest>
            ))}
          </Section>

          {menginap.length > 0 && (
            <Section title={tr('Sedang menginap', 'In-house')} icon={<Bed size={16} className="text-sky-600" />}>
              {menginap.map((b) => <Guest key={b.id} b={b} p={pre.get(b.id)} roomNomor={rooms.find((r) => r.id === b.room_id)?.nomor} />)}
            </Section>
          )}

          <RoomBoard rooms={rooms} guests={guests} manual={manual} onPick={setPicked} />
        </>
      )}

      {pickedRoom && (
        <RoomSheet room={pickedRoom} tanggal={tanggal} guest={guests.get(pickedRoom.id)} manual={manual.get(pickedRoom.id)}
          onClose={() => setPicked(null)} onDone={() => { setPicked(null); load() }} />
      )}
    </div>
  )
}

function Stat({ label, value, hint }: { label: string; value: number; hint: string }) {
  return (
    <Card className="p-4">
      <div className="text-xs text-stone-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums text-stone-900">{value}</div>
      <div className="text-[11px] text-stone-400">{hint}</div>
    </Card>
  )
}

function Section({ title, icon, empty, children }: { title: string; icon: React.ReactNode; empty?: string; children: React.ReactNode }) {
  const list = Array.isArray(children) ? children : [children]
  return (
    <div className="space-y-2">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold text-stone-800">{icon}{title}</h3>
      {list.filter(Boolean).length ? children : <p className="rounded-xl bg-white px-4 py-3 text-xs text-stone-400 ring-1 ring-stone-200">{empty}</p>}
    </div>
  )
}

const STATUS: Record<string, { label: P; cls: string }> = {
  lunas: { label: ['Belum check-in', 'Not checked in'], cls: 'bg-amber-100 text-amber-800' },
  checked_in: { label: ['Menginap', 'In-house'], cls: 'bg-sky-100 text-sky-800' },
  checked_out: { label: ['Sudah check-out', 'Checked out'], cls: 'bg-stone-100 text-stone-600' },
  no_show: { label: ['No-show', 'No-show'], cls: 'bg-rose-100 text-rose-700' },
}

function Guest({ b, p, roomNomor, children }: { b: B; p?: Pre; roomNomor?: string; children?: React.ReactNode }) {
  const { tr, locale } = useLang()
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-stone-900">{b.nama}</span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS[b.status]?.cls ?? ''}`}>{STATUS[b.status] ? tr(...STATUS[b.status].label) : b.status}</span>
            {roomNomor && <span className="rounded-full bg-stone-900 px-2 py-0.5 text-[11px] font-semibold text-white">{tr('Kamar', 'Room')} {roomNomor}</span>}
            {asing(b, p) && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-medium text-violet-800">{tr('Tamu asing', 'Foreign guest')} · APOA{b.apoa_reported_at ? ' ✓' : ''}</span>}
          </div>
          <div className="mt-0.5 font-mono text-xs text-stone-400">{b.kode} · {b.sumber === 'web' ? 'Website' : 'Sales'}</div>
        </div>
        <a href={`https://wa.me/${waNumber(b.wa)}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs font-medium text-[#128C4B]"><WhatsappLogo size={15} />{b.wa}</a>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-600">
        <span className="flex items-center gap-1"><CalendarBlank size={13} />{roomName(b.room_code)} × {b.jumlah_kamar} · {tglPendek(b.checkin, locale)} → {tglPendek(b.checkout, locale)} ({malamTxt(malam(b), tr)})</span>
        <span>{tr(`${b.dewasa} dewasa${b.anak ? `, ${b.anak} anak` : ''}`, `${b.dewasa} adult${b.dewasa === 1 ? '' : 's'}${b.anak ? `, ${b.anak} child${b.anak === 1 ? '' : 'ren'}` : ''}`)}</span>
        {b.deposit_jenis && <span>{tr('Jaminan', 'Guarantee')}: {b.deposit_jenis === 'uang' ? tr(`deposit Rp${Number(b.deposit ?? 0).toLocaleString(locale)}`, `cash deposit Rp${Number(b.deposit ?? 0).toLocaleString(locale)}`) : tr('titip identitas', 'ID card held')}</span>}
        {b.info_kedatangan_at && <span className="flex items-center gap-1 text-emerald-700"><CheckCircle size={13} />{tr('Info kedatangan terkirim', 'Arrival info sent')}</span>}
      </div>
      {p && (p.jam_tiba || p.kendaraan || p.permintaan) && (
        <p className="mt-2 rounded-lg bg-stone-50 px-3 py-2 text-xs text-stone-600">
          {tr('Pra-check-in', 'Pre-check-in')}: {[p.jam_tiba && tr(`tiba ± ${p.jam_tiba.slice(0, 5)}`, `arrival ~${p.jam_tiba.slice(0, 5)}`), p.kendaraan && tr(`kendaraan ${p.kendaraan}`, `vehicle ${p.kendaraan}`), p.permintaan && tr(`permintaan: ${p.permintaan}`, `request: ${p.permintaan}`)].filter(Boolean).join(' · ')}
        </p>
      )}
      {b.catatan && <p className="mt-1 text-xs text-stone-600">{tr('Catatan tamu', 'Guest note')}: {b.catatan}</p>}
      {b.catatan_admin && <p className="mt-1 whitespace-pre-line text-xs font-medium text-red-700">{b.catatan_admin}</p>}
      {children && <div className="mt-3 flex flex-wrap items-start gap-2 border-t border-stone-100 pt-3">{children}</div>}
    </Card>
  )
}

function CheckInForm({ b, p, rooms, terisi, deposit, onSubmit }: {
  b: B; p?: Pre; rooms: Room[]; terisi: Map<string, B>; deposit: number
  onSubmit: (args: { p_room_id: string; p_id_verified: boolean; p_deposit_jenis: string; p_apoa: boolean; p_catatan: string | null }) => Promise<boolean>
}) {
  const { tr, locale } = useLang()
  const [open, setOpen] = useState(false)
  const [room, setRoom] = useState('')
  const [idOk, setIdOk] = useState(false)
  const [jaminan, setJaminan] = useState<'uang' | 'identitas' | ''>('')
  const [apoa, setApoa] = useState(false)
  const [catatan, setCatatan] = useState('')
  const [busy, setBusy] = useState(false)
  const kosong = rooms.filter((r) => !terisi.has(r.id))

  if (!open) return <Button onClick={() => setOpen(true)}><SignIn size={15} /> {tr('Check-in', 'Check-in')}</Button>
  const submit = async () => {
    if (!room) return toast(tr('Pilih nomor kamar', 'Select a room number'), 'err')
    if (!idOk) return toast(tr(...ERR.ID_BELUM_DIVERIFIKASI), 'err')
    if (!jaminan) return toast(tr(...ERR.JAMINAN_WAJIB), 'err')
    setBusy(true)
    const ok = await onSubmit({ p_room_id: room, p_id_verified: idOk, p_deposit_jenis: jaminan, p_apoa: apoa, p_catatan: catatan.trim() || null })
    setBusy(false)
    if (ok) setOpen(false)
  }
  return (
    <div className="w-full space-y-3 rounded-xl bg-stone-50 p-3">
      <label className="block text-xs text-stone-500">{tr('Nomor kamar', 'Room number')} ({roomName(b.room_code)})
        <select value={room} onChange={(e) => setRoom(e.target.value)} className="mt-1 block w-full rounded-lg bg-white px-2.5 py-2 text-sm ring-1 ring-stone-200 sm:w-60">
          <option value="">{tr('Pilih kamar kosong…', 'Select a vacant room…')}</option>
          {kosong.map((r) => <option key={r.id} value={r.id}>{r.nomor}</option>)}
        </select>
        {!kosong.length && <span className="mt-1 block text-rose-600">{tr('Semua kamar tipe ini sedang terisi.', 'All rooms of this type are occupied.')}</span>}
        {b.jumlah_kamar > 1 && <span className="mt-1 block text-amber-700">{tr(`Booking ${b.jumlah_kamar} kamar: pilih satu di sini, tulis nomor kamar lainnya di catatan.`, `Booking for ${b.jumlah_kamar} rooms: select one here and note the other room numbers in the note field.`)}</span>}
      </label>
      <label className="flex items-center gap-2 text-sm text-stone-700"><input type="checkbox" checked={idOk} onChange={(e) => setIdOk(e.target.checked)} /> {tr('Identitas tamu (KTP/paspor) sudah diperiksa', 'Guest ID (national ID/passport) has been checked')}</label>
      <div className="text-sm text-stone-700">
        <span className="mb-1 block text-xs text-stone-500">{tr('Jaminan check-in', 'Check-in guarantee')}</span>
        <label className="mr-4 inline-flex items-center gap-1.5"><input type="radio" name={`j-${b.id}`} checked={jaminan === 'uang'} onChange={() => setJaminan('uang')} /> {tr('Deposit', 'Cash deposit')} Rp{deposit.toLocaleString(locale)}</label>
        <label className="inline-flex items-center gap-1.5"><input type="radio" name={`j-${b.id}`} checked={jaminan === 'identitas'} onChange={() => setJaminan('identitas')} /> {tr('Titip kartu identitas', 'ID card held')}</label>
      </div>
      {asing(b, p) && <label className="flex items-center gap-2 text-sm text-stone-700"><input type="checkbox" checked={apoa} onChange={(e) => setApoa(e.target.checked)} /> {tr('Sudah dilaporkan ke APOA (tamu asing)', 'Reported to APOA (foreign guest)')}</label>}
      <input value={catatan} onChange={(e) => setCatatan(e.target.value)} placeholder={tr('Catatan (opsional)', 'Note (optional)')} className="w-full rounded-lg bg-white px-2.5 py-2 text-sm ring-1 ring-stone-200" />
      <div className="flex gap-2">
        <Button loading={busy} onClick={submit}>{tr('Simpan check-in', 'Save check-in')}</Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>{tr('Batal', 'Cancel')}</Button>
      </div>
    </div>
  )
}

function CheckOutForm({ b, deposit, onSubmit }: { b: B; deposit: number; onSubmit: (kembali: boolean) => Promise<boolean> }) {
  const { tr, locale } = useLang()
  const [open, setOpen] = useState(false)
  const [kembali, setKembali] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!open) return <Button onClick={() => setOpen(true)}><SignOut size={15} /> {tr('Check-out', 'Check-out')}</Button>
  const ada = !!b.deposit_jenis
  return (
    <div className="w-full space-y-3 rounded-xl bg-stone-50 p-3">
      {ada ? (
        <label className="flex items-center gap-2 text-sm text-stone-700">
          <input type="checkbox" checked={kembali} onChange={(e) => setKembali(e.target.checked)} />
          {b.deposit_jenis === 'uang' ? tr(`Deposit Rp${Number(b.deposit ?? deposit).toLocaleString(locale)} sudah dikembalikan`, `Cash deposit of Rp${Number(b.deposit ?? deposit).toLocaleString(locale)} has been returned`) : tr('Kartu identitas sudah dikembalikan', 'ID card has been returned')}
        </label>
      ) : <p className="text-xs text-stone-500">{tr('Tidak ada jaminan tercatat.', 'No guarantee recorded.')}</p>}
      <div className="flex gap-2">
        <Button loading={busy} onClick={async () => { setBusy(true); const ok = await onSubmit(kembali); setBusy(false); if (ok) setOpen(false) }}>{tr('Simpan check-out', 'Save check-out')}</Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>{tr('Batal', 'Cancel')}</Button>
      </div>
    </div>
  )
}

// ---- room board -------------------------------------------------------------------------------------

type Kind = 'menginap' | 'terisi' | 'no_show' | 'kosong' | 'nonaktif'
const KIND: Record<Kind, { label: P; tile: string; dot: string }> = {
  menginap: { label: ['Menginap', 'In-house'], tile: 'bg-sky-100 text-sky-900 ring-sky-200 hover:bg-sky-200/70', dot: 'bg-sky-400' },
  terisi: { label: ['Terisi', 'Occupied'], tile: 'bg-amber-100 text-amber-900 ring-amber-300 hover:bg-amber-200/70', dot: 'bg-amber-400' },
  no_show: { label: ['No-show', 'No-show'], tile: 'bg-rose-100 text-rose-800 ring-rose-200 hover:bg-rose-200/70', dot: 'bg-rose-400' },
  kosong: { label: ['Kosong', 'Vacant'], tile: 'bg-emerald-50 text-emerald-800 ring-emerald-200 hover:bg-emerald-100', dot: 'bg-emerald-400' },
  nonaktif: { label: ['Tidak aktif', 'Inactive'], tile: 'bg-stone-100 text-stone-400 ring-stone-200', dot: 'bg-stone-300' },
}
const kindOf = (r: Room, g?: B, m?: Ms): Kind => (g ? 'menginap' : m ? m.status : r.aktif ? 'kosong' : 'nonaktif')
const emailName = (e: string | null) => (e ? e.split('@')[0] : null)

function tip(k: Kind, tr: T, locale: string, g?: B, m?: Ms) {
  if (g) return tr(`${g.nama} · pulang ${tglPendek(g.checkout, locale)}`, `${g.nama} · departs ${tglPendek(g.checkout, locale)}`)
  if (m) return [m.status === 'terisi' ? tr('Terisi (walk-in / offline)', 'Occupied (walk-in / offline)') : 'No-show', m.catatan, emailName(m.oleh) && tr(`oleh ${emailName(m.oleh)}`, `by ${emailName(m.oleh)}`)].filter(Boolean).join(' · ')
  return tr(...KIND[k].label)
}

function RoomBoard({ rooms, guests, manual, onPick }: { rooms: Room[]; guests: Map<string, B>; manual: Map<string, Ms>; onPick: (id: string) => void }) {
  const { tr, locale } = useLang()
  const known = new Set(ROOMS.map((t) => t.code))
  // a deactivated room type only shows while one of its rooms still has a guest or a manual state
  const extra = [...new Set(rooms.filter((r) => !known.has(r.room_code) && (guests.has(r.id) || manual.has(r.id))).map((r) => r.room_code))]
  const groups = [...ROOMS, ...extra.map((code) => ({ code, name: `${roomName(code)} ${tr('(tipe nonaktif)', '(inactive type)')}` }))]
    .map((t) => ({ ...t, list: rooms.filter((r) => r.room_code === t.code) }))
    .filter((t) => t.list.length)
  const count: Record<Kind, number> = { menginap: 0, terisi: 0, no_show: 0, kosong: 0, nonaktif: 0 }
  for (const t of groups) for (const r of t.list) count[kindOf(r, guests.get(r.id), manual.get(r.id))]++

  return (
    <Card className="p-4">
      <h3 className="text-sm font-semibold text-stone-900">{tr('Papan kamar', 'Room board')}</h3>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5" aria-label={tr('Keterangan warna', 'Colour legend')}>
        {(Object.keys(KIND) as Kind[]).map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5 text-xs text-stone-600">
            <i className={`size-2.5 rounded-sm ${KIND[k].dot}`} />{tr(...KIND[k].label)} <b className="font-semibold tabular-nums text-stone-800">{count[k]}</b>
          </span>
        ))}
      </div>
      <p className="mb-3 mt-1 text-[11px] text-stone-400">{tr('Ketuk nomor kamar untuk mengubah statusnya pada tanggal yang dipilih.', 'Tap a room number to change its status for the selected date.')}</p>
      {groups.length === 0 && <p className="text-xs text-stone-400">{tr('Belum ada nomor kamar. Tambahkan di menu Kamar.', 'No room numbers yet. Add them in the Rooms menu.')}</p>}
      <div className="space-y-3">
        {groups.map((t) => (
          <div key={t.code}>
            <p className="mb-1.5 text-xs font-medium text-stone-500">{t.name}</p>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(4.25rem,1fr))] gap-1.5">
              {t.list.map((r) => {
                const g = guests.get(r.id)
                const m = manual.get(r.id)
                const k = kindOf(r, g, m)
                const off = k === 'nonaktif'
                return (
                  <button key={r.id} type="button" disabled={off} onClick={() => onPick(r.id)} title={tip(k, tr, locale, g, m)} aria-label={tr(`Kamar ${r.nomor}, ${tr(...KIND[k].label)}`, `Room ${r.nomor}, ${tr(...KIND[k].label)}`)}
                    className={`min-h-11 rounded-lg px-1.5 py-1.5 text-center text-xs ring-1 transition-colors duration-150 active:scale-[0.97] motion-reduce:transition-none md:min-h-0 ${KIND[k].tile} ${off ? 'cursor-default line-through' : ''}`}>
                    <span className="block font-semibold tabular-nums">{r.nomor}</span>
                    <span className="block truncate text-[10px]">{g ? g.nama.split(' ')[0] : k === 'kosong' ? tr('kosong', 'vacant') : k === 'terisi' ? tr('Terisi', 'Occupied') : k === 'no_show' ? 'No-show' : '—'}</span>
                    {g && <span className="block truncate text-[10px] opacity-70">{tr('s/d', 'until')} {tglPendek(g.checkout, locale)}</span>}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>
    </Card>
  )
}

const wide = () => window.matchMedia('(min-width: 768px)')
const useDesktop = () => useSyncExternalStore((f) => { const m = wide(); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, () => wide().matches)

type Choice = 'terisi' | 'no_show' | 'kosong'
const CHOICES: { key: Choice; title: P; hint: P }[] = [
  { key: 'terisi', title: ['Terisi (walk-in / offline)', 'Occupied (walk-in / offline)'], hint: ['Kamar dipakai tanpa booking website. Mengurangi jatah website.', 'Room used without a website booking. Reduces the website allotment.'] },
  { key: 'no_show', title: ['No-show', 'No-show'], hint: ['Tamu tidak datang. Kamar dilepas.', 'Guest did not arrive. The room is released.'] },
  { key: 'kosong', title: ['Kosong', 'Vacant'], hint: ['Hapus penanda. Kamar tersedia kembali.', 'Clear the marker. The room becomes available again.'] },
]

/** action sheet for one room: bottom sheet on phones, centered dialog on desktop (both portaled) */
function RoomSheet({ room, tanggal, guest, manual, onClose, onDone }: {
  room: Room; tanggal: string; guest?: B; manual?: Ms; onClose: () => void; onDone: () => void
}) {
  const { tr, locale } = useLang()
  const desktop = useDesktop()
  const cur = kindOf(room, guest, manual)
  const [choice, setChoice] = useState<Choice>(cur === 'kosong' ? 'terisi' : 'kosong')
  const [malam, setMalam] = useState(1)
  const [catatan, setCatatan] = useState(manual?.catatan ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => { panel.current?.focus() }, [])
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose() }
    document.addEventListener('keydown', esc)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', esc); document.body.style.overflow = prev }
  }, [busy, onClose])

  const save = async () => {
    if (busy) return
    setBusy(true); setErr('')
    const n = choice === 'terisi' ? malam : 1
    const { error } = await supabase.rpc('room_status_set', {
      p_room_id: room.id, p_tanggal: tanggal, p_status: choice, p_malam: n, p_catatan: choice === 'kosong' ? null : catatan.trim() || null,
    })
    setBusy(false)
    if (error) { setErr(boardErr(error, tr)); return }
    toast(choice === 'terisi' ? tr(`Kamar ${room.nomor} ditandai Terisi · ${n} malam`, `Room ${room.nomor} marked Occupied · ${n} night${n === 1 ? '' : 's'}`) : choice === 'no_show' ? tr(`Kamar ${room.nomor} ditandai No-show`, `Room ${room.nomor} marked No-show`) : tr(`Kamar ${room.nomor} dikosongkan`, `Room ${room.nomor} set to Vacant`))
    onDone()
  }

  const unchanged = choice === cur && choice !== 'terisi'
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center md:items-center md:p-4">
      <div aria-hidden onClick={() => !busy && onClose()} className="animate-backdrop absolute inset-0 bg-black/40" />
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={tr(`Kamar ${room.nomor}`, `Room ${room.nomor}`)}
        className={`${desktop ? 'animate-fade rounded-2xl' : 'animate-sheet rounded-t-[20px]'} relative flex max-h-[90dvh] w-full flex-col overflow-y-auto overscroll-contain bg-white px-4 pt-3 shadow-2xl outline-none md:max-w-md md:px-5 md:pt-4`}
        style={{ paddingBottom: desktop ? '1.25rem' : 'max(1rem, env(safe-area-inset-bottom))' }}>
        {!desktop && <div aria-hidden className="mx-auto mb-2 h-1 w-10 shrink-0 rounded-full bg-stone-200" />}
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="font-serif text-base font-semibold tracking-[0.12em] text-ink">{tr('Kamar', 'Room')} {room.nomor}</h3>
            <p className="mt-0.5 text-xs text-stone-500">{roomName(room.room_code)} · {tgl(tanggal, locale)}</p>
          </div>
          <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 ${KIND[cur].tile.split(' hover:')[0]}`}>{tr(...KIND[cur].label)}</span>
          <button type="button" onClick={onClose} aria-label={tr('Tutup', 'Close')} className="-mr-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-lg text-stone-500 transition-colors duration-150 hover:bg-stone-100 motion-reduce:transition-none md:size-9"><X size={18} /></button>
        </div>

        {guest ? (
          <>
            <div className="mt-3 rounded-xl bg-sky-50 p-3 text-sm text-sky-900">
              <p className="font-semibold">{guest.nama}</p>
              <p className="mt-0.5 text-xs">{guest.kode} · check-out {tglPendek(guest.checkout, locale)}</p>
              <p className="mt-2 text-xs">{tr('Kamar ini ditempati tamu booking. Untuk mengosongkannya, gunakan Check-out pada bagian Pulang di halaman ini.', 'This room is occupied by a booked guest. To vacate it, use Check-out in the Departures section of this page.')}</p>
            </div>
            <Button variant="ghost" className="mt-3 w-full" onClick={onClose}>{tr('Tutup', 'Close')}</Button>
          </>
        ) : (
          <>
            {manual && <p className="mt-2 text-xs text-stone-500">{emailName(manual.oleh) ? tr(`Ditandai oleh ${emailName(manual.oleh)}`, `Marked by ${emailName(manual.oleh)}`) : tr('Ditandai sebelumnya', 'Marked earlier')}{manual.catatan ? ` · ${manual.catatan}` : ''}</p>}
            <div role="radiogroup" aria-label={tr('Status kamar', 'Room status')} className="mt-3 space-y-2">
              {CHOICES.map((c) => {
                const on = choice === c.key
                return (
                  <button key={c.key} type="button" role="radio" aria-checked={on} onClick={() => setChoice(c.key)}
                    className={`flex min-h-11 w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left ring-1 transition-colors duration-150 motion-reduce:transition-none ${on ? 'bg-gold/10 ring-2 ring-gold' : 'bg-white ring-stone-200 hover:bg-stone-50'}`}>
                    <span aria-hidden className={`mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border ${on ? 'border-gold-dark' : 'border-stone-300'}`}>{on && <span className="size-2 rounded-full bg-gold-dark" />}</span>
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-stone-800">{tr(...c.title)}{cur === c.key && <span className="ml-1.5 text-[11px] font-normal text-stone-400">{tr('saat ini', 'current')}</span>}</span>
                      <span className="block text-xs text-stone-500">{tr(...c.hint)}</span>
                    </span>
                  </button>
                )
              })}
            </div>

            {choice === 'terisi' && (
              <>
                <div className="mt-3 flex items-center gap-3">
                  <span className="text-xs text-stone-500">{tr('Jumlah malam', 'Number of nights')}</span>
                  <div className="ml-auto flex items-center gap-1">
                    <button type="button" aria-label={tr('Kurangi malam', 'Fewer nights')} disabled={malam <= 1} onClick={() => setMalam((n) => Math.max(1, n - 1))} className="grid size-11 place-items-center rounded-lg ring-1 ring-stone-200 transition-colors duration-150 hover:bg-stone-50 disabled:opacity-40 motion-reduce:transition-none md:size-9"><Minus size={16} /></button>
                    <span className="w-10 text-center text-base font-semibold tabular-nums text-stone-900" aria-live="polite">{malam}</span>
                    <button type="button" aria-label={tr('Tambah malam', 'More nights')} disabled={malam >= 30} onClick={() => setMalam((n) => Math.min(30, n + 1))} className="grid size-11 place-items-center rounded-lg ring-1 ring-stone-200 transition-colors duration-150 hover:bg-stone-50 disabled:opacity-40 motion-reduce:transition-none md:size-9"><Plus size={16} /></button>
                  </div>
                </div>
                <p className="mt-1 text-[11px] text-stone-400">{tglPendek(tanggal, locale)} {tr('sampai', 'to')} {tglPendek(addDays(tanggal, malam), locale)} (check-out)</p>
              </>
            )}

            {choice !== 'kosong' && <Input className="mt-3" value={catatan} maxLength={200} onChange={(e) => setCatatan(e.target.value)} placeholder={tr('Catatan (opsional), misalnya nama tamu', 'Note (optional), e.g. guest name')} aria-label={tr('Catatan', 'Note')} />}

            {err && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800 ring-1 ring-red-200">{err}</p>}

            <div className="mt-4 flex gap-2">
              <Button variant="ghost" className="flex-1" disabled={busy} onClick={onClose}>{tr('Batal', 'Cancel')}</Button>
              <Button className="flex-1" loading={busy} disabled={unchanged} onClick={save}>{tr('Simpan', 'Save')}</Button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  )
}
