import { Sparkle } from '@phosphor-icons/react'
import KontenList from './KontenList'
import { useLang } from '../i18n'

const WEB = (import.meta.env.VITE_WEB_URL as string | undefined)?.replace(/\/$/, '') ?? 'https://hone-resort-website.vercel.app'

// Signature Experiences: homepage cards + /experiences/<id> detail pages on the website
export default function Signature() {
  const { tr } = useLang()
  return (
    <KontenList table="signature_experiences" kategori="Experiences" icon={<Sparkle size={28} />}
      intro={tr(
        'Kartu Signature Experiences di beranda dan halaman detailnya. Item baru dibuat sebagai draf (tersembunyi) hingga "Tampil" diaktifkan.',
        'Signature Experiences cards on the homepage and their detail pages. New items are created as drafts (hidden) until "Show on website" is turned on.',
      )}
      linkOf={(id) => `${WEB}/experiences/${id}`}
      fields={[
        { key: 'subtitle', label: tr('Subjudul (halaman detail)', 'Subtitle (detail page)'), kind: 'text', placeholder: tr('mis. Private Dinner', 'e.g. Private Dinner') },
        { key: 'price', label: tr('Harga', 'Price'), kind: 'text', placeholder: tr('mis. Rp 500.000 / Couple', 'e.g. Rp 500.000 / Couple') },
        { key: 'desc_singkat', label: tr('Deskripsi singkat (kartu beranda)', 'Short description (homepage card)'), kind: 'area' },
        { key: 'deskripsi', label: tr('Deskripsi lengkap (halaman detail)', 'Full description (detail page)'), kind: 'area' },
        { key: 'includes', label: tr('Termasuk (1 item per baris)', 'Includes (one item per line)'), kind: 'list' },
      ]} />
  )
}
