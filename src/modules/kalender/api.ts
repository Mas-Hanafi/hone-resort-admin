import { supabase } from '../../supabase'
import { chunkRange } from './helpers'
import type { BookingSetting, CalendarCell, CalendarSaveSet, Role } from './types'
import type { Libur } from './helpers'

/** Fetch admin_calendar for an inclusive date range, chunked into ≤62-day RPC calls run in parallel. */
export async function fetchCalendarRange(from: string, to: string): Promise<CalendarCell[]> {
  const chunks = chunkRange(from, to, 62)
  const results = await Promise.all(
    chunks.map(([f, t]) => supabase.rpc('admin_calendar', { p_from: f, p_to: t })),
  )
  const rows: CalendarCell[] = []
  for (const r of results) {
    if (r.error) throw r.error
    rows.push(...((r.data as CalendarCell[]) ?? []))
  }
  return rows
}

export async function saveCalendar(p: {
  rooms: string[]
  from: string
  to: string
  days: number[]
  set: CalendarSaveSet
}): Promise<{ sel_diubah: number }> {
  const { data, error } = await supabase.rpc('admin_calendar_save', { p })
  if (error) throw error
  return data as { sel_diubah: number }
}

export async function fetchRole(): Promise<Role> {
  const { data, error } = await supabase.rpc('admin_role')
  if (error) throw error
  return (data as Role) ?? null
}

export async function fetchBookingSetting(): Promise<BookingSetting> {
  const { data, error } = await supabase.from('booking_setting').select('*').eq('id', 1).single()
  if (error) throw error
  return data as BookingSetting
}

/** Physical unit count per room type (room_type.jumlah_unit); web allotment can never exceed it. */
export async function fetchRoomUnits(): Promise<Record<string, number>> {
  const { data, error } = await supabase.from('room_type').select('room_code, jumlah_unit')
  if (error) throw error
  return Object.fromEntries((data ?? []).map((r) => [r.room_code, r.jumlah_unit as number]))
}

export async function fetchHariLibur(): Promise<Map<string, Libur>> {
  const { data, error } = await supabase.from('hari_libur').select('tanggal, nama, jenis')
  if (error) throw error
  return new Map((data ?? []).map((r) => [r.tanggal as string, { nama: r.nama, jenis: r.jenis } as Libur]))
}
