import { supabase } from './supabase'
import { trNow } from './i18n'

// Photos go to Cloudflare R2 through /api/galeri-upload (presigned PUT); the folder follows the gallery category.
const MAX_SIDE = 2000 // px, long edge after compression
// server error code -> message in the current admin language (undefined for unknown codes)
export function uploadErr(code?: string): string | undefined {
  switch (code) {
    case 'R2_BELUM_DISET': return trNow('Upload belum aktif: kunci R2 belum diisi di Vercel.', 'Upload is not active yet: the R2 keys have not been set in Vercel.')
    case 'BELUM_LOGIN': return trNow('Sesi login berakhir. Silakan keluar, lalu masuk kembali.', 'Your session has expired. Please sign out and sign in again.')
    case 'BUKAN_ADMIN': return trNow('Hanya owner yang dapat mengelola galeri.', 'Only the owner can manage the gallery.')
    case 'INPUT_TIDAK_VALID': return trNow('Pilih kategori dan maksimal 20 foto per unggahan.', 'Choose a category and up to 20 photos per upload.')
    default: return undefined
  }
}

// phone photos are 5-10 MB: shrink to 2000 px and re-encode (WebP, or JPEG where the browser can't encode WebP)
export async function compress(file: File): Promise<{ blob: Blob; ext: 'webp' | 'jpg' }> {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.width * scale)
  canvas.height = Math.round(img.height * scale)
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
  img.close()
  const toBlob = (type: string, q: number) => new Promise<Blob | null>((res) => canvas.toBlob(res, type, q))
  const webp = await toBlob('image/webp', 0.82)
  if (webp?.type === 'image/webp') return { blob: webp, ext: 'webp' }
  const jpg = await toBlob('image/jpeg', 0.85)
  if (!jpg) throw new Error(trNow('Foto tidak dapat dibaca', 'The photo could not be read'))
  return { blob: jpg, ext: 'jpg' }
}

// one photo -> public URL (used by Signature / Meeting cards)
export async function uploadFoto(file: File, kategori: 'Experiences' | 'Meeting Room'): Promise<string> {
  const packed = await compress(file)
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch('/api/galeri-upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` },
    body: JSON.stringify({ kategori, files: [{ ext: packed.ext }] }),
  })
  const out = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(uploadErr(out.error) ?? trNow(`Upload gagal (${res.status})`, `Upload failed (${res.status})`))
  const u = out.uploads[0] as { putUrl: string; publicUrl: string; contentType: string }
  const put = await fetch(u.putUrl, { method: 'PUT', headers: { 'Content-Type': u.contentType }, body: packed.blob })
  if (!put.ok) throw new Error(trNow(`Upload gagal (${put.status})`, `Upload failed (${put.status})`))
  return u.publicUrl
}

// URL-safe id from a title, unique among existing ids ("Sunset Yoga" -> "sunset-yoga", "sunset-yoga-2")
export function slugUnik(title: string, ada: string[]) {
  const base = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'item'
  let id = base, i = 2
  while (ada.includes(id)) id = `${base}-${i++}`
  return id
}
