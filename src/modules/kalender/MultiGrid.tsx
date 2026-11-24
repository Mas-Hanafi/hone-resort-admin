import { useMemo } from 'react'
import type { CalendarCell, CellKey } from './types'
import { useLang } from '../../i18n'
import { cellKey, dowShort, useDayTone } from './helpers'
import CellTile from './CellTile'
import type { ROOMS } from '../Inventori'

type Room = (typeof ROOMS)[number]

export default function MultiGrid({
  rooms, units, dates, cells, today, selected, onSelectRoom,
}: {
  rooms: Room[]
  units: Record<string, number>
  dates: string[]
  cells: Map<CellKey, CalendarCell>
  today: string
  selected: Set<string>
  onSelectRoom: (room: string) => void
}) {
  const { tr, locale } = useLang()
  const monthSegments = useMemo(() => {
    const segs: { start: number; len: number; key: string; dt: Date }[] = []
    dates.forEach((d, i) => {
      const dt = new Date(d + 'T00:00:00')
      const key = d.slice(0, 7)
      if (segs.length && segs[segs.length - 1].key === key) segs[segs.length - 1].len++
      else segs.push({ start: i, len: 1, key, dt })
    })
    return segs
  }, [dates])

  // room-name column is narrower on phones; --rc drives both the grid template and the sticky offset
  const colTemplate = `var(--rc) repeat(${dates.length}, minmax(56px, 1fr))`

  return (
    // scroll box: x + y, so the room column (left) and both header rows (top) stay pinned
    <div data-dragscroll className="max-h-[75vh] overflow-auto overscroll-x-contain">
      <div className="grid min-w-max [--rc:104px] sm:[--rc:176px]" style={{ gridTemplateColumns: colTemplate }}>
        {/* month label row: ABOVE the weekday/date row, starting at the month's first visible day */}
        <div className="sticky left-0 top-0 z-30 h-5 bg-white" />
        {monthSegments.map((s) => (
          <div key={s.start} className="sticky top-0 z-20 h-5 overflow-visible whitespace-nowrap bg-white px-1 text-[11px] font-semibold leading-5 text-stone-600"
            style={{ gridColumn: `span ${s.len}` }}>
            {monthLabel(s.dt, s.len, locale)}
          </div>
        ))}

        {/* day-of-week + date row */}
        <div data-sticky-col className="sticky left-0 top-5 z-30 border-b border-stone-200 bg-white px-2 pb-2 text-[11px] font-medium text-stone-400 sm:px-3">{tr('Tipe kamar', 'Room type')}</div>
        {dates.map((d) => <DayHead key={d} date={d} today={today} />)}

        {/* room rows */}
        {rooms.map((r) => {
          const firstCell = dates.map((d) => cells.get(cellKey(d, r.code))).find(Boolean)
          return (
            <div key={r.code} className="contents">
              <button
                type="button"
                onClick={() => onSelectRoom(r.code)}
                className="sticky left-0 z-10 flex flex-col items-start justify-center border-b border-r border-stone-100 bg-white px-2 py-2 text-left hover:bg-stone-50 sm:px-3"
                title={tr('Pilih seluruh baris pada rentang yang terlihat', 'Select the whole row across the visible range')}
              >
                <span className="text-xs font-medium leading-tight text-stone-800 sm:text-sm">{r.name}</span>
                <span className="text-[10px] leading-tight text-stone-400">{units[r.code] ?? '–'} {tr('unit', 'units')} · {tr('jatah default', 'default allotment')} {firstCell?.jatah_default ?? '–'}</span>
              </button>
              {dates.map((d) => {
                const k = cellKey(d, r.code)
                const cell = cells.get(k)
                return (
                  <div key={k} className="border-b border-stone-100 p-0.5">
                    <CellTile
                      date={d} room={r.code} cell={cell} today={today} size="compact"
                      selected={selected.has(k)}
                    />
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** Full "Oktober 2026" when there is room, shorter when the month only has a day or two in view. */
function monthLabel(dt: Date, len: number, locale: string): string {
  if (len >= 3) return dt.toLocaleDateString(locale, { month: 'long', year: 'numeric' })
  if (len === 2) return dt.toLocaleDateString(locale, { month: 'short', year: 'numeric' })
  return dt.toLocaleDateString(locale, { month: 'short' })
}

function DayHead({ date, today }: { date: string; today: string }) {
  const { lang } = useLang()
  const dt = new Date(date + 'T00:00:00')
  const tone = useDayTone(date)
  return (
    <div title={tone.nama} className={`sticky top-5 z-20 border-b border-stone-200 bg-white pb-2 text-center ${tone.cls || (date === today ? 'text-gold-dark' : 'text-stone-500')}`}>
      <div className="text-[10px] font-medium">{dowShort(lang)[dt.getDay()]}</div>
      <div className="text-sm font-semibold tabular-nums">{dt.getDate()}</div>
    </div>
  )
}
