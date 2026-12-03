// POST /api/galeri-upload  { kategori, files: [{ ext }] }  ->  { uploads: [{ putUrl, publicUrl, contentType }] }
// Hands the admin short-lived presigned PUT URLs for the R2 gallery bucket, so the R2 keys never reach
// the browser. Only the signed-in owner (Supabase admin_role) gets URLs, and Content-Type is signed into SigV4.
import { randomBytes } from 'node:crypto'
import { enc, presign } from './_sigv4.js'

const KATEGORI: Record<string, string> = {
  'Rooms': 'rooms', 'Meeting Room': 'meeting-room', 'Experiences': 'experiences', 'Aerial Photos': 'aerial', 'Others': 'others',
}
const EXT: Record<string, string> = { webp: 'image/webp', jpg: 'image/jpeg' }
const MAX_FILES = 20
const EXPIRES_S = 300

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  })

async function role(token: string): Promise<string | null> {
  const url = process.env.VITE_SUPABASE_URL, key = process.env.VITE_SUPABASE_KEY
  if (!url || !key) return null
  const r = await fetch(`${url}/rest/v1/rpc/admin_role`, {
    method: 'POST', headers: { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}',
  })
  return r.ok ? ((await r.json()) as string | null) : null
}

export async function POST(request: Request): Promise<Response> {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_URL } = process.env
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET || !R2_PUBLIC_URL) return json(503, { error: 'R2_BELUM_DISET' })
  const token = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  if (!token) return json(401, { error: 'BELUM_LOGIN' })
  const r = await role(token)
  if (r !== 'owner') return json(403, { error: 'BUKAN_ADMIN' })

  const body = (await request.json().catch(() => null)) as { kategori?: string; files?: { ext?: string }[] } | null
  const folder = body?.kategori ? KATEGORI[body.kategori] : undefined
  const files = Array.isArray(body?.files) ? body.files : []
  if (!folder || !files.length || files.length > MAX_FILES || files.some((f) => !f?.ext || !EXT[f.ext]))
    return json(400, { error: 'INPUT_TIDAK_VALID' })

  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  const base = R2_PUBLIC_URL.replace(/\/$/, '')
  const uploads = files.map((f) => {
    const ext = f.ext!
    const contentType = EXT[ext]
    const key = `upload/${folder}/${stamp}-${randomBytes(6).toString('hex')}.${ext}`
    const putUrl = presign({
      method: 'PUT', host: `${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`, path: `/${R2_BUCKET}/${key.split('/').map(enc).join('/')}`,
      region: 'auto', accessKey: R2_ACCESS_KEY_ID, secret: R2_SECRET_ACCESS_KEY, now: new Date(), expires: EXPIRES_S, contentType,
    })
    return { putUrl, publicUrl: `${base}/${key}`, contentType }
  })
  return json(200, { uploads })
}
