import { useCallback, useEffect, useMemo, useState } from 'react'
import { CaretLeft, CaretRight, Prohibit } from '@phosphor-icons/react'
import { supabase } from '../supabase'
import { toast } from '../toast'
import { Button, Card, Input, Skeleton } from '../ui'
import DateField from '../DateField'
import { useLang } from '../i18n'

// Allotment = rooms the website may sell per night. Sold/held come from the booking table.
import { ROOMS } from '../rooms'
export { ROOMS } // room types come from menu Kamar (src/rooms.ts)
const DOW_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
const DOW_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

type Cell = { allotment: number; stop_sell: boolean }
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const key = (tanggal: string, room: string) => `${tanggal}|${room}`

export default function Inventori() {
  const { tr, lang, locale } = useLang()
  const DOW = lang === 'en' ? DOW_EN : DOW_ID
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1) })
  const [cells, setCells] = useState<Record<string, Cell>>({})
  const [saved, setSaved] = useState<Record<string, Cell>>({})
  const [used, setUsed] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [bulk, setBulk] = useState({ room: 'all', from: '', to: '', allotment: '2', days: [0, 1, 2, 3, 4, 5, 6], stop: false })

  const days = useMemo(() => {
    const out: string[] = []
    const d = new Date(month)
    while (d.getMonth() === month.getMonth()) { out.push(ymd(d)); d.setDate(d.getDate() + 1) }
    return out
  }, [month])
  const first = days[0], last = days[days.length - 1]
  const today = ymd(new Date())

  const load = useCallback(async () => {
    setLoading(true)
    const [inv, bk] = await Promise.all([
      supabase.from('inventori').select('tanggal,room_code,allotment,stop_sell').gte('tanggal', first).lte('tanggal', last),
      supabase.from('booking').select('room_code,checkin,checkout,jumlah_kamar,status,expires_at')
        .in('status', ['lunas', 'menunggu_bayar']).lte('checkin', last).gt('checkout', first),
    ])
    if (inv.error || bk.error) { toast((inv.error ?? bk.error)!.message, 'err'); setLoading(false); return }
    const c: Record<string, Cell> = {}
    for (const r of inv.data!) c[key(r.tanggal, r.room_code)] = { allotment: r.allotment, stop_sell: r.stop_sell }
    const u: Record<string, number> = {}
    const now = Date.now()
    for (const b of bk.data!) {
      if (b.status === 'menunggu_bayar' && new Date(b.expires_at).getTime() <= now) continue
      for (const d of days) if (d >= b.checkin && d < b.checkout) u[key(d, b.room_code)] = (u[key(d, b.room_code)] ?? 0) + b.jumlah_kamar
    }
    setCells(c); setSaved(c); setUsed(u); setLoading(false)
  }, [days, first, last])
  useEffect(() => { void load() }, [load])

  const get = (d: string, r: string) => cells[key(d, r)] ?? { allotment: 0, stop_sell: false }
  const isDirty = (k: string) => {
    const a = cells[k], b = saved[k] ?? { allotment: 0, stop_sell: false }
    return !!a && (a.allotment !== b.allotment || a.stop_sell !== b.stop_sell)
  }
  const dirtyKeys = Object.keys(cells).filter(isDirty)
  const set = (d: string, r: string, patch: Partial<Cell>) =>
    setCells(prev => ({ ...prev, [key(d, r)]: { ...get(d, r), ...patch } }))

  const save = async () => {
    setSaving(true)
    const rows = dirtyKeys.map(k => { const [tanggal, room_code] = k.split('|'); return { tanggal, room_code, ...cells[k], updated_at: new Date().toISOString() } })
    const { error } = await supabase.from('inventori').upsert(rows)
    setSaving(false)
    if (error) return toast(error.message, 'err')
    toast(tr(`${rows.length} tanggal tersimpan`, `${rows.length} dates saved`))
    setSaved(cells)
  }

  const applyBulk = () => {
    if (!bulk.from || !bulk.to || bulk.to < bulk.from) return toast(tr('Isi rentang tanggal dengan benar', 'Enter a valid date range'), 'err')
    const n = Math.max(0, Math.floor(Number(bulk.allotment)))
    const rooms = bulk.room === 'all' ? ROOMS.map(r => r.code) : [bulk.room]
    const rows: { tanggal: string; room_code: string; allotment: number; stop_sell: boolean; updated_at: string }[] = []
    for (let d = new Date(bulk.from + 'T00:00:00'); ymd(d) <= bulk.to; d.setDate(d.getDate() + 1)) {
      if (!bulk.days.includes(d.getDay())) continue
      for (const r of rooms) rows.push({ tanggal: ymd(d), room_code: r, allotment: n, stop_sell: bulk.stop, updated_at: new Date().toISOString() })
    }
    if (!rows.length) return toast(tr('Tidak ada tanggal yang sesuai', 'No matching dates'), 'err')
    if (rows.length > 2000) return toast(tr('Rentang terlalu panjang, maksimal sekitar 1 tahun sekaligus', 'The range is too long; the maximum is about 1 year at a time'), 'err')
    setSaving(true)
    supabase.from('inventori').upsert(rows).then(({ error }) => {
      setSaving(false)
      if (error) return toast(error.message, 'err')
      toast(tr(`${rows.length} slot diperbarui`, `${rows.length} slots updated`))
      load()
    })
  }

  const shift = (n: number) => setMonth(m => new Date(m.getFullYear(), m.getMonth() + n, 1))

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <div className="mb-3 text-sm font-semibold text-stone-800">{tr('Isi massal', 'Bulk update')}</div>
        <div className="grid gap-3 md:grid-cols-[1.4fr_1fr_1fr_0.7fr]">
          <label className="text-xs text-stone-500">{tr('Kamar', 'Room')}
            <select value={bulk.room} onChange={e => setBulk({ ...bulk, room: e.target.value })}
              className="mt-1 w-full rounded-lg border border-stone-200 bg-stone-50/50 px-3 py-2 text-sm text-stone-800">
              <option value="all">{tr('Semua tipe kamar', 'All room types')}</option>
              {ROOMS.map(r => <option key={r.code} value={r.code}>{r.name}</option>)}
            </select>
          </label>
          <label className="text-xs text-stone-500">{tr('Dari', 'From')}<DateField className="mt-1" value={bulk.from} onChange={v => setBulk({ ...bulk, from: v })} /></label>
          <label className="text-xs text-stone-500">{tr('Sampai', 'To')}<DateField className="mt-1" value={bulk.to} min={bulk.from || undefined} onChange={v => setBulk({ ...bulk, to: v })} /></label>
          <label className="text-xs text-stone-500">{tr('Jatah web', 'Website allotment')}<Input type="number" min={0} className="mt-1" value={bulk.allotment} onChange={e => setBulk({ ...bulk, allotment: e.target.value })} /></label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {DOW.map((d, i) => {
            const on = bulk.days.includes(i)
            return (
              <button key={d} type="button" onClick={() => setBulk({ ...bulk, days: on ? bulk.days.filter(x => x !== i) : [...bulk.days, i] })}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium ${on ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-500'}`}>{d}</button>
            )
          })}
          <label className="ml-2 flex items-center gap-2 text-xs text-stone-600">
            <input type="checkbox" checked={bulk.stop} onChange={e => setBulk({ ...bulk, stop: e.target.checked })} className="accent-[#b8952e]" /> {tr('Tutup penjualan (stop sell)', 'Close sales (stop sell)')}
          </label>
          <Button className="ml-auto" loading={saving} onClick={applyBulk}>{tr('Terapkan', 'Apply')}</Button>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex items-center gap-2 border-b border-stone-200 px-5 py-3">
          <Button variant="ghost" onClick={() => shift(-1)} aria-label={tr('Bulan sebelumnya', 'Previous month')}><CaretLeft size={16} /></Button>
          <div className="min-w-40 text-center text-sm font-semibold text-stone-800">
            {month.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}
          </div>
          <Button variant="ghost" onClick={() => shift(1)} aria-label={tr('Bulan berikutnya', 'Next month')}><CaretRight size={16} /></Button>
          <span className="ml-4 hidden text-xs text-stone-400 md:inline">{tr('Angka besar = jatah web · kecil = terjual/ditahan · klik ⊘ untuk stop sell', 'Large number = website allotment · small = sold/held · click ⊘ to stop sell')}</span>
          <Button className="ml-auto" disabled={!dirtyKeys.length} loading={saving} onClick={save}>
            {tr('Simpan', 'Save')}{dirtyKeys.length ? ` (${dirtyKeys.length})` : ''}
          </Button>
        </div>
        {loading ? <div className="p-5"><Skeleton className="h-56 w-full" /></div> : (
          <div className="overflow-x-auto">
            <table className="w-max border-collapse text-xs">
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 bg-white px-4 py-2 text-left font-medium text-stone-500">{tr('Kamar', 'Room')}</th>
                  {days.map(d => {
                    const dt = new Date(d + 'T00:00:00'), we = dt.getDay() === 0 || dt.getDay() === 6
                    return <th key={d} className={`w-14 px-1 py-2 text-center font-medium ${we ? 'text-amber-700' : 'text-stone-500'} ${d === today ? 'bg-amber-50' : ''}`}>
                      <div>{DOW[dt.getDay()]}</div><div className="text-sm text-stone-800">{dt.getDate()}</div></th>
                  })}
                </tr>
              </thead>
              <tbody>
                {ROOMS.map(r => (
                  <tr key={r.code} className="border-t border-stone-100">
                    <td className="sticky left-0 z-10 bg-white px-4 py-2 font-medium whitespace-nowrap text-stone-700">{r.name}</td>
                    {days.map(d => {
                      const c = get(d, r.code), u = used[key(d, r.code)] ?? 0, k = key(d, r.code)
                      const past = d < today, over = u > c.allotment
                      return (
                        <td key={d} className={`px-1 py-1.5 text-center align-top ${c.stop_sell ? 'bg-stone-100' : ''} ${isDirty(k) ? 'bg-amber-50' : ''}`}>
                          <input aria-label={tr(`Jatah ${r.name} ${d}`, `Allotment ${r.name} ${d}`)} type="number" min={0} disabled={past} value={c.allotment}
                            onChange={e => set(d, r.code, { allotment: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                            className={`w-11 rounded-md border px-1 py-1 text-center text-sm tabular-nums outline-none focus:border-gold ${c.stop_sell ? 'text-stone-400 line-through' : 'text-stone-800'} ${past ? 'border-transparent bg-transparent text-stone-300' : 'border-stone-200 bg-white'}`} />
                          <div className={`mt-0.5 flex items-center justify-center gap-1 tabular-nums ${over ? 'font-semibold text-red-600' : 'text-stone-400'}`}>
                            <span title={tr('terjual / ditahan', 'sold / held')}>{u}</span>
                            {!past && (
                              <button type="button" title={c.stop_sell ? tr('Buka penjualan', 'Reopen sales') : tr('Stop sell', 'Stop sell')} onClick={() => set(d, r.code, { stop_sell: !c.stop_sell })}
                                className={c.stop_sell ? 'text-red-500' : 'text-stone-300 hover:text-stone-500'}><Prohibit size={12} weight={c.stop_sell ? 'bold' : 'regular'} /></button>
                            )}
                          </div>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
