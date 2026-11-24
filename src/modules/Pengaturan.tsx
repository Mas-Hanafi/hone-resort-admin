import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { toast } from '../toast'
import { Button, Card, Input, Skeleton } from '../ui'
import HariLibur from './HariLibur'
import AturanBooking from './AturanBooking'
import { useLang } from '../i18n'

type Row = { id: string; key: string; value: unknown; keterangan: string | null }

// keys the website reads (hone_resort.tsx siteSettings); check-in/out hours come from
// Aturan booking below, so the old duplicate keys are not shown
const SHOWN: Record<string, [string, string]> = {
  hero_judul: ['Judul utama di beranda', 'Main heading on the homepage'],
  hero_subjudul: ['Kalimat di bawah judul beranda', 'Tagline below the homepage heading'],
  whatsapp: ['Nomor WhatsApp resort (semua tombol WhatsApp di website), format 628…', 'Resort WhatsApp number (used by every WhatsApp button on the website), format 628…'],
  alamat: ['Alamat di footer website', 'Address in the website footer'],
}

export default function Pengaturan() {
  const { tr, lang } = useLang()
  const [rows, setRows] = useState<Row[]>([])
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState<string | null>(null)

  async function load() {
    setLoading(true)
    const { data, error } = await supabase.from('pengaturan').select('id,key,value,keterangan').order('key')
    if (error) toast(error.message, 'err')
    else {
      setRows((data as Row[]).filter((r) => r.key in SHOWN))
      const d: Record<string, string> = {}
      ;(data as Row[]).forEach((r) => { d[r.id] = typeof r.value === 'string' ? r.value : JSON.stringify(r.value) })
      setDraft(d)
    }
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  async function save(row: Row) {
    setSavingId(row.id)
    // always a text value: JSON.parse turned "6280000000000" into a number the website ignores
    let value = draft[row.id].trim()
    if (row.key === 'whatsapp') {
      value = value.replace(/\D/g, '').replace(/^0/, '62')
      if (value.length < 10) { setSavingId(null); return toast(tr('Nomor WhatsApp tidak valid', 'Invalid WhatsApp number'), 'err') }
    }
    const { error } = await supabase.from('pengaturan').update({ value }).eq('id', row.id)
    setSavingId(null)
    if (error) return toast(tr(`Gagal: ${error.message}`, `Failed: ${error.message}`), 'err')
    setRows((rs) => rs.map((r) => (r.id === row.id ? { ...r, value } : r)))
    setDraft((d) => ({ ...d, [row.id]: value }))
    toast(tr('Tersimpan. Perubahan tampil di website setelah halaman dimuat ulang.', 'Saved. Changes appear on the website after the page is reloaded.'))
  }

  function fieldValue(r: Row) {
    return typeof r.value === 'string' ? r.value : JSON.stringify(r.value)
  }

  if (loading)
    return <div className="max-w-2xl space-y-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}</div>

  return (
    <div className="max-w-2xl space-y-3">
      {rows.map((r) => {
        const dirty = draft[r.id] !== fieldValue(r)
        return (
          <Card key={r.id} className={`p-4 ${dirty ? 'ring-amber-200' : ''}`}>
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <span className="text-sm font-medium text-stone-700">{SHOWN[r.key][lang === 'en' ? 1 : 0]}</span>
            </div>
            <div className="flex gap-2">
              <Input value={draft[r.id] ?? ''} onChange={(e) => setDraft((d) => ({ ...d, [r.id]: e.target.value }))} />
              <Button onClick={() => save(r)} loading={savingId === r.id} disabled={!dirty}>{tr('Simpan', 'Save')}</Button>
            </div>
          </Card>
        )
      })}
      <div className="pt-4"><AturanBooking /></div>
      <HariLibur />
    </div>
  )
}
