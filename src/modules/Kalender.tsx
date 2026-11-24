import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { CaretDown, CaretLeft, CaretRight } from '@phosphor-icons/react'
import { toast } from '../toast'
import { useLang } from '../i18n'
import { Card, Skeleton } from '../ui'
import { ROOMS } from './Inventori'
import MultiGrid from './kalender/MultiGrid'
import YearView from './kalender/YearView'
import MonthView, { monthGrid } from './kalender/MonthView'
import ListView from './kalender/ListView'
import SidePanel from './kalender/SidePanel'
import { fetchBookingSetting, fetchCalendarRange, fetchHariLibur, fetchRole, fetchRoomUnits, saveCalendar } from './kalender/api'
import type { BookingSetting, CalendarCell, CalendarSaveSet, CellKey, Role, RoomCode, ViewMode } from './kalender/types'
import { addDays, cellKey, daysInMonth, formatDateId, LiburContext, rectangleKeys, todayJakarta, ymd, type Libur } from './kalender/helpers'

const LONG_PRESS_MS = 300
const MOVE_SLOP = 8 // px a finger may drift during the long-press before it counts as a scroll

type DragCell = { date: string; room: string; past: boolean }
type Drag = {
  id: number; touch: boolean
  sx: number; sy: number; x: number; y: number // start / latest pointer position
  cell: DragCell // cell under the pointer at pointerdown
  active: boolean; moved: boolean
  timer: number | null; raf: number | null
  lastKey: string
}

const VIEWS: { key: ViewMode; label: { id: string; en: string } }[] = [
  { key: 'multi', label: { id: 'Multi', en: 'Multi' } },
  { key: 'bulan', label: { id: 'Bulan', en: 'Month' } },
  { key: 'tahun', label: { id: 'Tahun', en: 'Year' } },
  { key: 'daftar', label: { id: 'Daftar', en: 'List' } },
]

function useDesktopWindowLen() {
  const [len, setLen] = useState(() => (typeof window !== 'undefined' && window.innerWidth >= 1024 ? 21 : 7))
  useEffect(() => {
    const onResize = () => setLen(window.innerWidth >= 1024 ? 21 : 7)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return len
}

export default function Kalender() {
  const { tr, lang, locale } = useLang()
  const today = todayJakarta()
  const windowLen = useDesktopWindowLen()

  const [view, setView] = useState<ViewMode>('multi')
  const [viewMenuOpen, setViewMenuOpen] = useState(false)
  const [cursor, setCursor] = useState(() => new Date())
  const [selectedRoom, setSelectedRoom] = useState<RoomCode>(ROOMS[0].code)

  const [cells, setCells] = useState<Map<CellKey, CalendarCell>>(new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadTick, setReloadTick] = useState(0)

  const [role, setRole] = useState<Role>(null)
  const [bookingSetting, setBookingSetting] = useState<BookingSetting | null>(null)
  const [units, setUnits] = useState<Record<string, number>>({})
  const [libur, setLibur] = useState<Map<string, Libur>>(new Map())

  const [selected, setSelected] = useState<Set<CellKey>>(new Set())
  const [saving, setSaving] = useState(false)
  const anchorRef = useRef<{ date: string; room: string } | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const gridRef = useRef<HTMLDivElement>(null)

  // ---- static reference data ----
  useEffect(() => {
    fetchRole().then(setRole).catch((e) => toast(e.message, 'err'))
    fetchBookingSetting().then(setBookingSetting).catch((e) => toast(e.message, 'err'))
    fetchRoomUnits().then(setUnits).catch((e) => toast(e.message, 'err'))
    fetchHariLibur().then(setLibur).catch((e) => toast(e.message, 'err'))
  }, [])

  // ---- date axes for the active view ----
  const multiDates = useMemo(
    () => Array.from({ length: windowLen }, (_, i) => ymd(addDays(cursor, i))),
    [cursor, windowLen],
  )
  // Bulan view shows 6 continuous weeks (runs into next month), so load / select across that span
  const monthDatesArr = useMemo(() => monthGrid(cursor), [cursor])
  const yearDatesArr = useMemo(() => {
    const out: string[] = []
    for (let m = 0; m < 12; m++) for (const d of daysInMonth(new Date(cursor.getFullYear(), m, 1))) out.push(d)
    return out
  }, [cursor])

  const activeDates = view === 'multi' ? multiDates : view === 'tahun' ? yearDatesArr : monthDatesArr
  const activeRooms = view === 'multi' ? ROOMS.map((r) => r.code) : [selectedRoom]

  // ---- data loading ----
  useEffect(() => {
    let cancelled = false
    const from = activeDates[0], to = activeDates[activeDates.length - 1]
    setLoading(true); setError(null)
    fetchCalendarRange(from, to)
      .then((rows) => {
        if (cancelled) return
        setCells((prev) => {
          const next = new Map(prev)
          for (const r of rows) next.set(cellKey(r.tanggal, r.room_code), r)
          return next
        })
      })
      .catch((e) => !cancelled && setError(e.message ?? String(e)))
      .finally(() => !cancelled && setLoading(false))
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, cursor.getTime(), windowLen, reloadTick])

  const visibleCells = useMemo(
    () => activeDates.flatMap((d) => activeRooms.map((r) => cells.get(cellKey(d, r))).filter((c): c is CalendarCell => !!c)),
    [activeDates, activeRooms, cells],
  )

  // ---- selection ----
  // Pointer Events + hit-testing by coordinates (elementFromPoint), so the same code drives mouse, pen and touch.
  // Mouse/pen: drag starts at once. Touch: a quick swipe scrolls; press-and-hold ~300 ms (finger still) enters selection mode.
  const ctxRef = useRef({ dates: activeDates, rooms: activeRooms, today })
  ctxRef.current = { dates: activeDates, rooms: activeRooms, today }

  const clearSelection = () => { setSelected(new Set()); anchorRef.current = null }
  const cellAt = (x: number, y: number): DragCell | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-date][data-room]')
    if (!el || !gridRef.current?.contains(el)) return null
    return { date: el.dataset.date!, room: el.dataset.room!, past: el.dataset.past === '1' }
  }
  // rectangle from the anchor; past dates are never selectable
  const extendTo = (cell: DragCell | null) => {
    const d = dragRef.current, anchor = anchorRef.current
    if (!d || !anchor || !cell || cell.past) return
    const key = cellKey(cell.date, cell.room)
    if (d.lastKey === key) return
    d.lastKey = key
    const { dates, rooms, today: t } = ctxRef.current
    setSelected(new Set([...rectangleKeys(anchor, cell, dates, rooms)].filter((k) => k.slice(0, 10) >= t)))
  }
  const beginAt = (cell: DragCell, shiftKey: boolean) => {
    if (shiftKey && anchorRef.current) {
      setSelected(rectangleKeys(anchorRef.current, cell, ctxRef.current.dates, ctxRef.current.rooms))
    } else {
      anchorRef.current = { date: cell.date, room: cell.room }
      setSelected(new Set([cellKey(cell.date, cell.room)]))
    }
  }
  const endDrag = () => {
    const d = dragRef.current
    if (d?.timer != null) window.clearTimeout(d.timer)
    if (d?.raf != null) cancelAnimationFrame(d.raf)
    dragRef.current = null
  }
  // scroll the Multi grid sideways while the pointer sits near its left/right edge
  const autoScrollTick = () => {
    const d = dragRef.current
    if (!d?.active) return
    const sc = gridRef.current?.querySelector<HTMLElement>('[data-dragscroll]')
    if (sc && sc.scrollWidth > sc.clientWidth) {
      const r = sc.getBoundingClientRect()
      const zone = 48
      const stickyW = sc.querySelector<HTMLElement>('[data-sticky-col]')?.offsetWidth ?? 0
      const leftEdge = r.left + stickyW + zone, rightEdge = r.right - zone
      let v = 0
      if (d.y > r.top - 80 && d.y < r.bottom + 80) {
        if (d.x < leftEdge) v = -Math.min(1, (leftEdge - d.x) / zone) * 18
        else if (d.x > rightEdge) v = Math.min(1, (d.x - rightEdge) / zone) * 18
      }
      if (v) { sc.scrollLeft += v; extendTo(cellAt(d.x, d.y)) }
    }
    d.raf = requestAnimationFrame(autoScrollTick)
  }
  const activate = (d: Drag, cell: DragCell, shiftKey: boolean) => {
    d.active = true
    beginAt(cell, shiftKey)
    d.lastKey = cellKey(cell.date, cell.room)
    d.raf = requestAnimationFrame(autoScrollTick)
  }
  const onGridPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const cell = cellAt(e.clientX, e.clientY)
    if (!cell || cell.past) return
    endDrag()
    const d: Drag = { id: e.pointerId, touch: e.pointerType === 'touch', sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, cell, active: false, moved: false, timer: null, raf: null, lastKey: '' }
    dragRef.current = d
    if (d.touch) {
      d.timer = window.setTimeout(() => {
        d.timer = null
        if (dragRef.current !== d) return
        navigator.vibrate?.(10)
        activate(d, cell, false)
      }, LONG_PRESS_MS)
    } else {
      activate(d, cell, e.shiftKey)
    }
  }
  // keyboard (Enter/Space on a focused cell) arrives as a click with detail 0
  const onGridClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (e.detail !== 0) return
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-date][data-room]')
    if (el && el.dataset.past !== '1') beginAt({ date: el.dataset.date!, room: el.dataset.room!, past: false }, e.shiftKey)
  }

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current
      if (!d || e.pointerId !== d.id) return
      if (!d.touch && e.buttons === 0) { endDrag(); return } // button released outside the window
      d.x = e.clientX; d.y = e.clientY
      if (!d.active) {
        if (d.touch && Math.hypot(d.x - d.sx, d.y - d.sy) > MOVE_SLOP) {
          // finger travelled before the long-press fired: it is a scroll, not a selection
          if (d.timer != null) { window.clearTimeout(d.timer); d.timer = null }
          d.moved = true
        }
        return
      }
      extendTo(cellAt(d.x, d.y))
    }
    const onUp = (e: PointerEvent) => {
      const d = dragRef.current
      if (!d || e.pointerId !== d.id) return
      // quick tap on touch = plain click on that cell
      if (e.type === 'pointerup' && d.touch && !d.active && !d.moved && d.timer != null) beginAt(d.cell, false)
      endDrag()
    }
    // once selection mode is on, stop the finger from scrolling the page/grid (needs a non-passive listener)
    const onTouchMove = (e: TouchEvent) => { if (dragRef.current?.active && e.cancelable) e.preventDefault() }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { endDrag(); clearSelection() } }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    window.addEventListener('touchmove', onTouchMove, { passive: false })
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('keydown', onKey)
      endDrag()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { endDrag(); clearSelection() }, [view])

  // list view: plain click (no drag)
  const cellDown = (date: string, room: string, shiftKey?: boolean) => beginAt({ date, room, past: false }, !!shiftKey)
  const selectRoomRow = (room: string) => {
    anchorRef.current = { date: activeDates[0], room }
    setSelected(new Set(activeDates.filter((d) => d >= today).map((d) => cellKey(d, room))))
  }

  // ---- save / reset ----
  const doSave = async (set: CalendarSaveSet, days: number[]) => {
    const rooms = [...new Set([...selected].map((k) => k.split('|')[1]))]
    const dates = [...new Set([...selected].map((k) => k.split('|')[0]))].sort()
    setSaving(true)
    try {
      const res = await saveCalendar({ rooms, from: dates[0], to: dates[dates.length - 1], days, set })
      toast(tr(`Tersimpan · ${res.sel_diubah} sel`, `Saved · ${res.sel_diubah} ${res.sel_diubah === 1 ? 'cell' : 'cells'}`))
      setReloadTick((t) => t + 1)
    } catch (e: unknown) {
      const err = e as { message?: string; details?: string }
      if (err.message === 'UNAUTHORIZED') toast(tr('Hanya owner dan sales yang dapat mengubah kalender.', 'Only owners and sales can edit the calendar.'), 'err')
      else if (err.message === 'JATAH_KURANG') {
        const [tanggal, roomCode] = (err.details ?? '').split(' ')
        const nama = ROOMS.find((r) => r.code === roomCode)?.name ?? roomCode
        toast(tr(`Jatah lebih kecil dari kamar yang sudah terjual pada ${tanggal ? formatDateId(tanggal, locale) : ''} (${nama})`, `Allotment is lower than the rooms already sold on ${tanggal ? formatDateId(tanggal, locale) : ''} (${nama})`), 'err')
      } else if (err.message === 'JATAH_MELEBIHI_UNIT') {
        const [, roomCode, unit] = (err.details ?? '').split(' ')
        const nama = ROOMS.find((r) => r.code === roomCode)?.name ?? roomCode
        toast(tr(`Jatah ${nama} maksimal ${unit} kamar (jumlah unit fisik)`, `Allotment for ${nama} cannot exceed ${unit} rooms (physical units)`), 'err')
      } else if (err.message === 'DISKON_MELEBIHI') toast(tr(`Diskon maksimal ${err.details}% untuk peran Anda`, `Maximum discount is ${err.details}% for your role`), 'err')
      else toast(err.message ?? tr('Gagal menyimpan', 'Could not save'), 'err')
    } finally { setSaving(false) }
  }
  const doReset = async (days: number[]) => {
    const rooms = [...new Set([...selected].map((k) => k.split('|')[1]))]
    const dates = [...new Set([...selected].map((k) => k.split('|')[0]))].sort()
    setSaving(true)
    try {
      const res = await saveCalendar({ rooms, from: dates[0], to: dates[dates.length - 1], days, set: { reset: true } })
      toast(tr(`Dikembalikan ke default · ${res.sel_diubah} sel`, `Reset to default · ${res.sel_diubah} ${res.sel_diubah === 1 ? 'cell' : 'cells'}`))
      setReloadTick((t) => t + 1)
    } catch (e: unknown) {
      toast((e as { message?: string }).message ?? tr('Gagal', 'Failed'), 'err')
    } finally { setSaving(false) }
  }

  // ---- title / navigation ----
  const periodTitle = view === 'tahun' ? String(cursor.getFullYear())
    : cursor.toLocaleDateString(locale, { month: 'long', year: 'numeric' })
  // navigable range: this year and next (prices are usually set 3-6 months ahead)
  const minYear = new Date().getFullYear()
  const maxYear = minYear + 1
  const clamp = (d: Date) => (d.getFullYear() < minYear ? new Date(minYear, 0, 1) : d.getFullYear() > maxYear ? new Date(maxYear, 11, 1) : d)
  const shift = (n: number) => setCursor((c) => clamp(
    view === 'tahun' ? new Date(c.getFullYear() + n, c.getMonth(), 1)
    : view === 'multi' ? addDays(c, n * windowLen)
    : new Date(c.getFullYear(), c.getMonth() + n, 1)))
  const MONTHS = Array.from({ length: 12 }, (_, m) => new Date(2000, m, 1).toLocaleDateString(locale, { month: 'long' }))
  const selectCls = 'rounded-lg bg-white px-2.5 py-1.5 text-sm font-semibold text-stone-900 ring-1 ring-stone-200 hover:bg-stone-50'
  const goToday = () => setCursor(new Date())

  return (
    <LiburContext.Provider value={libur}>
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center gap-2 p-3">
        <h2 className="sr-only">{periodTitle}</h2>
        {view !== 'tahun' && (
          <select aria-label={tr('Bulan', 'Month')} value={cursor.getMonth()} className={selectCls}
            onChange={(e) => setCursor(new Date(cursor.getFullYear(), Number(e.target.value), 1))}>
            {MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
          </select>
        )}
        <select aria-label={tr('Tahun', 'Year')} value={cursor.getFullYear()} className={selectCls}
          onChange={(e) => setCursor(new Date(Number(e.target.value), cursor.getMonth(), 1))}>
          {Array.from({ length: maxYear - minYear + 1 }, (_, i) => minYear + i).map((y) => <option key={y} value={y}>{y}</option>)}
        </select>

        <div className="relative">
          <button onClick={() => setViewMenuOpen((v) => !v)}
            className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-stone-600 ring-1 ring-stone-200 hover:bg-stone-50">
            {VIEWS.find((v) => v.key === view)?.label[lang]}<CaretDown size={13} />
          </button>
          {viewMenuOpen && (
            <div className="absolute left-0 top-full z-30 mt-1 w-32 overflow-hidden rounded-lg bg-white py-1 shadow-lg ring-1 ring-stone-200">
              {VIEWS.map((v) => (
                <button key={v.key} onClick={() => { setView(v.key); setViewMenuOpen(false) }}
                  className={`block w-full px-3 py-1.5 text-left text-sm ${view === v.key ? 'bg-stone-100 font-medium text-stone-900' : 'text-stone-600 hover:bg-stone-50'}`}>
                  {v.label[lang]}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button onClick={() => shift(-1)} aria-label={tr('Sebelumnya', 'Previous')} className="rounded-lg p-1.5 text-stone-500 ring-1 ring-stone-200 hover:bg-stone-50"><CaretLeft size={15} /></button>
          <button onClick={() => shift(1)} aria-label={tr('Berikutnya', 'Next')} className="rounded-lg p-1.5 text-stone-500 ring-1 ring-stone-200 hover:bg-stone-50"><CaretRight size={15} /></button>
          <button onClick={goToday} className="rounded-lg px-2.5 py-1.5 text-sm font-medium text-stone-600 ring-1 ring-stone-200 hover:bg-stone-50">{tr('Hari ini', 'Today')}</button>
        </div>

        {view !== 'multi' && (
          <div className="flex flex-wrap gap-1.5">
            {ROOMS.map((r) => (
              <button key={r.code} onClick={() => setSelectedRoom(r.code)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${selectedRoom === r.code ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600'}`}>
                {r.name}
              </button>
            ))}
          </div>
        )}

        <Legend />
      </Card>

      {error && (
        <Card className="flex items-center justify-between p-3 text-sm text-red-700">
          {error}
          <button onClick={() => setReloadTick((t) => t + 1)} className="font-medium underline">{tr('Coba lagi', 'Retry')}</button>
        </Card>
      )}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <Card className="min-w-0 flex-1 overflow-hidden p-3">
          {loading && !cells.size ? <Skeleton className="h-96 w-full" /> : (
            <div ref={gridRef} className="select-none [-webkit-touch-callout:none]"
              onPointerDown={onGridPointerDown} onClick={onGridClick} onContextMenu={(e) => e.preventDefault()}>
              {view === 'multi' && (
                <MultiGrid rooms={ROOMS} units={units} dates={multiDates} cells={cells} today={today}
                  selected={selected} onSelectRoom={selectRoomRow} />
              )}
              {view === 'bulan' && (
                <MonthView cursor={cursor} room={selectedRoom} cells={cells} today={today}
                  selected={selected} />
              )}
              {view === 'tahun' && (
                <YearView year={cursor.getFullYear()} room={selectedRoom} cells={cells} today={today}
                  selected={selected} />
              )}
              {view === 'daftar' && (
                <ListView cursor={cursor} room={selectedRoom} cells={cells} today={today} selected={selected} onRowClick={cellDown} />
              )}
            </div>
          )}
        </Card>

        <SidePanel
          selectedKeys={selected} cellsMap={cells} visibleCells={visibleCells} bookingSetting={bookingSetting}
          rooms={ROOMS} units={units} role={role} saving={saving}
          onClose={clearSelection} onSave={doSave} onReset={doReset} onGotoHarga={() => {}}
        />
      </div>

    </div>
    </LiburContext.Provider>
  )
}

function Legend() {
  const { tr } = useLang()
  const items: { label: string; cls: string }[] = [
    { label: tr('Tersedia', 'Available'), cls: 'bg-white ring-1 ring-stone-200' },
    { label: tr('Habis', 'Sold out'), cls: 'bg-rose-50' },
    { label: tr('Ditutup', 'Stop sell'), cls: 'bg-stone-200' },
    { label: tr('Harga belum ada', 'No rate set'), cls: 'bg-white border-b-2 border-dashed border-amber-300' },
  ]
  return (
    <div className="flex w-full flex-wrap items-center gap-3 pt-1 text-[11px] text-stone-500">
      {items.map((it) => (
        <span key={it.label} className="flex items-center gap-1.5">
          <span className={`size-2.5 rounded ${it.cls}`} /> {it.label}
        </span>
      ))}
      <span className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-gold-soft" /> {tr('Harga manual', 'Manual rate')}</span>
      <span className="flex items-center gap-1.5"><span className="h-1 w-2.5 rounded bg-red-500" /> {tr('Diskon', 'Discount')}</span>
      <span className="flex items-center gap-1.5"><span className="font-semibold text-red-600">12</span> {tr('Minggu / libur nasional', 'Sunday / public holiday')}</span>
      <span className="flex items-center gap-1.5"><span className="font-semibold text-orange-500">12</span> {tr('Cuti bersama', 'Collective leave')}</span>
    </div>
  )
}
