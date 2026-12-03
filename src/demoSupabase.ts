// Interactive Demo Supabase Adapter — active ONLY when VITE_DEMO_MODE=true and real Supabase env vars are unset.
// Provides realistic synthetic resort data for H One Resort Admin (Owner / Sales / Front Office roles).
import type { Session, SupabaseClient } from '@supabase/supabase-js'

export type DemoAdminRole = 'owner' | 'sales' | 'front_office'

export const DEMO_ADMIN_ACCOUNTS: { role: DemoAdminRole; email: string; label: [string, string]; desc: [string, string] }[] = [
  { role: 'owner', email: 'owner@hone-resort.id', label: ['Owner (Pemilik)', 'Owner'], desc: ['Akses penuh: harga, booking, konten website, voucher & laporan', 'Full access: rates, bookings, website CMS, vouchers & reports'] },
  { role: 'sales', email: 'sales@hone-resort.id', label: ['Sales & Reservasi', 'Sales & Reservations'], desc: ['Kalender harga, booking, link pembayaran, voucher & laporan', 'Rate calendar, bookings, payment links, vouchers & reports'] },
  { role: 'front_office', email: 'fo@hone-resort.id', label: ['Front Office', 'Front Office'], desc: ['Hari Ini: check-in, check-out, papan kamar & riwayat tamu', 'Today board: check-in, check-out, room board & guest arrivals'] },
]

export const DEMO_ADMIN_PASSWORD = 'demo-resort'

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const addDays = (base: Date, n: number) => { const d = new Date(base); d.setDate(d.getDate() + n); return ymd(d) }

function buildSeedState() {
  const now = new Date()
  const today = ymd(now)
  const yesterday = addDays(now, -1)
  const tomorrow = addDays(now, 1)
  const dayPlus2 = addDays(now, 2)
  const dayPlus4 = addDays(now, 4)
  const dayMinus3 = addDays(now, -3)

  const room_type = [
    { room_code: 'sup_sv', nama: 'Superior Sea View', aktif: true, tampil_web: true, urutan: 1, jumlah_unit: 7, harga_weekday: 1300000, harga_weekend: 1550000, luas: '32 m²', kapasitas: 2 },
    { room_code: 'sup_gv', nama: 'Superior Garden View', aktif: true, tampil_web: true, urutan: 2, jumlah_unit: 9, harga_weekday: 1260000, harga_weekend: 1490000, luas: '32 m²', kapasitas: 2 },
    { room_code: 'dlx_sv', nama: 'Deluxe Sea View', aktif: true, tampil_web: true, urutan: 3, jumlah_unit: 8, harga_weekday: 1450000, harga_weekend: 1750000, luas: '42 m²', kapasitas: 2 },
    { room_code: 'dlx_gv', nama: 'Deluxe Garden View', aktif: true, tampil_web: true, urutan: 4, jumlah_unit: 5, harga_weekday: 1350000, harga_weekend: 1650000, luas: '42 m²', kapasitas: 2 },
    { room_code: 'suite_sv', nama: 'Suite Sea View', aktif: true, tampil_web: true, urutan: 5, jumlah_unit: 1, harga_weekday: 2250000, harga_weekend: 2850000, luas: '65 m²', kapasitas: 2 },
  ]

  const rooms = [
    { id: 'rm-101', nomor: '101', room_code: 'sup_sv', aktif: true },
    { id: 'rm-102', nomor: '102', room_code: 'sup_sv', aktif: true },
    { id: 'rm-103', nomor: '103', room_code: 'sup_gv', aktif: true },
    { id: 'rm-104', nomor: '104', room_code: 'sup_gv', aktif: true },
    { id: 'rm-201', nomor: '201', room_code: 'dlx_sv', aktif: true },
    { id: 'rm-202', nomor: '202', room_code: 'dlx_sv', aktif: true },
    { id: 'rm-203', nomor: '203', room_code: 'dlx_gv', aktif: true },
    { id: 'rm-301', nomor: '301', room_code: 'suite_sv', aktif: true },
  ]

  const booking = [
    {
      id: 'bk-01', kode: 'HON-A91F204C8B', sumber: 'web', room_code: 'suite_sv', checkin: today, checkout: dayPlus2,
      jumlah_kamar: 1, dewasa: 2, anak: 0, nama: 'Prasetyo Nugroho', wa: '081234567801', email: 'prasetyo@demo.id',
      catatan: 'Honeymoon setup, minta floating breakfast pagi', total: 4850000, status: 'lunas',
      expires_at: new Date(Date.now() + 864e5).toISOString(), dibuat_oleh: null, catatan_admin: null,
      pg_provider: 'doku', paid_at: new Date(Date.now() - 3600_000 * 6).toISOString(),
      created_at: new Date(Date.now() - 3600_000 * 6.1).toISOString(),
      pg_payload: { service: { id: 'QRIS' }, acquirer: { name: 'QRIS' } }, alasan_batal: null,
      room_id: null, deposit_jenis: null, deposit: null, checked_in_at: null, info_kedatangan_at: null, apoa_reported_at: null, kewarganegaraan: 'Indonesia',
    },
    {
      id: 'bk-02', kode: 'HON-B42E189D1A', sumber: 'web', room_code: 'dlx_sv', checkin: yesterday, checkout: tomorrow,
      jumlah_kamar: 1, dewasa: 2, anak: 1, nama: 'Siti Wulandari', wa: '081398765432', email: 'siti.w@demo.id',
      catatan: 'Extra bed untuk anak', total: 3500000, status: 'checked_in',
      expires_at: new Date(Date.now() + 864e5).toISOString(), dibuat_oleh: null, catatan_admin: null,
      pg_provider: 'doku', paid_at: new Date(Date.now() - 864e5 * 2).toISOString(),
      created_at: new Date(Date.now() - 864e5 * 2 - 300_000).toISOString(),
      pg_payload: { service: { id: 'VIRTUAL_ACCOUNT' }, acquirer: { name: 'BCA' } }, alasan_batal: null,
      room_id: 'rm-201', deposit_jenis: 'tunai', deposit: 200000, checked_in_at: new Date(Date.now() - 864e5).toISOString(),
      info_kedatangan_at: null, apoa_reported_at: null, kewarganegaraan: 'Indonesia',
    },
    {
      id: 'bk-03', kode: 'HON-C73D901F4E', sumber: 'sales', room_code: 'sup_sv', checkin: dayMinus3, checkout: today,
      jumlah_kamar: 2, dewasa: 4, anak: 0, nama: 'Budi Hartono', wa: '081122334455', email: 'budi.h@demo.id',
      catatan: 'Corporate trip 2 kamar bersebelahan', total: 7800000, status: 'checked_in',
      expires_at: new Date(Date.now() + 864e5).toISOString(), dibuat_oleh: 'sales@hone-resort.id', catatan_admin: 'VIP Corporate',
      pg_provider: 'doku', paid_at: new Date(Date.now() - 864e5 * 4).toISOString(),
      created_at: new Date(Date.now() - 864e5 * 4 - 480_000).toISOString(),
      pg_payload: { service: { id: 'VIRTUAL_ACCOUNT' }, acquirer: { name: 'Mandiri' } }, alasan_batal: null,
      room_id: 'rm-101', deposit_jenis: 'ktp', deposit: null, checked_in_at: new Date(Date.now() - 864e5 * 3).toISOString(),
      info_kedatangan_at: null, apoa_reported_at: null, kewarganegaraan: 'Indonesia',
    },
    {
      id: 'bk-04', kode: 'HON-D55A712B9C', sumber: 'web', room_code: 'dlx_gv', checkin: dayPlus2, checkout: dayPlus4,
      jumlah_kamar: 1, dewasa: 2, anak: 0, nama: 'Clara Wijaya', wa: '081776655443', email: 'clara@demo.id',
      catatan: null, total: 2700000, status: 'menunggu_bayar',
      expires_at: new Date(Date.now() + 25 * 60_000).toISOString(), dibuat_oleh: null, catatan_admin: null,
      pg_provider: 'doku', paid_at: null, created_at: new Date(Date.now() - 5 * 60_000).toISOString(),
      pg_payload: null, alasan_batal: null,
      room_id: null, deposit_jenis: null, deposit: null, checked_in_at: null, info_kedatangan_at: null, apoa_reported_at: null, kewarganegaraan: 'Indonesia',
    },
    {
      id: 'bk-05', kode: 'HON-E88C341A0F', sumber: 'web', room_code: 'sup_gv', checkin: dayMinus3, checkout: yesterday,
      jumlah_kamar: 1, dewasa: 2, anak: 0, nama: 'Dimas Saputra', wa: '081900112233', email: 'dimas@demo.id',
      catatan: 'Check-in sore pukul 16.00', total: 2520000, status: 'checked_out',
      expires_at: new Date(Date.now() - 864e5).toISOString(), dibuat_oleh: null, catatan_admin: null,
      pg_provider: 'doku', paid_at: new Date(Date.now() - 864e5 * 5).toISOString(),
      created_at: new Date(Date.now() - 864e5 * 5 - 240_000).toISOString(),
      pg_payload: { service: { id: 'EMONEY' }, acquirer: { name: 'OVO' } }, alasan_batal: null,
      room_id: 'rm-103', deposit_jenis: 'tunai', deposit: 100000, checked_in_at: new Date(Date.now() - 864e5 * 3).toISOString(),
      info_kedatangan_at: null, apoa_reported_at: null, kewarganegaraan: 'Indonesia',
    },
  ]

  const booking_setting = [{
    id: 1, min_malam: 1, maks_malam: 14, advance_notice_hari: 0, jendela_bulan: 6,
    jam_checkin: '14:00', jam_checkout: '12:00', hold_web_menit: 30, pembulatan: 1000,
    pajak_persen: 11, pajak_termasuk: true, kebijakan_pembatalan: 'Gratis reschedule H-3 sebelum check-in.',
    diskon_sales_maks: 20, deposit_nominal: 100000,
  }]

  const voucher = [
    { id: 'v-1', kode: 'SENJA10', nama: 'Promo Pesisir 10%', tipe: 'persen', nilai: 10, aktif: true, min_malam: 1, kuota: 100, terpakai: 14, berlaku_mulai: yesterday, berlaku_sampai: addDays(now, 90), kamar: null },
    { id: 'v-2', kode: 'HONEYMOON200', nama: 'Potongan Honeymoon Rp200rb', tipe: 'nominal', nilai: 200000, aktif: true, min_malam: 2, kuota: 50, terpakai: 7, berlaku_mulai: yesterday, berlaku_sampai: addDays(now, 120), kamar: ['suite_sv', 'dlx_sv'] },
  ]

  const addon = [
    { kode: 'extra_bed', nama: 'Extra Bed + Sarapan', harga: 350000, satuan: 'malam', aktif: true, maks_qty: 2, batas_hari: 0, kuota_hari: null },
    { kode: 'floating_breakfast', nama: 'Floating Breakfast (2 pax)', harga: 250000, satuan: 'paket', aktif: true, maks_qty: 4, batas_hari: 0, kuota_hari: 5 },
    { kode: 'romantic_dinner', nama: 'Romantic Coastal Dinner', harga: 750000, satuan: 'paket', aktif: true, maks_qty: 2, batas_hari: 2, kuota_hari: 3 },
  ]

  const hari_libur = [
    { id: 'hl-1', tanggal: addDays(now, 5), nama: 'Akhir Pekan Panjang', jenis: 'libur_nasional' },
    { id: 'hl-2', tanggal: addDays(now, 12), nama: 'Musim Libur Akhir Tahun', jenis: 'peak_season' },
  ]

  const galeri = [
    { id: 'g-1', url: 'https://hone-resort-website.vercel.app/img/rooms-1.webp', kategori: 'Rooms', is_active: true, urutan: 1 },
    { id: 'g-2', url: 'https://hone-resort-website.vercel.app/img/rooms-2.webp', kategori: 'Experiences', is_active: true, urutan: 2 },
    { id: 'g-3', url: 'https://hone-resort-website.vercel.app/img/rooms-3.webp', kategori: 'Rooms', is_active: true, urutan: 3 },
    { id: 'g-4', url: 'https://hone-resort-website.vercel.app/img/rooms-4.webp', kategori: 'Aerial Photos', is_active: true, urutan: 4 },
  ]

  const signature_experiences = [
    { id: 'exp-1', title: 'Floating Breakfast', subtitle: 'Sarapan di Private Pool', price: 'Rp250.000', image: 'https://hone-resort-website.vercel.app/img/rooms-2.webp', includes: ['Nampan apung eksklusif', 'Pilihan menu lokal / Western', 'Kopi & jus segar'], urutan: 1, is_active: true },
    { id: 'exp-2', title: 'Romantic Coastal Dinner', subtitle: 'Makan Malam Privat Tepi Pantai', price: 'Rp750.000', image: 'https://hone-resort-website.vercel.app/img/rooms-1.webp', includes: ['3-course set menu untuk 2 orang', 'Dekorasi lilin & bunga', 'Welcome mocktail'], urutan: 2, is_active: true },
  ]

  const meeting_packages = [
    { id: 'mtg-1', title: 'Half Day Coastal Meeting', subtitle: '4 Jam · Min. 15 Pax', price: 'Rp350.000 / pax', image: 'https://hone-resort-website.vercel.app/img/rooms-3.webp', includes: ['Ruang meeting AC & proyektor', '1x Coffee Break', '1x Makan Siang Prasmanan'], urutan: 1, is_active: true },
    { id: 'mtg-2', title: 'Fullboard Corporate Retreat', subtitle: 'Menginap + Meeting', price: 'Rp1.450.000 / pax', image: 'https://hone-resort-website.vercel.app/img/rooms-4.webp', includes: ['Kamar Private Pool', 'Ruang Meeting Full Day', '3x Makan & 2x Coffee Break'], urutan: 2, is_active: true },
  ]

  const booking_events = [
    { id: 'ev-1', created_at: new Date(Date.now() - 1800_000).toISOString(), oleh: 'owner@hone-resort.id', aksi: 'calendar_save', ringkasan: 'Memperbarui harga akhir pekan Suite Sea View', detail: { room: 'suite_sv' } },
    { id: 'ev-2', created_at: new Date(Date.now() - 7200_000).toISOString(), oleh: 'fo@hone-resort.id', aksi: 'checkin', ringkasan: 'Check-in Siti Wulandari ke kamar 201 (HON-B42E189D1A)', detail: { kode: 'HON-B42E189D1A' } },
    { id: 'ev-3', created_at: new Date(Date.now() - 14400_000).toISOString(), oleh: 'sales@hone-resort.id', aksi: 'voucher_create', ringkasan: 'Mengaktifkan voucher SENJA10 (10%)', detail: { kode: 'SENJA10' } },
  ]

  return {
    tables: {
      room_type,
      rooms,
      booking,
      booking_setting,
      voucher,
      addon,
      hari_libur,
      galeri,
      signature_experiences,
      meeting_packages,
      booking_events,
      inventori: [] as Record<string, any>[],
      payment_attempts: [] as Record<string, any>[],
      pre_checkin: [] as Record<string, any>[],
      room_status: [] as Record<string, any>[],
      rule_set: [] as Record<string, any>[],
      pengaturan: [{ key: 'whatsapp', value: '628112840900' }] as Record<string, any>[],
      pesan: [] as Record<string, any>[],
      kamar: room_type,
      pricelist_periods: [] as Record<string, any>[],
      funnel_event: [] as Record<string, any>[],
    } as Record<string, Record<string, any>[]>,
    overrides: new Map<string, { harga?: number | null; allotment?: number | null; stop_sell?: boolean; diskon_persen?: number | null; catatan?: string | null }>(),
  }
}

export function createDemoSupabase(): SupabaseClient {
  const state = buildSeedState()
  const STORAGE_KEY = 'hone_admin_demo_role'
  const listeners = new Set<(event: string, session: Session | null) => void>()

  function makeSession(role: DemoAdminRole | null): Session | null {
    if (!role) return null
    const acc = DEMO_ADMIN_ACCOUNTS.find((a) => a.role === role)
    if (!acc) return null
    return {
      access_token: `demo-token-${role}`,
      refresh_token: `demo-refresh-${role}`,
      expires_in: 3600,
      token_type: 'bearer',
      user: {
        id: `demo-user-${role}`,
        email: acc.email,
        aud: 'authenticated',
        app_metadata: { role },
        user_metadata: { role },
        created_at: new Date().toISOString(),
      },
    } as unknown as Session
  }

  let currentRole: DemoAdminRole | null = (() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY) as DemoAdminRole | null
      return saved && DEMO_ADMIN_ACCOUNTS.some((a) => a.role === saved) ? saved : null
    } catch {
      return null
    }
  })()

  function notify(event: string) {
    const sess = makeSession(currentRole)
    listeners.forEach((fn) => fn(event, sess))
  }

  function makeQuery(table: string) {
    let rows = [...(state.tables[table] ?? [])]
    let mode: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select'
    let payload: any = null
    const filters: ((r: Record<string, any>) => boolean)[] = []
    const orders: { col: string; asc: boolean }[] = []
    let lim: number | null = null
    let singleMode: 'none' | 'single' | 'maybeSingle' = 'none'

    const exec = async () => {
      if (mode === 'insert') {
        const list = Array.isArray(payload) ? payload : [payload]
        const inserted = list.map((x) => ({ id: x.id ?? `demo-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`, ...x }))
        state.tables[table] = [...(state.tables[table] ?? []), ...inserted]
        return { data: singleMode === 'none' ? inserted : inserted[0] ?? null, error: null }
      }
      if (mode === 'upsert') {
        const list = Array.isArray(payload) ? payload : [payload]
        const cur = [...(state.tables[table] ?? [])]
        for (const item of list) {
          const idx = cur.findIndex((r) => (item.id && r.id === item.id) || (item.key && r.key === item.key) || (item.tanggal && item.room_code && r.tanggal === item.tanggal && r.room_code === item.room_code))
          if (idx >= 0) cur[idx] = { ...cur[idx], ...item }
          else cur.push({ id: item.id ?? `demo-${Date.now()}`, ...item })
        }
        state.tables[table] = cur
        return { data: list, error: null }
      }
      if (mode === 'update') {
        const cur = state.tables[table] ?? []
        const updated: Record<string, any>[] = []
        state.tables[table] = cur.map((r) => {
          if (filters.every((f) => f(r))) {
            const next = { ...r, ...payload }
            updated.push(next)
            return next
          }
          return r
        })
        return { data: singleMode === 'none' ? updated : updated[0] ?? null, error: null }
      }
      if (mode === 'delete') {
        const cur = state.tables[table] ?? []
        const removed = cur.filter((r) => filters.every((f) => f(r)))
        state.tables[table] = cur.filter((r) => !filters.every((f) => f(r)))
        return { data: removed, error: null }
      }

      let out = rows.filter((r) => filters.every((f) => f(r)))
      for (const o of orders) {
        out.sort((a, b) => {
          const av = a[o.col] ?? ''
          const bv = b[o.col] ?? ''
          return o.asc ? (av > bv ? 1 : av < bv ? -1 : 0) : (av < bv ? 1 : av > bv ? -1 : 0)
        })
      }
      if (lim !== null) out = out.slice(0, lim)
      if (singleMode === 'single') return { data: out[0] ?? null, error: out[0] ? null : { message: 'Not found' } }
      if (singleMode === 'maybeSingle') return { data: out[0] ?? null, error: null }
      return { data: out, error: null, count: out.length }
    }

    const q: any = {
      select() { return q },
      insert(v: any) { mode = 'insert'; payload = v; return q },
      update(v: any) { mode = 'update'; payload = v; return q },
      upsert(v: any) { mode = 'upsert'; payload = v; return q },
      delete() { mode = 'delete'; return q },
      eq(col: string, val: any) { filters.push((r) => r[col] === val); return q },
      neq(col: string, val: any) { filters.push((r) => r[col] !== val); return q },
      in(col: string, vals: any[]) { filters.push((r) => vals.includes(r[col])); return q },
      gte(col: string, val: any) { filters.push((r) => r[col] >= val); return q },
      lte(col: string, val: any) { filters.push((r) => r[col] <= val); return q },
      gt(col: string, val: any) { filters.push((r) => r[col] > val); return q },
      lt(col: string, val: any) { filters.push((r) => r[col] < val); return q },
      is(col: string, val: any) { filters.push((r) => r[col] === val); return q },
      or() { return q },
      order(col: string, opts?: { ascending?: boolean }) { orders.push({ col, asc: opts?.ascending !== false }); return q },
      limit(n: number) { lim = n; return q },
      single() { singleMode = 'single'; return q },
      maybeSingle() { singleMode = 'maybeSingle'; return q },
      then(resolve: any, reject: any) { return exec().then(resolve, reject) },
    }
    return q
  }

  async function runRpc(fn: string, args: Record<string, any> = {}) {
    if (fn === 'admin_role') return { data: currentRole, error: null }

    if (fn === 'admin_calendar') {
      const from = String(args.p_from || ymd(new Date()))
      const to = String(args.p_to || addDays(new Date(), 30))
      const cells: Record<string, any>[] = []
      const start = new Date(`${from}T00:00:00Z`)
      const end = new Date(`${to}T00:00:00Z`)
      for (let d = new Date(start); d <= end && cells.length < 1500; d.setUTCDate(d.getUTCDate() + 1)) {
        const tanggal = d.toISOString().slice(0, 10)
        const dow = d.getUTCDay()
        const isWknd = dow === 5 || dow === 6
        for (const rt of state.tables.room_type) {
          const ov = state.overrides.get(`${tanggal}|${rt.room_code}`)
          const dasar = isWknd ? rt.harga_weekend : rt.harga_weekday
          const manual = ov?.harga ?? null
          const efektif = manual ?? dasar
          const jatah = ov?.allotment ?? rt.jumlah_unit
          const terpakai = state.tables.booking.filter(
            (b) => b.room_code === rt.room_code && ['lunas', 'checked_in', 'menunggu_bayar'].includes(b.status) && tanggal >= b.checkin && tanggal < b.checkout,
          ).reduce((s, b) => s + Number(b.jumlah_kamar || 1), 0)
          cells.push({
            tanggal,
            room_code: rt.room_code,
            harga_dasar: dasar,
            harga_efektif: efektif,
            sumber_harga: manual !== null ? 'manual' : 'periode',
            harga_manual: manual,
            jatah,
            jatah_default: rt.jumlah_unit,
            terpakai,
            sisa: Math.max(0, jatah - terpakai),
            stop_sell: Boolean(ov?.stop_sell),
            rule_set_id: null,
            rule_set_nama: null,
            rule_set_warna: null,
            min_malam: null,
            tutup_checkin: false,
            tutup_checkout: false,
            catatan: ov?.catatan ?? null,
            jumlah_booking: terpakai,
            diskon_persen: ov?.diskon_persen ?? null,
            harga_normal: dasar,
          })
        }
      }
      return { data: cells, error: null }
    }

    if (fn === 'admin_calendar_save') {
      const p = args.p ?? {}
      let count = 0
      const start = new Date(`${p.from}T00:00:00Z`)
      const end = new Date(`${p.to}T00:00:00Z`)
      const daysSet = new Set<number>(p.days ?? [0, 1, 2, 3, 4, 5, 6])
      for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
        if (!daysSet.has(d.getUTCDay())) continue
        const t = d.toISOString().slice(0, 10)
        for (const r of (p.rooms ?? []) as string[]) {
          const k = `${t}|${r}`
          if (p.set?.reset) {
            state.overrides.delete(k)
          } else {
            const prev = state.overrides.get(k) ?? {}
            state.overrides.set(k, {
              ...prev,
              ...(p.set?.harga !== undefined ? { harga: p.set.harga } : {}),
              ...(p.set?.allotment !== undefined ? { allotment: p.set.allotment } : {}),
              ...(p.set?.stop_sell !== undefined ? { stop_sell: p.set.stop_sell } : {}),
              ...(p.set?.diskon_persen !== undefined ? { diskon_persen: p.set.diskon_persen } : {}),
              ...(p.set?.catatan !== undefined ? { catatan: p.set.catatan } : {}),
            })
          }
          count += 1
        }
      }
      return { data: { sel_diubah: count }, error: null }
    }

    if (fn === 'voucher_list') return { data: state.tables.voucher, error: null }

    if (fn === 'admin_cancel') {
      const b = state.tables.booking.find((x) => x.kode === args.p_kode || x.id === args.p_id)
      if (b) { b.status = 'batal'; b.alasan_batal = args.p_alasan ?? 'Dibatalkan admin' }
      return { data: b ?? null, error: null }
    }

    if (fn === 'laporan_pembayaran') {
      const bks = state.tables.booking
      const paid = bks.filter((b) => ['lunas', 'checked_in', 'checked_out'].includes(b.status))
      const rev = paid.reduce((s, b) => s + Number(b.total), 0)
      return {
        data: {
          ringkas: {
            dibuat: bks.length, dibuat_web: bks.filter((b) => b.sumber === 'web').length, dibuat_sales: bks.filter((b) => b.sumber === 'sales').length,
            lunas: paid.length, menunggu: bks.filter((b) => b.status === 'menunggu_bayar').length, kedaluwarsa: 0, batal: bks.filter((b) => b.status === 'batal').length,
            tidak_klik_bayar: 0, klik_tidak_bayar: 1, bayar_ulang: 0, pendapatan: rev,
            rata_menit_bayar: 4.8, median_menit_bayar: 4.2, tercepat_menit: 1.5, terlama_menit: 9.2, median_menit_dari_klik: 2.4,
          },
          sebaran_waktu: { kurang_5: 3, '5_10': 1, '10_15': 0, lebih_15: 0 },
          metode: { 'Virtual Account BCA': 3500000, 'Virtual Account Mandiri': 7800000, QRIS: 4850000, 'E-Wallet OVO': 2520000 },
          funnel: { checkout_dibuka: 28, isi_data: 14, booking_dibuat: bks.length, klik_bayar: bks.length, lunas: paid.length },
          perilaku: { buka_halaman_status: 9, cek_status: 12, timer_habis: 0, bukti_diunduh: 4, bayar_ulang: 0 },
          harian: [
            { tanggal: addDays(new Date(), -3), dibuat: 2, lunas: 2 },
            { tanggal: addDays(new Date(), -1), dibuat: 1, lunas: 1 },
            { tanggal: ymd(new Date()), dibuat: 2, lunas: 1 },
          ],
          terbaru: bks.map((b) => ({
            kode: b.kode, nama: b.nama, sumber: b.sumber, status: b.status, total: b.total,
            dibuat_pada: b.created_at, klik: 1, dibayar_pada: b.paid_at, menit_bayar: b.paid_at ? 4.2 : null,
            metode: b.pg_payload?.acquirer?.name ?? null,
          })),
        },
        error: null,
      }
    }

    if (fn === 'laporan_perilaku') {
      return {
        data: {
          tak_terlayani: { total: 2, per_kamar: [{ kamar: 'suite_sv', n: 2 }], per_tanggal: [], per_tempat: { kalender: 2 } },
          harga: {
            booking_lunas: 4, room_night: 9, adr: 2074444, rata_lead_hari: 6.5, rata_malam: 2.2,
            lead: { h0_1: 1, h2_7: 2, h8_30: 1, h31_90: 0, h90: 0 },
            malam: { m1: 0, m2: 3, m3: 1, m4: 0 },
            hari_checkin: [0, 0, 1, 1, 0, 1, 1],
            per_kamar: [
              { kamar: 'suite_sv', booking: 1, room_night: 2, pendapatan: 4850000, adr: 2425000 },
              { kamar: 'dlx_sv', booking: 1, room_night: 2, pendapatan: 3500000, adr: 1750000 },
              { kamar: 'sup_sv', booking: 1, room_night: 3, pendapatan: 7800000, adr: 1300000 },
              { kamar: 'sup_gv', booking: 1, room_night: 2, pendapatan: 2520000, adr: 1260000 },
            ],
          },
          corong: { pricelist_dibuka: 62, tanggal_dipilih: 39, lanjut_pesan: 28, checkout_dibuka: 28, isi_data: 14, booking_dibuat: 5, klik_bayar: 5, lunas: 4 },
          metode: [
            { metode: 'QRIS', dipilih: 2, lunas: 1, tidak_bayar: 1, median_menit: 2.1 },
            { metode: 'Virtual Account BCA', dipilih: 1, lunas: 1, tidak_bayar: 0, median_menit: 4.5 },
            { metode: 'Virtual Account Mandiri', dipilih: 1, lunas: 1, tidak_bayar: 0, median_menit: 6.0 },
          ],
          metode_belum_dipilih: 0,
          promo: { voucher: [{ kode: 'SENJA10', dipakai: 2, lunas: 2, pendapatan: 8350000, diskon: 835000 }], booking_diskon: 2, total_diskon: 835000, pendapatan_dengan_diskon: 8350000 },
          sales: [{ oleh: 'sales@hone-resort.id', link: 1, lunas: 1, pendapatan: 7800000, rata_diskon_persen: 5 }],
          loyal: { tamu_lunas: 4, tamu_berulang: 1, booking_dari_tamu_berulang: 1, teratas: [{ nama: 'Budi Hartono', booking: 2, total: 7800000, terakhir: ymd(new Date()) }] },
          upsell: { tampil: 12, klik: 4, jadi_booking: 2 },
        },
        error: null,
      }
    }

    return { data: null, error: null }
  }

  return {
    auth: {
      async getSession() { return { data: { session: makeSession(currentRole) }, error: null } },
      onAuthStateChange(cb: (event: string, session: Session | null) => void) {
        listeners.add(cb)
        return { data: { subscription: { unsubscribe: () => { listeners.delete(cb) } } } }
      },
      async signInWithPassword({ email, password }: { email: string; password: string }) {
        const found = DEMO_ADMIN_ACCOUNTS.find((a) => a.email.toLowerCase() === email.trim().toLowerCase())
        if (!found || password !== DEMO_ADMIN_PASSWORD) {
          return { data: { session: null, user: null }, error: { status: 400, message: 'Invalid login credentials' } }
        }
        currentRole = found.role
        try { sessionStorage.setItem(STORAGE_KEY, currentRole) } catch { /* ignore */ }
        notify('SIGNED_IN')
        return { data: { session: makeSession(currentRole), user: makeSession(currentRole)?.user ?? null }, error: null }
      },
      async signOut() {
        currentRole = null
        try { sessionStorage.removeItem(STORAGE_KEY) } catch { /* ignore */ }
        notify('SIGNED_OUT')
        return { error: null }
      },
      async resetPasswordForEmail() { return { data: {}, error: null } },
      async updateUser() { return { data: { user: makeSession(currentRole)?.user ?? null }, error: null } },
    },
    from: (table: string) => makeQuery(table),
    rpc: (fn: string, args?: Record<string, any>) => runRpc(fn, args),
    channel: () => {
      const ch: any = { on: () => ch, subscribe: () => ch }
      return ch
    },
    removeChannel: async () => 'ok',
  } as unknown as SupabaseClient
}
