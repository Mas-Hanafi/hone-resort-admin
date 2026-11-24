import { useEffect, useMemo, useState } from 'react'
import { Trash } from '@phosphor-icons/react'
import { supabase } from '../supabase'
import { toast } from '../toast'
import { Button, Card, Input } from '../ui'
import DateField from '../DateField'
import { useLang } from '../i18n'

type Jenis = 'nasional' | 'cuti_bersama'
type Row = { tanggal: string; nama: string; jenis: Jenis }

const JENIS: { key: Jenis; label: [string, string]; cls: string }[] = [
  { key: 'nasional', label: ['Libur nasional', 'National holiday'], cls: 'text-red-600' },
  { key: 'cuti_bersama', label: ['Cuti bersama', 'Joint leave day'], cls: 'text-orange-500' },
]

/** Hari libur untuk warna kalender (admin + website). Tulis: owner + sales (RLS). */
export default function HariLibur() {
  const { tr, lang, locale } = useLang()
  const jenisLabel = (j: { label: [string, string] }) => j.label[lang === 'en' ? 1 : 0]
  const fmt = (d: string) =>
    new Date(d + 'T00:00:00').toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'long' })
  const [rows, setRows] = useState<Row[]>([])
  const [year, setYear] = useState(() => new Date().getFullYear())
  const [draft, setDraft] = useState<Row>({ tanggal: '', nama: '', jenis: 'nasional' })
  const [saving, setSaving] = useState(false)

  async function load() {
    const { data, error } = await supabase.from('hari_libur').select('tanggal,nama,jenis').order('tanggal')
    if (error) toast(error.message, 'err')
    else setRows(data as Row[])
  }
  useEffect(() => { load() }, [])

  const years = useMemo(() => {
    const ys = new Set(rows.map((r) => Number(r.tanggal.slice(0, 4))))
    ys.add(new Date().getFullYear()); ys.add(new Date().getFullYear() + 1)
    return [...ys].sort()
  }, [rows])
  const shown = rows.filter((r) => r.tanggal.startsWith(String(year)))

  async function add() {
    if (!draft.tanggal || !draft.nama.trim()) { toast(tr('Isi tanggal dan nama hari libur', 'Enter the date and the holiday name'), 'err'); return }
    setSaving(true)
    const { error } = await supabase.from('hari_libur').upsert({ ...draft, nama: draft.nama.trim() })
    setSaving(false)
    if (error) { toast(error.message, 'err'); return }
    toast(tr('Hari libur disimpan', 'Holiday saved'))
    setYear(Number(draft.tanggal.slice(0, 4)))
    setDraft({ tanggal: '', nama: '', jenis: draft.jenis })
    load()
  }

  async function setJenis(r: Row, jenis: Jenis) {
    const { error } = await supabase.from('hari_libur').update({ jenis }).eq('tanggal', r.tanggal)
    if (error) toast(error.message, 'err')
    else load()
  }

  async function remove(r: Row) {
    if (!confirm(tr(`Hapus "${r.nama}" (${fmt(r.tanggal)})?`, `Delete "${r.nama}" (${fmt(r.tanggal)})?`))) return
    const { error } = await supabase.from('hari_libur').delete().eq('tanggal', r.tanggal)
    if (error) toast(error.message, 'err')
    else { toast(tr('Dihapus', 'Deleted')); load() }
  }

  return (
    <Card className="p-4">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-stone-900">{tr('Hari libur', 'Public holidays')}</h3>
        <div className="flex gap-1">
          {years.map((y) => (
            <button key={y} onClick={() => setYear(y)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium ${y === year ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600'}`}>
              {y}
            </button>
          ))}
        </div>
      </div>
      <p className="mb-3 text-xs text-stone-500">
        {lang === 'en'
          ? <>Dates in <span className="text-red-600">red</span> (national holidays, plus every Sunday) and <span className="text-orange-500">orange</span> (joint leave days) in the admin calendar and the website booking calendar.</>
          : <>Tanggal <span className="text-red-600">merah</span> (libur nasional, termasuk seluruh hari Minggu) dan <span className="text-orange-500">oranye</span> (cuti bersama) pada kalender admin dan kalender booking website.</>}
      </p>

      <div className="mb-3 grid gap-2 sm:grid-cols-[150px_1fr_150px_auto]">
        <DateField value={draft.tanggal} onChange={(v) => setDraft((d) => ({ ...d, tanggal: v }))} />
        <Input placeholder={tr('Hari Raya Idulfitri 1449 H', 'Eid al-Fitr 1449 H')} value={draft.nama} onChange={(e) => setDraft((d) => ({ ...d, nama: e.target.value }))} />
        <select value={draft.jenis} onChange={(e) => setDraft((d) => ({ ...d, jenis: e.target.value as Jenis }))}
          className="rounded-lg px-2 py-2 text-sm ring-1 ring-stone-200">
          {JENIS.map((j) => <option key={j.key} value={j.key}>{jenisLabel(j)}</option>)}
        </select>
        <Button onClick={add} loading={saving}>{tr('Tambah', 'Add')}</Button>
      </div>

      {shown.length === 0 ? (
        <p className="py-4 text-center text-xs text-stone-400">{tr(`Belum ada hari libur untuk ${year}.`, `No public holidays for ${year} yet.`)}</p>
      ) : (
        <div className="divide-y divide-stone-100 rounded-lg ring-1 ring-stone-100">
          {shown.map((r) => (
            <div key={r.tanggal} className="flex items-center gap-3 px-3 py-2">
              <span className={`w-36 shrink-0 text-sm tabular-nums ${JENIS.find((j) => j.key === r.jenis)?.cls}`}>{fmt(r.tanggal)}</span>
              <span className="min-w-0 flex-1 truncate text-sm text-stone-700">{r.nama}</span>
              <select value={r.jenis} onChange={(e) => setJenis(r, e.target.value as Jenis)}
                className="rounded-md px-1.5 py-1 text-xs ring-1 ring-stone-200">
                {JENIS.map((j) => <option key={j.key} value={j.key}>{jenisLabel(j)}</option>)}
              </select>
              <button onClick={() => remove(r)} aria-label={tr(`Hapus ${r.nama}`, `Delete ${r.nama}`)} className="rounded-md p-1.5 text-stone-400 hover:bg-rose-50 hover:text-rose-600">
                <Trash size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
