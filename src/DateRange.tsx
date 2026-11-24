import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { DayPicker, type DayButtonProps } from 'react-day-picker'
import { id as idLocale, enGB as enLocale } from 'react-day-picker/locale'
import 'react-day-picker/style.css'
import { CalendarBlank } from '@phosphor-icons/react'
import { Popover, useIsPhone } from './DateField'
import { useLang } from './i18n'

/** Check-in / check-out picker that behaves like the website's booking form: picking check-in jumps
 *  straight to check-out, and check-out can't be chosen before check-in. Dates are 'YYYY-MM-DD'. */

export type StayRange = { from: string; to: string }
type Libur = { nama: string; jenis: 'nasional' | 'cuti_bersama' }
type Props = {
  value: StayRange
  onChange: (r: StayRange) => void
  /** nightly price under each date (the website shows the same "1.250K") */
  priceOf?: (ymd: string) => number | null | undefined
  /** a night that can be sold; closed nights can't be a check-in or sit inside the stay */
  isOpenNight?: (ymd: string) => boolean
  libur?: Map<string, Libur>
  onOpen?: () => void
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const parse = (s: string) => (s ? new Date(s + 'T00:00:00') : undefined)
const addDays = (s: string, n: number) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return ymd(d) }
const nights = (a: string, b: string) => Math.round((new Date(b + 'T00:00:00').getTime() - new Date(a + 'T00:00:00').getTime()) / 864e5)
const label = (s: string, locale: string) => new Date(s + 'T00:00:00').toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
const formatK = (n: number, locale: string) => `${Math.round(n / 1000).toLocaleString(locale)}K`

const DayData = createContext<{ priceOf?: Props['priceOf']; libur?: Map<string, Libur> }>({})

function PriceDay({ day, modifiers, children, className, ...rest }: DayButtonProps) {
  const { locale } = useLang()
  const { priceOf, libur } = useContext(DayData)
  const ds = ymd(day.date)
  const l = libur?.get(ds)
  const tone = l?.jenis === 'cuti_bersama' ? 'rdp-cuti' : l?.jenis === 'nasional' || day.date.getDay() === 0 ? 'rdp-libur' : ''
  const price = modifiers.disabled || modifiers.outside ? null : priceOf?.(ds)
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (modifiers.focused) ref.current?.focus() }, [modifiers.focused])
  return (
    <button ref={ref} {...rest} className={`${className ?? ''} ${tone}`} title={l?.nama}>
      <span className="rdp-daynum">{children}</span>
      {price ? <span className="rdp-price">{formatK(price, locale)}</span> : null}
    </button>
  )
}
const COMPONENTS = { DayButton: PriceDay }

export default function DateRange({ value, onChange, priceOf, isOpenNight, libur, onOpen }: Props) {
  const { tr, lang, locale } = useLang()
  const [open, setOpen] = useState(false)
  const [pick, setPick] = useState<'from' | 'to'>('from')
  const [needFrom, setNeedFrom] = useState(false) // clicked check-out first
  const box = useRef<HTMLDivElement>(null)
  const today = ymd(new Date())
  const phone = useIsPhone()
  const twoMonths = !phone && typeof window !== 'undefined' && window.innerWidth >= 1024

  const show = (p: 'from' | 'to') => {
    const noFrom = p === 'to' && !value.from
    setNeedFrom(noFrom)
    setPick(noFrom ? 'from' : p)
    setOpen(true)
    onOpen?.()
  }

  const onDay = (d: Date) => {
    const ds = ymd(d)
    setNeedFrom(false)
    if (pick === 'from' || !value.from || ds <= value.from) {
      onChange({ from: ds, to: '' })
      setPick('to')
      return
    }
    onChange({ from: value.from, to: ds })
    setPick('from')
    setOpen(false)
  }

  const disabled = (d: Date) => {
    const ds = ymd(d)
    if (ds < today) return true
    if (!isOpenNight) return false
    if (pick === 'to' && value.from && ds > value.from) {
      // every night from check-in up to the night before this check-out must be sellable
      for (let n = value.from; n < ds; n = addDays(n, 1)) if (!isOpenNight(n)) return true
      return false
    }
    return !isOpenNight(ds)
  }

  const hint = needFrom ? tr('Pilih check-in dulu', 'Select check-in first') : pick === 'from' ? tr('Pilih tanggal check-in', 'Select check-in date') : tr('Sekarang pilih check-out →', 'Now select check-out →')
  const field = (on: boolean) =>
    `flex min-h-11 w-full items-center gap-2 rounded-[10px] border bg-white px-3 py-2.5 text-left transition-all ${on ? 'border-gold ring-2 ring-gold/20' : 'border-neutral-200 hover:border-gold'}`
  const lbl = 'mb-1.5 block text-[10px] font-semibold uppercase tracking-[0.22em] text-neutral-400'

  return (
    <div ref={box} className="relative">
      <div className="grid grid-cols-2 gap-3">
        {(['from', 'to'] as const).map((k) => (
          <div key={k}>
            <span className={lbl}>{k === 'from' ? 'Check-in' : 'Check-out'}</span>
            <button type="button" onClick={() => show(k)} className={field(open && pick === k)}>
              <CalendarBlank size={15} className={open && pick === k ? 'text-gold' : 'text-neutral-300'} />
              <span className={`truncate text-[13px] ${value[k] ? 'text-neutral-800' : 'text-neutral-400'}`}>{value[k] ? label(value[k], locale) : tr('Pilih tanggal', 'Select date')}</span>
            </button>
          </div>
        ))}
      </div>
      {value.from && value.to && (
        <p className="mt-1.5 text-[11px] text-neutral-500">{nights(value.from, value.to)} {tr('malam', nights(value.from, value.to) === 1 ? 'night' : 'nights')}</p>
      )}

      {open && (
        <Popover anchor={box} onClose={() => setOpen(false)} align="right" className="md:p-5" titleOnDesktop
          title={<span className={needFrom ? 'font-semibold text-red-600' : 'text-gold-dark'}>{hint}</span>}>
          <DayData.Provider value={{ priceOf, libur }}>
            <DayPicker
              mode="range" locale={lang === 'en' ? enLocale : idLocale} numberOfMonths={twoMonths ? 2 : 1} className="rdp-hone" components={COMPONENTS}
              selected={{ from: parse(value.from), to: parse(value.to) }} onSelect={() => {}} onDayClick={onDay}
              disabled={disabled} defaultMonth={parse(value.from) ?? new Date()} startMonth={new Date()}
            />
          </DayData.Provider>
          {value.from && (
            <button type="button" onClick={() => { onChange({ from: '', to: '' }); setPick('from') }}
              className="mt-2 inline-flex min-h-11 items-center text-[11px] text-neutral-500 underline-offset-2 hover:text-neutral-800 hover:underline md:min-h-0">{tr('Hapus tanggal', 'Clear dates')}</button>
          )}
        </Popover>
      )}
    </div>
  )
}
