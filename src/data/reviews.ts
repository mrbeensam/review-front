export type Orientation = 'portrait' | 'landscape' | 'square'

export type VideoSource =
  | { type: 'file'; src: string }
  | { type: 'embed'; provider: 'youtube' | 'vimeo'; id: string }

export interface Caption {
  src: string
  srclang: string
  label: string
}

export interface Review {
  id: string
  reviewerName?: string
  reviewerPhoto?: string
  designation?: string
  title: string
  source: VideoSource
  preview?: string
  thumbnail: string
  /** seconds */
  duration: number
  orientation: Orientation
  categories: string[]
  description?: string
  quotation?: string
  captions?: Caption[]
  transcript?: string
  /** ISO date, e.g. 2026-03-14 */
  publishedAt?: string
  featured?: boolean
  order: number
  placeholder?: boolean
}

function placeholder(
  order: number,
  orientation: Orientation,
  duration: number,
  categories: string[],
  extra: Partial<Review> = {},
): Review {
  const n = String(order).padStart(2, '0')
  return {
    id: `placeholder-${n}`,
    title: `Placeholder film ${n}`,
    description: 'A placeholder light study, to be replaced with a real review.',
    source: { type: 'file', src: `/videos/reviews/placeholder-${n}.mp4` },
    preview: `/videos/previews/placeholder-${n}.mp4`,
    thumbnail: `/images/thumbnails/placeholder-${n}.webp`,
    duration,
    orientation,
    categories,
    order,
    placeholder: true,
    ...extra,
  }
}

export const reviews: Review[] = [
  placeholder(1, 'portrait', 18, ['Sample A'], {
    captions: [{ src: '/captions/placeholder-01.vtt', srclang: 'en', label: 'English (placeholder)' }],
  }),
  placeholder(2, 'landscape', 14, ['Sample B'], { featured: true }),
  placeholder(3, 'portrait', 22, ['Sample C']),
  placeholder(4, 'square', 12, ['Sample A']),
  placeholder(5, 'portrait', 16, ['Sample B']),
  placeholder(6, 'landscape', 20, ['Sample A', 'Sample C']),
  placeholder(7, 'portrait', 13, ['Sample C']),
  placeholder(8, 'landscape', 25, ['Sample B']),
  placeholder(9, 'portrait', 15, ['Sample A']),
  placeholder(10, 'square', 19, ['Sample C']),
  placeholder(11, 'landscape', 12, ['Sample B']),
  placeholder(12, 'portrait', 17, ['Sample A', 'Sample B']),
]
