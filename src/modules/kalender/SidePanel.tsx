import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { CaretRight, X } from '@phosphor-icons/react'
import { useLang } from '../../i18n'
import type { BookingSetting, CalendarCell, CalendarSaveSet, CellKey, Role } from './types'
import DiskonVoucher, { type DiskonMode } from './DiskonVoucher'
import {
  dowShort, cellKey, formatDateId, formatFullRupiah, previewEffectivePrice, priceRangeLabel,
} from './helpers'
import { Button, Input } from '../../ui'
import { toast } from '../../toast'
import type { ROOMS } from '../Inventori'

type Common<T> = T | 'mixed'
function commonValue<T>(cells: CalendarCell[], get: (c: CalendarCell) => T): Common<T> {
  if (!cells.length) return 'mixed'
  const first = get(cells[0])
  for (const c of cells.slice(1)) if (get(c) !== first) return 'mixed'
  return first
}

export default function SidePanel({
  selectedKeys, cellsMap, visibleCells, bookingSetting, rooms, units, role, saving,
  onClose, onSave, onReset, onGotoHarga,
}: {
  selectedKeys: Set<CellKey>
  cellsMap: Map<CellKey, CalendarCell>
  visibleCells: CalendarCell[]
  bookingSetting: BookingSetting | null
  rooms: readonly (typeof ROOMS)[number][]
  units: Record<string, number>
  role: Role
  saving: boolean
  onClose: () => void
  onSave: (set: CalendarSaveSet, days: number[]) => void
  onReset: (days: number[]) => void
  onGotoHarga: () => void
}) {
  const { tr, lang, locale } = useLang()
  const readOnly = role !== 'owner' && role !== 'sales'
  const keys = useMemo(() => [...selectedKeys], [selectedKeys])
  const dateSet = useMemo(() => new Set(keys.map((k) => k.split('|')[0])), [keys])
  const roomSet = useMemo(() => new Set(keys.map((k) => k.split('|')[1])), [keys])
  const maxUnit = useMemo(() => {
    const vals = [...roomSet].map((r) => units[r]).filter((n): n is number => n != null)
    return vals.length ? Math.min(...vals) : undefined
  }, [roomSet, units])
  const dates = useMemo(() => [...dateSet].sort(), [dateSet])
  const selCells = useMemo(() => keys.map((k) => cellsMap.get(k)).filter((c): c is CalendarCell => !!c), [keys, cellsMap])

  const [touched, setTouched] = useState<Set<string>>(new Set())
  const touch = (k: string) => setTouched((t) => new Set(t).add(k))

  const cStopSell = commonValue(selCells, (c) => c.stop_sell)
  const cAllotment = commonValue(selCells, (c) => c.jatah)
  const cHarga = commonValue(selCells, (c) => c.harga_manual)
  const cDiskon = commonValue(selCells, (c) => c.diskon_persen)
  const cMinMalam = commonValue(selCells, (c) => c.min_malam)
  const cTutupIn = commonValue(selCells, (c) => c.tutup_checkin)
  const cTutupOut = commonValue(selCells, (c) => c.tutup_checkout)
  const cCatatan = commonValue(selCells, (c) => c.catatan)

  const [stopSell, setStopSell] = useState(false)
  const [allotmentMode, setAllotmentMode] = useState<'default' | 'custom'>('default')
  const [allotmentValue, setAllotmentValue] = useState('')
  const [hargaMode, setHargaMode] = useState<'default' | 'manual'>('default')
  const [hargaValue, setHargaValue] = useState('')
  const [diskonMode, setDiskonMode] = useState<DiskonMode>('none')
  const [diskon, setDiskon] = useState('')
  const [minMalam, setMinMalam] = useState('')
  const [tutupIn, setTutupIn] = useState(false)
  const [tutupOut, setTutupOut] = useState(false)
  const [catatan, setCatatan] = useState('')
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6])

  useEffect(() => {
    setTouched(new Set())
    setStopSell(cStopSell === true)
    setAllotmentMode(cAllotment !== 'mixed' && cAllotment != null ? 'custom' : 'default')
    setAllotmentValue(cAllotment !== 'mixed' && cAllotment != null ? String(cAllotment) : '')
    setHargaMode(cHarga !== 'mixed' && cHarga != null ? 'manual' : 'default')
    setHargaValue(cHarga !== 'mixed' && cHarga != null ? String(cHarga) : '')
    setDiskonMode(cDiskon !== 'mixed' && cDiskon ? 'diskon' : 'none')
    setDiskon(cDiskon !== 'mixed' && cDiskon ? String(Number(cDiskon)) : '')
    setMinMalam(cMinMalam !== 'mixed' && cMinMalam != null ? String(cMinMalam) : '')
    setTutupIn(cTutupIn === true)
    setTutupOut(cTutupOut === true)
    setCatatan(cCatatan !== 'mixed' && cCatatan ? cCatatan : '')
    setDays([0, 1, 2, 3, 4, 5, 6])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys.join(',')])

  const activeBookings = selCells.filter((c) => c.jumlah_booking > 0).length

  const firstDate = dates[0]
  const diskonCap = role === 'owner' ? 99 : Number(bookingSetting?.diskon_sales_maks ?? 10)
  const diskonNow = touched.has('diskon')
    ? (diskonMode === 'diskon' ? Number(diskon) || null : diskonMode === 'none' ? null : null)
    : null
  const preview = [...roomSet].map((room) => {
    const cell = firstDate ? cellsMap.get(cellKey(firstDate, room)) : undefined
    const manual = hargaMode === 'manual' && hargaValue ? Number(hargaValue) : null
    const normal = manual ?? (hargaMode === 'default' && touched.has('harga') ? cell?.harga_dasar ?? null : cell?.harga_normal ?? null)
    const pct = touched.has('diskon') ? diskonNow : cell?.diskon_persen ?? null
    const price = previewEffectivePrice(null, normal, pct, bookingSetting?.pembulatan ?? 1)
    return { room, name: rooms.find((r) => r.code === room)?.name ?? room, price, normal: pct ? normal : null, pct }
  })

  const buildSet = (): CalendarSaveSet => {
    const set: CalendarSaveSet = {}
    if (touched.has('stopSell')) set.stop_sell = stopSell
    if (touched.has('allotment')) set.allotment = allotmentMode === 'default' ? null : Math.max(0, Math.floor(Number(allotmentValue) || 0))
    if (touched.has('harga')) set.harga = hargaMode === 'default' ? null : Math.max(0, Math.floor(Number(hargaValue) || 0))
    if (touched.has('diskon') && diskonMode !== 'voucher') set.diskon_persen = diskonMode === 'diskon' ? Math.min(diskonCap, Math.max(0, Number(diskon) || 0)) || null : null
    if (touched.has('minMalam')) set.min_malam = minMalam === '' ? null : Math.max(1, Math.floor(Number(minMalam)))
    if (touched.has('tutupIn')) set.tutup_checkin = tutupIn
    if (touched.has('tutupOut')) set.tutup_checkout = tutupOut
    if (touched.has('catatan')) set.catatan = catatan
    return set
  }
  const dirty = touched.size > 0
  const daysOut = days.length === 7 ? [] : days
  // "Manual" with an empty box would save Rp0 / jatah 0; stop that before it reaches the DB
  const save = () => {
    if (touched.has('harga') && hargaMode === 'manual' && !(Number(hargaValue) > 0)) return toast(tr('Isi harga manual (lebih dari Rp0) atau pilih "Ikuti harga standar"', 'Enter a manual rate (above Rp0) or choose "Follow base rate"'), 'err')
    if (touched.has('allotment') && allotmentMode === 'custom' && allotmentValue === '') return toast(tr('Isi jumlah jatah atau pilih "Ikuti default"', 'Enter an allotment or choose "Follow default"'), 'err')
    if (!days.length) return toast(tr('Pilih minimal satu hari pada Filter hari', 'Select at least one day in Day filter'), 'err')
    onSave(buildSet(), daysOut)
  }
  const reset = () => {
    if (!days.length) return toast(tr('Pilih minimal satu hari pada Filter hari', 'Select at least one day in Day filter'), 'err')
    if (confirm(tr('Kembalikan harga, diskon, minimum menginap, serta penutupan check-in/check-out ke default untuk tanggal terpilih? Jatah dan status jual tidak berubah.', 'Reset rate, discount, minimum stay and closed to arrival/departure to defaults for the selected dates? Allotment and sell status stay unchanged.'))) onReset(daysOut)
  }

  if (!keys.length) {
    return (
      <div className="w-full shrink-0 space-y-2 lg:w-[360px]">
        <SummaryRow label={tr('Harga', 'Rate')} value={priceRangeLabel(visibleCells, tr, locale)} onClick={onGotoHarga} />
        <SummaryRow label={tr('Diskon aktif', 'Active discounts')} value={(() => { const n = visibleCells.filter((c) => c.diskon_persen).length; return n ? tr(`${n} tanggal × kamar sedang diskon`, `${n} date × room cells discounted`) : tr('Tidak ada', 'None') })()} />
        <SummaryRow
          label={tr('Ketersediaan', 'Availability')}
          value={bookingSetting ? tr(`${bookingSetting.min_malam}–${bookingSetting.maks_malam} malam · pemberitahuan ${bookingSetting.advance_notice_hari === 0 ? 'hari yang sama' : bookingSetting.advance_notice_hari + ' hari'} · jendela ${bookingSetting.jendela_bulan} bulan`, `${bookingSetting.min_malam}–${bookingSetting.maks_malam} nights · advance notice ${bookingSetting.advance_notice_hari === 0 ? 'same day' : bookingSetting.advance_notice_hari + (bookingSetting.advance_notice_hari === 1 ? ' day' : ' days')} · booking window ${bookingSetting.jendela_bulan} months`) : tr('Memuat…', 'Loading…')}
        />
        <SummaryRow label={tr('Pembatalan', 'Cancellation')} value={bookingSetting?.kebijakan_pembatalan?.slice(0, 80) || tr('Belum diisi', 'Not set')} />
      </div>
    )
  }

  return (
    <div className="w-full shrink-0 space-y-4 rounded-2xl bg-white p-4 ring-1 ring-stone-200 lg:w-[360px]">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-sm font-semibold text-stone-800">{dates.length} {tr('malam', dates.length === 1 ? 'night' : 'nights')} · {roomSet.size} {tr('tipe kamar', roomSet.size === 1 ? 'room type' : 'room types')}</div>
          <div className="text-xs text-stone-400">{dates[0] && formatDateId(dates[0], locale)} {dates.length > 1 && `→ ${formatDateId(dates[dates.length - 1], locale)}`}</div>
        </div>
        <button onClick={onClose} aria-label={tr('Tutup', 'Close')} className="text-stone-400 hover:text-stone-600"><X size={18} /></button>
      </div>

      {readOnly && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">{tr('Hanya owner dan sales yang dapat mengubah kalender.', 'Only owners and sales can edit the calendar.')}</p>}

      <Section title={tr('Status jual', 'Sell status')}>
        <div className="flex overflow-hidden rounded-lg ring-1 ring-stone-200">
          {(['buka', 'tutup'] as const).map((opt) => (
            <button key={opt} disabled={readOnly} type="button"
              onClick={() => { setStopSell(opt === 'tutup'); touch('stopSell') }}
              className={`flex-1 py-1.5 text-xs font-medium ${(touched.has('stopSell') ? stopSell : cStopSell) === (opt === 'tutup') && (touched.has('stopSell') || cStopSell !== 'mixed') ? 'bg-stone-900 text-white' : 'text-stone-500 hover:bg-stone-50'}`}>
              {opt === 'buka' ? tr('Buka', 'Open') : tr('Tutup', 'Stop sell')}
            </button>
          ))}
        </div>
        {stopSell && touched.has('stopSell') && activeBookings > 0 && (
          <p className="mt-1.5 text-xs text-amber-700">{tr(`${activeBookings} booking tetap berlaku`, `${activeBookings} existing ${activeBookings === 1 ? 'booking stays' : 'bookings stay'} valid`)}</p>
        )}
      </Section>

      <Section title={tr('Jatah kamar', 'Allotment')}>
        <Radio disabled={readOnly} checked={allotmentMode === 'default'} onClick={() => { setAllotmentMode('default'); touch('allotment') }} label={tr('Ikuti default', 'Follow default')} />
        <div className="mt-1 flex items-center gap-2">
          <Radio disabled={readOnly} checked={allotmentMode === 'custom'} onClick={() => { setAllotmentMode('custom'); touch('allotment') }} label="" />
          <Input disabled={readOnly} type="number" min={0} max={maxUnit} className="w-24" placeholder={cAllotment === 'mixed' ? tr('Campuran', 'Mixed') : ''}
            value={allotmentValue} onChange={(e) => { setAllotmentValue(e.target.value); setAllotmentMode('custom'); touch('allotment') }} />
          {maxUnit != null && <span className="text-xs text-stone-400">{tr(`maks ${maxUnit} unit`, `max ${maxUnit} units`)}</span>}
        </div>
      </Section>

      <Section title={tr('Harga', 'Rate')}>
        <Radio disabled={readOnly} checked={hargaMode === 'default'} onClick={() => { setHargaMode('default'); touch('harga') }} label={tr('Ikuti harga standar', 'Follow base rate')} />
        <div className="mt-1 flex items-center gap-2">
          <Radio disabled={readOnly} checked={hargaMode === 'manual'} onClick={() => { setHargaMode('manual'); touch('harga') }} label={tr('Manual', 'Manual')} />
          <Input disabled={readOnly} inputMode="numeric" className="w-32" placeholder={cHarga === 'mixed' ? tr('Campuran', 'Mixed') : 'Rp'}
            value={hargaValue} onChange={(e) => { setHargaValue(e.target.value.replace(/\D/g, '')); setHargaMode('manual'); touch('harga') }} />
        </div>
      </Section>

      <Section title={tr('Diskon / Voucher', 'Discount / Voucher')}>
        <DiskonVoucher
          mode={diskonMode} onMode={(m) => { setDiskonMode(m); if (m !== 'voucher') touch('diskon') }}
          diskon={diskon} onDiskon={(v) => { setDiskon(v); setDiskonMode('diskon'); touch('diskon') }}
          mixed={cDiskon === 'mixed'} cap={diskonCap} readOnly={readOnly}
          dates={dates} rooms={[...roomSet]} roomName={(c) => rooms.find((r) => r.code === c)?.name ?? c} />
      </Section>

      <Section title={tr('Aturan', 'Rules')}>
        <label className="text-xs text-stone-500">{tr('Minimum menginap (malam)', 'Minimum stay (nights)')}
          <Input disabled={readOnly} type="number" min={1} className="mt-1" placeholder={cMinMalam === 'mixed' ? tr('Campuran', 'Mixed') : tr('Ikuti', 'Follow')}
            value={minMalam} onChange={(e) => { setMinMalam(e.target.value); touch('minMalam') }} />
        </label>
        <label className="mt-2 flex items-center justify-between text-sm text-stone-600">{tr('Tutup check-in', 'Closed to arrival')}
          <input disabled={readOnly} type="checkbox" checked={tutupIn} onChange={(e) => { setTutupIn(e.target.checked); touch('tutupIn') }} className="accent-[#b8952e]" /></label>
        <label className="mt-1 flex items-center justify-between text-sm text-stone-600">{tr('Tutup check-out', 'Closed to departure')}
          <input disabled={readOnly} type="checkbox" checked={tutupOut} onChange={(e) => { setTutupOut(e.target.checked); touch('tutupOut') }} className="accent-[#b8952e]" /></label>
      </Section>

      <Section title={tr('Catatan internal', 'Internal notes')}>
        <textarea disabled={readOnly} value={catatan} placeholder={cCatatan === 'mixed' ? tr('Campuran', 'Mixed') : ''}
          onChange={(e) => { setCatatan(e.target.value); touch('catatan') }}
          className="w-full rounded-lg border border-stone-200 bg-stone-50/50 px-3 py-2 text-sm text-stone-800 outline-none focus:border-gold" rows={2} />
      </Section>

      <Section title={tr('Filter hari', 'Day filter')}>
        <div className="flex flex-wrap gap-1.5">
          {dowShort(lang).map((d, i) => {
            const on = days.includes(i)
            return (
              <button key={d} type="button" disabled={readOnly}
                onClick={() => setDays((ds) => on ? ds.filter((x) => x !== i) : [...ds, i].sort())}
                className={`rounded-lg px-2 py-1 text-[11px] font-medium ${on ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-500'}`}>{d}</button>
            )
          })}
        </div>
      </Section>

      <Section title={tr('Pratinjau', 'Preview')}>
        <div className="space-y-1 text-xs">
          {preview.map((p) => (
            <div key={p.room} className="flex items-center justify-between">
              <span className="text-stone-500">{p.name}</span>
              <span className="tabular-nums">
                {p.normal != null && <span className="mr-1.5 text-stone-400 line-through">{formatFullRupiah(p.normal, locale)}</span>}
                <span className="font-semibold text-stone-800">{formatFullRupiah(p.price, locale)}</span>
                {p.pct ? <span className="ml-1 text-[10px] font-semibold text-red-600">-{p.pct}%</span> : null}
              </span>
            </div>
          ))}
        </div>
      </Section>

      {!readOnly && (
        <div className="flex gap-2 pt-1">
          <Button className="flex-1" disabled={!dirty} loading={saving} onClick={save}>{tr('Simpan', 'Save')}</Button>
          <Button variant="ghost" loading={saving} onClick={reset}>{tr('Kembalikan ke default', 'Reset to default')}</Button>
          <Button variant="ghost" onClick={onClose}>{tr('Batal', 'Cancel')}</Button>
        </div>
      )}
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="border-t border-stone-100 pt-3 first:border-t-0 first:pt-0">
      <div className="mb-1.5 text-xs font-semibold text-stone-600">{title}</div>
      {children}
    </div>
  )
}

function Radio({ checked, onClick, label, disabled }: { checked: boolean; onClick: () => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className="flex items-center gap-2 text-sm text-stone-600">
      <span className={`grid size-4 place-items-center rounded-full ring-1 ${checked ? 'ring-gold' : 'ring-stone-300'}`}>
        {checked && <span className="size-2 rounded-full bg-gold" />}
      </span>
      {label}
    </button>
  )
}

function SummaryRow({ label, value, onClick }: { label: string; value: string; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} disabled={!onClick}
      className={`flex w-full items-center justify-between rounded-xl bg-white p-4 text-left ring-1 ring-stone-200 ${onClick ? 'hover:bg-stone-50' : ''}`}>
      <span>
        <span className="block text-xs font-medium text-stone-500">{label}</span>
        <span className="block text-sm text-stone-800">{value}</span>
      </span>
      {onClick && <CaretRight size={16} className="text-stone-300" />}
    </button>
  )
}
