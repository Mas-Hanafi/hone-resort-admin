// AWS SigV4 query-string presign (S3 / Cloudflare R2). Pure: pass the clock in. Check: node api/_sigv4.check.ts
import { createHash, createHmac } from 'node:crypto'

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')
const hmac = (key: Buffer | string, s: string) => createHmac('sha256', key).update(s).digest()
// RFC 3986 encoding, as SigV4 expects
export const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())

export function presign(o: {
  method: string; host: string; path: string; region: string; accessKey: string; secret: string; now: Date; expires: number; contentType?: string
}): string {
  const amzDate = o.now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '') // 20260928T101500Z
  const day = amzDate.slice(0, 8)
  const scope = `${day}/${o.region}/s3/aws4_request`
  const signedHeaders = o.contentType ? 'content-type;host' : 'host'
  const canonicalHeaders = o.contentType
    ? `content-type:${o.contentType}\nhost:${o.host}\n`
    : `host:${o.host}\n`
  const query = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'], ['X-Amz-Credential', `${o.accessKey}/${scope}`], ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(o.expires)], ['X-Amz-SignedHeaders', signedHeaders],
  ].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${enc(k)}=${enc(v)}`).join('&')
  const canonical = [o.method, o.path, query, canonicalHeaders, signedHeaders, 'UNSIGNED-PAYLOAD'].join('\n')
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n')
  const kSigning = hmac(hmac(hmac(hmac('AWS4' + o.secret, day), o.region), 's3'), 'aws4_request')
  return `https://${o.host}${o.path}?${query}&X-Amz-Signature=${createHmac('sha256', kSigning).update(toSign).digest('hex')}`
}
