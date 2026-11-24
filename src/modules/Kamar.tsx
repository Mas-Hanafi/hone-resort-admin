import { useEffect, useRef, useState } from 'react'
import { Bed, Plus, X } from '@phosphor-icons/react'
import { supabase } from '../supabase'
import { toast } from '../toast'
import { useLang } from '../i18n'
import { loadRooms } from '../rooms'
import { Button, Card, Input, Toggle, Skeleton } from '../ui'

/** Room types (engine: room_type + rooms) and their website content (kamar), one card per type.
 *  Room numbers set the units and the default allotment per night in Kalender (DB trigger). */

type Tipe = {
  room_code: string; nama: string; harga_weekday: number | null; harga_weekend: number | null
  tampil_web: boolean; aktif: boolean; jumlah_unit: number
}
type Nomor = { id: string; nomor: string; room_code: string; aktif: boolean }
type Isi = {
  id: string; nama: string; deskripsi_singkat: string | null; deskripsi: string | null
  tipe_kasur: string | null; luas_m2: number | null; gambar_utama: string | null
}
type Row = Tipe & { isi: Isi | null }

// the 5 original types also have prices per period in menu Harga Dasar; those win over the numbers here
const LAMA = ['sup_sv', 'sup_gv', 'dlx_sv', 'dlx_gv', 'suite_sv']

const ERR: Record<string, { id: string; en: string }> = {
  NAMA_WAJIB: { id: 'Nama tipe wajib diisi.', en: 'Room type name is required.' },
  NAMA_SUDAH_ADA: { id: 'Nama tipe ini sudah dipakai.', en: 'This room type name is already in use.' },
  KODE_SUDAH_ADA: { id: 'Kode tipe ini sudah dipakai. Ubah sedikit namanya.', en: 'This room type code is already in use. Change the name slightly.' },
  KODE_TIDAK_VALID: { id: 'Nama tipe perlu huruf atau angka.', en: 'The room type name needs letters or numbers.' },
  HARGA_WAJIB: { id: 'Isi harga weekday terlebih dahulu agar tipe ini dapat dijual.', en: 'Enter the weekday rate first so this room type can be sold.' },
  HARGA_TIDAK_VALID: { id: 'Harga harus lebih dari Rp0.', en: 'The rate must be above Rp0.' },
  UNAUTHORIZED: { id: 'Hanya owner atau sales yang dapat mengubah tipe kamar.', en: 'Only owners or sales can edit room types.' },
}
const errMsg = (e: { message: string; code?: string }, lang: 'id' | 'en') =>
  e.code === '23505' ? (lang === 'en' ? 'This room number is already in use.' : 'Nomor kamar ini sudah dipakai.') : ERR[e.message]?.[lang] ?? e.message

const area = 'w-full rounded-[10px] border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-800 outline-none transition focus:border-gold focus:ring-2 focus:ring-gold/20'
const label = 'mb-1 block text-xs font-medium text-stone-500'
const rp = (n: number | null, locale: string) => (n ? `Rp${n.toLocaleString(locale)}` : '–')
const num = (v: string) => (v ? Math.max(0, Math.round(Number(v))) || null : null)

function kodeDari(nama: string, dipakai: string[]) {
  let base = nama.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 26)
  if (base.length < 2) base = `tipe_${base}`
  let kode = base, i = 2
  while (dipakai.includes(kode)) kode = `${base}_${i++}`
  return kode
}

/** what the user can edit in a card; jumlah_unit follows the room numbers, so it does not count as an edit */
const sig = (r: Row) => JSON.stringify({ ...r, jumlah_unit: 0 })

export default function Kamar() {
  const { tr, lang } = useLang()
  const [rows, setRows] = useState<Row[]>([])
  const [nomor, setNomor] = useState<Nomor[]>([])
  const [loading, setLoading] = useState(true)
  const [savingCode, setSavingCode] = useState<string | null>(null)
  const [dirty, setDirty] = useState<Set<string>>(new Set())
  const [remote, setRemote] = useState<Set<string>>(new Set()) // cards edited here that another account also changed
  const [baru, setBaru] = useState<{ nama: string; wd: string; we: string; web: boolean } | null>(null)
  const [busyBaru, setBusyBaru] = useState(false)
  const [nomorBaru, setNomorBaru] = useState<Record<string, string>>({})
  // refs mirror the state synchronously, so a reload started by a realtime event never sees stale edits
  const rowsRef = useRef<Row[]>([])
  const dirtyRef = useRef<Set<string>>(new Set())
  const remoteRef = useRef<Set<string>>(new Set())
  const serverRef = useRef<Record<string, Row>>({}) // latest rows as the database has them
  const baseRef = useRef<Record<string, string>>({}) // signature of a card when this user started from it
  const timer = useRef<number | undefined>(undefined)

  const putRows = (n: Row[]) => { rowsRef.current = n; setRows(n) }
  const putDirty = (n: Set<string>) => { dirtyRef.current = n; setDirty(n) }
  const putRemote = (n: Set<string>) => { remoteRef.current = n; setRemote(n) }

  /** Reads everything again. Cards the user has not touched are replaced; edited cards keep their edits
   *  (and get a notice if someone else changed them meanwhile). */
  async function load() {
    const [t, n, k] = await Promise.all([
      supabase.from('room_type').select('room_code,nama,harga_weekday,harga_weekend,tampil_web,aktif,jumlah_unit').order('urutan').order('room_code'),
      supabase.from('rooms').select('id,nomor,room_code,aktif').order('nomor'),
      supabase.from('kamar').select('id,nama,deskripsi_singkat,deskripsi,tipe_kasur,luas_m2,gambar_utama'),
    ])
    const err = t.error ?? n.error ?? k.error
    if (err) { toast(err.message, 'err'); setLoading(false); return }
    const isi = (k.data ?? []) as Isi[]
    const server: Row[] = ((t.data ?? []) as Tipe[]).map((x) => ({ ...x, isi: isi.find((c) => c.nama === x.nama) ?? null }))
    serverRef.current = Object.fromEntries(server.map((r) => [r.room_code, r]))
    const nextRemote = new Set<string>()
    const merged = server.map((s) => {
      const local = rowsRef.current.find((c) => c.room_code === s.room_code)
      if (local && dirtyRef.current.has(s.room_code)) {
        // someone else saved this card since this user started editing it
        if (sig(s) !== sig(local) && sig(s) !== baseRef.current[s.room_code]) nextRemote.add(s.room_code)
        return { ...local, jumlah_unit: s.jumlah_unit }
      }
      baseRef.current[s.room_code] = sig(s)
      return s
    })
    putRows(merged)
    putDirty(new Set([...dirtyRef.current].filter((c) => serverRef.current[c])))
    putRemote(new Set([...nextRemote, ...[...remoteRef.current].filter((c) => dirtyRef.current.has(c))]))
    setNomor((n.data ?? []) as Nomor[])
    setLoading(false)
    loadRooms().catch(() => {}) // other menus (Kalender, Booking…) pick up the change
  }
  useEffect(() => { load() }, [])
  // another account saved something: read again shortly (debounced)
  useEffect(() => {
    const kick = () => { clearTimeout(timer.current); timer.current = window.setTimeout(load, 400) }
    const ch = supabase.channel('kamar-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_type' }, kick)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms' }, kick)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kamar' }, kick)
      .subscribe()
    return () => { clearTimeout(timer.current); supabase.removeChannel(ch) }
  }, [])
  // after a room-number change: refresh numbers + unit counts only, keep unsaved edits in the cards
  async function loadNomor() {
    const [n, t] = await Promise.all([
      supabase.from('rooms').select('id,nomor,room_code,aktif').order('nomor'),
      supabase.from('room_type').select('room_code,jumlah_unit'),
    ])
    if (n.error || t.error) return toast((n.error ?? t.error)!.message, 'err')
    setNomor((n.data ?? []) as Nomor[])
    const unit = Object.fromEntries((t.data ?? []).map((x) => [x.room_code, x.jumlah_unit as number]))
    putRows(rowsRef.current.map((r) => ({ ...r, jumlah_unit: unit[r.room_code] ?? r.jumlah_unit })))
  }

  const edit = (code: string, patch: Partial<Row>) => {
    putRows(rowsRef.current.map((r) => (r.room_code === code ? { ...r, ...patch } : r)))
    putDirty(new Set(dirtyRef.current).add(code))
  }
  const editIsi = (r: Row, patch: Partial<Isi>) => r.isi && edit(r.room_code, { isi: { ...r.isi, ...patch } })
  const bersih = (code: string) => {
    const d = new Set(dirtyRef.current); d.delete(code); putDirty(d)
    const m = new Set(remoteRef.current); m.delete(code); putRemote(m)
  }
  /** drop this card's unsaved edits and take what the database has now */
  const muatUlang = (code: string) => {
    const s = serverRef.current[code]
    if (s) { putRows(rowsRef.current.map((r) => (r.room_code === code ? s : r))); baseRef.current[code] = sig(s) }
    bersih(code)
  }

  async function simpanTipe(r: Row, patch: Partial<Tipe> = {}) {
    const t = { ...r, ...patch }
    setSavingCode(r.room_code)
    const { error } = await supabase.rpc('room_type_simpan', { p: {
      room_code: t.room_code, nama: t.nama, harga_weekday: t.harga_weekday, harga_weekend: t.harga_weekend,
      tampil_web: t.tampil_web, aktif: t.aktif } })
    let err = error
    if (!err && r.isi) {
      const { id, nama: _n, ...isi } = r.isi
      err = (await supabase.from('kamar').update(isi).eq('id', id)).error
    }
    setSavingCode(null)
    if (err) return toast(`${tr('Gagal', 'Failed')}: ${errMsg(err, lang)}`, 'err')
    toast(tr(`Tersimpan: ${t.nama}`, `Saved: ${t.nama}`))
    bersih(r.room_code)
    load()
  }

  async function buatTipe() {
    if (!baru) return
    const kode = kodeDari(baru.nama, rows.map((r) => r.room_code))
    setBusyBaru(true)
    const { error } = await supabase.rpc('room_type_simpan', { p: {
      baru: true, room_code: kode, nama: baru.nama, harga_weekday: num(baru.wd), harga_weekend: num(baru.we), tampil_web: baru.web } })
    setBusyBaru(false)
    if (error) return toast(`${tr('Gagal', 'Failed')}: ${errMsg(error, lang)}`, 'err')
    toast(tr(`Tipe ${baru.nama} dibuat. Tambahkan nomor kamarnya agar dapat dijual.`, `Room type ${baru.nama} created. Add its room numbers so it can be sold.`))
    setBaru(null)
    load()
  }

  async function tambahNomor(code: string) {
    const n = (nomorBaru[code] ?? '').trim()
    if (!n) return
    const { error } = await supabase.from('rooms').insert({ nomor: n, room_code: code })
    if (error) return toast(`${tr('Gagal', 'Failed')}: ${errMsg(error, lang)}`, 'err')
    setNomorBaru((m) => ({ ...m, [code]: '' }))
    loadNomor()
  }
  async function toggleNomor(x: Nomor) {
    const { error } = await supabase.from('rooms').update({ aktif: !x.aktif }).eq('id', x.id)
    if (error) return toast(`${tr('Gagal', 'Failed')}: ${errMsg(error, lang)}`, 'err')
    loadNomor()
  }

  if (loading)
    return <div className="space-y-4">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-40 w-full" />)}</div>

  const aktif = rows.filter((r) => r.aktif), nonaktif = rows.filter((r) => !r.aktif)
  const totalUnit = aktif.reduce((s, r) => s + r.jumlah_unit, 0)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="flex-1 text-sm text-stone-500">
          {tr(`${aktif.length} tipe · ${totalUnit} kamar. Jumlah nomor kamar aktif = jatah jual default per malam di Kalender.`, `${aktif.length} room ${aktif.length === 1 ? 'type' : 'types'} · ${totalUnit} rooms. Active room numbers = default allotment per night in Calendar.`)}
        </p>
        {!baru && <Button onClick={() => setBaru({ nama: '', wd: '', we: '', web: false })}><Plus size={14} weight="bold" /> {tr('Tambah tipe kamar', 'Add room type')}</Button>}
      </div>

      {baru && (
        <Card className="p-4">
          <div className="mb-3 font-serif text-[13px] font-semibold tracking-[0.08em] text-ink">{tr('Tipe kamar baru', 'New room type')}</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="sm:col-span-2"><span className={label}>{tr('Nama tipe', 'Room type name')}</span>
              <Input autoFocus value={baru.nama} placeholder={tr('contoh: Family Garden View', 'e.g. Family Garden View')} onChange={(e) => setBaru({ ...baru, nama: e.target.value })} /></label>
            <label><span className={label}>{tr('Harga dasar weekday (Senin–Kamis)', 'Base rate Weekday (Mon–Thu)')}</span>
              <Input type="number" min={0} step={10000} value={baru.wd} onChange={(e) => setBaru({ ...baru, wd: e.target.value })} /></label>
            <label><span className={label}>{tr('Harga dasar weekend (Jumat–Minggu)', 'Base rate Weekend (Fri–Sun)')}</span>
              <Input type="number" min={0} step={10000} value={baru.we} placeholder={tr('kosong = sama dengan weekday', 'empty = same as weekday')} onChange={(e) => setBaru({ ...baru, we: e.target.value })} /></label>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Toggle checked={baru.web} onChange={(v) => setBaru({ ...baru, web: v })} />
            <span className="text-sm text-stone-600">{baru.web ? tr('Langsung tampil di website', 'Shown on the website right away') : tr('Draft: belum tampil di website (tetap dapat dijual melalui link sales)', 'Draft: not shown on the website (can still be sold via a sales link)')}</span>
            <div className="ml-auto flex gap-2">
              <Button variant="ghost" onClick={() => setBaru(null)}>{tr('Batal', 'Cancel')}</Button>
              <Button loading={busyBaru} disabled={!baru.nama.trim() || !num(baru.wd)} onClick={buatTipe}>{tr('Buat tipe', 'Create room type')}</Button>
            </div>
          </div>
          <p className="mt-2 text-xs text-stone-400">{tr('Harga per tanggal tetap dapat diubah di Kalender. Isi foto dan deskripsi setelah tipe dibuat.', 'Rates per date can still be changed in Calendar. Add photos and description after the room type is created.')}</p>
        </Card>
      )}

      {aktif.map((r) => (
        <TipeCard key={r.room_code} r={r} nomor={nomor.filter((x) => x.room_code === r.room_code)}
          dirty={dirty.has(r.room_code)} saving={savingCode === r.room_code}
          remote={remote.has(r.room_code)} muatUlang={() => muatUlang(r.room_code)}
          edit={(p) => edit(r.room_code, p)} editIsi={(p) => editIsi(r, p)} simpan={(p) => simpanTipe(r, p)}
          nomorBaru={nomorBaru[r.room_code] ?? ''} setNomorBaru={(v) => setNomorBaru((m) => ({ ...m, [r.room_code]: v }))}
          tambahNomor={() => tambahNomor(r.room_code)} toggleNomor={toggleNomor} />
      ))}

      {nonaktif.length > 0 && (
        <Card className="p-4">
          <div className="mb-2 text-xs font-medium text-stone-500">{tr('Tipe nonaktif (tidak dijual, tidak tampil di Kalender)', 'Inactive room types (not sold, hidden from Calendar)')}</div>
          <div className="space-y-2">
            {nonaktif.map((r) => (
              <div key={r.room_code} className="flex items-center gap-3 text-sm">
                <span className="flex-1 text-stone-600">{r.nama}</span>
                <Button variant="ghost" loading={savingCode === r.room_code} onClick={() => simpanTipe(r, { aktif: true })}>{tr('Aktifkan lagi', 'Reactivate')}</Button>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}

function TipeCard({ r, nomor, dirty, saving, remote, muatUlang, edit, editIsi, simpan, nomorBaru, setNomorBaru, tambahNomor, toggleNomor }: {
  r: Row; nomor: Nomor[]; dirty: boolean; saving: boolean; remote: boolean; muatUlang: () => void
  edit: (p: Partial<Row>) => void; editIsi: (p: Partial<Isi>) => void; simpan: (p?: Partial<Tipe>) => void
  nomorBaru: string; setNomorBaru: (v: string) => void; tambahNomor: () => void; toggleNomor: (x: Nomor) => void
}) {
  const { tr, locale } = useLang()
  const lama = LAMA.includes(r.room_code)
  const isi = r.isi
  return (
    <Card className={`overflow-hidden ${dirty ? 'ring-2 ring-gold/30' : ''}`}>
      {remote && (
        <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
          <span className="flex-1">{tr('Diubah oleh akun lain. Simpan untuk menimpa atau muat ulang.', 'Changed by another account. Save to overwrite, or reload.')}</span>
          <button type="button" onClick={muatUlang} className="inline-flex min-h-11 items-center rounded-md px-3 font-semibold text-gold-dark hover:underline md:min-h-0 md:px-1">{tr('Muat ulang', 'Reload')}</button>
        </div>
      )}
      <div className="flex flex-col gap-4 p-4 sm:flex-row">
        <div className="w-full shrink-0 space-y-2 sm:w-48">
          <div className="relative h-32 overflow-hidden rounded-xl bg-stone-100">
            {isi?.gambar_utama
              ? <img src={isi.gambar_utama} alt={r.nama} className="size-full object-cover" loading="lazy" />
              : <div className="grid size-full place-items-center text-stone-300"><Bed size={28} /></div>}
            {!r.tampil_web && <span className="absolute left-2 top-2 rounded-md bg-ink/85 px-1.5 py-0.5 text-[10px] font-medium text-white">{tr('Belum tampil di web', 'Not on website yet')}</span>}
          </div>
          {isi && <label className="block"><span className={label}>{tr('URL foto utama', 'Main photo URL')}</span>
            <Input value={isi.gambar_utama ?? ''} onChange={(e) => editIsi({ gambar_utama: e.target.value || null })} className="text-xs" /></label>}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Input value={r.nama} onChange={(e) => edit({ nama: e.target.value })} className="min-w-48 flex-1 font-semibold" />
            <span className="text-xs text-stone-500">{r.tampil_web ? tr('Tampil di website', 'Shown on website') : 'Draft'}</span>
            <Toggle checked={r.tampil_web} onChange={(v) => edit({ tampil_web: v })} />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label><span className={label}>{tr('Harga dasar weekday (Senin–Kamis)', 'Base rate Weekday (Mon–Thu)')}</span>
              <Input type="number" min={0} step={10000} value={r.harga_weekday ?? ''} onChange={(e) => edit({ harga_weekday: num(e.target.value) })} /></label>
            <label><span className={label}>{tr('Harga dasar weekend (Jumat–Minggu)', 'Base rate Weekend (Fri–Sun)')}</span>
              <Input type="number" min={0} step={10000} value={r.harga_weekend ?? ''} placeholder={r.harga_weekday ? `${tr('sama', 'same')}: ${rp(r.harga_weekday, locale)}` : ''}
                onChange={(e) => edit({ harga_weekend: num(e.target.value) })} /></label>
          </div>
          <p className="-mt-1 text-xs text-stone-400">
            {lama ? tr('Tipe ini juga memiliki harga per periode di menu Harga Dasar; harga periode dipakai lebih dahulu, harga di sini untuk tanggal tanpa periode. ', 'This room type also has period rates in the Base Rate menu; period rates apply first, the rates here cover dates without a period. ')
              : ''}{tr('Harga per tanggal dapat diubah di Kalender.', 'Rates per date can be changed in Calendar.')}
          </p>

          <div>
            <span className={label}>{tr('Nomor kamar', 'Room numbers')} · {tr(`${r.jumlah_unit} aktif = jatah jual ${r.jumlah_unit}/malam`, `${r.jumlah_unit} active = allotment ${r.jumlah_unit}/night`)}</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {nomor.map((x) => (
                <button key={x.id} type="button" onClick={() => toggleNomor(x)}
                  title={x.aktif ? tr('Klik untuk menonaktifkan (renovasi / tidak dijual)', 'Click to deactivate (renovation / not for sale)') : tr('Klik untuk mengaktifkan kembali', 'Click to reactivate')}
                  className={`group inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition-colors ${x.aktif
                    ? 'bg-ink text-gold hover:bg-stone-700' : 'bg-stone-100 text-stone-400 line-through hover:bg-stone-200'}`}>
                  {x.nomor}{x.aktif && <X size={10} className="opacity-0 group-hover:opacity-100" />}
                </button>
              ))}
              <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); tambahNomor() }}>
                <Input value={nomorBaru} onChange={(e) => setNomorBaru(e.target.value)} placeholder={tr('No. baru', 'New no.')} className="h-8 w-24 py-1 text-xs" />
                <Button type="submit" variant="ghost" disabled={!nomorBaru.trim()} className="h-8 px-2"><Plus size={14} /></Button>
              </form>
            </div>
          </div>

          {isi && <>
            <label className="block"><span className={label}>{tr('Tagline (kalimat singkat)', 'Tagline (short sentence)')}</span>
              <Input value={isi.deskripsi_singkat ?? ''} onChange={(e) => editIsi({ deskripsi_singkat: e.target.value })} /></label>
            <label className="block"><span className={label}>{tr('Deskripsi', 'Description')}</span>
              <textarea rows={4} value={isi.deskripsi ?? ''} onChange={(e) => editIsi({ deskripsi: e.target.value })} className={area} /></label>
          </>}
          <div className="flex flex-wrap items-end gap-3">
            {isi && <>
              <label className="min-w-48 flex-1"><span className={label}>{tr('Tipe kasur', 'Bed type')}</span>
                <Input value={isi.tipe_kasur ?? ''} onChange={(e) => editIsi({ tipe_kasur: e.target.value })} /></label>
              <label><span className={label}>{tr('Luas (m²)', 'Size (m²)')}</span>
                <Input type="number" min={1} value={isi.luas_m2 ?? ''} onChange={(e) => editIsi({ luas_m2: e.target.value ? Number(e.target.value) : null })} className="w-24" /></label>
            </>}
            <div className="ml-auto flex gap-2">
              <Button variant="ghost" onClick={() => { if (confirm(tr(`Nonaktifkan ${r.nama}? Tipe ini berhenti dijual dan hilang dari Kalender. Booking yang sudah ada tetap berlaku.`, `Deactivate ${r.nama}? This room type stops being sold and disappears from Calendar. Existing bookings stay valid.`))) simpan({ aktif: false }) }}>{tr('Nonaktifkan', 'Deactivate')}</Button>
              <Button onClick={() => simpan()} loading={saving} disabled={!dirty}>{tr('Simpan', 'Save')}</Button>
            </div>
          </div>
        </div>
      </div>
    </Card>
  )
}
