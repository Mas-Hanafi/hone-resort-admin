import { useEffect, useState } from 'react'
import { ChatCircleDots, CalendarBlank, Users, Phone } from '@phosphor-icons/react'
import { supabase } from '../supabase'
import { toast } from '../toast'
import { Card, Skeleton, EmptyState } from '../ui'

type Row = {
  id: string
  nama: string
  email: string
  telepon: string | null
  tanggal_checkin: string | null
  tanggal_checkout: string | null
  jumlah_tamu: number | null
  pesan: string | null
  status: string | null
  created_at: string
}

export default function Pesan() {
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.from('pesan').select('*').order('created_at', { ascending: false }).then(({ data, error }) => {
      if (error) toast(error.message, 'err')
      else setRows(data as Row[])
      setLoading(false)
    })
  }, [])

  if (loading)
    return <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-24 w-full" />)}</div>

  if (!rows.length)
    return (
      <EmptyState
        icon={<ChatCircleDots size={40} />}
        title="Belum ada pesan masuk"
        hint="Tabel ini siap dipakai untuk Skenario B (booking online). Inquiry tamu akan tampil di sini."
      />
    )

  return (
    <div className="space-y-3">
      {rows.map((r) => (
        <Card key={r.id} className="p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-medium text-stone-800">{r.nama}</div>
              <div className="text-xs text-stone-400">{r.email}</div>
            </div>
            <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium capitalize text-stone-600">{r.status ?? 'baru'}</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-500">
            {r.telepon && <span className="flex items-center gap-1"><Phone size={13} />{r.telepon}</span>}
            <span className="flex items-center gap-1"><CalendarBlank size={13} />{r.tanggal_checkin} → {r.tanggal_checkout}</span>
            <span className="flex items-center gap-1"><Users size={13} />{r.jumlah_tamu ?? '-'} tamu</span>
            <span className="ml-auto text-stone-400">{new Date(r.created_at).toLocaleString('id-ID')}</span>
          </div>
          {r.pesan && <p className="mt-2 border-t border-stone-100 pt-2 text-sm text-stone-700">{r.pesan}</p>}
        </Card>
      ))}
    </div>
  )
}
