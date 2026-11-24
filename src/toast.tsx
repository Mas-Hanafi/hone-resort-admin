import { useEffect, useState } from 'react'
import { CheckCircle, WarningCircle } from '@phosphor-icons/react'

type Toast = { id: number; kind: 'ok' | 'err'; msg: string }

let push: (t: Omit<Toast, 'id'>) => void = () => {}
let counter = 1

export function toast(msg: string, kind: 'ok' | 'err' = 'ok') {
  push({ msg, kind })
}

export function Toaster() {
  const [items, setItems] = useState<Toast[]>([])

  useEffect(() => {
    push = (t) => {
      const id = counter++
      setItems((xs) => [...xs, { ...t, id }])
      setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 2600)
    }
  }, [])

  return (
    <div className="fixed bottom-5 right-5 z-[80] flex flex-col gap-2">
      {items.map((t) => (
        <div
          key={t.id}
          className={`animate-toast flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm shadow-lg ring-1 ${
            t.kind === 'ok'
              ? 'bg-white text-stone-800 ring-stone-200'
              : 'bg-red-50 text-red-800 ring-red-200'
          }`}
        >
          {t.kind === 'ok' ? (
            <CheckCircle weight="fill" className="text-emerald-500" size={18} />
          ) : (
            <WarningCircle weight="fill" className="text-red-500" size={18} />
          )}
          {t.msg}
        </div>
      ))}
    </div>
  )
}
