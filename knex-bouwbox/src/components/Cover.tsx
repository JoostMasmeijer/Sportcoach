import { useEffect, useState } from 'react'
import type { Book } from '../lib/db'
import { Logo } from './Logo'

export function Cover({ book }: { book: Book }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!book.cover) { setUrl(undefined); return }
    const u = URL.createObjectURL(book.cover)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [book.cover])
  return <div className="cover">{url ? <img src={url} alt="" /> : <Logo size={64} />}</div>
}
