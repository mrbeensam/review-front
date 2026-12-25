import { useEffect, useState } from 'react'
import { Check, Share2 } from 'lucide-react'
import type { Review } from '../../data/reviews.ts'
import { site } from '../../data/site.ts'

export function ShareButton({ film }: { film: Review }) {
  const [copied, setCopied] = useState(false)
  const [link, setLink] = useState('')

  useEffect(() => {
    setCopied(false)
    setLink('')
  }, [film.id])

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2500)
    return () => clearTimeout(timer)
  }, [copied])

  async function share() {
    const url = `${site.siteUrl || location.origin}/review/${film.id}`
    if (navigator.share) {
      try {
        await navigator.share({ title: film.title, url })
        return
      } catch (error) {
        if ((error as Error).name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      setLink(url)
    }
  }

  return (
    <span className="share">
      <button type="button" className="icon-button" onClick={share} aria-label={`Share ${film.title}`} title="Share">
        {copied ? <Check aria-hidden /> : <Share2 aria-hidden />}
      </button>
      <span className="share__status" role="status">
        {copied && 'Link copied'}
      </span>
      {link && (
        <input
          className="share__link"
          readOnly
          value={link}
          aria-label="Link to this film"
          autoFocus
          onFocus={(e) => e.target.select()}
        />
      )}
    </span>
  )
}
