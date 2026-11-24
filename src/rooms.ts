import { supabase } from './supabase'

/** Room types from `room_type` (managed in menu Kamar). ROOMS = active types in display order.
 *  ponytail: module-level list filled in place by loadRooms() before the admin renders, so every module that
 *  imports ROOMS stays a plain import; menu Kamar calls loadRooms() again after a change. */
export const ROOMS: { code: string; name: string }[] = []
const NAMES: Record<string, string> = {} // includes inactive types, for old bookings

export const roomName = (code: string) => NAMES[code] ?? code

export async function loadRooms() {
  const { data, error } = await supabase.from('room_type').select('room_code, nama, aktif').order('urutan').order('room_code')
  if (error) throw error
  const rows = data ?? []
  ROOMS.splice(0, ROOMS.length, ...rows.filter((r) => r.aktif).map((r) => ({ code: r.room_code as string, name: r.nama as string })))
  for (const r of rows) NAMES[r.room_code] = r.nama
}
