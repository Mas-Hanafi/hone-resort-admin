export type RoomCode = string // room_type.room_code, managed in menu Kamar

export type SumberHarga = 'manual' | 'rule_set' | 'periode' | null

export type CalendarCell = {
  tanggal: string
  room_code: RoomCode
  harga_dasar: number | null
  harga_efektif: number | null
  sumber_harga: SumberHarga
  harga_manual: number | null
  jatah: number | null
  jatah_default: number
  terpakai: number
  sisa: number
  stop_sell: boolean
  rule_set_id: string | null
  rule_set_nama: string | null
  rule_set_warna: number | null
  min_malam: number | null
  tutup_checkin: boolean
  tutup_checkout: boolean
  catatan: string | null
  jumlah_booking: number
  diskon_persen: number | null
  harga_normal: number | null
}

export type BookingSetting = {
  min_malam: number
  maks_malam: number
  advance_notice_hari: number
  jendela_bulan: number
  jam_checkin: string
  jam_checkout: string
  hold_web_menit: number
  pembulatan: number
  pajak_persen: number
  pajak_termasuk: boolean
  kebijakan_pembatalan: string | null
  diskon_sales_maks?: number
}

export type Role = 'owner' | 'sales' | 'front_office' | null

export type ViewMode = 'multi' | 'bulan' | 'tahun' | 'daftar'

export type CalendarSaveSet = Partial<{
  stop_sell: boolean
  allotment: number | null
  harga: number | null
  rule_set_id: string | null
  diskon_persen: number | null
  catatan: string
  min_malam: number | null
  tutup_checkin: boolean
  tutup_checkout: boolean
  reset: boolean
}>

export type CellKey = string // `${tanggal}|${room_code}`
export const cellKey = (tanggal: string, room: string): CellKey => `${tanggal}|${room}`

export type CellState = 'lewat' | 'ditutup' | 'habis' | 'kosong' | 'tersedia'
