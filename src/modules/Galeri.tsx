import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Eye, EyeSlash, Trash, Images, UploadSimple, ArrowLeft, ArrowRight, ArrowLineLeft, ArrowLineRight,
} from '@phosphor-icons/react'
import { supabase } from '../supabase'
import { toast } from '../toast'
import { Button, Skeleton, EmptyState } from '../ui'
import { compress, uploadErr } from '../upload'
import { useLang, trNow } from '../i18n'

type Row = { id: string; url: string; kategori: string | null; is_active: boolean; urutan: number }
type Res = { data: unknown[] | null; error: { message: string; code?: string } | null }

// same names the website filters on
const KATEGORI = ['Rooms', 'Meeting Room', 'Experiences', 'Aerial Photos', 'Others']
const notOwner = () => trNow('Hanya owner yang dapat mengelola galeri.', 'Only the owner can manage the gallery.')
// staff-facing category names; the stored values above never change
const KAT_LABEL: Record<string, [string, string]> = {
  Rooms: ['Kamar', 'Rooms'],
  'Meeting Room': ['Ruang Meeting', 'Meeting Rooms'],
  Experiences: ['Pengalaman', 'Experiences'],
  'Aerial Photos': ['Foto Udara', 'Aerial Photos'],
  Others: ['Lainnya', 'Others'],
}
const CLOUD_NAME = (import.meta.env.VITE_CLOUDINARY_CLOUD as string | undefined)?.trim()
const thumb = (url: string) =>
  CLOUD_NAME && /^https?:\/\//i.test(url) ? `https://res.cloudinary.com/${CLOUD_NAME}/image/fetch/f_auto,q_auto,w_400/${url}` : url
const byOrder = (a: Row, b: Row) => a.urutan - b.urutan || String(a.id).localeCompare(String(b.id))
const catOf = (r: Row) => r.kategori ?? '—'

// RLS blocks show up either as an error (insert) or as zero affected rows (update/delete)
function errMsg(e: { message: string; code?: string }) {
  return e.code === '42501' || /row-level security|permission denied/i.test(e.message) ? notOwner() : e.message
}
async function run(q: PromiseLike<Res>): Promise<string | null> {
  try {
    const { data, error } = await q
    if (error) return errMsg(error)
    return data && data.length ? null : notOwner()
  } catch (e) {
    return e instanceof Error ? e.message : trNow('Koneksi bermasalah. Silakan coba lagi.', 'Connection problem. Please try again.')
  }
}

function IconBtn({ label, onClick, disabled, children, className = '' }: {
  label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode; className?: string
}) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={label} aria-label={label}
      className={`grid min-h-11 place-items-center rounded-lg bg-stone-100 text-stone-700 transition hover:bg-stone-200 active:scale-95 disabled:opacity-35 disabled:hover:bg-stone-100 disabled:active:scale-100 md:min-h-9 ${className}`}>
      {children}
    </button>
  )
}

export default function Galeri() {
  const { tr, lang } = useLang()
  const katLabel = (k: string) => KAT_LABEL[k]?.[lang === 'en' ? 1 : 0] ?? k
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')
  const [kategoriUpload, setKategoriUpload] = useState(KATEGORI[0])
  const [progress, setProgress] = useState<string | null>(null)
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set())
  const [ordering, setOrdering] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const rowsRef = useRef<Row[]>([])
  rowsRef.current = rows
  const seq = useRef(0)
  const inflight = useRef(0) // writes in progress; realtime reloads wait for them

  const load = useCallback(async (silent = false) => {
    const n = ++seq.current
    if (!silent) setLoading(true)
    const { data, error } = await supabase.from('galeri').select('id,url,kategori,is_active,urutan').order('urutan').order('id')
    if (n !== seq.current) return // a newer load superseded this one
    if (error) toast(error.message, 'err')
    else setRows((data as Row[]).slice().sort(byOrder))
    setLoading(false)
  }, [])
  useEffect(() => { load() }, [load])

  // changes from another device / tab: debounced silent reload, never while one of our own writes is in flight
  useEffect(() => {
    let timer: number | undefined
    const tick = () => {
      if (inflight.current > 0) { timer = window.setTimeout(tick, 500); return }
      load(true)
    }
    const schedule = () => { window.clearTimeout(timer); timer = window.setTimeout(tick, 400) }
    const channel = supabase
      .channel(`galeri-admin-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'galeri' }, schedule)
      .subscribe()
    return () => { window.clearTimeout(timer); supabase.removeChannel(channel) }
  }, [load])

  const setBusyIds = (ids: string[], on: boolean) =>
    setBusy((s) => { const n = new Set(s); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); return n })

  const uploading = !!progress
  const locked = ordering || uploading

  async function upload(files: File[]) {
    if (!files.length || locked) return
    if (files.length > 20) { if (fileInput.current) fileInput.current.value = ''; return toast(tr('Maksimal 20 foto per unggahan', 'Maximum of 20 photos per upload'), 'err') }
    inflight.current++
    try {
      setProgress(tr(`Mengompres foto 0/${files.length}…`, `Compressing photos 0/${files.length}…`))
      const packed: Awaited<ReturnType<typeof compress>>[] = []
      for (const [i, f] of files.entries()) {
        try { packed.push(await compress(f)) } catch { /* unreadable file: skipped, counted below */ }
        setProgress(tr(`Mengompres foto ${i + 1}/${files.length}…`, `Compressing photos ${i + 1}/${files.length}…`))
      }
      if (!packed.length) throw new Error(tr('Foto tidak dapat dibaca. Pilih berkas gambar (JPG, PNG, WebP).', 'The photos could not be read. Choose image files (JPG, PNG, WebP).'))

      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch('/api/galeri-upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` },
        body: JSON.stringify({ kategori: kategoriUpload, files: packed.map((p) => ({ ext: p.ext })) }),
      })
      const out = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(uploadErr(out.error) ?? tr(`Upload gagal (${res.status})`, `Upload failed (${res.status})`))
      const uploads = out.uploads as { putUrl: string; publicUrl: string; contentType: string }[]
      if (!Array.isArray(uploads) || uploads.length !== packed.length) throw new Error(tr('Respons server tidak sesuai. Silakan coba lagi.', 'Unexpected server response. Please try again.'))

      // new photos go to the front (below every existing urutan, so values stay unique); a failed file is skipped
      const top = Math.min(0, ...rowsRef.current.map((r) => r.urutan))
      const saved: { url: string; kategori: string; is_active: boolean; urutan: number }[] = []
      for (const [i, u] of uploads.entries()) {
        setProgress(tr(`Mengunggah ${i + 1}/${uploads.length}…`, `Uploading ${i + 1}/${uploads.length}…`))
        try {
          const put = await fetch(u.putUrl, { method: 'PUT', headers: { 'Content-Type': u.contentType }, body: packed[i].blob })
          if (put.ok) saved.push({ url: u.publicUrl, kategori: kategoriUpload, is_active: true, urutan: top - uploads.length + i })
        } catch { /* network error on this file only */ }
      }
      if (saved.length) {
        const err = await run(supabase.from('galeri').insert(saved).select('id'))
        if (err) throw new Error(err)
      }
      const gagal = files.length - saved.length
      toast(
        !saved.length ? tr('Tidak ada foto yang berhasil diunggah', 'No photos were uploaded')
          : gagal ? tr(`${saved.length} foto berhasil diunggah, ${gagal} gagal`, `${saved.length} photos uploaded, ${gagal} failed`)
            : tr(`${saved.length} foto ditambahkan`, `${saved.length} photos added`),
        gagal ? 'err' : 'ok',
      )
      if (saved.length) setFilter(kategoriUpload)
    } catch (e) {
      toast(e instanceof Error ? e.message : tr('Upload gagal', 'Upload failed'), 'err')
    } finally {
      inflight.current--
      setProgress(null)
      if (fileInput.current) fileInput.current.value = ''
      load(true)
    }
  }

  // one photo, one field: optimistic, rolled back for that row only if the save fails
  async function saveRow(row: Row, patch: Partial<Pick<Row, 'is_active' | 'kategori'>>, okMsg?: string) {
    if (locked || busy.has(row.id)) return
    const prev = row
    setBusyIds([row.id], true)
    inflight.current++
    setRows((rs) => rs.map((r) => (r.id === row.id ? { ...r, ...patch } : r)))
    try {
      const err = await run(supabase.from('galeri').update(patch).eq('id', row.id).select('id'))
      if (err) {
        setRows((rs) => rs.map((r) => (r.id === row.id ? prev : r)))
        toast(err, 'err')
      } else if (okMsg) toast(okMsg)
    } finally {
      inflight.current--
      setBusyIds([row.id], false)
      load(true)
    }
  }

  const toggle = (row: Row) => saveRow(row, { is_active: !row.is_active }, row.is_active ? tr('Foto disembunyikan dari website', 'Photo hidden from the website') : tr('Foto ditampilkan di website', 'Photo shown on the website'))
  const setKategori = (row: Row, kategori: string) => {
    if (kategori === row.kategori) return
    saveRow(row, { kategori }, filter !== 'all' && kategori !== filter ? tr(`Foto dipindahkan ke kategori ${katLabel(kategori)}`, `Photo moved to the ${katLabel(kategori)} category`) : undefined)
  }

  // list = the photos in view (in order), next = the same photos in their new order.
  // They swap "slots": each keeps the urutan values the list already held, so other categories are untouched
  // and only rows that actually move are written. If urutan has duplicates anywhere, renumber everything once.
  async function reorder(list: Row[], next: Row[]) {
    if (locked || busy.size) return
    const all = rowsRef.current
    const cur = new Map(all.map((r) => [r.id, r.urutan]))
    const target = new Map<string, number>()
    if (new Set(cur.values()).size === all.length) {
      const vals = list.map((r) => r.urutan)
      next.forEach((r, k) => target.set(r.id, vals[k]))
    } else {
      const inList = new Set(list.map((r) => r.id))
      const out = all.slice()
      let k = 0
      all.forEach((r, i) => { if (inList.has(r.id)) out[i] = next[k++] })
      out.forEach((r, i) => target.set(r.id, i))
    }
    const changed = [...target].filter(([id, u]) => cur.get(id) !== u)
    if (!changed.length) return
    const ids = changed.map(([id]) => id)

    setOrdering(true)
    setBusyIds(ids, true)
    inflight.current++
    setRows((rs) => rs.map((r) => (target.has(r.id) ? { ...r, urutan: target.get(r.id)! } : r)).sort(byOrder))
    try {
      const errs = await Promise.all(changed.map(([id, u]) => run(supabase.from('galeri').update({ urutan: u }).eq('id', id).select('id'))))
      const err = errs.find(Boolean)
      if (err) {
        const idSet = new Set(ids)
        setRows((rs) => rs.map((r) => (idSet.has(r.id) ? { ...r, urutan: cur.get(r.id)! } : r)).sort(byOrder))
        toast(err, 'err')
      }
    } finally {
      inflight.current--
      setBusyIds(ids, false)
      setOrdering(false)
      load(true)
    }
  }

  const step = (list: Row[], i: number, dir: -1 | 1) => {
    const j = i + dir
    if (j < 0 || j >= list.length) return
    const next = list.slice()
    ;[next[i], next[j]] = [next[j], next[i]]
    reorder(list, next)
  }
  const edge = (list: Row[], i: number, to: 'top' | 'bottom') => {
    const next = list.filter((_, k) => k !== i)
    if (to === 'top') next.unshift(list[i]); else next.push(list[i])
    reorder(list, next)
  }

  async function remove(row: Row) {
    if (locked || busy.has(row.id)) return
    if (!confirm(tr('Hapus foto ini dari galeri?\n\nFoto akan hilang dari website. Berkas gambar tetap tersimpan di penyimpanan (R2) dan tidak ikut terhapus.', 'Delete this photo from the gallery?\n\nThe photo will disappear from the website. The image file stays in storage (R2) and is not deleted.'))) return
    setBusyIds([row.id], true)
    inflight.current++
    try {
      const err = await run(supabase.from('galeri').delete().eq('id', row.id).select('id'))
      if (err) toast(err, 'err')
      else { setRows((rs) => rs.filter((r) => r.id !== row.id)); toast(tr('Foto dihapus dari galeri. Berkas tetap tersimpan di penyimpanan.', 'Photo removed from the gallery. The file remains in storage.')) }
    } finally {
      inflight.current--
      setBusyIds([row.id], false)
      load(true)
    }
  }

  if (loading)
    return <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">{Array.from({ length: 10 }).map((_, i) => <Skeleton key={i} className="aspect-square" />)}</div>

  const counts = new Map<string, number>()
  rows.forEach((r) => counts.set(catOf(r), (counts.get(catOf(r)) ?? 0) + 1))
  const cats = ['all', ...KATEGORI, ...[...counts.keys()].filter((c) => !KATEGORI.includes(c))]
  const active = cats.includes(filter) ? filter : 'all'
  const shown = active === 'all' ? rows : rows.filter((r) => catOf(r) === active)
  const moveLocked = locked || busy.size > 0

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-white p-3 ring-1 ring-stone-200/70">
        <span className="text-sm text-stone-600">{tr('Tambah foto ke', 'Add photos to')}</span>
        <select value={kategoriUpload} onChange={(e) => setKategoriUpload(e.target.value)} disabled={locked}
          className="min-h-11 rounded-lg border border-stone-200 bg-stone-50/50 px-2 py-1.5 text-base md:min-h-0 md:text-sm">
          {KATEGORI.map((k) => <option key={k} value={k}>{katLabel(k)}</option>)}
        </select>
        <input ref={fileInput} type="file" accept="image/*" multiple className="hidden"
          onChange={(e) => upload(Array.from(e.target.files ?? []))} />
        <Button onClick={() => fileInput.current?.click()} loading={uploading} disabled={ordering}><UploadSimple size={16} /> {tr('Unggah foto', 'Upload photos')}</Button>
        <span className="text-xs text-stone-500" aria-live="polite">{progress ?? tr('Dapat memilih beberapa foto sekaligus (maks. 20). Foto dikompres otomatis sebelum diunggah.', 'You can select several photos at once (max. 20). Photos are compressed automatically before uploading.')}</span>
      </div>

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label={tr('Filter kategori', 'Filter by category')}>
        {cats.map((c) => (
          <button
            key={c}
            role="tab"
            aria-selected={active === c}
            onClick={() => setFilter(c)}
            className={`inline-flex min-h-11 items-center gap-1 rounded-full px-3.5 py-1 text-xs font-medium transition-colors md:min-h-8 ${
              active === c ? 'bg-stone-900 text-white' : 'bg-white text-stone-600 ring-1 ring-stone-200 hover:bg-stone-50'
            }`}
          >
            {c === 'all' ? tr('Semua', 'All') : katLabel(c)} <span className={active === c ? 'text-stone-300' : 'text-stone-400'}>{c === 'all' ? rows.length : counts.get(c) ?? 0}</span>
          </button>
        ))}
      </div>

      {!shown.length ? <EmptyState icon={<Images size={40} />} title={tr('Belum ada foto', 'No photos yet')} hint={tr('Unggah foto melalui tombol di atas.', 'Upload photos using the button above.')} /> : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
          {shown.map((r, i) => {
            const isBusy = busy.has(r.id)
            const off = isBusy || locked
            return (
              <div key={r.id} className="overflow-hidden rounded-xl bg-white ring-1 ring-stone-200/70">
                <div className="relative aspect-square bg-stone-100">
                  <img src={thumb(r.url)} alt={tr(`Foto ${i + 1}, ${katLabel(catOf(r))}`, `Photo ${i + 1}, ${katLabel(catOf(r))}`)} loading="lazy" decoding="async" width={400} height={400}
                    onError={(e) => { if (e.currentTarget.src !== r.url) e.currentTarget.src = r.url }}
                    className={`size-full object-cover transition ${r.is_active ? '' : 'opacity-40 grayscale'}`} />
                  <span className="absolute left-1.5 top-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] font-medium text-white">{i + 1}</span>
                  {!r.is_active && <span className="absolute bottom-1.5 left-1.5 rounded-md bg-stone-900/85 px-1.5 py-0.5 text-[11px] font-medium text-white">{tr('Disembunyikan', 'Hidden')}</span>}
                  <button type="button" onClick={() => toggle(r)} disabled={off} aria-pressed={!r.is_active}
                    title={r.is_active ? tr('Sembunyikan dari website', 'Hide from the website') : tr('Tampilkan di website', 'Show on the website')} aria-label={r.is_active ? tr('Sembunyikan foto', 'Hide photo') : tr('Tampilkan foto', 'Show photo')}
                    className="absolute right-1 top-1 grid size-11 place-items-center rounded-lg bg-white/90 text-stone-700 shadow-sm backdrop-blur transition hover:bg-white active:scale-95 disabled:opacity-50 md:size-9">
                    {r.is_active ? <Eye size={18} /> : <EyeSlash size={18} />}
                  </button>
                  <button type="button" onClick={() => remove(r)} disabled={off} title={tr('Hapus foto', 'Delete photo')} aria-label={tr('Hapus foto', 'Delete photo')}
                    className="absolute bottom-1 right-1 grid size-11 place-items-center rounded-lg bg-white/90 text-red-600 shadow-sm backdrop-blur transition hover:bg-red-50 active:scale-95 disabled:opacity-50 md:size-9">
                    <Trash size={18} />
                  </button>
                  {isBusy && (
                    <div className="absolute inset-0 grid place-items-center bg-white/50">
                      <span className="size-6 animate-spin rounded-full border-2 border-stone-700 border-t-transparent" />
                    </div>
                  )}
                </div>
                <div className="space-y-1.5 p-1.5">
                  <select value={r.kategori ?? ''} onChange={(e) => setKategori(r, e.target.value)} disabled={off} aria-label={tr('Kategori foto', 'Photo category')}
                    className="min-h-11 w-full rounded-lg border border-stone-200 bg-stone-50/50 px-2 text-base text-stone-700 disabled:opacity-50 md:min-h-9 md:text-sm">
                    {!KATEGORI.includes(r.kategori ?? '') && <option value={r.kategori ?? ''}>{katLabel(r.kategori ?? '—')}</option>}
                    {KATEGORI.map((k) => <option key={k} value={k}>{katLabel(k)}</option>)}
                  </select>
                  <div className="grid grid-cols-2 gap-1">
                    <IconBtn label={tr('Pindah ke urutan pertama', 'Move to first position')} onClick={() => edge(shown, i, 'top')} disabled={moveLocked || i === 0}><ArrowLineLeft size={18} /></IconBtn>
                    <IconBtn label={tr('Pindah ke urutan terakhir', 'Move to last position')} onClick={() => edge(shown, i, 'bottom')} disabled={moveLocked || i === shown.length - 1}><ArrowLineRight size={18} /></IconBtn>
                    <IconBtn label={tr('Geser ke depan', 'Move earlier')} onClick={() => step(shown, i, -1)} disabled={moveLocked || i === 0}><ArrowLeft size={18} /></IconBtn>
                    <IconBtn label={tr('Geser ke belakang', 'Move later')} onClick={() => step(shown, i, 1)} disabled={moveLocked || i === shown.length - 1}><ArrowRight size={18} /></IconBtn>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
