import type { ReactNode } from 'react'
import { Card } from '../ui'
import { roomName } from '../rooms'
import { useLang, type Lang } from '../i18n'

/** Guest behaviour sections of Laporan (laporan_perilaku). Pure view: Laporan loads the data and keeps it live. */

export type Perilaku = {
  tak_terlayani: { total: number; per_kamar: { kamar: string; n: number }[]; per_tanggal: { tanggal: string; n: number; kamar: string }[]; per_tempat: Record<string, number> }
  harga: {
    booking_lunas: number; room_night: number; adr: number | null; rata_lead_hari: number | null; rata_malam: number | null
    lead: Record<'h0_1' | 'h2_7' | 'h8_30' | 'h31_90' | 'h90', number>; malam: Record<'m1' | 'm2' | 'm3' | 'm4', number>
    hari_checkin: number[]; per_kamar: { kamar: string; booking: number; room_night: number; pendapatan: number; adr: number | null }[]
  }
  corong: Record<'pricelist_dibuka' | 'tanggal_dipilih' | 'lanjut_pesan' | 'checkout_dibuka' | 'isi_data' | 'booking_dibuat' | 'klik_bayar' | 'lunas', number>
  metode: { metode: string; dipilih: number; lunas: number; tidak_bayar: number; median_menit: number | null }[]
  metode_belum_dipilih: number
  promo: { voucher: { kode: string; dipakai: number; lunas: number; pendapatan: number; diskon: number }[]; booking_diskon: number; total_diskon: number; pendapatan_dengan_diskon: number }
  sales: { oleh: string; link: number; lunas: number; pendapatan: number; rata_diskon_persen: number | null }[]
  loyal: { tamu_lunas: number; tamu_berulang: number; booking_dari_tamu_berulang: number; teratas: { nama: string; booking: number; total: number; terakhir: string }[] }
  upsell: { tampil: number; klik: number; jadi_booking: number }
  // added 28 Sep 2026 (migration 20260928e); optional so an older DB function still renders
  gagal?: { alasan: string; tahap: string; n: number; tamu: number }[]
  voucher_gagal?: { voucher: string; alasan: string; n: number }[]
  wa?: { checkout: number; status: number; tanpa_booking: number }
  asal?: { asal: string; buka: number; booking: number; lunas: number }[]
}

// roomName: src/rooms.ts
const rpL = (n: number | null, locale: string) => (n == null ? '–' : `Rp${Number(n).toLocaleString(locale)}`)
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '–')
const HARI: [string, string][] = [['Min', 'Sun'], ['Sen', 'Mon'], ['Sel', 'Tue'], ['Rab', 'Wed'], ['Kam', 'Thu'], ['Jum', 'Fri'], ['Sab', 'Sat']]
// [Indonesia, English]; event codes themselves are never translated
const TEMPAT: Record<string, [string, string]> = { kalender: ['Kalender pricelist', 'Pricelist calendar'], form: ['Formulir pemesanan', 'Booking form'], checkout: ['Halaman checkout', 'Checkout page'] }
const ALASAN: Record<string, [string, string]> = {
  TANGGAL_KOSONG: ['Tanggal belum dipilih', 'Dates not selected'], NAMA_KOSONG: ['Nama belum diisi', 'Name not entered'], WA_TIDAK_VALID: ['Nomor WhatsApp salah / kurang', 'Invalid or incomplete WhatsApp number'],
  KAPASITAS_LEBIH: ['Jumlah tamu melebihi kapasitas kamar', 'Guest count exceeds room capacity'], BELUM_SETUJU_SK: ['Syarat & ketentuan belum disetujui', 'Terms & conditions not accepted'],
  TURNSTILE_BELUM: ['Verifikasi keamanan belum selesai', 'Security check not completed'], TURNSTILE_GAGAL: ['Verifikasi keamanan ditolak', 'Security check rejected'],
  STOK_HABIS: ['Kamar habis saat dipesan', 'Room sold out at time of booking'], DATA_TAMU_TIDAK_LENGKAP: ['Data tamu ditolak server', 'Guest details rejected by the server'],
  EMAIL_TIDAK_VALID: ['Email tidak valid', 'Invalid email'], EMAIL_WAJIB: ['Email belum diisi', 'Email not entered'], TOTAL_TIDAK_VALID: ['Total tidak valid', 'Invalid total'], ERROR_LAIN: ['Kesalahan lain / koneksi', 'Other error / connection'],
  VOUCHER_TIDAK_ADA: ['Kode tidak ditemukan / tidak aktif', 'Code not found / inactive'], VOUCHER_TIDAK_BERLAKU: ['Tidak berlaku pada tanggal tersebut', 'Not valid for those dates'],
  VOUCHER_KAMAR: ['Tidak berlaku untuk kamar tersebut', 'Not valid for that room'], VOUCHER_MIN_MALAM: ['Kurang dari minimal malam', 'Below minimum nights'], VOUCHER_HABIS: ['Kuota habis', 'Quota exhausted'],
  VOUCHER_BELUM_MULAI: ['Masa pemesanan belum dimulai', 'Booking period not yet started'], VOUCHER_BERAKHIR: ['Masa pemesanan telah berakhir', 'Booking period has ended'], VOUCHER_BATAS_TAMU: ['Tamu sudah pernah menggunakan', 'Guest has already used it'],
}
const ASAL: Record<string, [string, string]> = {
  pricelist: ['Tombol Bayar Online (pricelist)', "'Pay Online' button (pricelist)"], hero: ['Formulir pemesanan halaman depan', 'Homepage booking form'], langsung: ['Langsung / link lain', 'Direct / other link'],
}
const alasan = (a: string, lang: Lang) => ALASAN[a]?.[lang === 'en' ? 1 : 0] ?? a

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <Card className="p-4">
      <h3 className="text-sm font-semibold text-stone-900">{title}</h3>
      {hint && <p className="mb-3 text-xs text-stone-500">{hint}</p>}
      {!hint && <div className="mb-3" />}
      {children}
    </Card>
  )
}
function Bar({ label, n, max, note, tone = 'bg-gold' }: { label: string; n: number; max: number; note?: string; tone?: string }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-36 shrink-0 truncate text-stone-600" title={label}>{label}</span>
      <div className="h-4 flex-1 overflow-hidden rounded bg-stone-100"><div className={`h-full rounded ${tone}`} style={{ width: `${(n / Math.max(1, max)) * 100}%` }} /></div>
      <span className="w-20 shrink-0 text-right tabular-nums text-stone-700">{n}{note && <span className="ml-1 text-stone-400">{note}</span>}</span>
    </div>
  )
}
const Mini = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-lg bg-stone-50 px-3 py-2"><div className="text-[11px] text-stone-500">{label}</div><div className="font-semibold text-stone-800">{value}</div></div>
)
const Empty = ({ children }: { children: ReactNode }) => <p className="text-xs text-stone-400">{children}</p>
function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[480px] text-left text-xs">
        <thead className="text-stone-400"><tr>{head.map((h, i) => <th key={h} className={`py-1.5 pr-3 font-medium ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-stone-100 text-stone-700">
          {rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={`py-1.5 pr-3 ${j ? 'text-right tabular-nums' : ''}`}>{c}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  )
}

export default function LaporanPerilaku({ d }: { d: Perilaku }) {
  const { tr, lang, locale } = useLang()
  const rp = (n: number | null) => rpL(n, locale)
  const tgl = (dt: string) => new Date(dt + 'T00:00:00').toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
  const L = lang === 'en' ? 1 : 0
  const t = d.tak_terlayani, h = d.harga, c = d.corong
  const corong = [
    { label: tr('Membuka pricelist', 'Opened pricelist'), n: c.pricelist_dibuka },
    { label: tr('Memilih tanggal', 'Selected dates'), n: c.tanggal_dipilih },
    { label: tr('Menekan lanjutkan', 'Clicked continue'), n: c.lanjut_pesan },
    { label: tr('Membuka halaman pemesanan', 'Opened booking page'), n: c.checkout_dibuka },
    { label: tr('Mulai mengisi data', 'Started entering details'), n: c.isi_data },
    { label: tr('Reservasi dibuat', 'Reservation created'), n: c.booking_dibuat },
    { label: tr('Membuka halaman pembayaran', 'Opened payment page'), n: c.klik_bayar },
    { label: tr('Lunas', 'Paid'), n: c.lunas },
  ]
  const corongMax = Math.max(1, ...corong.map((x) => x.n))
  const lead = [
    { label: tr('H-0 sampai H-1', '0–1 days before arrival'), n: h.lead.h0_1 }, { label: tr('H-2 sampai H-7', '2–7 days before'), n: h.lead.h2_7 }, { label: tr('H-8 sampai H-30', '8–30 days before'), n: h.lead.h8_30 },
    { label: tr('H-31 sampai H-90', '31–90 days before'), n: h.lead.h31_90 }, { label: tr('Lebih dari H-90', 'More than 90 days before'), n: h.lead.h90 },
  ]
  const malam = [{ label: tr('1 malam', '1 night'), n: h.malam.m1 }, { label: tr('2 malam', '2 nights'), n: h.malam.m2 }, { label: tr('3 malam', '3 nights'), n: h.malam.m3 }, { label: tr('4 malam atau lebih', '4 nights or more'), n: h.malam.m4 }]

  return (
    <div className="space-y-3">
      <h2 className="pt-2 text-sm font-semibold uppercase tracking-wide text-stone-500">{tr('Perilaku tamu', 'Guest behaviour')}</h2>

      <div className="grid gap-3 lg:grid-cols-2">
        <Section title={tr('Permintaan yang tidak terlayani', 'Unfulfilled demand')} hint={tr('Tamu yang memilih kamar/tanggal yang penuh atau kurang. Tanggal yang sering muncul = kandidat untuk menaikkan tarif atau menambah jatah.', 'Guests who chose a room/date that was sold out or short. Dates that appear often are candidates for a rate increase or more allotment.')}>
          {t.total === 0 ? <Empty>{tr('Belum ada tamu yang menemui kamar penuh pada rentang ini.', 'No guests hit a sold-out room in this range.')}</Empty> : (
            <div className="space-y-3">
              <p className="text-2xl font-semibold tabular-nums text-stone-900">{t.total}<span className="ml-1 text-xs font-normal text-stone-500">{tr('kali menemui kamar penuh', 'times a sold-out room was hit')}</span></p>
              <div className="space-y-1.5">{t.per_kamar.map((k) => <Bar key={k.kamar} label={roomName(k.kamar)} n={k.n} max={t.total} tone="bg-rose-400" />)}</div>
              {t.per_tanggal.length > 0 && (
                <Table head={[tr('Tanggal check-in paling dicari', 'Most requested check-in dates'), tr('Dicari', 'Requests'), tr('Kamar terbanyak', 'Top room')]}
                  rows={t.per_tanggal.map((x) => [tgl(x.tanggal), `${x.n}×`, roomName(x.kamar)])} />
              )}
              <p className="text-[11px] text-stone-400">{Object.entries(t.per_tempat).map(([k, n]) => `${TEMPAT[k]?.[L] ?? k}: ${n}`).join(' · ')}</p>
            </div>
          )}
        </Section>

        <Section title={tr('Pola pemesanan & menginap', 'Booking & stay patterns')} hint={tr('Dari reservasi yang lunas. ADR = tarif kamar rata-rata per malam (sebelum pajak, tanpa add-on).', 'From paid reservations. ADR = average daily rate per room night (before tax, excluding add-ons).')}>
          {h.booking_lunas === 0 ? <Empty>{tr('Belum ada reservasi lunas pada rentang ini.', 'No paid reservations in this range.')}</Empty> : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                <Mini label="ADR" value={rp(h.adr)} />
                <Mini label="Room nights" value={String(h.room_night)} />
                <Mini label={tr('Pemesanan rata-rata', 'Average lead time')} value={h.rata_lead_hari == null ? '–' : tr(`H-${h.rata_lead_hari}`, `${h.rata_lead_hari} days`)} />
                <Mini label={tr('Lama menginap rata-rata', 'Average length of stay')} value={h.rata_malam == null ? '–' : tr(`${h.rata_malam} malam`, `${h.rata_malam} nights`)} />
              </div>
              <div>
                <p className="mb-1.5 text-[11px] font-medium text-stone-500">{tr('Seberapa awal tamu memesan', 'How far ahead guests book')}</p>
                <div className="space-y-1.5">{lead.map((x) => <Bar key={x.label} label={x.label} n={x.n} max={h.booking_lunas} note={pct(x.n, h.booking_lunas)} />)}</div>
              </div>
              <div>
                <p className="mb-1.5 text-[11px] font-medium text-stone-500">{tr('Lama menginap', 'Length of stay')}</p>
                <div className="space-y-1.5">{malam.map((x) => <Bar key={x.label} label={x.label} n={x.n} max={h.booking_lunas} note={pct(x.n, h.booking_lunas)} />)}</div>
              </div>
              <div>
                <p className="mb-1.5 text-[11px] font-medium text-stone-500">{tr('Hari check-in', 'Check-in day')}</p>
                <div className="flex h-20 items-end gap-1.5">
                  {h.hari_checkin.map((n, i) => (
                    <div key={i} className="flex flex-1 flex-col items-center justify-end gap-1">
                      <span className="text-[10px] tabular-nums text-stone-500">{n}</span>
                      <div className="w-full rounded-t bg-gold" style={{ height: `${(n / Math.max(1, ...h.hari_checkin)) * 100}%`, minHeight: n ? 4 : 0 }} />
                      <span className={`text-[10px] ${i === 0 ? 'text-red-600' : 'text-stone-400'}`}>{HARI[i][L]}</span>
                    </div>
                  ))}
                </div>
              </div>
              <Table head={[tr('Kamar', 'Room'), tr('Reservasi', 'Reservations'), 'Room nights', 'ADR', tr('Pendapatan', 'Revenue')]}
                rows={h.per_kamar.map((k) => [roomName(k.kamar), k.booking, k.room_night, rp(k.adr), rp(k.pendapatan)])} />
            </div>
          )}
        </Section>

        <Section title={tr('Di mana tamu berhenti', 'Where guests drop off')} hint={tr('Dari membuka pricelist hingga lunas (reservasi website). Persentase = yang melanjutkan dari langkah sebelumnya.', 'From opening the pricelist to payment (website reservations). Percentage = share continuing from the previous step.')}>
          <div className="space-y-1.5">
            {corong.map((x, i) => (
              <Bar key={x.label} label={x.label} n={x.n} max={corongMax} note={i > 0 && corong[i - 1].n ? pct(x.n, corong[i - 1].n) : undefined} />
            ))}
          </div>
          <p className="mt-2 text-[11px] text-stone-400">{tr('Tamu yang memesan lewat formulir halaman depan/modal lama tidak melewati kalender, sehingga angka pada langkah awal bisa lebih kecil daripada langkah berikutnya.', 'Guests who book through the homepage form or the old modal do not pass through the calendar, so the early-step figures can be lower than the later steps.')}</p>
        </Section>

        <Section title={tr('Metode pembayaran', 'Payment method')} hint={tr('Metode yang dipilih tamu di halaman DOKU, termasuk yang tidak jadi membayar.', 'Method chosen by guests on the DOKU page, including those who did not complete payment.')}>
          {d.metode.length === 0 ? <Empty>{tr('Belum ada data metode pada rentang ini.', 'No payment method data in this range.')}</Empty> : (
            <Table head={[tr('Metode', 'Method'), tr('Dipilih', 'Selected'), tr('Lunas', 'Paid'), tr('Tidak membayar', 'Not paid'), tr('Median waktu bayar', 'Median time to pay')]}
              rows={d.metode.map((m) => [m.metode, m.dipilih, m.lunas, <span className={m.tidak_bayar ? 'text-rose-600' : ''}>{m.tidak_bayar} ({pct(m.tidak_bayar, m.dipilih)})</span>,
                m.median_menit == null ? '–' : `${m.median_menit} ${tr('menit', 'min')}`])} />
          )}
          {d.metode_belum_dipilih > 0 && <p className="mt-2 text-[11px] text-stone-500">{tr(`${d.metode_belum_dipilih} tamu membuka halaman DOKU tetapi pergi sebelum memilih metode.`, `${d.metode_belum_dipilih} guests opened the DOKU page but left before choosing a method.`)}</p>}
        </Section>

        <Section title={tr('Voucher & diskon', 'Vouchers & discounts')} hint={tr('Apakah potongan harga menghasilkan reservasi yang dibayar.', 'Whether discounts lead to paid reservations.')}>
          <div className="mb-3 grid grid-cols-3 gap-2 text-sm">
            <Mini label={tr('Reservasi lunas berdiskon', 'Discounted paid reservations')} value={String(d.promo.booking_diskon)} />
            <Mini label={tr('Total potongan', 'Total discount')} value={rp(d.promo.total_diskon)} />
            <Mini label={tr('Pendapatan berdiskon', 'Discounted revenue')} value={rp(d.promo.pendapatan_dengan_diskon)} />
          </div>
          {d.promo.voucher.length === 0 ? <Empty>{tr('Belum ada voucher yang digunakan pada rentang ini.', 'No vouchers used in this range.')}</Empty> : (
            <Table head={[tr('Kode', 'Code'), tr('Digunakan', 'Used'), tr('Lunas', 'Paid'), tr('Potongan', 'Discount'), tr('Pendapatan', 'Revenue')]}
              rows={d.promo.voucher.map((v) => [<span className="font-mono">{v.kode}</span>, v.dipakai, v.lunas, rp(v.diskon), rp(v.pendapatan)])} />
          )}
        </Section>

        <Section title={tr('Kinerja sales', 'Sales performance')} hint={tr('Link pembayaran yang dibuat setiap sales beserta hasilnya.', 'Payment links created by each sales person and their results.')}>
          {d.sales.length === 0 ? <Empty>{tr('Belum ada link pembayaran sales pada rentang ini.', 'No sales payment links in this range.')}</Empty> : (
            <Table head={['Sales', 'Link', tr('Lunas', 'Paid'), tr('Konversi', 'Conversion'), tr('Diskon rata-rata', 'Average discount'), tr('Pendapatan', 'Revenue')]}
              rows={d.sales.map((s) => [s.oleh.split('@')[0], s.link, s.lunas, pct(s.lunas, s.link),
                s.rata_diskon_persen == null ? '–' : `${s.rata_diskon_persen}%`, rp(s.pendapatan)])} />
          )}
        </Section>

        <Section title={tr('Tamu berulang', 'Repeat guests')} hint={tr('Dikenali dari nomor WhatsApp yang sama, dihitung dari semua reservasi lunas.', 'Identified by the same WhatsApp number, counted across all paid reservations.')}>
          <div className="mb-3 grid grid-cols-3 gap-2 text-sm">
            <Mini label={tr('Tamu yang pernah membayar', 'Guests who have paid')} value={String(d.loyal.tamu_lunas)} />
            <Mini label={tr('Tamu berulang', 'Repeat guests')} value={`${d.loyal.tamu_berulang} (${pct(d.loyal.tamu_berulang, d.loyal.tamu_lunas)})`} />
            <Mini label={tr('Reservasi dari tamu berulang', 'Reservations from repeat guests')} value={String(d.loyal.booking_dari_tamu_berulang)} />
          </div>
          {d.loyal.teratas.length === 0 ? <Empty>{tr('Belum ada tamu yang memesan lebih dari sekali.', 'No guests have booked more than once.')}</Empty> : (
            <Table head={[tr('Tamu', 'Guest'), tr('Reservasi', 'Reservations'), 'Total', tr('Terakhir', 'Last')]}
              rows={d.loyal.teratas.map((g) => [g.nama, g.booking, rp(g.total), new Date(g.terakhir).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })])} />
          )}
        </Section>

        <Section title={tr('Mengapa reservasi gagal dikirim', 'Why reservations failed to submit')} hint={tr('Tamu menekan tombol pesan tetapi ditolak. Form = belum lengkap di layar; server = ditolak sistem (mis. kamar keburu habis).', 'Guests pressed the book button but were rejected. Form = incomplete on screen; server = rejected by the system (e.g. the room sold out in the meantime).')}>
          {!d.gagal?.length ? <Empty>{tr('Belum ada reservasi yang gagal dikirim pada rentang ini.', 'No failed reservation submissions in this range.')}</Empty> : (
            <Table head={[tr('Alasan', 'Reason'), tr('Tahap', 'Stage'), tr('Kejadian', 'Events'), tr('Tamu', 'Guests')]}
              rows={d.gagal.map((g) => [alasan(g.alasan, lang), g.tahap === 'server' ? 'Server' : 'Form', g.n, g.tamu])} />
          )}
        </Section>

        <Section title={tr('Voucher yang ditolak', 'Rejected vouchers')} hint={tr('Kode yang dimasukkan tamu tetapi tidak dapat digunakan. Kode yang sering muncul kemungkinan promo lama yang masih beredar.', 'Codes guests entered that could not be used. Frequently seen codes may be old promotions still in circulation.')}>
          {!d.voucher_gagal?.length ? <Empty>{tr('Belum ada kode voucher yang ditolak pada rentang ini.', 'No rejected voucher codes in this range.')}</Empty> : (
            <Table head={[tr('Kode', 'Code'), tr('Alasan', 'Reason'), tr('Percobaan', 'Attempts')]}
              rows={d.voucher_gagal.map((v) => [<span className="font-mono">{v.voucher}</span>, alasan(v.alasan, lang), `${v.n}×`])} />
          )}
        </Section>

        <Section title={tr('Memilih WhatsApp daripada bayar online', 'Chose WhatsApp instead of paying online')} hint={tr('Kunjungan yang menekan tombol WhatsApp di halaman pemesanan atau halaman status.', 'Visits that pressed the WhatsApp button on the booking page or status page.')}>
          <div className="grid grid-cols-3 gap-2 text-sm">
            <Mini label={tr('Dari halaman pemesanan', 'From the booking page')} value={String(d.wa?.checkout ?? 0)} />
            <Mini label={tr('Tanpa membuat reservasi', 'Without creating a reservation')} value={`${d.wa?.tanpa_booking ?? 0} (${pct(d.wa?.tanpa_booking ?? 0, d.wa?.checkout ?? 0)})`} />
            <Mini label={tr('Dari halaman status', 'From the status page')} value={String(d.wa?.status ?? 0)} />
          </div>
        </Section>

        <Section title={tr('Asal tamu ke halaman pemesanan', 'Where guests reach the booking page from')} hint={tr('Tombol mana yang membawa tamu ke halaman pemesanan, dan berapa yang menjadi reservasi.', 'Which button brought guests to the booking page, and how many became reservations.')}>
          {!d.asal?.length ? <Empty>{tr('Belum ada kunjungan ke halaman pemesanan pada rentang ini.', 'No visits to the booking page in this range.')}</Empty> : (
            <Table head={[tr('Asal', 'Source'), tr('Kunjungan', 'Visits'), tr('Reservasi', 'Reservations'), tr('Lunas', 'Paid'), tr('Konversi', 'Conversion')]}
              rows={d.asal.map((a) => [ASAL[a.asal]?.[L] ?? a.asal, a.buka, a.booking, a.lunas, pct(a.lunas, a.buka)])} />
          )}
        </Section>

        <Section title={tr('Upsell kamar lain', 'Room upsell')} hint={tr('Saat kamar pilihan penuh, website menawarkan tipe lain yang masih tersedia.', 'When the chosen room is sold out, the website offers other available room types.')}>
          <div className="grid grid-cols-3 gap-2 text-sm">
            <Mini label={tr('Tawaran ditampilkan', 'Offers shown')} value={String(d.upsell.tampil)} />
            <Mini label={tr('Diklik', 'Clicked')} value={`${d.upsell.klik} (${pct(d.upsell.klik, d.upsell.tampil)})`} />
            <Mini label={tr('Menjadi reservasi', 'Converted to reservation')} value={`${d.upsell.jadi_booking} (${pct(d.upsell.jadi_booking, d.upsell.klik)})`} />
          </div>
        </Section>
      </div>
    </div>
  )
}
