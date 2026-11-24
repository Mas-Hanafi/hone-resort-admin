import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ClockCounterClockwise } from '@phosphor-icons/react'
import { supabase } from '../supabase'
import { toast } from '../toast'
import { Button, Card, Skeleton, EmptyState } from '../ui'
import DateField from '../DateField'
import { roomName } from '../rooms'
import { useLang } from '../i18n'

type P = [string, string] // [Indonesian, English]
type T = (id: string, en: string) => string

/** Everything every account changed: bookings & payments, front office, room board, calendar & prices, rooms,
 *  website content, settings & vouchers. Every staff role reads it; only the owner may delete, and only the
 *  kinds in DELETABLE (RLS enforces the same on the database side). New entries arrive live. */

type Perubahan = { tanggal: string; kamar: string; kolom: string; lama: unknown; baru: unknown }
type Beda = { kolom: string; lama: unknown; baru: unknown }
type Event = {
  id: number
  jenis: string
  booking_id: string | null
  oleh: string | null
  created_at: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: Record<string, any>
}
type Bk = { kode: string; nama: string }
type Filters = { siapa: string; kat: string; dari: string; sampai: string }

const PAGE = 100
const SISTEM = '__sistem'
const SELECT = 'id,jenis,booking_id,oleh,created_at,data'
const DELETABLE = ['kalender', 'rule_set', 'voucher', 'pengaturan', 'perubahan']
const NOL: Filters = { siapa: '', kat: '', dari: '', sampai: '' }

/** category = whole jenis values, plus (for jenis "perubahan") the tables that belong to it */
const CATS: Record<string, { label: P; jenis: string[]; tabel?: string[] }> = {
  booking: { label: ['Booking & pembayaran', 'Bookings & payments'], jenis: ['dibuat', 'pembayaran', 'batal', 'tandai'] },
  fo: { label: ['Front office', 'Front office'], jenis: ['checkin', 'checkout', 'no_show'] },
  papan: { label: ['Papan kamar', 'Room board'], jenis: ['papan_kamar'] },
  kalender: { label: ['Kalender & harga', 'Calendar & rates'], jenis: ['kalender', 'rule_set'], tabel: ['hari_libur'] },
  kamar: { label: ['Kamar', 'Rooms'], jenis: [], tabel: ['room_type', 'rooms', 'kamar'] },
  konten: { label: ['Konten website', 'Website content'], jenis: [], tabel: ['galeri', 'signature_experiences', 'meeting_packages', 'pengaturan'] },
  setelan: { label: ['Pengaturan & voucher', 'Settings & vouchers'], jenis: ['pengaturan', 'voucher'] },
}

const JENIS_LABEL: Record<string, P> = {
  dibuat: ['Booking baru', 'New booking'], pembayaran: ['Pembayaran', 'Payment'], batal: ['Pembatalan', 'Cancellation'], tandai: ['Booking', 'Booking'],
  checkin: ['Check-in', 'Check-in'], checkout: ['Check-out', 'Check-out'], no_show: ['No-show', 'No-show'], papan_kamar: ['Papan kamar', 'Room board'],
  kalender: ['Kalender', 'Calendar'], rule_set: ['Rule-set', 'Rule-set'], voucher: ['Voucher', 'Voucher'], pengaturan: ['Pengaturan', 'Settings'], perubahan: ['Perubahan data', 'Data change'],
}
const TABEL_LABEL: Record<string, P> = {
  room_type: ['Tipe kamar', 'Room type'], rooms: ['Nomor kamar', 'Room numbers'], kamar: ['Konten kamar', 'Room content'], galeri: ['Foto galeri', 'Gallery photo'],
  signature_experiences: ['Signature Experience', 'Signature Experience'], meeting_packages: ['Paket meeting', 'Meeting package'], hari_libur: ['Hari libur', 'Holidays'], pengaturan: ['Teks website', 'Website text'],
}
const KOLOM: Record<string, P> = {
  allotment: ['Jatah', 'Allotment'], harga: ['Harga', 'Rate'], stop_sell: ['Tutup jual', 'Stop sell'], rule_set_id: ['Rule-set', 'Rule-set'], min_malam: ['Min. malam', 'Min. nights'],
  tutup_checkin: ['Tutup check-in', 'Closed to arrival'], tutup_checkout: ['Tutup check-out', 'Closed to departure'], catatan: ['Catatan', 'Note'], diskon_persen: ['Diskon', 'Discount'],
}
const SETTING_KOLOM: Record<string, P> = {
  jam_checkin: ['Jam check-in', 'Check-in time'], jam_checkout: ['Jam check-out', 'Check-out time'], batas_jam_hari_ini: ['Batas pesan hari ini', 'Same-day booking cut-off'], jam_no_show: ['Jam no-show', 'No-show time'],
  jendela_bulan: ['Jendela booking (bulan)', 'Booking window (months)'], advance_notice_hari: ['Pesan minimal H-', 'Min. booking lead time (days)'], min_malam: ['Min. malam', 'Min. nights'], maks_malam: ['Maks. malam', 'Max. nights'],
  hold_web_menit: ['Tahan kamar web (menit)', 'Web hold (minutes)'], link_sales_jam: ['Link sales (jam)', 'Sales link (hours)'], kapasitas_kamar: ['Kapasitas kamar', 'Room capacity'],
  extra_bed_maks: ['Maks extra bed', 'Max. extra beds'], deposit_nominal: ['Deposit', 'Deposit'], diskon_sales_maks: ['Diskon maks sales (%)', 'Max. sales discount (%)'],
  pajak_persen: ['Pajak & service (%)', 'Tax & service (%)'], pajak_termasuk: ['Harga termasuk pajak', 'Rates include tax'], kebijakan_pembatalan: ['Kebijakan pembatalan', 'Cancellation policy'],
  nama: ['Nama', 'Name'], harga: ['Harga', 'Price'], satuan: ['Satuan', 'Unit'], per_malam: ['Per malam', 'Per night'], maks: ['Maks', 'Max.'], aktif: ['Aktif', 'Active'],
  kuota_harian: ['Kuota per hari', 'Daily quota'], min_hari_sebelum: ['Minimal pesan H-', 'Min. booking lead time (days)'],
}
const RULE_KOLOM: Record<string, P> = {
  nama: ['Nama', 'Name'], persen: ['Persen', 'Percentage'], min_malam: ['Min. malam', 'Min. nights'], maks_malam: ['Maks. malam', 'Max. nights'],
  larangan_checkin: ['Larangan check-in', 'Arrival restriction'], larangan_checkout: ['Larangan check-out', 'Departure restriction'], warna: ['Warna', 'Colour'],
}
/** friendly names for columns of website / room tables (perubahan) */
const DATA_KOLOM: Record<string, P> = {
  nama: ['Nama', 'Name'], title: ['Judul', 'Title'], harga_weekday: ['Harga weekday', 'Weekday rate'], harga_weekend: ['Harga weekend', 'Weekend rate'], tampil_web: ['Tampil di website', 'Shown on website'],
  is_active: ['Tampil', 'Visible'], aktif: ['Aktif', 'Active'], jumlah_unit: ['Jumlah unit', 'Number of units'], urutan: ['Urutan', 'Order'], nomor: ['Nomor kamar', 'Room number'], room_code: ['Tipe kamar', 'Room type'],
  deskripsi_singkat: ['Tagline', 'Tagline'], deskripsi: ['Deskripsi', 'Description'], tipe_kasur: ['Tipe kasur', 'Bed type'], luas_m2: ['Luas (m²)', 'Size (m²)'], gambar_utama: ['Foto utama', 'Main photo'],
  image: ['Foto', 'Photo'], includes: ['Termasuk', 'Includes'], price: ['Harga', 'Price'], kategori: ['Kategori', 'Category'], tanggal: ['Tanggal', 'Date'], jenis: ['Jenis', 'Type'], url: ['Alamat foto', 'Photo URL'],
  hero_subjudul: ['Subjudul beranda', 'Homepage subtitle'], hero_judul: ['Judul beranda', 'Homepage title'], subtitle: ['Subjudul', 'Subtitle'], description: ['Deskripsi', 'Description'],
}
const PEMBAYARAN: Record<string, P> = {
  SUCCESS: ['berhasil', 'successful'], PAID: ['berhasil', 'successful'], FAILED: ['gagal', 'failed'], EXPIRED: ['kedaluwarsa', 'expired'], PENDING: ['menunggu pembayaran', 'awaiting payment'],
}

const aktorL = (email: string | null, tr: T) => {
  if (!email) return tr('Website/Sistem', 'Website/System')
  const n = email.split('@')[0]
  return n.charAt(0).toUpperCase() + n.slice(1)
}
const waktuL = (iso: string, locale: string) => {
  const d = new Date(iso)
  return `${d.toLocaleDateString(locale, { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · ${d.toLocaleTimeString(locale, { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', second: '2-digit' }).replaceAll('.', ':')} WIB`
}
const tglL = (d: string, locale: string) => new Date(d.length === 10 ? d + 'T00:00:00' : d).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
const rpL = (n: unknown, locale: string) => `Rp${Number(n).toLocaleString(locale)}`
const potong = (s: string, n = 80) => (s.length > n ? s.slice(0, n).trimEnd() + '…' : s)
const humanis = (k: string) => { const s = k.replaceAll('_', ' '); return s.charAt(0).toUpperCase() + s.slice(1) }
const wibAwal = (ymd: string) => new Date(`${ymd}T00:00:00+07:00`).getTime()

const jaminanLabelL = (v: unknown, tr: T) =>
  v === 'uang' ? tr('deposit uang', 'cash deposit') : v === 'identitas' ? tr('kartu identitas', 'ID card') : typeof v === 'boolean' ? (v ? tr('dikembalikan', 'returned') : tr('tidak dikembalikan', 'not returned')) : String(v ?? '-')

function inCat(e: Event, kat: string) {
  const c = CATS[kat]
  return !!c && (c.jenis.includes(e.jenis) || (e.jenis === 'perubahan' && !!c.tabel?.includes(String(e.data.tabel))))
}
function matches(e: Event, f: Filters) {
  if (f.siapa && (e.oleh ?? null) !== (f.siapa === SISTEM ? null : f.siapa)) return false
  if (f.kat && !inCat(e, f.kat)) return false
  const t = new Date(e.created_at).getTime()
  if (f.dari && t < wibAwal(f.dari)) return false
  if (f.sampai && t >= wibAwal(f.sampai) + 86_400_000) return false
  return true
}
/** PostgREST `or` expression for one category (jenis in (...) OR jenis = perubahan AND table in (...)) */
function catClause(kat: string) {
  const c = CATS[kat]
  const parts: string[] = []
  if (c.jenis.length) parts.push(`jenis.in.(${c.jenis.join(',')})`)
  if (c.tabel?.length) parts.push(`and(jenis.eq.perubahan,data->>tabel.in.(${c.tabel.join(',')}))`)
  return parts.join(',')
}

type Out = { head: string; detail: string[] }

export default function Riwayat() {
  const { tr, locale } = useLang()
  const lab = (m: Record<string, P>, k: string) => (m[k] ? tr(...m[k]) : undefined)
  const aktor = (email: string | null) => aktorL(email, tr)
  const waktu = (iso: string) => waktuL(iso, locale)
  const tgl = (d: string) => tglL(d, locale)
  const rp = (n: unknown) => rpL(n, locale)
  const jaminanLabel = (v: unknown) => jaminanLabelL(v, tr)
  const [events, setEvents] = useState<Event[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [f, setF] = useState<Filters>(NOL)
  const [people, setPeople] = useState<string[]>([])
  const [units, setUnits] = useState<Record<string, number>>({})
  const [ruleNames, setRuleNames] = useState<Record<string, string>>({})
  const [bk, setBk] = useState<Record<string, Bk>>({})
  const [role, setRole] = useState<string | null>(null)
  const [live, setLive] = useState(false)
  const [expanded, setExpanded] = useState<Set<number>>(new Set())
  const [confirmId, setConfirmId] = useState<number | null>(null)
  const [deleting, setDeleting] = useState(false)

  const fRef = useRef(f)
  const cursor = useRef<number | null>(null)
  const seq = useRef(0)
  const asked = useRef(new Set<string>())
  useEffect(() => { fRef.current = f })

  const isOwner = role === 'owner'

  /** look up booking code + guest name for events tied to a booking */
  const kenalBooking = useCallback((list: Event[]) => {
    const ids = [...new Set(list.map((e) => e.booking_id).filter((x): x is string => !!x && !asked.current.has(x)))]
    if (!ids.length) return
    ids.forEach((i) => asked.current.add(i))
    supabase.from('booking').select('id,kode,nama').in('id', ids).then(({ data }) => {
      if (data) setBk((m) => ({ ...m, ...Object.fromEntries(data.map((b) => [b.id as string, { kode: b.kode as string, nama: b.nama as string }])) }))
    })
  }, [])
  const tambahOrang = useCallback((list: Event[]) => {
    setPeople((p) => {
      const add = list.map((e) => e.oleh ?? '').filter((o) => !p.includes(o))
      return add.length ? [...new Set([...p, ...add])].sort() : p
    })
  }, [])

  const fetchPage = useCallback(async (filters: Filters, before: number | null) => {
    let q = supabase.from('booking_events').select(SELECT).order('id', { ascending: false }).limit(PAGE)
    if (before !== null) q = q.lt('id', before)
    if (filters.siapa) q = filters.siapa === SISTEM ? q.is('oleh', null) : q.eq('oleh', filters.siapa)
    if (filters.kat) q = q.or(catClause(filters.kat))
    if (filters.dari) q = q.gte('created_at', new Date(wibAwal(filters.dari)).toISOString())
    if (filters.sampai) q = q.lt('created_at', new Date(wibAwal(filters.sampai) + 86_400_000).toISOString())
    return q
  }, [])

  // first page again whenever a filter changes
  useEffect(() => {
    const my = ++seq.current
    setLoading(true)
    fetchPage(f, null).then(({ data, error }) => {
      if (my !== seq.current) return
      if (error) toast(error.message, 'err')
      const list = (data ?? []) as Event[]
      setEvents(list)
      setHasMore(list.length === PAGE)
      cursor.current = list.length ? list[list.length - 1].id : null
      setLoading(false)
      kenalBooking(list); tambahOrang(list)
    })
  }, [f, fetchPage, kenalBooking, tambahOrang])

  async function muatLagi() {
    if (cursor.current === null) return
    setLoadingMore(true)
    const my = seq.current
    const { data, error } = await fetchPage(f, cursor.current)
    setLoadingMore(false)
    if (my !== seq.current) return
    if (error) return toast(error.message, 'err')
    const list = (data ?? []) as Event[]
    setEvents((cur) => [...cur, ...list.filter((e) => !cur.some((c) => c.id === e.id))])
    setHasMore(list.length === PAGE)
    if (list.length) cursor.current = list[list.length - 1].id
    kenalBooking(list); tambahOrang(list)
  }

  // lookups: role, unit counts, rule-set names, every account that ever logged something
  useEffect(() => {
    supabase.rpc('admin_role').then(({ data }) => setRole((data as string | null) ?? null))
    supabase.from('room_type').select('room_code, jumlah_unit').then(({ data }) => {
      if (data) setUnits(Object.fromEntries(data.map((r) => [r.room_code, r.jumlah_unit])))
    })
    supabase.from('rule_set').select('id, nama').then(({ data }) => {
      if (data) setRuleNames(Object.fromEntries(data.map((r) => [r.id, r.nama])))
    })
    supabase.from('booking_events').select('oleh').order('id', { ascending: false }).limit(2000).then(({ data }) => {
      if (data) tambahOrang(data.map((r) => ({ oleh: r.oleh as string | null })) as Event[])
    })
  }, [tambahOrang])

  // live: new entries appear at the top, deleted ones disappear
  useEffect(() => {
    const ch = supabase.channel('riwayat')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'booking_events' }, (p) => {
        const e = p.new as Event
        kenalBooking([e]); tambahOrang([e])
        if (!matches(e, fRef.current)) return
        setEvents((cur) => (cur.some((c) => c.id === e.id) ? cur : [e, ...cur]))
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'booking_events' }, (p) => {
        const id = (p.old as { id?: number }).id
        if (id !== undefined) setEvents((cur) => cur.filter((c) => c.id !== id))
      })
      .subscribe((s) => setLive(s === 'SUBSCRIBED'))
    return () => { supabase.removeChannel(ch) }
  }, [kenalBooking, tambahOrang])

  async function hapus(id: number) {
    setDeleting(true)
    const { error, count } = await supabase.from('booking_events').delete({ count: 'exact' }).eq('id', id)
    setDeleting(false)
    if (error || !count) return toast(error?.message ?? tr('Log tidak dapat dihapus.', 'The entry could not be deleted.'), 'err')
    setEvents((ev) => ev.filter((e) => e.id !== id))
    setConfirmId(null)
    toast(tr('Log dihapus', 'Entry deleted'))
  }

  const nilai = (kolom: string, v: unknown, kamar: string) => {
    if (v === null || v === undefined) {
      if (kolom === 'allotment') return tr(`bawaan (${units[kamar] ?? '?'} unit)`, `default (${units[kamar] ?? '?'} unit${units[kamar] === 1 ? '' : 's'})`)
      if (kolom === 'harga') return tr('harga standar', 'standard rate')
      if (kolom === 'rule_set_id') return tr('tanpa rule-set', 'no rule-set')
      if (kolom === 'diskon_persen') return tr('tanpa diskon', 'no discount')
      return tr('bawaan', 'default')
    }
    if (kolom === 'harga') return rp(v)
    if (kolom === 'diskon_persen') return `${Number(v)}%`
    if (kolom === 'rule_set_id') return ruleNames[String(v)] ?? tr('rule-set terhapus', 'deleted rule-set')
    if (typeof v === 'boolean') return v ? tr('Ya', 'Yes') : tr('Tidak', 'No')
    return String(v)
  }

  /** generic value for perubahan / pengaturan diffs */
  const nilaiUmum = (kolom: string, v: unknown): string => {
    if (v === null || v === undefined || v === '') return tr('kosong', 'empty')
    if (typeof v === 'boolean') return v ? tr('Ya', 'Yes') : tr('Tidak', 'No')
    if (typeof v === 'number') return /harga|price|nominal/.test(kolom) ? rp(v) : String(v)
    if (Array.isArray(v)) return v.length ? potong(v.map(String).join(', ')) : tr('kosong', 'empty')
    if (typeof v === 'object') return potong(JSON.stringify(v))
    if (kolom === 'room_code') return roomName(String(v))
    return potong(String(v))
  }
  const bedaLines = (perubahan: Beda[] | undefined, peta: Record<string, P>) =>
    (perubahan ?? []).map((c) => `${lab(peta, c.kolom) ?? lab(DATA_KOLOM, c.kolom) ?? humanis(c.kolom)}: ${nilaiUmum(c.kolom, c.lama)} → ${nilaiUmum(c.kolom, c.baru)}`)

  const kalenderOut = (e: Event): Out => {
    const d = e.data
    const p = d.perubahan as Perubahan[] | undefined
    const rooms = ((d.rooms as string[] | undefined) ?? []).map(roomName).join(', ')
    const rentang = d.from ? ` · ${tgl(d.from)}${d.to && d.to !== d.from ? ` – ${tgl(d.to)}` : ''}` : ''
    if (p) return {
      head: `${tr('Kalender diubah', 'Calendar updated')}${rooms ? ` · ${rooms}` : ''}${rentang}${p.length ? ` · ${tr(`${p.length} perubahan`, `${p.length} change${p.length === 1 ? '' : 's'}`)}` : ''}`,
      detail: p.length ? p.map((c) => `${tgl(c.tanggal)} · ${roomName(c.kamar)} · ${lab(KOLOM, c.kolom) ?? c.kolom}: ${nilai(c.kolom, c.lama, c.kamar)} → ${nilai(c.kolom, c.baru, c.kamar)}`)
        : [tr('Disimpan tanpa perubahan nilai.', 'Saved with no value changes.')],
    }
    // events saved before the before/after log existed only have the new values
    const set = Object.entries((d.set as Record<string, unknown>) ?? {}).map(([k, v]) => `${lab(KOLOM, k) ?? k} → ${nilai(k, v, '')}`).join(', ')
    return { head: `${tr('Kalender diubah', 'Calendar updated')}${rooms ? ` · ${rooms}` : ''}${rentang}`, detail: [`${set} ${tr('(nilai lama tidak tercatat)', '(previous values not recorded)')}`] }
  }

  const ruleOut = (e: Event): Out => {
    const { aksi, lama, baru } = e.data
    const judul = String((baru ?? lama)?.nama ?? '')
    if (aksi === 'insert') return { head: tr(`Rule-set "${judul}" dibuat, ${baru?.persen}% dari harga standar`, `Rule-set "${judul}" created, ${baru?.persen}% of the standard rate`), detail: [] }
    if (aksi === 'delete') return { head: tr(`Rule-set "${judul}" dihapus (sebelumnya ${lama?.persen}%)`, `Rule-set "${judul}" deleted (previously ${lama?.persen}%)`), detail: [] }
    const diff = Object.keys(RULE_KOLOM)
      .filter((k) => JSON.stringify(lama?.[k]) !== JSON.stringify(baru?.[k]))
      .map((k) => `${lab(RULE_KOLOM, k)}: ${JSON.stringify(lama?.[k] ?? '-')} → ${JSON.stringify(baru?.[k] ?? '-')}`.replaceAll('"', ''))
    return { head: tr(`Rule-set "${judul}" diubah`, `Rule-set "${judul}" updated`), detail: diff }
  }

  const voucherOut = (e: Event): Out => {
    const { aksi, lama, baru } = e.data
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const v = (baru ?? lama) as Record<string, any> | null | undefined
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pot = (x?: Record<string, any> | null) => (x ? (x.jenis === 'persen' ? `${x.nilai}%` : rp(x.nilai)) : '-')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const periode = (x?: Record<string, any> | null) => (x ? `${tgl(x.berlaku_mulai)} – ${tgl(x.berlaku_sampai)}` : '-')
    if (aksi === 'insert') return { head: tr(`Voucher ${v?.kode} dibuat: ${pot(baru)}, malam ${periode(baru)}${baru?.kuota ? `, kuota ${baru.kuota}` : ''}`, `Voucher ${v?.kode} created: ${pot(baru)}, stay nights ${periode(baru)}${baru?.kuota ? `, quota ${baru.kuota}` : ''}`), detail: [] }
    if (aksi === 'delete') return { head: tr(`Voucher ${v?.kode} dihapus (sebelumnya ${pot(lama)})`, `Voucher ${v?.kode} deleted (previously ${pot(lama)})`), detail: [] }
    const out: string[] = []
    if (pot(lama) !== pot(baru)) out.push(`${tr('Potongan', 'Discount')}: ${pot(lama)} → ${pot(baru)}`)
    if (periode(lama) !== periode(baru)) out.push(`${tr('Periode', 'Period')}: ${periode(lama)} → ${periode(baru)}`)
    if (lama?.aktif !== baru?.aktif) out.push(baru?.aktif ? tr('Diaktifkan', 'Activated') : tr('Dinonaktifkan', 'Deactivated'))
    if (lama?.kuota !== baru?.kuota) out.push(`${tr('Kuota', 'Quota')}: ${lama?.kuota ?? tr('tanpa batas', 'unlimited')} → ${baru?.kuota ?? tr('tanpa batas', 'unlimited')}`)
    if (JSON.stringify(lama?.kamar) !== JSON.stringify(baru?.kamar)) out.push(tr('Tipe kamar diubah', 'Room types updated'))
    return { head: tr(`Voucher ${v?.kode} diubah`, `Voucher ${v?.kode} updated`), detail: out }
  }

  const kerjaText = (aksi: unknown) => (aksi === 'insert' ? tr('ditambahkan', 'added') : aksi === 'delete' ? tr('dihapus', 'deleted') : tr('diubah', 'updated'))

  const pengaturanOut = (e: Event): Out => {
    const { tabel, aksi, nama: n, perubahan } = e.data
    const head = tabel === 'addon' ? `Add-on "${n}" ${kerjaText(aksi)}` : tr('Aturan booking diubah', 'Booking rules updated')
    return { head, detail: aksi === 'update' ? bedaLines(perubahan, SETTING_KOLOM) : [] }
  }

  const perubahanOut = (e: Event): Out => {
    const { tabel, aksi, nama: n, perubahan } = e.data
    const label = lab(TABEL_LABEL, String(tabel)) ?? humanis(String(tabel ?? tr('data', 'data')))
    return { head: `${label}${n ? ` "${n}"` : ''} ${kerjaText(aksi)}`, detail: aksi === 'update' ? bedaLines(perubahan, {}) : [] }
  }

  const papanOut = (e: Event): Out => {
    const { nomor, kamar, status, dari, malam, catatan } = e.data
    const tipe = kamar ? ` (${roomName(String(kamar))})` : ''
    const ket = status === 'terisi' ? tr('ditandai terisi', 'marked occupied') : status === 'no_show' ? tr('ditandai no-show', 'marked no-show') : status === 'kosong' ? tr('dikosongkan', 'set to vacant') : tr(`berstatus ${status}`, `status ${status}`)
    const rinci = [dari ? tr(`mulai ${tgl(String(dari))}`, `from ${tgl(String(dari))}`) : '', malam ? tr(`${malam} malam`, `${malam} night${Number(malam) === 1 ? '' : 's'}`) : ''].filter(Boolean).join(' · ')
    return { head: `${tr('Papan kamar', 'Room board')}: ${tr('kamar', 'room')} ${nomor}${tipe} ${ket}${rinci ? ` · ${rinci}` : ''}`, detail: catatan ? [`${tr('Catatan', 'Note')}: ${potong(String(catatan))}`] : [] }
  }

  const bookingOut = (e: Event): Out => {
    const d = e.data
    const b = e.booking_id ? bk[e.booking_id] : undefined
    const rujuk = b ? `${b.kode} (${b.nama})` : 'booking'
    const bkg = b ? `Booking ${rujuk}` : 'Booking'
    switch (e.jenis) {
      case 'dibuat': {
        const detail: string[] = []
        if (d.diskon_persen) detail.push(`${tr('Diskon', 'Discount')}: ${d.diskon_persen}%`)
        if (d.voucher) detail.push(`Voucher: ${d.voucher}`)
        const ad = d.addons
        if (Array.isArray(ad) && ad.length) detail.push(`Add-on: ${ad.map((a) => (typeof a === 'object' && a ? `${a.nama ?? a.kode}${a.jumlah ? ` ×${a.jumlah}` : ''}` : String(a))).join(', ')}`)
        else if (ad && typeof ad === 'object' && Object.keys(ad).length) detail.push(`Add-on: ${Object.entries(ad).map(([k, v]) => `${k} ×${v}`).join(', ')}`)
        return { head: tr(`${bkg} dibuat lewat ${d.sumber === 'web' ? 'website' : 'sales'}${d.total != null ? ` · total ${rp(d.total)}` : ''}`, `${bkg} created via ${d.sumber === 'web' ? 'website' : 'sales'}${d.total != null ? ` · total ${rp(d.total)}` : ''}`), detail }
      }
      case 'pembayaran': {
        const st = PEMBAYARAN[String(d.status).toUpperCase()]
        const stText = st ? tr(...st) : String(d.status ?? '-').toLowerCase()
        return { head: `${tr('Pembayaran', 'Payment')} ${b ? rujuk : 'booking'}: ${stText}${d.baru_lunas ? tr(' · booking menjadi lunas', ' · booking is now fully paid') : ''}`,
          detail: d.invoice ? [`Invoice: ${d.invoice}`] : [] }
      }
      case 'checkin':
        return { head: tr(`Check-in ${rujuk} di kamar ${d.nomor ?? '-'} · jaminan ${jaminanLabel(d.jaminan)}${d.apoa ? ' · APOA dilengkapi' : ''}`, `Check-in ${rujuk} to room ${d.nomor ?? '-'} · guarantee: ${jaminanLabel(d.jaminan)}${d.apoa ? ' · APOA completed' : ''}`), detail: [] }
      case 'checkout':
        return { head: `Check-out ${rujuk}`, detail: [
          ...(d.jaminan != null ? [`${tr('Jaminan', 'Guarantee')}: ${jaminanLabel(d.jaminan)}`] : []),
          ...(d.deposit != null ? [`Deposit: ${typeof d.deposit === 'number' ? rp(d.deposit) : jaminanLabel(d.deposit)}`] : []),
        ] }
      case 'no_show':
        return { head: tr(`${bkg} ditandai no-show`, `${bkg} marked as no-show`), detail: [] }
      case 'batal':
        return { head: tr(`${bkg} dibatalkan`, `${bkg} cancelled`), detail: [`${tr('Alasan', 'Reason')}: ${d.alasan ?? '-'}`, ...(d.refund != null ? [`Refund: ${typeof d.refund === 'number' ? rp(d.refund) : d.refund ? tr('Ya', 'Yes') : tr('Tidak', 'No')}`] : [])] }
      case 'tandai': {
        const f = d.field === 'apoa' ? 'APOA' : d.field === 'info_kedatangan' ? tr('info kedatangan', 'arrival info') : String(d.field)
        return { head: tr(`${bkg}: ${f} ditandai lengkap`, `${bkg}: ${f} marked complete`), detail: [] }
      }
    }
    return { head: lab(JENIS_LABEL, e.jenis) ?? e.jenis, detail: [] }
  }

  const bangun = (e: Event): Out => {
    switch (e.jenis) {
      case 'kalender': return kalenderOut(e)
      case 'rule_set': return ruleOut(e)
      case 'voucher': return voucherOut(e)
      case 'pengaturan': return pengaturanOut(e)
      case 'perubahan': return perubahanOut(e)
      case 'papan_kamar': return papanOut(e)
      default: return bookingOut(e)
    }
  }

  const orang = useMemo(() => people.filter((p) => p !== ''), [people])
  const adaFilter = f.siapa !== '' || f.kat !== '' || f.dari !== '' || f.sampai !== ''
  const sel = 'min-h-11 rounded-[10px] border border-neutral-200 bg-white px-3 py-2 text-base text-neutral-800 outline-none focus:border-gold focus:ring-2 focus:ring-gold/20 md:min-h-0 md:text-sm'
  const tap = 'inline-flex min-h-11 items-center rounded-md px-3 text-xs md:min-h-0 md:py-1'

  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_auto]">
        <select aria-label={tr('Filter akun', 'Filter by account')} value={f.siapa} onChange={(e) => setF({ ...f, siapa: e.target.value })} className={sel}>
          <option value="">{tr('Semua akun', 'All accounts')}</option>
          <option value={SISTEM}>{tr('Website/Sistem', 'Website/System')}</option>
          {orang.map((p) => <option key={p} value={p}>{aktor(p)} · {p}</option>)}
        </select>
        <select aria-label={tr('Filter kategori', 'Filter by category')} value={f.kat} onChange={(e) => setF({ ...f, kat: e.target.value })} className={sel}>
          <option value="">{tr('Semua kategori', 'All categories')}</option>
          {Object.entries(CATS).map(([k, c]) => <option key={k} value={k}>{tr(...c.label)}</option>)}
        </select>
        <DateField clearable placeholder={tr('Dari tanggal', 'From date')} value={f.dari} max={f.sampai || undefined} onChange={(v) => setF({ ...f, dari: v })} aria-label={tr('Dari tanggal', 'From date')} />
        <DateField clearable placeholder={tr('Sampai tanggal', 'To date')} value={f.sampai} min={f.dari || undefined} onChange={(v) => setF({ ...f, sampai: v })} aria-label={tr('Sampai tanggal', 'To date')} />
        <Button variant="ghost" disabled={!adaFilter} onClick={() => setF(NOL)}>{tr('Reset', 'Reset')}</Button>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-400">
        <span className="inline-flex items-center gap-1.5">
          <span className={`size-1.5 rounded-full ${live ? 'bg-emerald-500' : 'bg-stone-300'}`} />{live ? tr('Tampil langsung', 'Live') : tr('Menyambung…', 'Connecting…')}
        </span>
        <span>{tr(`${events.length} catatan dimuat`, `${events.length} entr${events.length === 1 ? 'y' : 'ies'} loaded`)}</span>
        <span>{tr('Semua staf dapat melihat · hanya owner yang dapat menghapus (kalender, harga, voucher, pengaturan, dan perubahan data)', 'All staff can view · only the owner can delete (calendar, rates, vouchers, settings and data changes)')}</span>
      </div>

      {loading && <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-24 w-full" />)}</div>}

      {!loading && !events.length && (
        <EmptyState
          icon={<ClockCounterClockwise size={40} />}
          title={adaFilter ? tr('Tidak ada catatan yang sesuai', 'No matching entries') : tr('Belum ada perubahan', 'No changes yet')}
          hint={adaFilter ? tr('Ubah atau reset filter untuk melihat catatan lain.', 'Change or reset the filters to see other entries.')
            : tr('Setiap perubahan booking, pembayaran, check-in, papan kamar, kalender, harga, kamar, konten website, voucher, dan pengaturan tercatat di sini beserta nama pengubahnya.', 'Every change to bookings, payments, check-ins, the room board, calendar, rates, rooms, website content, vouchers and settings is recorded here together with who made it.')}
        />
      )}

      {!loading && events.map((e) => {
        const o = bangun(e)
        const banyak = o.detail.length > 1
        const open = expanded.has(e.id)
        const canDelete = isOwner && DELETABLE.includes(e.jenis)
        const label = e.jenis === 'perubahan' ? (lab(TABEL_LABEL, String(e.data.tabel)) ?? tr(...JENIS_LABEL.perubahan)) : lab(JENIS_LABEL, e.jenis) ?? e.jenis
        return (
          <Card key={e.id} className="p-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="font-medium text-stone-800">{aktor(e.oleh)}</div>
                <div className="truncate text-xs text-stone-400">{e.oleh ?? tr('tanpa akun staf', 'no staff account')}</div>
              </div>
              <div className="sm:text-right">
                <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600">{label}</span>
                <div className="mt-1 text-xs text-stone-500">{waktu(e.created_at)}</div>
              </div>
            </div>
            <div className="mt-2 border-t border-stone-100 pt-2 text-sm text-stone-800">
              <p>{o.head}</p>
              {o.detail.length === 1 && <p className="mt-0.5 text-stone-600">{o.detail[0]}</p>}
              {banyak && open && <ul className="mt-1 space-y-0.5 text-stone-600">{o.detail.map((l, i) => <li key={i}>{l}</li>)}</ul>}
              {banyak && (
                <button type="button" className="mt-1 inline-flex min-h-11 items-center text-xs font-medium text-gold-dark hover:underline md:min-h-0"
                  aria-expanded={open}
                  onClick={() => setExpanded((s) => { const n = new Set(s); if (open) n.delete(e.id); else n.add(e.id); return n })}>
                  {open ? tr('Sembunyikan rincian', 'Hide details') : tr(`Lihat rincian (${o.detail.length})`, `View details (${o.detail.length})`)}
                </button>
              )}
            </div>
            {canDelete && (
              <div className="mt-1 flex flex-wrap items-center justify-end gap-1 text-xs">
                {confirmId === e.id ? (
                  <>
                    <span className="mr-1 text-stone-500">{tr('Hapus catatan ini secara permanen?', 'Delete this entry permanently?')}</span>
                    <button type="button" className={`${tap} text-stone-600 hover:bg-stone-100`} onClick={() => setConfirmId(null)}>{tr('Batal', 'Cancel')}</button>
                    <button type="button" disabled={deleting} className={`${tap} bg-red-600 font-medium text-white hover:bg-red-700 disabled:opacity-50`} onClick={() => hapus(e.id)}>{tr('Hapus', 'Delete')}</button>
                  </>
                ) : (
                  <button type="button" className={`${tap} text-red-600 hover:bg-red-50`} onClick={() => setConfirmId(e.id)}>{tr('Hapus catatan', 'Delete entry')}</button>
                )}
              </div>
            )}
          </Card>
        )
      })}

      {!loading && hasMore && (
        <div className="flex justify-center pt-1">
          <Button variant="ghost" loading={loadingMore} onClick={muatLagi} className="border border-neutral-200">{tr('Muat lebih banyak', 'Load more')}</Button>
        </div>
      )}
    </div>
  )
}
