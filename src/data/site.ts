export interface SiteConfig {
  brandName: string
  /** The supplied artwork and its scaled copies (npm run brand). */
  logo: { original: string; nav: string; footer: string }
  description: string
  /** Set VITE_SITE_URL, e.g. https://example.com */
  siteUrl: string
  nav: { label: string; target: string }[]
  cta: { label: string; target: string }
  contact?: { label: string; href: string }
  social?: { label: string; href: string }[]
  privacyUrl?: string
  termsUrl?: string
  submitUrl?: string
}

export const site: SiteConfig = {
  brandName: 'NFSkills',
  logo: {
    original: '/branding/nfskills-original.png',
    nav: '/branding/nfskills-160.png',
    footer: '/branding/nfskills-288.png',
  },
  description: 'Discover genuine experiences, honest feedback, and inspiring stories shared by the people themselves.',
  siteUrl: (import.meta.env?.VITE_SITE_URL ?? '').replace(/\/+$/, ''),
  nav: [
    { label: 'Home', target: 'home' },
    { label: 'Featured Reviews', target: 'featured' },
    { label: 'All Reviews', target: 'reviews' },
    { label: 'Stories', target: 'stories' },
  ],
  cta: { label: 'Watch Their Stories', target: 'reels' },
}
