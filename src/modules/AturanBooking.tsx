import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { toast } from '../toast'
import { Button, Card, Input, Toggle } from '../ui'
import { useLang } from '../i18n'

type Setting = {
  jam_checkin: string; jam_checkout: string; batas_jam_hari_ini: string; jam_no_show: string
  jendela_bulan: number; advance_notice_hari: number; min_malam: number; maks_malam: number
  hold_web_menit: number; link_sales_jam: number
  kapasitas_kamar: number; extra_bed_maks: number; deposit_nominal: number; diskon_sales_maks: number
  pajak_persen: number; pajak_termasuk: boolean; kebijakan_pembatalan: string | null
}
type Addon = {
  kode: string; nama: string; harga: number; satuan: string; per_malam: boolean; maks: number; aktif: boolean; urutan: number
  kuota_harian: number | null // units per day for the whole resort, first come first served; null = no limit
  min_hari_sebelum: number    // must be booked at least this many days before check-in; 0 = no limit
}

type Pair = [string, string]
const FIELDS: { key: keyof Setting; label: Pair; type: 'time' | 'number'; min?: number; max?: number; hint?: Pair }[] = [
  { key: 'jam_checkin', label: ['Jam check-in', 'Check-in time'], type: 'time' },
  { key: 'jam_checkout', label: ['Jam check-out', 'Check-out time'], type: 'time' },
  { key: 'batas_jam_hari_ini', label: ['Batas waktu pemesanan untuk check-in hari ini', 'Booking cut-off for same-day check-in'], type: 'time' },
  { key: 'jam_no_show', label: ['Batas jam no-show', 'No-show cut-off time'], type: 'time' },
  { key: 'jendela_bulan', label: ['Booking website hingga (bulan ke depan)', 'Website booking window (months ahead)'], type: 'number', min: 1, max: 12, hint: ['Lebih dari batas ini melalui sales', 'Beyond this, bookings go through sales'] },
  { key: 'advance_notice_hari', label: ['Minimum lead time (H-, hari)', 'Minimum lead time (days before arrival)'], type: 'number', min: 0, max: 7 },
  { key: 'min_malam', label: ['Minimal menginap (malam)', 'Minimum stay (nights)'], type: 'number', min: 1, max: 30 },
  { key: 'maks_malam', label: ['Maksimal menginap (malam)', 'Maximum stay (nights)'], type: 'number', min: 1, max: 30 },
  { key: 'hold_web_menit', label: ['Masa penahanan kamar di website (menit)', 'Website room hold (minutes)'], type: 'number', min: 15, max: 60 },
  { key: 'link_sales_jam', label: ['Masa berlaku tautan pembayaran sales (jam)', 'Sales payment link validity (hours)'], type: 'number', min: 1, max: 72 },
  { key: 'kapasitas_kamar', label: ['Kapasitas per kamar (tamu)', 'Capacity per room (guests)'], type: 'number', min: 1, max: 10 },
  { key: 'extra_bed_maks', label: ['Maksimal extra bed per kamar', 'Maximum extra beds per room'], type: 'number', min: 0, max: 5 },
  { key: 'deposit_nominal', label: ['Deposit check-in (Rp)', 'Check-in deposit (Rp)'], type: 'number', min: 0 },
  { key: 'diskon_sales_maks', label: ['Diskon maksimal sales (%)', 'Maximum sales discount (%)'], type: 'number', min: 0, max: 100 },
  { key: 'pajak_persen', label: ['Pajak & service (%)', 'Tax & service charge (%)'], type: 'number', min: 0, max: 100 },
]

const slug = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')

/** Aturan booking + harga add-on. Tulis: owner + sales (RLS); batas diskon sales hanya owner (trigger DB). */
export default function AturanBooking() {
  const { tr, lang } = useLang()
  const L = (p: Pair) => p[lang === 'en' ? 1 : 0]
  const [s, setS] = useState<Setting | null>(null)
  const [orig, setOrig] = useState('')
  const [saving, setSaving] = useState(false)
  const [addons, setAddons] = useState<Addon[]>([])
  const [baru, setBaru] = useState({ nama: '', harga: '', satuan: '' })

  async function load() {
    const [st, ad] = await Promise.all([
      supabase.from('booking_setting').select('*').eq('id', 1).single(),
      supabase.from('addon').select('*').order('urutan'),
    ])
    if (st.error) toast(st.error.message, 'err')
    else { setS(st.data as Setting); setOrig(JSON.stringify(st.data)) }
    if (ad.error) toast(ad.error.message, 'err')
    else setAddons(ad.data as Addon[])
  }
  useEffect(() => { load() }, [])

  async function saveSetting() {
    if (!s) return
    setSaving(true)
    const patch = Object.fromEntries(FIELDS.map((f) => [f.key, s[f.key]]).concat([
      ['pajak_termasuk', s.pajak_termasuk], ['kebijakan_pembatalan', s.kebijakan_pembatalan],
    ]))
    const { error } = await supabase.from('booking_setting').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', 1)
    setSaving(false)
    if (error) return toast(error.message === 'HANYA_OWNER_DISKON' ? tr('Batas diskon sales hanya dapat diubah oleh owner.', 'Only the owner can change the sales discount limit.') : error.message, 'err')
    toast(tr('Aturan booking disimpan', 'Booking rules saved')); load()
  }

  async function saveAddon(a: Addon) {
    if (a.kuota_harian !== null && (!Number.isInteger(a.kuota_harian) || a.kuota_harian < 1))
      return toast(tr(`${a.nama}: kuota harian harus bilangan bulat minimal 1, atau kosongkan jika tanpa batas.`, `${a.nama}: the daily quota must be a whole number of at least 1, or left empty for no limit.`), 'err')
    if (!Number.isInteger(a.min_hari_sebelum) || a.min_hari_sebelum < 0 || a.min_hari_sebelum > 30)
      return toast(tr(`${a.nama}: minimum lead time (H-) harus antara 0 dan 30 hari.`, `${a.nama}: the minimum lead time must be between 0 and 30 days.`), 'err')
    const { error } = await supabase.from('addon').update({
      nama: a.nama, harga: a.harga, satuan: a.satuan, per_malam: a.per_malam, maks: a.maks, aktif: a.aktif,
      kuota_harian: a.kuota_harian, min_hari_sebelum: a.min_hari_sebelum,
    }).eq('kode', a.kode)
    if (error) return toast(error.message, 'err')
    toast(tr(`${a.nama} disimpan`, `${a.nama} saved`))
  }

  async function addAddon() {
    const harga = Number(baru.harga.replace(/\D/g, ''))
    if (!baru.nama.trim() || !harga) return toast(tr('Isi nama dan harga add-on', 'Enter the add-on name and price'), 'err')
    const { error } = await supabase.from('addon').insert({
      kode: slug(baru.nama), nama: baru.nama.trim(), harga, satuan: baru.satuan.trim(), urutan: addons.length + 1,
    })
    if (error) return toast(error.message, 'err')
    setBaru({ nama: '', harga: '', satuan: '' }); toast(tr('Add-on ditambahkan', 'Add-on added')); load()
  }

  const setA = (kode: string, patch: Partial<Addon>) => setAddons((list) => list.map((a) => (a.kode === kode ? { ...a, ...patch } : a)))
  const dirty = s && JSON.stringify(s) !== orig

  if (!s) return null
  return (
    <div className="space-y-4">
      <Card className="p-4">
        <h3 className="mb-1 text-sm font-semibold text-stone-900">{tr('Aturan booking', 'Booking rules')}</h3>
        <p className="mb-3 text-xs text-stone-500">{tr('Digunakan oleh checkout website, tautan pembayaran sales, dan front office.', 'Used by the website checkout, sales payment links and the front office.')}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {FIELDS.map((f) => (
            <label key={f.key} className="text-xs text-stone-500">
              {L(f.label)}{f.hint && <span className="text-stone-400"> · {L(f.hint)}</span>}
              <Input className="mt-1" type={f.type} min={f.min} max={f.max}
                value={f.type === 'time' ? String(s[f.key]).slice(0, 5) : String(s[f.key])}
                onChange={(e) => setS({ ...s, [f.key]: f.type === 'time' ? e.target.value : Number(e.target.value) })} />
            </label>
          ))}
          <label className="flex items-center justify-between gap-3 text-xs text-stone-500 sm:col-span-2">
            <span>{tr('Harga di Pricelist sudah termasuk pajak & service', 'Pricelist rates include tax & service charge')}<span className="block text-stone-400">{tr('Nonaktif = pajak ditambahkan di atas harga kamar dan add-on', 'Off = tax is added on top of the room rate and add-ons')}</span></span>
            <Toggle checked={s.pajak_termasuk} onChange={(v) => setS({ ...s, pajak_termasuk: v })} />
          </label>
          <label className="text-xs text-stone-500 sm:col-span-2">{tr('Kebijakan pembatalan (tampil di checkout)', 'Cancellation policy (shown at checkout)')}
            <textarea value={s.kebijakan_pembatalan ?? ''} onChange={(e) => setS({ ...s, kebijakan_pembatalan: e.target.value })}
              className="mt-1 min-h-20 w-full rounded-lg px-3 py-2 text-sm text-stone-800 ring-1 ring-stone-200" />
          </label>
        </div>
        <div className="mt-3 flex justify-end"><Button onClick={saveSetting} loading={saving} disabled={!dirty}>{tr('Simpan aturan', 'Save rules')}</Button></div>
      </Card>

      <Card className="p-4">
        <h3 className="mb-1 text-sm font-semibold text-stone-900">{tr('Add-on', 'Add-ons')}</h3>
        <p className="mb-3 text-xs text-stone-500">{tr('Harga dan satuan tampil di formulir permintaan website dan dibayar pada checkout online. "Per malam" dikalikan jumlah malam.', 'Price and unit appear in the website request form and are paid at online checkout. "Per night" is multiplied by the number of nights.')}</p>
        <div className="divide-y divide-stone-100 rounded-lg ring-1 ring-stone-100">
          {addons.map((a) => (
            <div key={a.kode} className={`space-y-2 px-3 py-2 ${a.aktif ? '' : 'opacity-50'}`}>
              <div className="grid items-center gap-2 sm:grid-cols-[1fr_120px_90px_auto_60px_auto_auto]">
                <Input value={a.nama} onChange={(e) => setA(a.kode, { nama: e.target.value })} />
                <Input inputMode="numeric" value={String(a.harga)} onChange={(e) => setA(a.kode, { harga: Number(e.target.value.replace(/\D/g, '')) || 0 })} />
                <Input placeholder={tr('Satuan', 'Unit')} value={a.satuan} onChange={(e) => setA(a.kode, { satuan: e.target.value })} />
                <label className="flex min-h-11 items-center gap-1.5 text-xs text-stone-500 md:min-h-0"><input type="checkbox" checked={a.per_malam} onChange={(e) => setA(a.kode, { per_malam: e.target.checked })} /> {tr('per malam', 'per night')}</label>
                <Input type="number" min={1} max={50} title={tr('Maksimal per pesanan', 'Maximum per booking')} value={a.maks} onChange={(e) => setA(a.kode, { maks: Math.max(1, Number(e.target.value) || 1) })} />
                <label className="flex min-h-11 items-center gap-1.5 text-xs text-stone-500 md:min-h-0"><Toggle checked={a.aktif} onChange={(v) => setA(a.kode, { aktif: v })} /> {tr('aktif', 'active')}</label>
                <Button variant="ghost" onClick={() => saveAddon(a)}>{tr('Simpan', 'Save')}</Button>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="text-xs text-stone-500">{tr('Kuota harian (seluruh resort)', 'Daily quota (whole resort)')}
                  <Input className="mt-1" type="number" inputMode="numeric" min={1} step={1} placeholder={tr('Tanpa batas', 'No limit')}
                    value={a.kuota_harian ?? ''}
                    onChange={(e) => setA(a.kode, { kuota_harian: e.target.value === '' ? null : Number(e.target.value) })} />
                  <span className="mt-0.5 block text-[11px] text-stone-400">{tr('Kosong = tanpa batas. Berlaku prinsip siapa cepat, dia dapat.', 'Empty = no limit. First come, first served.')}</span>
                </label>
                <label className="text-xs text-stone-500">{tr('Minimum lead time (H-)', 'Minimum lead time (days before arrival)')}
                  <Input className="mt-1" type="number" inputMode="numeric" min={0} max={30} step={1}
                    value={a.min_hari_sebelum}
                    onChange={(e) => setA(a.kode, { min_hari_sebelum: e.target.value === '' ? 0 : Number(e.target.value) })} />
                  <span className="mt-0.5 block text-[11px] text-stone-400">{tr('0 = tanpa batas. Contoh: 2 = paling lambat dipesan 2 hari sebelum check-in.', '0 = no limit. Example: 2 = must be booked at least 2 days before check-in.')}</span>
                </label>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_140px_120px_auto]">
          <Input placeholder={tr('Nama add-on baru', 'New add-on name')} value={baru.nama} onChange={(e) => setBaru({ ...baru, nama: e.target.value })} />
          <Input placeholder={tr('Harga', 'Price')} inputMode="numeric" value={baru.harga} onChange={(e) => setBaru({ ...baru, harga: e.target.value })} />
          <Input placeholder={tr('Satuan', 'Unit')} value={baru.satuan} onChange={(e) => setBaru({ ...baru, satuan: e.target.value })} />
          <Button onClick={addAddon}>{tr('Tambah', 'Add')}</Button>
        </div>
        <p className="mt-2 text-[11px] text-stone-400">{tr('Add-on baru hanya muncul di daftar permintaan website jika namanya juga ada di pilihan permintaan website; di checkout online langsung muncul.', 'A new add-on only appears in the website request list if its name also exists among the website request options; it shows up immediately at online checkout.')}</p>
      </Card>
    </div>
  )
}
