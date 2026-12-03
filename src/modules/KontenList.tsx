import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash, UploadSimple } from '@phosphor-icons/react'
import { supabase } from '../supabase'
import { toast } from '../toast'
import { slugUnik, uploadFoto } from '../upload'
import { Button, Card, Input, Toggle, Skeleton } from '../ui'
import { useLang } from '../i18n'

/** Editable list of website cards (Signature Experiences, Meeting Packages): add, edit, reorder, hide, delete.
 *  Rows are read by the website straight from the table (is_active + urutan), so a save goes live on reload. */

export type Field = { key: string; label: string; kind: 'text' | 'short' | 'area' | 'list'; placeholder?: string }
type Row = Record<string, any> & { id: string; title: string; image: string | null; includes: string[]; urutan: number; is_active: boolean }

const area = 'mt-1 w-full resize-y rounded-[10px] border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-800 outline-none transition focus:border-gold focus:ring-2 focus:ring-gold/20'
const lab = 'text-[11px] font-medium text-stone-500'
const CLOUD_NAME = (import.meta.env.VITE_CLOUDINARY_CLOUD as string | undefined)?.trim()
const thumb = (url: string) =>
  CLOUD_NAME && /^https?:\/\//i.test(url) ? `https://res.cloudinary.com/${CLOUD_NAME}/image/fetch/f_auto,q_auto,w_400/${url}` : url

export default function KontenList({ table, kategori, icon, fields, uppercase, intro, linkOf }: {
  table: 'signature_experiences' | 'meeting_packages'
  kategori: 'Experiences' | 'Meeting Room'
  icon: ReactNode
  fields: Field[]
  uppercase?: boolean
  intro: string
  linkOf?: (id: string) => string
}) {
  const { tr } = useLang()
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [uploadingId, setUploadingId] = useState<string | null>(null)
  const [dirty, setDirty] = useState<Set<string>>(new Set())
  const [remote, setRemote] = useState<Set<string>>(new Set()) // cards edited here that another account also changed
  const [baru, setBaru] = useState<string | null>(null)
  const fileFor = useRef<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  // refs mirror the state synchronously, so a reload started by a realtime event never sees stale edits
  const rowsRef = useRef<Row[]>([])
  const dirtyRef = useRef<Set<string>>(new Set())
  const remoteRef = useRef<Set<string>>(new Set())
  const serverRef = useRef<Record<string, Row>>({}) // latest rows as the database has them
  const baseRef = useRef<Record<string, string>>({}) // signature of a card when this user started from it
  const timer = useRef<number | undefined>(undefined)
  const cols = ['id', 'title', 'image', 'includes', 'urutan', 'is_active', ...fields.map((f) => f.key)]

  const putRows = (n: Row[]) => { rowsRef.current = n; setRows(n) }
  const putDirty = (n: Set<string>) => { dirtyRef.current = n; setDirty(n) }
  const putRemote = (n: Set<string>) => { remoteRef.current = n; setRemote(n) }

  /** Reads the table again. Cards the user has not touched are replaced; edited cards keep their edits
   *  (and get a notice if someone else changed them meanwhile). */
  async function load() {
    const { data, error } = await supabase.from(table).select([...new Set(cols)].join(',')).order('urutan')
    if (error) { toast(error.message, 'err'); setLoading(false); return }
    const server = (data ?? []) as unknown as Row[]
    serverRef.current = Object.fromEntries(server.map((r) => [r.id, r]))
    const nextRemote = new Set<string>()
    const merged = server.map((s) => {
      const local = rowsRef.current.find((c) => c.id === s.id)
      if (local && dirtyRef.current.has(s.id)) {
        const sg = JSON.stringify(s)
        if (sg !== JSON.stringify(local) && sg !== baseRef.current[s.id]) nextRemote.add(s.id)
        return local
      }
      baseRef.current[s.id] = JSON.stringify(s)
      return s
    })
    putRows(merged)
    putDirty(new Set([...dirtyRef.current].filter((id) => serverRef.current[id])))
    putRemote(new Set([...nextRemote, ...[...remoteRef.current].filter((id) => dirtyRef.current.has(id))]))
    setLoading(false)
  }
  useEffect(() => { load() }, [])
  // another account saved something: read again shortly (debounced)
  useEffect(() => {
    const kick = () => { clearTimeout(timer.current); timer.current = window.setTimeout(load, 400) }
    const ch = supabase.channel(`konten-${table}`)
      .on('postgres_changes', { event: '*', schema: 'public', table }, kick)
      .subscribe()
    return () => { clearTimeout(timer.current); supabase.removeChannel(ch) }
  }, [table])

  const edit = (id: string, patch: Partial<Row>) => {
    putRows(rowsRef.current.map((r) => (r.id === id ? { ...r, ...patch } : r)))
    putDirty(new Set(dirtyRef.current).add(id))
  }
  const clean = (id: string) => {
    const d = new Set(dirtyRef.current); d.delete(id); putDirty(d)
    const m = new Set(remoteRef.current); m.delete(id); putRemote(m)
  }
  /** drop this card's unsaved edits and take what the database has now */
  const muatUlang = (id: string) => {
    const s = serverRef.current[id]
    if (s) { putRows(rowsRef.current.map((r) => (r.id === id ? s : r))); baseRef.current[id] = JSON.stringify(s) }
    clean(id)
  }

  async function save(r: Row) {
    if (!r.title.trim()) return toast(tr('Judul wajib diisi.', 'A title is required.'), 'err')
    setSavingId(r.id)
    const { id, ...patch } = r
    const { error } = await supabase.from(table).update({ ...patch, includes: r.includes.map((x) => x.trim()).filter(Boolean) }).eq('id', id)
    setSavingId(null)
    if (error) return toast(tr(`Gagal: ${error.message}`, `Failed: ${error.message}`), 'err')
    toast(tr(`Tersimpan: ${r.title}. Perubahan tampil di website setelah halaman dimuat ulang.`, `Saved: ${r.title}. Changes appear on the website after the page is reloaded.`))
    clean(id)
    load() // show exactly what the database now holds (includes cleaned, other fields)
  }

  async function tambah() {
    const title = (baru ?? '').trim()
    if (!title) return
    const row = { id: slugUnik(title, rowsRef.current.map((r) => r.id)), title: uppercase ? title.toUpperCase() : title,
      includes: [], is_active: false, urutan: Math.max(0, ...rowsRef.current.map((r) => r.urutan)) + 1 }
    const { error } = await supabase.from(table).insert(row)
    if (error) return toast(tr(`Gagal: ${error.message}`, `Failed: ${error.message}`), 'err')
    setBaru(null)
    toast(tr('Draf dibuat. Lengkapi foto dan isinya, lalu aktifkan "Tampil" dan simpan.', 'Draft created. Complete the photo and content, then turn on "Show on website" and save.'))
    await load()
  }

  async function hapus(r: Row) {
    if (!confirm(tr(`Hapus "${r.title}" dari website? Tindakan ini tidak dapat dibatalkan. Jika hanya ingin menyembunyikan, nonaktifkan "Tampil".`, `Delete "${r.title}" from the website? This cannot be undone. If you only want to hide it, turn off "Show on website".`))) return
    const { error } = await supabase.from(table).delete().eq('id', r.id)
    if (error) return toast(tr(`Gagal: ${error.message}`, `Failed: ${error.message}`), 'err')
    putRows(rowsRef.current.filter((x) => x.id !== r.id))
    clean(r.id)
    toast(tr(`Dihapus: ${r.title}`, `Deleted: ${r.title}`))
  }

  // swap order with the neighbour (both saved right away)
  async function geser(i: number, arah: -1 | 1) {
    const cur = rowsRef.current
    const a = cur[i], b = cur[i + arah]
    if (!a || !b) return
    const ua = b.urutan === a.urutan ? a.urutan + arah : b.urutan
    const [r1, r2] = await Promise.all([
      supabase.from(table).update({ urutan: ua }).eq('id', a.id),
      supabase.from(table).update({ urutan: a.urutan }).eq('id', b.id),
    ])
    if (r1.error || r2.error) return toast((r1.error ?? r2.error)!.message, 'err')
    const next = [...rowsRef.current]
    next[i] = { ...b, urutan: a.urutan }; next[i + arah] = { ...a, urutan: ua }
    putRows(next)
    // the moved cards already hold the saved order, so a reload must not read it as someone else's edit
    for (const x of [next[i], next[i + arah]]) if (!dirtyRef.current.has(x.id)) baseRef.current[x.id] = JSON.stringify(x)
  }

  async function onFile(files: FileList | null) {
    const id = fileFor.current, f = files?.[0]
    if (fileInput.current) fileInput.current.value = ''
    if (!id || !f) return
    setUploadingId(id)
    try {
      edit(id, { image: await uploadFoto(f, kategori) })
      toast(tr('Foto berhasil diunggah. Klik Simpan untuk memasangnya di website.', 'Photo uploaded. Click Save to publish it on the website.'))
    } catch (e) {
      toast(e instanceof Error ? e.message : tr('Upload gagal', 'Upload failed'), 'err')
    } finally { setUploadingId(null) }
  }

  if (loading)
    return <div className="space-y-4">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-56 w-full" />)}</div>

  return (
    <div className="space-y-4">
      <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files)} />
      <div className="flex flex-wrap items-center gap-3">
        <p className="flex-1 text-sm text-stone-500">{intro}</p>
        {baru === null
          ? <Button onClick={() => setBaru('')}><Plus size={14} weight="bold" /> {tr('Tambah', 'Add')}</Button>
          : <form className="flex w-full gap-2 sm:w-auto" onSubmit={(e) => { e.preventDefault(); tambah() }}>
              <Input autoFocus value={baru} onChange={(e) => setBaru(e.target.value)} placeholder={tr('Judul item baru', 'New item title')} className="sm:w-64" />
              <Button type="submit" disabled={!baru.trim()}>{tr('Buat', 'Create')}</Button>
              <Button type="button" variant="ghost" onClick={() => setBaru(null)}>{tr('Batal', 'Cancel')}</Button>
            </form>}
      </div>

      {rows.map((r, i) => (
        <Card key={r.id} className={`overflow-hidden ${dirty.has(r.id) ? 'ring-2 ring-gold/30' : ''}`}>
          {remote.has(r.id) && (
            <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
              <span className="flex-1">{tr('Diubah oleh akun lain. Simpan untuk menimpa, atau muat ulang.', 'Changed by another account. Save to overwrite, or reload.')}</span>
              <button type="button" onClick={() => muatUlang(r.id)} className="inline-flex min-h-11 items-center rounded-md px-3 font-semibold text-gold-dark hover:underline md:min-h-0 md:px-1">{tr('Muat ulang', 'Reload')}</button>
            </div>
          )}
          <div className="flex flex-col gap-4 p-4 sm:flex-row">
            <div className="w-full shrink-0 space-y-2 sm:w-48">
              <div className="relative h-32 overflow-hidden rounded-xl bg-stone-100">
                {r.image
                  ? <img src={thumb(r.image)} alt={r.title} className="size-full object-cover" loading="lazy" />
                  : <div className="grid size-full place-items-center text-stone-300">{icon}</div>}
                {!r.is_active && <span className="absolute left-2 top-2 rounded-md bg-ink/85 px-1.5 py-0.5 text-[10px] font-medium text-white">{tr('Disembunyikan', 'Hidden')}</span>}
              </div>
              <Button variant="ghost" className="w-full border border-neutral-200" loading={uploadingId === r.id}
                onClick={() => { fileFor.current = r.id; fileInput.current?.click() }}>
                <UploadSimple size={14} /> {tr('Unggah foto', 'Upload photo')}
              </Button>
              <Input value={r.image ?? ''} onChange={(e) => edit(r.id, { image: e.target.value || null })} className="font-mono text-[10px] text-stone-500" placeholder={tr('atau tempel URL foto', 'or paste a photo URL')} />
            </div>

            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Input value={r.title} onChange={(e) => edit(r.id, { title: uppercase ? e.target.value.toUpperCase() : e.target.value })} className="font-semibold" placeholder={tr('Judul', 'Title')} />
              {fields.map((f) => {
                const v = r[f.key]
                if (f.kind === 'list')
                  return (
                    <label key={f.key} className={lab}>{f.label}
                      <textarea rows={Math.max(3, r.includes.length)} value={r.includes.join('\n')} placeholder={f.placeholder}
                        onChange={(e) => edit(r.id, { includes: e.target.value.split('\n') })} className={area} />
                    </label>
                  )
                if (f.kind === 'area')
                  return (
                    <label key={f.key} className={lab}>{f.label}
                      <textarea rows={f.key === 'deskripsi' ? 4 : 2} value={v ?? ''} placeholder={f.placeholder}
                        onChange={(e) => edit(r.id, { [f.key]: e.target.value })} className={area} />
                    </label>
                  )
                return null
              })}
              <div className="flex flex-wrap items-end gap-3">
                {fields.filter((f) => f.kind === 'text' || f.kind === 'short').map((f) => (
                  <label key={f.key} className={lab}>{f.label}
                    <Input value={r[f.key] ?? ''} placeholder={f.placeholder} onChange={(e) => edit(r.id, { [f.key]: e.target.value })}
                      className={`mt-1 ${f.kind === 'short' ? 'w-28' : 'w-44'}`} />
                  </label>
                ))}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 border-t border-neutral-100 pt-3">
                <button type="button" aria-label={tr('Naikkan', 'Move up')} disabled={i === 0} onClick={() => geser(i, -1)} className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 disabled:opacity-30"><ArrowUp size={15} /></button>
                <button type="button" aria-label={tr('Turunkan', 'Move down')} disabled={i === rows.length - 1} onClick={() => geser(i, 1)} className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 disabled:opacity-30"><ArrowDown size={15} /></button>
                {linkOf && r.is_active && <a href={linkOf(r.id)} target="_blank" rel="noreferrer" className="text-xs text-stone-500 underline hover:text-gold-dark">{tr('Lihat di website', 'View on website')}</a>}
                <div className="ml-auto flex items-center gap-3">
                  <span className="text-xs text-stone-500">{r.is_active ? tr('Tampil', 'Shown') : tr('Disembunyikan', 'Hidden')}</span>
                  <Toggle checked={r.is_active} onChange={(v) => edit(r.id, { is_active: v })} />
                  <Button variant="ghost" onClick={() => hapus(r)} className="text-red-600 hover:bg-red-50"><Trash size={14} /> {tr('Hapus', 'Delete')}</Button>
                  <Button onClick={() => save(r)} loading={savingId === r.id} disabled={!dirty.has(r.id)}>{tr('Simpan', 'Save')}</Button>
                </div>
              </div>
            </div>
          </div>
        </Card>
      ))}
      {rows.length === 0 && <p className="py-10 text-center text-sm text-stone-400">{tr('Belum ada item. Klik Tambah.', 'No items yet. Click Add.')}</p>}
    </div>
  )
}
