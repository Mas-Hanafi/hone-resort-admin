import { useEffect, useState } from 'react'
import { Ticket } from '@phosphor-icons/react'
import { useLang } from '../../i18n'
import { supabase } from '../../supabase'
import { toast } from '../../toast'
import { Button, Input } from '../../ui'
import { formatDateId } from './helpers'
import { ROOMS } from '../../rooms'

/** Kalender side panel section replacing rule-set: a direct discount on the selected dates (every
 *  guest sees it, saved with the panel's Simpan) or a voucher code created for exactly this
 *  selection (dates window + room types), saved on its own. Sales are capped by the DB. */

export type DiskonMode = 'none' | 'diskon' | 'voucher'
type VoucherRow = { kode: string; jenis: 'persen' | 'nominal'; nilai: number; berlaku_mulai: string; berlaku_sampai: string; kamar: string[] | null; aktif: boolean; kuota: number | null; terpakai: number }

const rp = (n: number, locale: string) => `Rp${Number(n).toLocaleString(locale)}`

export default function DiskonVoucher({
  mode, onMode, diskon, onDiskon, mixed, cap, readOnly, dates, rooms, roomName,
}: {
  mode: DiskonMode
  onMode: (m: DiskonMode) => void
  diskon: string
  onDiskon: (v: string) => void
  mixed: boolean
  cap: number                  // max % for this user (sales cap, 99 for the owner)
  readOnly: boolean
  dates: string[]              // selected dates, sorted
  rooms: string[]              // selected room codes
  roomName: (code: string) => string
}) {
  const { tr, locale } = useLang()
  const [vouchers, setVouchers] = useState<VoucherRow[]>([])
  const [kode, setKode] = useState('')
  const [jenis, setJenis] = useState<'persen' | 'nominal'>('persen')
  const [nilai, setNilai] = useState('')
  const [kuota, setKuota] = useState('')
  const [saving, setSaving] = useState(false)

  const load = () => supabase.rpc('voucher_list').then(({ data }) => setVouchers((data as VoucherRow[]) ?? []))
  useEffect(() => { load() }, [])

  const from = dates[0], to = dates[dates.length - 1]
  const overlapping = vouchers.filter((v) => v.aktif && v.berlaku_mulai <= to && v.berlaku_sampai >= from
    && (!v.kamar?.length || v.kamar.some((k) => rooms.includes(k))))

  const buatVoucher = async () => {
    const n = Number(nilai)
    if (!kode.trim() || !(n > 0)) return toast(tr('Isi kode dan nilai voucher', 'Enter the voucher code and value'), 'err')
    if (jenis === 'persen' && n > cap) return toast(tr(`Maksimal ${cap}% untuk peran Anda`, `Maximum ${cap}% for your role`), 'err')
    setSaving(true)
    const { error } = await supabase.from('voucher').insert({
      kode: kode.trim().toUpperCase(), jenis, nilai: n, berlaku_mulai: from, berlaku_sampai: to,
      kamar: rooms.length >= ROOMS.length ? null : rooms, kuota: kuota ? Math.max(1, Number(kuota)) : null,
    })
    setSaving(false)
    if (error) {
      const msg = error.code === '23505' ? tr('Kode ini sudah dipakai voucher lain.', 'This code is already used by another voucher.')
        : error.message === 'DISKON_MELEBIHI' ? tr(`Maksimal ${error.details ?? cap}% untuk peran Anda.`, `Maximum ${error.details ?? cap}% for your role.`) : error.message
      return toast(msg, 'err')
    }
    toast(tr(`Voucher ${kode.trim().toUpperCase()} dibuat`, `Voucher ${kode.trim().toUpperCase()} created`))
    setKode(''); setNilai(''); setKuota('')
    load()
  }

  const opt = (m: DiskonMode, label: string) => (
    <button key={m} type="button" disabled={readOnly} onClick={() => onMode(m)}
      className={`flex-1 py-1.5 text-xs font-medium ${mode === m ? 'bg-stone-900 text-white' : 'text-stone-500 hover:bg-stone-50'}`}>{label}</button>
  )

  return (
    <div className="space-y-2">
      <div className="flex overflow-hidden rounded-lg ring-1 ring-stone-200">
        {opt('none', tr('Tanpa diskon', 'No discount'))}
        {opt('diskon', tr('Diskon %', 'Discount %'))}
        {opt('voucher', tr('Kode voucher', 'Voucher code'))}
      </div>

      {mode === 'diskon' && (
        <div>
          <div className="flex items-center gap-2">
            <Input disabled={readOnly} type="number" min={1} max={cap} className="w-24" placeholder={mixed ? tr('Campuran', 'Mixed') : '10'}
              value={diskon} onChange={(e) => onDiskon(e.target.value)} />
            <span className="text-sm text-stone-500">% · {tr('maks', 'max')} {cap}%</span>
          </div>
          <p className="mt-1 text-xs text-stone-400">{tr('Berlaku untuk semua tamu pada tanggal dan tipe kamar terpilih. Di website tampil sebagai harga coret. Klik Simpan.', 'Applies to all guests on the selected dates and room types. Shown on the website as a strike-through rate. Click Save.')}</p>
        </div>
      )}

      {mode === 'none' && <p className="text-xs text-stone-400">{tr('Harga normal. Pilih ini lalu Simpan untuk menghapus diskon pada tanggal terpilih.', 'Regular rate. Choose this and Save to remove the discount on the selected dates.')}</p>}

      {mode === 'voucher' && (
        <div className="space-y-2 rounded-lg bg-stone-50 p-2.5">
          <Input disabled={readOnly} value={kode} maxLength={30} placeholder={tr('Kode, mis. LOWOKT10', 'Code, e.g. LOWOKT10')} className="uppercase tracking-wider"
            onChange={(e) => setKode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))} />
          <div className="flex gap-2">
            <select disabled={readOnly} value={jenis} onChange={(e) => setJenis(e.target.value as 'persen' | 'nominal')}
              className="rounded-lg border border-stone-200 bg-white px-2 text-sm">
              <option value="persen">%</option>
              <option value="nominal">Rp</option>
            </select>
            <Input disabled={readOnly} type="number" min={1} value={nilai} placeholder={jenis === 'persen' ? `${tr('maks', 'max')} ${cap}` : '100000'} onChange={(e) => setNilai(e.target.value)} />
            <Input disabled={readOnly} type="number" min={1} value={kuota} placeholder={tr('Kuota', 'Quota')} className="w-24" onChange={(e) => setKuota(e.target.value)} />
          </div>
          <p className="text-xs text-stone-500">
            {tr('Berlaku malam', 'Valid for nights')} {from && formatDateId(from, locale)}{to !== from && ` – ${formatDateId(to, locale)}`} ·{' '}
            {rooms.length >= ROOMS.length ? tr('semua kamar', 'all room types') : rooms.map(roomName).join(', ')}
          </p>
          {!readOnly && <Button className="w-full" loading={saving} onClick={buatVoucher}><Ticket size={15} /> {tr('Buat voucher', 'Create voucher')}</Button>}
        </div>
      )}

      {overlapping.length > 0 && (
        <div className="text-xs text-stone-500">
          <span className="font-medium text-stone-600">{tr('Voucher aktif pada tanggal ini:', 'Active vouchers on these dates:')}</span>
          <ul className="mt-1 space-y-0.5">
            {overlapping.map((v) => (
              <li key={v.kode}>
                <span className="font-mono font-semibold text-stone-800">{v.kode}</span> · {v.jenis === 'persen' ? `${v.nilai}%` : rp(v.nilai, locale)}
                {' · '}{tr('terpakai', 'used')} {v.terpakai}{v.kuota != null ? `/${v.kuota}` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
