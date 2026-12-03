import { trNow } from './i18n'

/** CSV download for Excel / Google Sheets: UTF-8 with BOM, quoted, and OWASP formula-injection safe. */
export function downloadCsv(name: string, head: string[], rows: unknown[][]) {
  const cell = (v: unknown) => {
    const raw = String(v ?? '')
    const safe = /^[\t\r ]*[=+\-@|]/.test(raw) && Number.isNaN(Number(raw)) ? `'${raw}` : raw
    return `"${safe.replace(/"/g, '""')}"`
  }
  const csv = [head, ...rows].map((l) => l.map(cell).join(',')).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }))
  a.download = `${name}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}

// same label as private.metode_bayar() in the DB and api/_lib/notify.ts on the website
const SERVICE = (): Record<string, string> => ({
  VIRTUAL_ACCOUNT: 'Virtual Account', EMONEY: 'E-Wallet', QRIS: 'QRIS', CREDIT_CARD: trNow('Kartu kredit/debit', 'Credit/debit card'),
  ONLINE_TO_OFFLINE: trNow('Gerai', 'Retail outlet'), PEER_TO_PEER: 'Paylater', DIRECT_DEBIT: 'Direct debit',
})
export function metodeBayar(p: unknown): string {
  if (!p || typeof p !== 'object') return ''
  const o = p as { mock?: boolean; service?: { id?: string }; acquirer?: { name?: string; id?: string }; channel?: { id?: string } }
  if (o.mock) return trNow('Simulasi (staging)', 'Simulation (staging)')
  const svc = o.service?.id
  const ch = o.channel?.id
  const bank = o.acquirer?.name ?? o.acquirer?.id ??
    (svc && typeof ch === 'string' && ch.startsWith(`${svc}_`) ? ch.slice(svc.length + 1).replace(/^BANK_/, '').replace(/_/g, ' ') : undefined)
  return [svc ? SERVICE()[svc] ?? svc : null, svc === 'QRIS' ? null : bank].filter(Boolean).join(' ')
}
