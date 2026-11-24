import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { toast } from '../toast'
import { Button, Card, Input, Toggle, Skeleton } from '../ui'
import { useLang } from '../i18n'

type Row = {
  id: number
  label: string
  tag: string
  sup_sv: string
  sup_gv: string
  dlx_sv: string
  dlx_gv: string
  suite_sv: string
  active: boolean
}

const PRICE_COLS: { key: keyof Row; label: string }[] = [
  { key: 'sup_sv', label: 'Sup SV' },
  { key: 'sup_gv', label: 'Sup GV' },
  { key: 'dlx_sv', label: 'Dlx SV' },
  { key: 'dlx_gv', label: 'Dlx GV' },
  { key: 'suite_sv', label: 'Suite SV' },
]

export default function Pricelist() {
  const { tr } = useLang()
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState<number | null>(null)
  const [dirty, setDirty] = useState<Set<number>>(new Set())

  async function load() {
    setLoading(true)
    const { data, error } = await supabase
      .from('pricelist_periods')
      .select('id,label,tag,sup_sv,sup_gv,dlx_sv,dlx_gv,suite_sv,active')
      .order('sort_order')
    if (error) toast(error.message, 'err')
    else setRows(data as Row[])
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  function edit(id: number, key: keyof Row, val: string | boolean) {
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, [key]: val } : r)))
    setDirty((d) => new Set(d).add(id))
  }

  async function save(row: Row) {
    setSavingId(row.id)
    const { id, ...patch } = row
    const { error } = await supabase.from('pricelist_periods').update(patch).eq('id', id)
    setSavingId(null)
    if (error) toast(tr(`Gagal menyimpan: ${error.message}`, `Could not save: ${error.message}`), 'err')
    else {
      toast(tr(`Tersimpan: ${row.label}`, `Saved: ${row.label}`))
      setDirty((d) => { const n = new Set(d); n.delete(row.id); return n })
    }
  }

  if (loading)
    return (
      <Card className="overflow-hidden">
        <div className="space-y-3 p-5">
          {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
        </div>
      </Card>
    )

  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-stone-200 bg-stone-50/80 text-[11px] font-medium uppercase tracking-wide text-stone-500">
              <th className="px-4 py-3 text-left">{tr('Periode', 'Period')}</th>
              {PRICE_COLS.map((c) => <th key={c.key} className="px-2 py-3 text-right">{c.label}</th>)}
              <th className="px-2 py-3 text-center">{tr('Aktif', 'Active')}</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.map((r) => (
              <tr key={r.id} className={`transition-colors hover:bg-stone-50/60 ${dirty.has(r.id) ? 'bg-amber-50/40' : ''}`}>
                <td className="px-4 py-3 align-top">
                  <Input value={r.label} onChange={(e) => edit(r.id, 'label', e.target.value)} className="min-w-[180px] font-medium" />
                  <Input value={r.tag} onChange={(e) => edit(r.id, 'tag', e.target.value)} className="mt-1.5 text-xs text-stone-500" />
                </td>
                {PRICE_COLS.map((c) => (
                  <td key={c.key} className="px-2 py-3 align-top">
                    <Input
                      value={r[c.key] as string}
                      onChange={(e) => edit(r.id, c.key, e.target.value)}
                      className="w-24 text-right font-mono tabular-nums"
                      inputMode="numeric"
                    />
                  </td>
                ))}
                <td className="px-2 py-3 text-center align-top">
                  <div className="flex justify-center pt-1.5">
                    <Toggle checked={r.active} onChange={(v) => edit(r.id, 'active', v)} />
                  </div>
                </td>
                <td className="px-4 py-3 align-top">
                  <div className="pt-0.5">
                    <Button onClick={() => save(r)} loading={savingId === r.id} disabled={!dirty.has(r.id)}>
                      {tr('Simpan', 'Save')}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
