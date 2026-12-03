import { Presentation } from '@phosphor-icons/react'
import KontenList from './KontenList'
import { useLang } from '../i18n'

const WEB = (import.meta.env.VITE_WEB_URL as string | undefined)?.replace(/\/$/, '') ?? 'https://hone-resort-website.vercel.app'

// Meeting packages: homepage cards + /meetings page on the website
export default function Meeting() {
  const { tr } = useLang()
  return (
    <KontenList table="meeting_packages" kategori="Meeting Room" icon={<Presentation size={28} />} uppercase
      intro={tr(
        'Paket meeting di beranda dan halaman Meetings. Item baru dibuat sebagai draf (tersembunyi) hingga "Tampil" diaktifkan.',
        'Meeting packages on the homepage and the Meetings page. New items are created as drafts (hidden) until "Show on website" is turned on.',
      )}
      linkOf={() => `${WEB}/meetings`}
      fields={[
        { key: 'price', label: tr('Harga', 'Price'), kind: 'text', placeholder: tr('mis. Rp 950.000', 'e.g. Rp 950.000') },
        { key: 'unit', label: tr('Satuan', 'Unit'), kind: 'short', placeholder: '/ PAX' },
        { key: 'desc_singkat', label: tr('Deskripsi singkat (kartu beranda)', 'Short description (homepage card)'), kind: 'area' },
        { key: 'includes', label: tr('Termasuk (1 item per baris)', 'Includes (one item per line)'), kind: 'list' },
      ]} />
  )
}
