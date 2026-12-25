import { site } from '../../data/site.ts'

export function Footer() {
  const extra = [
    site.submitUrl && { label: 'Share Your Experience', href: site.submitUrl },
    site.contact,
    ...(site.social ?? []),
    site.privacyUrl && { label: 'Privacy', href: site.privacyUrl },
    site.termsUrl && { label: 'Terms', href: site.termsUrl },
  ].filter((link) => !!link)

  return (
    <footer className="footer">
      <div>
        <img className="footer__logo" src={site.logo.footer} alt="" width={96} height={96} loading="lazy" />
        <p className="footer__brand">{site.brandName}</p>
        <p>{site.description}</p>
      </div>
      <nav aria-label="Footer">
        <ul>
          {site.nav.map((item) => (
            <li key={item.target}>
              <a href={`#${item.target}`}>{item.label}</a>
            </li>
          ))}
          {extra.map((link) => (
            <li key={link.href}>
              <a href={link.href}>{link.label}</a>
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  )
}
