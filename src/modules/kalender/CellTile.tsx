import { NotePencil, SignIn, SignOut } from '@phosphor-icons/react'
import type { CalendarCell } from './types'
import { useLang } from '../../i18n'
import { cellState, cellStateClasses, formatShortRupiah, STOP_SELL_STRIPE, useDayTone } from './helpers'

type Size = 'compact' | 'big' | 'mini'

export default function CellTile({
  date, room, cell, today, selected, size,
}: {
  date: string
  room: string
  cell: CalendarCell | undefined
  today: string
  selected: boolean
  size: Size
}) {
  const { tr, locale } = useLang()
  const st = cellState(cell, today)
  const past = st === 'lewat'
  const day = Number(date.slice(8, 10))
  const tone = useDayTone(date)
  const title = [!tone.sunday ? tone.nama : null, cell?.diskon_persen ? tr(`Diskon ${Number(cell.diskon_persen)}% (normal ${formatShortRupiah(cell.harga_normal, locale)})`, `Discount ${Number(cell.diskon_persen)}% (regular ${formatShortRupiah(cell.harga_normal, locale)})`) : null].filter(Boolean).join(' · ') || undefined

  const base = 'relative select-none overflow-hidden rounded-lg text-left transition-shadow [-webkit-touch-callout:none]'
  const ring = selected ? 'ring-2 ring-stone-900 ring-offset-1' : 'ring-1 ring-stone-100'
  const cursor = past ? 'cursor-default' : 'cursor-pointer'
  const pad = size === 'mini' ? 'px-1 py-1' : size === 'compact' ? 'px-1 py-1 sm:px-1.5 sm:py-1.5' : 'p-1 sm:p-2.5'
  const weekend = [0, 6].includes(new Date(date + 'T00:00:00').getDay())

  return (
    <button
      type="button"
      title={title}
      aria-disabled={past || undefined}
      data-date={date}
      data-room={room}
      data-past={past ? '1' : undefined}
      className={`${base} ${ring} ${cursor} ${pad} w-full ${cellStateClasses(st)} ${weekend && st === 'tersedia' ? 'bg-stone-50/60' : ''} ${date === today ? 'outline outline-1 outline-offset-[-1px] outline-gold' : ''}`}
      style={st === 'ditutup' ? STOP_SELL_STRIPE : undefined}
    >
      {!!cell?.diskon_persen && <span className="absolute inset-x-0 top-0 h-[3px] bg-red-500" />}
      {cell?.sumber_harga === 'manual' && (
        <span className="absolute right-1 top-1 size-1.5 rounded-full bg-gold-soft" title={tr('Harga manual', 'Manual rate')} />
      )}

      <div className={`flex items-center justify-between ${size === 'mini' ? '' : 'mb-0.5'}`}>
        <span className={`tabular-nums ${size === 'big' ? 'text-xs font-semibold sm:text-sm' : 'text-[11px] font-medium'} ${tone.cls || (date === today ? 'text-gold-dark' : '')}`}>
          {day}
          {/* first day of a month: short month name inside the box, next to the number */}
          {day === 1 && size !== 'mini' && (
            <span className="ml-0.5 text-[9px] font-semibold uppercase tracking-wide text-gold-dark sm:text-[10px]">
              {new Date(date + 'T00:00:00').toLocaleDateString(locale, { month: 'short' }).replace('.', '')}
            </span>
          )}
        </span>
        {!!cell?.jumlah_booking && size !== 'mini' && (
          <span className="rounded-full bg-stone-900 px-1.5 py-[1px] text-[9px] font-semibold text-white tabular-nums">{cell.jumlah_booking}</span>
        )}
        {!!cell?.jumlah_booking && size === 'mini' && <span className="size-1 rounded-full bg-stone-900" />}
      </div>

      <div className={`truncate text-[9px] leading-tight tabular-nums sm:text-[10px] ${st === 'ditutup' ? 'line-through decoration-stone-400' : ''}`}>
        {formatShortRupiah(cell?.harga_efektif, locale)}
        {!!cell?.diskon_persen && size !== 'mini' && <span className="ml-1 hidden text-[9px] font-bold text-red-600 sm:inline">-{Number(cell.diskon_persen)}%</span>}
      </div>

      {size !== 'mini' && cell && (
        <div className={`whitespace-nowrap tabular-nums leading-tight ${size === 'big' ? 'text-[10px] sm:text-[11px]' : 'text-[10px]'} ${cell.sisa <= 0 ? 'font-semibold' : 'opacity-70'}`}>
          {cell.sisa}/{cell.jatah ?? cell.jatah_default}
        </div>
      )}

      {size === 'big' && (cell?.tutup_checkin || cell?.tutup_checkout || cell?.catatan) && (
        <div className="mt-1 flex items-center gap-1 text-stone-400">
          {cell?.tutup_checkin && <SignIn size={11} weight="bold" className="text-rose-500" />}
          {cell?.tutup_checkout && <SignOut size={11} weight="bold" className="text-rose-500" />}
          {cell?.catatan && <NotePencil size={11} />}
        </div>
      )}
    </button>
  )
}
