import { useMemo } from 'react'
import type { CalendarCell, CellKey, RoomCode } from './types'
import { useLang } from '../../i18n'
import { cellKey, dowInitial, ymd } from './helpers'
import CellTile from './CellTile'

function monthDates(year: number, month: number): (string | null)[] {
  const first = new Date(year, month, 1)
  const out: (string | null)[] = Array(first.getDay()).fill(null)
  const cur = new Date(first)
  while (cur.getMonth() === month) { out.push(ymd(cur)); cur.setDate(cur.getDate() + 1) }
  return out
}

export default function YearView({
  year, room, cells, today, selected,
}: {
  year: number
  room: RoomCode
  cells: Map<CellKey, CalendarCell>
  today: string
  selected: Set<string>
}) {
  const { lang, locale } = useLang()
  const months = useMemo(() => Array.from({ length: 12 }, (_, m) => ({
    m,
    label: new Date(year, m, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' }),
    dates: monthDates(year, m),
  })), [year, locale])

  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
      {months.map(({ m, label, dates }) => (
        <div key={m} className="rounded-xl ring-1 ring-stone-200 p-3">
          <p className="mb-2 text-xs font-semibold capitalize text-stone-700">{label}</p>
          <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-stone-400">
            {dowInitial(lang).map((d, i) => <div key={i} className={i === 0 ? 'text-red-600' : undefined}>{d}</div>)}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-1">
            {dates.map((d, i) => {
              if (!d) return <div key={i} />
              const k = cellKey(d, room)
              return (
                <CellTile
                  key={d} date={d} room={room} cell={cells.get(k)} today={today} size="mini"
                  selected={selected.has(k)}
                />
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
