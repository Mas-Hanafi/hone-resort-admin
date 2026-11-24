import { createContext, useContext, type CSSProperties } from 'react'
import type { CalendarCell, CellState } from './types'
import { cellKey } from './types'
import { useLang, type Lang } from '../../i18n'

export { cellKey }

const DOW_SHORT: Record<Lang, string[]> = {
  id: ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
}
const DOW_INITIAL: Record<Lang, string[]> = {
  id: ['S', 'S', 'S', 'R', 'K', 'J', 'S'], // Min..Sab initials per spec
  en: ['S', 'M', 'T', 'W', 'T', 'F', 'S'],
}
/** weekday headers Sunday..Saturday */
export const dowShort = (lang: Lang) => DOW_SHORT[lang]
export const dowInitial = (lang: Lang) => DOW_INITIAL[lang]

export const RULE_COLORS: { hex: string; name: { id: string; en: string } }[] = [
  { hex: '#dc2626', name: { id: 'Merah', en: 'Red' } },
  { hex: '#92400e', name: { id: 'Cokelat', en: 'Brown' } },
  { hex: '#ea580c', name: { id: 'Oranye', en: 'Orange' } },
  { hex: '#ca8a04', name: { id: 'Kuning', en: 'Yellow' } },
  { hex: '#16a34a', name: { id: 'Hijau', en: 'Green' } },
  { hex: '#2563eb', name: { id: 'Biru', en: 'Blue' } },
  { hex: '#7c3aed', name: { id: 'Ungu', en: 'Purple' } },
  { hex: '#db2777', name: { id: 'Pink', en: 'Pink' } },
]

export type Libur = { nama: string; jenis: 'nasional' | 'cuti_bersama' }
export const LiburContext = createContext<Map<string, Libur>>(new Map())

/** Minggu + libur nasional = merah, cuti bersama = oranye. `nama` goes in the tooltip. */
export function useDayTone(date: string): { cls: string; nama?: string; sunday?: boolean } {
  const { tr } = useLang()
  const libur = useContext(LiburContext).get(date)
  if (libur?.jenis === 'nasional') return { cls: 'text-red-600', nama: libur.nama }
  if (libur?.jenis === 'cuti_bersama') return { cls: 'text-orange-500', nama: libur.nama }
  if (parseYmd(date).getDay() === 0) return { cls: 'text-red-600', nama: tr('Minggu', 'Sunday'), sunday: true }
  return { cls: '' }
}

export function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function parseYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(d: Date, n: number): Date {
  const out = new Date(d)
  out.setDate(out.getDate() + n)
  return out
}

export function todayJakarta(): string {
  // Asia/Jakarta = UTC+7, no DST
  const now = new Date()
  const jakarta = new Date(now.getTime() + (7 * 60 - now.getTimezoneOffset()) * 60000)
  return ymd(jakarta)
}

export function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1)
}
export function daysInMonth(d: Date): string[] {
  const out: string[] = []
  const cur = startOfMonth(d)
  while (cur.getMonth() === d.getMonth()) { out.push(ymd(cur)); cur.setDate(cur.getDate() + 1) }
  return out
}

/** Split an inclusive date range into chunks of at most `max` days (default 62, the admin_calendar RPC limit). */
export function chunkRange(from: string, to: string, max = 62): [string, string][] {
  const out: [string, string][] = []
  let cur = parseYmd(from)
  const end = parseYmd(to)
  while (cur <= end) {
    const chunkEnd = addDays(cur, max - 1)
    const last = chunkEnd > end ? end : chunkEnd
    out.push([ymd(cur), ymd(last)])
    cur = addDays(last, 1)
  }
  return out
}

/** "1.350K" short format for grid cells (same format as the website calendar). */
export function formatShortRupiah(n: number | null | undefined, locale = 'id-ID'): string {
  if (n == null) return '–'
  return `${Math.round(n / 1000).toLocaleString(locale)}K`
}

/** "Rp1.350.000" full format for panel/list. */
export function formatFullRupiah(n: number | null | undefined, locale = 'id-ID'): string {
  if (n == null) return '–'
  return 'Rp' + Math.round(n).toLocaleString(locale)
}

export function formatDateId(s: string, locale: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }): string {
  return parseYmd(s).toLocaleDateString(locale, opts)
}

export function cellState(cell: CalendarCell | undefined, today: string): CellState {
  if (!cell) return 'kosong'
  if (cell.tanggal < today) return 'lewat'
  if (cell.stop_sell) return 'ditutup'
  if (cell.harga_efektif == null) return 'kosong'
  if (cell.sisa <= 0) return 'habis'
  return 'tersedia'
}

/** Client-side effective-price preview, mirrors backend formula for the panel's "Pratinjau" section. */
export function previewEffectivePrice(
  hargaManual: number | null,
  hargaNormal: number | null,
  diskonPersen: number | null,
  pembulatan: number,
): number | null {
  const normal = hargaManual ?? hargaNormal
  if (normal == null || !diskonPersen) return normal
  const round = pembulatan > 0 ? pembulatan : 1
  return Math.max(0, Math.round((normal * (1 - diskonPersen / 100)) / round) * round)
}

export function reasonNotSellable(cell: CalendarCell | undefined, today: string, tr: (id: string, en: string) => string): string | null {
  const st = cellState(cell, today)
  if (st === 'lewat') return tr('Lewat', 'Past')
  if (st === 'ditutup') return tr('Ditutup', 'Stop sell')
  if (st === 'habis') return tr('Habis', 'Sold out')
  if (st === 'kosong') return tr('Harga belum ada', 'No rate set')
  return null
}

/** Rectangle selection between two grid coordinates, given the ordered date/room axes currently visible. */
export function rectangleKeys(
  a: { date: string; room: string },
  b: { date: string; room: string },
  dates: string[],
  rooms: string[],
): Set<string> {
  const di0 = dates.indexOf(a.date), di1 = dates.indexOf(b.date)
  const ri0 = rooms.indexOf(a.room), ri1 = rooms.indexOf(b.room)
  const dLo = Math.min(di0, di1), dHi = Math.max(di0, di1)
  const rLo = Math.min(ri0, ri1), rHi = Math.max(ri0, ri1)
  const set = new Set<string>()
  if (dLo < 0 || dHi < 0 || rLo < 0 || rHi < 0) return set
  for (let ri = rLo; ri <= rHi; ri++) for (let di = dLo; di <= dHi; di++) set.add(`${dates[di]}|${rooms[ri]}`)
  return set
}

/** Only keep keys of `next` whose value differs from `orig` (or is new) — used so panel Simpan sends edited fields only. */
export function diffPatch<T extends Record<string, unknown>>(orig: Partial<T>, next: Partial<T>): Partial<T> {
  const out: Partial<T> = {}
  for (const k of Object.keys(next) as (keyof T)[]) {
    if (next[k] !== orig[k]) out[k] = next[k]
  }
  return out
}

/** Background/border classes per cell state, shared by Multi/Bulan/Tahun tiles. */
export function cellStateClasses(state: CellState): string {
  switch (state) {
    case 'lewat': return 'bg-stone-50 text-stone-300'
    case 'ditutup': return 'bg-stone-100 text-stone-400'
    case 'habis': return 'bg-rose-50 text-rose-700'
    case 'kosong': return 'bg-white text-amber-700 border-b-2 border-dashed border-amber-300'
    case 'tersedia': return 'bg-white text-stone-800'
  }
}

export const STOP_SELL_STRIPE: CSSProperties = {
  backgroundImage: 'repeating-linear-gradient(45deg, rgba(120,113,108,0.12) 0, rgba(120,113,108,0.12) 4px, transparent 4px, transparent 9px)',
}

export function priceRangeLabel(cells: Iterable<CalendarCell>, tr: (id: string, en: string) => string, locale: string): string {
  let min = Infinity, max = -Infinity
  for (const c of cells) {
    if (c.harga_efektif == null) continue
    if (c.harga_efektif < min) min = c.harga_efektif
    if (c.harga_efektif > max) max = c.harga_efektif
  }
  if (min === Infinity) return tr('Belum ada harga', 'No rates yet')
  const night = tr('per malam', 'per night')
  if (min === max) return `${formatShortRupiah(min, locale)} ${night}`
  return `${formatShortRupiah(min, locale)} – ${formatShortRupiah(max, locale)} ${night}`
}

