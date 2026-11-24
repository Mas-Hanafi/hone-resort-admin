import { useMemo } from 'react'
import type { CalendarCell, CellKey, RoomCode } from './types'
import { useLang } from '../../i18n'
import { cellKey, dowShort, ymd } from './helpers'
import CellTile from './CellTile'

/** 6 continuous weeks starting on the Sunday of the week that holds the 1st. */
export function monthGrid(cursor: Date): string[] {
  const d = new Date(cursor.getFullYear(), cursor.getMonth(), 1)
  d.setDate(1 - d.getDay())
  return Array.from({ length: 42 }, () => { const s = ymd(d); d.setDate(d.getDate() + 1); return s })
}

export default function MonthView({
  cursor, room, cells, today, selected,
}: {
  cursor: Date
  room: RoomCode
  cells: Map<CellKey, CalendarCell>
  today: string
  selected: Set<string>
}) {
  const { lang } = useLang()
  const dates = useMemo(() => monthGrid(cursor), [cursor])

  return (
    <div>
      <div className="grid grid-cols-7 gap-1 text-center sm:gap-1.5 text-xs font-medium text-stone-400">
        {dowShort(lang).map((d, i) => <div key={d} className={i === 0 ? 'text-red-600' : undefined}>{d}</div>)}
      </div>
      <div className="mt-1.5 grid grid-cols-7 gap-1 sm:gap-1.5">
        {dates.map((d) => {
          const k = cellKey(d, room)
          const other = Number(d.slice(5, 7)) - 1 !== cursor.getMonth()
          return (
            <div key={d} className={`relative sm:aspect-square ${other ? 'opacity-70' : ''}`}>
              <CellTile
                date={d} room={room} cell={cells.get(k)} today={today} size="big"
                selected={selected.has(k)}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}
