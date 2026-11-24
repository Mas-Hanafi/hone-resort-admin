import { useLang } from '../../i18n'
import type { CalendarCell, CellKey, RoomCode } from './types'
import { cellKey, daysInMonth, formatDateId, formatFullRupiah, reasonNotSellable, useDayTone } from './helpers'

export default function ListView({
  cursor, room, cells, today, selected, onRowClick,
}: {
  cursor: Date
  room: RoomCode
  cells: Map<CellKey, CalendarCell>
  today: string
  selected: Set<string>
  onRowClick: (date: string, room: string, shiftKey: boolean) => void
}) {
  const { tr, locale } = useLang()
  const dates = daysInMonth(cursor)

  return (
    <div>
    <div className="mb-1 h-5 text-xs font-semibold leading-5 text-stone-700">
      {cursor.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}
    </div>
    <div className="divide-y divide-stone-100 rounded-xl ring-1 ring-stone-200">
      {dates.map((d) => {
        const k = cellKey(d, room)
        const cell = cells.get(k)
        const reason = reasonNotSellable(cell, today, tr)
        const past = d < today
        return (
          <button
            key={d}
            type="button"
            aria-disabled={past || undefined}
            onClick={(e) => { if (!past) onRowClick(d, room, e.shiftKey) }}
            className={`flex w-full items-center justify-between px-4 py-2.5 text-left transition-colors ${
              selected.has(k) ? 'bg-stone-900/[0.04] ring-1 ring-inset ring-stone-900' : 'hover:bg-stone-50'
            } ${past ? 'cursor-default opacity-40' : 'cursor-pointer'}`}
          >
            <DateLabel date={d} />
            <span className="flex items-center gap-2">
              {reason && <span className="text-xs font-medium text-stone-400">{reason}</span>}
              <span className="text-sm font-semibold tabular-nums text-stone-900">{formatFullRupiah(cell?.harga_efektif, locale)}</span>
            </span>
          </button>
        )
      })}
    </div>
    </div>
  )
}

function DateLabel({ date }: { date: string }) {
  const { locale } = useLang()
  const tone = useDayTone(date)
  return (
    <span className={`text-sm ${tone.cls || 'text-stone-700'}`}>
      {formatDateId(date, locale, { weekday: 'short', day: 'numeric', month: 'long' })}
      {tone.nama && !tone.sunday && <span className="ml-2 text-xs opacity-80">{tone.nama}</span>}
    </span>
  )
}
