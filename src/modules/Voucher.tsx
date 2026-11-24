import { useEffect, useState } from 'react'
import { Ticket, Plus, TrashSimple, PencilSimple } from '@phosphor-icons/react'
import { supabase } from '../supabase'
import { toast } from '../toast'
import { useLang, type Lang } from '../i18n'
import { Button, Card, Input, Toggle, Skeleton, EmptyState } from '../ui'
import { ROOMS, roomName } from '../rooms'
import DateField from '../DateField'

/** Voucher / kode referral untuk tamu web. Owner + sales kelola (RLS); diskon sales dibatasi
 *  booking_setting.diskon_sales_maks oleh trigger DB. Setiap perubahan tercatat di Riwayat. */

type Voucher = {
  id: string; kode: string; jenis: 'persen' | 'nominal'; nilai: number
  berlaku_mulai: string; berlaku_sampai: string; kamar: string[] | null
  min_malam: number; kuota: number | null; maks_persen: number; aktif: boolean
  pesan_mulai: string | null; pesan_sampai: string | null; maks_per_tamu: number | null
  catatan: string | null; dibuat_oleh: string | null; terpakai: number
}
type Form = {
  id?: string; kode: string; jenis: 'persen' | 'nominal'; nilai: string
  berlaku_mulai: string; berlaku_sampai: string; kamar: string[]
  min_malam: string; kuota: string; catatan: string
  pesan_mulai: string; pesan_sampai: string; maks_per_tamu: string
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const tglL = (d: string, locale: string) => new Date(d + 'T00:00:00').toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
const rpL = (n: number, locale: string) => `Rp${Number(n).toLocaleString(locale)}`
// booking window is a moment in time: edited as WIB date+time, stored as timestamptz
const toWibInput = (ts: string | null) => (ts ? new Date(ts).toLocaleString('sv-SE', { timeZone: 'Asia/Jakarta' }).replace(' ', 'T').slice(0, 16) : '')
const fromWibInput = (v: string) => (v ? `${v}:00+07:00` : null)
const jamL = (ts: string, locale: string) => new Date(ts).toLocaleString(locale, { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const blank = (): Form => {
  const t = new Date()
  return { kode: '', jenis: 'persen', nilai: '', berlaku_mulai: ymd(t), berlaku_sampai: ymd(new Date(t.getTime() + 30 * 864e5)), kamar: [], min_malam: '1', kuota: '', catatan: '', pesan_mulai: '', pesan_sampai: '', maks_per_tamu: '' }
}

// [Indonesia, English]; error codes themselves are never translated
const ERR: Record<string, [string, string]> = {
  DISKON_MELEBIHI: ['Diskon melebihi batas peran Anda (maks {n}%).', 'Discount exceeds your role limit (max {n}%).'],
  '23505': ['Kode ini sudah digunakan oleh voucher lain.', 'This code is already used by another voucher.'],
  '23503': ['Voucher ini sudah digunakan pada reservasi sehingga tidak dapat dihapus. Silakan nonaktifkan saja.', 'This voucher has been used in a reservation and cannot be deleted. Deactivate it instead.'],
  '23514': ['Mohon periksa kembali isian: kode 3-30 huruf/angka/tanda minus, nilai > 0, persen maksimal 100, tanggal/jam selesai tidak sebelum mulai, maks per tamu minimal 1.', 'Please check the form again: code 3-30 letters/digits/hyphens, value > 0, percentage max 100, end date/time not before start, max per guest at least 1.'],
}
const errMsg = (e: { message?: string; code?: string; details?: string | null }, lang: Lang) => {
  const t = (ERR[e.message ?? ''] ?? ERR[e.code ?? ''])?.[lang === 'en' ? 1 : 0]
  return t ? t.replace('{n}', e.details ?? '') : e.message ?? (lang === 'en' ? 'Failed to save' : 'Gagal menyimpan')
}

export default function Voucher() {
  const { tr, lang, locale } = useLang()
  const tgl = (d: string) => tglL(d, locale)
  const rp = (n: number) => rpL(n, locale)
  const jam = (ts: string) => jamL(ts, locale)
  const [rows, setRows] = useState<Voucher[]>([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState<Form | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [cap, setCap] = useState<number | null>(null)

  const load = () =>
    supabase.rpc('voucher_list').then(({ data, error }) => {
      if (error) toast(error.message, 'err')
      else setRows(data as Voucher[])
      setLoading(false)
    })

  useEffect(() => {
    load()
    Promise.all([supabase.rpc('admin_role'), supabase.from('booking_setting').select('diskon_sales_maks').eq('id', 1).single()])
      .then(([r, s]) => setCap(r.data === 'owner' ? null : Number(s.data?.diskon_sales_maks ?? 10)))
  }, [])

  const save = async () => {
    if (!form) return
    const nilai = Number(form.nilai)
    if (!form.kode.trim() || !(nilai > 0)) return toast(tr('Mohon isi kode dan nilai diskon', 'Please enter the code and discount value'), 'err')
    setSaving(true)
    const row = {
      kode: form.kode.trim().toUpperCase(), jenis: form.jenis, nilai,
      berlaku_mulai: form.berlaku_mulai, berlaku_sampai: form.berlaku_sampai,
      kamar: form.kamar.length ? form.kamar : null,
      min_malam: Math.max(1, Number(form.min_malam) || 1),
      kuota: form.kuota ? Math.max(1, Number(form.kuota)) : null,
      pesan_mulai: fromWibInput(form.pesan_mulai), pesan_sampai: fromWibInput(form.pesan_sampai),
      maks_per_tamu: form.maks_per_tamu ? Math.max(1, Number(form.maks_per_tamu)) : null,
      catatan: form.catatan.trim() || null,
    }
    const { error } = form.id
      ? await supabase.from('voucher').update(row).eq('id', form.id)
      : await supabase.from('voucher').insert(row)
    setSaving(false)
    if (error) return toast(errMsg(error, lang), 'err')
    toast(form.id ? tr('Voucher diperbarui', 'Voucher updated') : tr('Voucher dibuat', 'Voucher created'))
    setForm(null)
    load()
  }

  const setAktif = async (v: Voucher, aktif: boolean) => {
    const { error } = await supabase.from('voucher').update({ aktif }).eq('id', v.id)
    if (error) return toast(errMsg(error, lang), 'err')
    setRows((rs) => rs.map((r) => (r.id === v.id ? { ...r, aktif } : r)))
  }

  const hapus = async (id: string) => {
    const { error } = await supabase.from('voucher').delete().eq('id', id)
    if (error) return toast(errMsg(error, lang), 'err')
    setConfirmId(null)
    setRows((rs) => rs.filter((r) => r.id !== id))
    toast(tr('Voucher dihapus', 'Voucher deleted'))
  }

  const edit = (v: Voucher) => setForm({
    id: v.id, kode: v.kode, jenis: v.jenis, nilai: String(v.nilai), berlaku_mulai: v.berlaku_mulai, berlaku_sampai: v.berlaku_sampai,
    kamar: v.kamar ?? [], min_malam: String(v.min_malam), kuota: v.kuota ? String(v.kuota) : '', catatan: v.catatan ?? '',
    pesan_mulai: toWibInput(v.pesan_mulai), pesan_sampai: toWibInput(v.pesan_sampai), maks_per_tamu: v.maks_per_tamu ? String(v.maks_per_tamu) : '',
  })

  if (loading)
    return <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-24 w-full" />)}</div>

  const today = ymd(new Date())
  const label = 'mb-1 block text-xs font-medium text-stone-500'

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-stone-500">
          {tr('Kode diskon untuk tamu yang memesan melalui website, berlaku pada tanggal menginap tertentu.', 'Discount codes for guests who book through the website, valid for specific stay dates.')}
          {cap != null && cap < 100 && <> {tr('Batas diskon Anda', 'Your discount limit')}: <b>{cap}%</b>.</>}
        </p>
        {!form && <Button onClick={() => setForm(blank())}><Plus size={16} /> {tr('Buat voucher', 'Create voucher')}</Button>}
      </div>

      {form && (
        <Card className="space-y-4 p-4">
          <p className="font-medium text-stone-800">{form.id ? tr(`Ubah ${form.kode}`, `Edit ${form.kode}`) : tr('Voucher baru', 'New voucher')}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label><span className={label}>{tr('Kode (dibagikan kepada tamu)', 'Code (shared with guests)')}</span>
              <Input value={form.kode} maxLength={30} placeholder="LOWSEASON10" className="uppercase tracking-wider"
                onChange={(e) => setForm({ ...form, kode: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '') })} /></label>
            <div>
              <span className={label}>{tr('Potongan', 'Discount')}</span>
              <div className="flex gap-2">
                <select value={form.jenis} onChange={(e) => setForm({ ...form, jenis: e.target.value as Form['jenis'] })}
                  className="rounded-lg border border-stone-200 bg-stone-50/50 px-2 text-sm">
                  <option value="persen">{tr('Persen (%)', 'Percentage (%)')}</option>
                  <option value="nominal">Rupiah (Rp)</option>
                </select>
                <Input type="number" min={1} max={form.jenis === 'persen' ? (cap ?? 100) : undefined} value={form.nilai}
                  placeholder={form.jenis === 'persen' ? '10' : '100000'} onChange={(e) => setForm({ ...form, nilai: e.target.value })} />
              </div>
            </div>
            <label><span className={label}>{tr('Berlaku untuk malam menginap mulai', 'Valid for stay nights from')}</span>
              <DateField value={form.berlaku_mulai} onChange={(v) => setForm({ ...form, berlaku_mulai: v, berlaku_sampai: form.berlaku_sampai < v ? v : form.berlaku_sampai })} /></label>
            <label><span className={label}>{tr('sampai', 'until')}</span>
              <DateField min={form.berlaku_mulai} value={form.berlaku_sampai} onChange={(v) => setForm({ ...form, berlaku_sampai: v })} /></label>
            <label><span className={label}>{tr('Minimal malam', 'Minimum nights')}</span>
              <Input type="number" min={1} value={form.min_malam} onChange={(e) => setForm({ ...form, min_malam: e.target.value })} /></label>
            <label><span className={label}>{tr('Total kuota pemakaian (kosong = tanpa batas)', 'Total usage quota (empty = unlimited)')}</span>
              <Input type="number" min={1} value={form.kuota} placeholder={tr('Tanpa batas', 'Unlimited')} onChange={(e) => setForm({ ...form, kuota: e.target.value })} /></label>
            <label><span className={label}>{tr('Dapat digunakan saat pemesanan mulai (WIB, kosong = sekarang)', 'Can be redeemed when booking from (WIB, empty = now)')}</span>
              <DateField withTime clearable placeholder={tr('Sekarang', 'Now')} value={form.pesan_mulai} onChange={(v) => setForm({ ...form, pesan_mulai: v })} /></label>
            <label><span className={label}>{tr('sampai (WIB, kosong = tanpa batas)', 'until (WIB, empty = unlimited)')}</span>
              <DateField withTime clearable placeholder={tr('Tanpa batas', 'Unlimited')} min={form.pesan_mulai || undefined} value={form.pesan_sampai} onChange={(v) => setForm({ ...form, pesan_sampai: v })} /></label>
            <label><span className={label}>{tr('Maks pemakaian per tamu (per nomor WhatsApp, kosong = bebas)', 'Max redemptions per guest (per WhatsApp number, empty = unrestricted)')}</span>
              <Input type="number" min={1} value={form.maks_per_tamu} placeholder={tr('Bebas', 'Unrestricted')} onChange={(e) => setForm({ ...form, maks_per_tamu: e.target.value })} /></label>
          </div>
          <div>
            <span className={label}>{tr('Tipe kamar (tidak ada yang dipilih = berlaku untuk semua kamar)', 'Room types (none selected = valid for all rooms)')}</span>
            <div className="flex flex-wrap gap-2">
              {ROOMS.map((r) => {
                const on = form.kamar.includes(r.code)
                return (
                  <button key={r.code} type="button"
                    onClick={() => setForm({ ...form, kamar: on ? form.kamar.filter((k) => k !== r.code) : [...form.kamar, r.code] })}
                    className={`rounded-lg px-3 py-1.5 text-xs ring-1 ${on ? 'bg-stone-900 text-white ring-stone-900' : 'text-stone-600 ring-stone-200 hover:bg-stone-50'}`}>
                    {r.name}
                  </button>
                )
              })}
            </div>
          </div>
          <label className="block"><span className={label}>{tr('Catatan internal (mis. untuk tamu grup X)', 'Internal notes (e.g. for group X guests)')}</span>
            <Input value={form.catatan} onChange={(e) => setForm({ ...form, catatan: e.target.value })} /></label>
          <p className="text-xs text-stone-400">{lang === 'en'
            ? <>Two separate periods: <b>stay nights</b> = the stay dates that receive the discount; <b>booking time</b> = when guests may use the code (e.g. a flash promotion on 1–7 Oct for November stays). The discount applies only to the room rate for nights within the period (not to add-ons). If a guest stays 3 nights and only 2 fall within the period, only those 2 nights are discounted.</>
            : <>Terdapat dua periode yang berbeda: <b>malam menginap</b> = tanggal menginap yang mendapat potongan; <b>saat pemesanan</b> = kapan tamu dapat menggunakan kode (mis. promo kilat 1–7 Okt untuk menginap bulan November). Potongan hanya berlaku untuk tarif kamar pada malam yang termasuk dalam periode (tidak untuk add-on). Jika tamu menginap 3 malam dan hanya 2 malam yang termasuk dalam periode, maka hanya 2 malam tersebut yang mendapat potongan.</>}</p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setForm(null)}>{tr('Batal', 'Cancel')}</Button>
            <Button onClick={save} loading={saving}>{form.id ? tr('Simpan', 'Save') : tr('Buat voucher', 'Create voucher')}</Button>
          </div>
        </Card>
      )}

      {!rows.length && !form && (
        <EmptyState icon={<Ticket size={40} />} title={tr('Belum ada voucher', 'No vouchers yet')} hint={tr('Buat kode diskon untuk tanggal yang sepi, lalu bagikan kepada tamu. Tamu memasukkan kode saat membayar online.', 'Create a discount code for quiet dates, then share it with guests. Guests enter the code when paying online.')} />
      )}

      {rows.map((v) => {
        const lewat = v.berlaku_sampai < today
        const habis = v.kuota != null && v.terpakai >= v.kuota
        const now = Date.now()
        const belumMulai = !!v.pesan_mulai && now < new Date(v.pesan_mulai).getTime()
        const tutup = !!v.pesan_sampai && now >= new Date(v.pesan_sampai).getTime()
        const statusKey = !v.aktif ? 'off' : lewat ? 'lewat' : tutup ? 'tutup' : habis ? 'habis' : belumMulai ? 'belum' : 'on'
        const status = ({
          off: tr('Nonaktif', 'Inactive'), lewat: tr('Periode berakhir', 'Period ended'), tutup: tr('Masa pemesanan berakhir', 'Booking period ended'),
          habis: tr('Kuota habis', 'Quota exhausted'), belum: tr('Belum dimulai', 'Not started'), on: tr('Aktif', 'Active'),
        })[statusKey]
        return (
          <Card key={v.id} className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-base font-semibold tracking-wider text-stone-900">{v.kode}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${statusKey === 'on' ? 'bg-emerald-50 text-emerald-700' : 'bg-stone-100 text-stone-500'}`}>{status}</span>
                </div>
                <p className="mt-1 text-sm text-stone-700">
                  {v.jenis === 'persen' ? `${v.nilai}%` : rp(v.nilai)} · {tr('malam', 'nights')} {tgl(v.berlaku_mulai)} – {tgl(v.berlaku_sampai)}
                  {v.min_malam > 1 && ` · min ${v.min_malam} ${tr('malam', 'nights')}`}
                </p>
                {(v.pesan_mulai || v.pesan_sampai || v.maks_per_tamu) && (
                  <p className="text-xs text-stone-500">
                    {(v.pesan_mulai || v.pesan_sampai) && `${tr('Pemesanan', 'Booking')} ${v.pesan_mulai ? jam(v.pesan_mulai) : tr('sekarang', 'now')} – ${v.pesan_sampai ? jam(v.pesan_sampai) : tr('seterusnya', 'onwards')}`}
                    {(v.pesan_mulai || v.pesan_sampai) && v.maks_per_tamu ? ' · ' : ''}
                    {v.maks_per_tamu && tr(`maks ${v.maks_per_tamu}× per tamu`, `max ${v.maks_per_tamu}× per guest`)}
                  </p>
                )}
                <p className="text-xs text-stone-400">
                  {v.kamar?.length && v.kamar.length < ROOMS.length ? v.kamar.map(roomName).join(', ') : tr('Semua kamar', 'All rooms')}
                  {' · '}{tr('terpakai', 'used')} {v.terpakai}{v.kuota != null ? `/${v.kuota}` : ''}
                  {v.dibuat_oleh && ` · ${tr('dibuat oleh', 'created by')} ${v.dibuat_oleh.split('@')[0]}`}
                  {v.catatan && ` · ${v.catatan}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Toggle checked={v.aktif} onChange={(a) => setAktif(v, a)} />
                <Button variant="ghost" className="px-2 py-1" aria-label={tr('Ubah', 'Edit')} onClick={() => edit(v)}><PencilSimple size={15} /></Button>
                {confirmId === v.id ? (
                  <>
                    <Button variant="ghost" className="px-2 py-1" onClick={() => setConfirmId(null)}>{tr('Batal', 'Cancel')}</Button>
                    <button type="button" className="rounded-md bg-red-600 px-2 py-1 text-xs font-medium text-white" onClick={() => hapus(v.id)}>{tr('Hapus', 'Delete')}</button>
                  </>
                ) : (
                  <Button variant="ghost" className="px-2 py-1 text-red-600" aria-label={tr('Hapus', 'Delete')} onClick={() => setConfirmId(v.id)}><TrashSimple size={15} /></Button>
                )}
              </div>
            </div>
          </Card>
        )
      })}
    </div>
  )
}
