import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { DayPicker } from 'react-day-picker'
import { id as idLocale, enGB as enLocale } from 'react-day-picker/locale'
import { useLang } from './i18n'
import 'react-day-picker/style.css'
import { CalendarBlank, X } from '@phosphor-icons/react'

/** One date (or date + time) in the gold website theme, replacing the browser's own date/datetime inputs.
 *  value: 'YYYY-MM-DD', or 'YYYY-MM-DDTHH:mm' with withTime; '' = empty. */

const PHONE_QUERY = '(max-width: 767px)'

export function useIsPhone() {
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && window.matchMedia(PHONE_QUERY).matches)
  useEffect(() => {
    const m = window.matchMedia(PHONE_QUERY)
    const f = () => setPhone(m.matches)
    f()
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  return phone
}

type Pos = { top: number; left: number; maxH: number }

/** Calendar popup rendered through a portal on document.body, so no ancestor (animation, transform,
 *  overflow) can trap or clip it. Phone = dimmed backdrop + bottom sheet; desktop = popover anchored to
 *  `anchor` (flips up when there is no room below, follows scroll / resize). Render it only while open. */
export function Popover({ anchor, onClose, title, titleOnDesktop, align = 'left', className = '', children }: {
  anchor: RefObject<HTMLElement | null>
  onClose: () => void
  title?: ReactNode
  titleOnDesktop?: boolean
  align?: 'left' | 'right'
  className?: string
  children: ReactNode
}) {
  const { tr } = useLang()
  const phone = useIsPhone()
  const panel = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<Pos | null>(null)
  const close = useRef(onClose)
  useEffect(() => { close.current = onClose })

  // Escape closes on every device
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current() }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [])

  // desktop: pointerdown outside the panel and the trigger closes it (the phone backdrop handles its own tap)
  useEffect(() => {
    if (phone) return
    const away = (e: PointerEvent) => {
      const t = e.target as Node
      if (panel.current?.contains(t) || anchor.current?.contains(t)) return
      close.current()
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [phone, anchor])

  // phone: page behind the sheet must not scroll
  useEffect(() => {
    if (!phone) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [phone])

  const place = useCallback(() => {
    const a = anchor.current, p = panel.current
    if (!a || !p) return
    const r = a.getBoundingClientRect()
    const w = p.offsetWidth, h = p.scrollHeight
    const vw = window.innerWidth, vh = window.innerHeight
    const gap = 8, m = 8
    const left = Math.max(m, Math.min(align === 'right' ? r.right - w : r.left, vw - w - m))
    const below = vh - r.bottom - gap - m
    const above = r.top - gap - m
    const up = h > below && above > below
    const maxH = Math.max(160, up ? above : below)
    const top = up ? Math.max(m, r.top - gap - Math.min(h, maxH)) : r.bottom + gap
    setPos((o) => (o && o.top === top && o.left === left && o.maxH === maxH ? o : { top, left, maxH }))
  }, [anchor, align])

  useLayoutEffect(() => {
    if (phone) return
    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    const ro = new ResizeObserver(place)
    if (panel.current) ro.observe(panel.current)
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); ro.disconnect() }
  }, [phone, place])

  const showTitle = title && (phone || titleOnDesktop)
  const header = showTitle ? (
    <div className="mb-3 flex items-center justify-between gap-2">
      <span className="text-[10px] uppercase tracking-[0.25em]">{title}</span>
      <button type="button" aria-label={tr('Tutup', 'Close')} onClick={() => onClose()}
        className="-mr-2 grid size-11 place-items-center rounded-full text-neutral-400 hover:text-neutral-800 md:size-8"><X size={18} /></button>
    </div>
  ) : null

  return createPortal(
    // React events bubble through portals to the React parent: stop them so a modal behind can't react to clicks in here
    <div onClick={(e) => e.stopPropagation()}>
      {phone ? (
        <>
          <div className="animate-backdrop fixed inset-0 z-[70] bg-black/40" onClick={() => onClose()} />
          <div ref={panel} role="dialog" aria-modal="true"
            className="animate-sheet fixed inset-x-0 bottom-0 z-[70] max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-[20px] bg-white px-4 pt-3 shadow-[0_-10px_40px_rgba(0,0,0,0.15)]"
            style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))', paddingLeft: 'max(1rem, env(safe-area-inset-left))', paddingRight: 'max(1rem, env(safe-area-inset-right))' }}>
            {header}
            {children}
          </div>
        </>
      ) : (
        <div ref={panel} role="dialog"
          className={`fixed z-[70] overflow-y-auto rounded-[16px] bg-white p-4 shadow-2xl ring-1 ring-neutral-200/70 ${className}`}
          style={{ top: pos?.top ?? 0, left: pos?.left ?? 0, maxHeight: pos?.maxH, visibility: pos ? 'visible' : 'hidden' }}>
          {header}
          {children}
        </div>
      )}
    </div>,
    document.body,
  )
}

type Props = {
  value: string
  onChange: (v: string) => void
  withTime?: boolean
  min?: string
  max?: string
  placeholder?: string
  clearable?: boolean
  compact?: boolean // toolbar size
  className?: string
  'aria-label'?: string
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'))
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'))

export default function DateField({ value, onChange, withTime, min, max, placeholder, clearable, compact, className = '', ...rest }: Props) {
  const { tr, lang, locale } = useLang()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const date = value.slice(0, 10)
  const time = withTime ? value.slice(11, 16) || '00:00' : ''
  const [hh, mm] = time ? time.split(':') : ['00', '00']

  const emit = (d: string, t = time) => onChange(withTime ? `${d}T${t || '00:00'}` : d)
  const pick = (d: Date | undefined) => {
    if (!d) return
    emit(ymd(d))
    if (!withTime) setOpen(false)
  }
  const shown = date
    ? new Date(date + 'T00:00:00').toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) + (withTime ? `, ${time} WIB` : '')
    : placeholder ?? tr('Pilih tanggal', 'Select date')
  const minTime = min?.slice(0, 10), maxTime = max?.slice(0, 10)
  const sel = 'rounded-lg border border-neutral-200 bg-white px-2 py-2.5 text-base text-neutral-800 outline-none focus:border-gold md:py-1.5 md:text-sm'
  const link = 'inline-flex min-h-11 items-center md:min-h-0'

  return (
    <div ref={box} className={`relative ${className}`}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-label={rest['aria-label']} aria-haspopup="dialog" aria-expanded={open}
        className={`flex min-h-11 w-full items-center gap-2 border bg-white text-left transition-all md:min-h-0 ${compact ? 'rounded-lg px-2.5 py-1.5' : 'rounded-[10px] px-3 py-2'} ${open ? 'border-gold ring-2 ring-gold/20' : 'border-neutral-200 hover:border-gold'}`}>
        <CalendarBlank size={15} className={open ? 'text-gold' : 'text-neutral-400'} />
        <span className={`truncate text-sm ${date ? 'text-neutral-800' : 'text-neutral-400'}`}>{shown}</span>
      </button>
      {open && (
        <Popover anchor={box} onClose={() => setOpen(false)} title={<span className="text-gold-dark">{withTime ? tr('Pilih tanggal & jam', 'Select date & time') : tr('Pilih tanggal', 'Select date')}</span>}>
          <div className="flex justify-center">
            <DayPicker mode="single" locale={lang === 'en' ? enLocale : idLocale} className="rdp-hone rdp-compact"
              selected={date ? new Date(date + 'T00:00:00') : undefined} onSelect={pick}
              defaultMonth={date ? new Date(date + 'T00:00:00') : new Date()}
              disabled={[...(minTime ? [{ before: new Date(minTime + 'T00:00:00') }] : []), ...(maxTime ? [{ after: new Date(maxTime + 'T00:00:00') }] : [])]} />
          </div>
          {withTime && (
            <div className="mt-2 flex items-center gap-2 border-t border-neutral-100 pt-3 text-sm text-neutral-600">
              {tr('Jam', 'Time')}
              <select className={sel} value={hh} disabled={!date} onChange={(e) => emit(date, `${e.target.value}:${mm}`)}>{HOURS.map((h) => <option key={h}>{h}</option>)}</select>
              :
              <select className={sel} value={MINUTES.includes(mm) ? mm : '00'} disabled={!date} onChange={(e) => emit(date, `${hh}:${e.target.value}`)}>{MINUTES.map((m) => <option key={m}>{m}</option>)}</select>
              <span className="text-xs text-neutral-400">WIB</span>
            </div>
          )}
          <div className="mt-3 flex items-center gap-4 text-[11px] md:gap-3">
            <button type="button" className={`${link} font-medium text-gold-dark hover:underline`} onClick={() => pick(new Date())}>{tr('Hari ini', 'Today')}</button>
            {clearable && value && <button type="button" className={`${link} text-neutral-500 hover:text-neutral-800 hover:underline`} onClick={() => { onChange(''); setOpen(false) }}>{tr('Hapus', 'Clear')}</button>}
            {withTime && <button type="button" className="ml-auto inline-flex min-h-11 items-center rounded-lg bg-ink px-4 font-semibold uppercase tracking-[0.12em] text-gold hover:bg-gold hover:text-ink md:min-h-0 md:px-3 md:py-1.5" onClick={() => setOpen(false)}>{tr('Selesai', 'Done')}</button>}
          </div>
        </Popover>
      )}
    </div>
  )
}
