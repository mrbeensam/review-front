import { useEffect, useRef, useState } from 'react'
import { Menu, X } from 'lucide-react'
import { site } from '../../data/site.ts'
import { IconButton } from '../ui/IconButton.tsx'

export function Nav() {
  const [solid, setSolid] = useState(false)
  const [active, setActive] = useState('home')
  const list = useRef<HTMLUListElement>(null)
  const bar = useRef<HTMLSpanElement>(null)
  const menu = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 40)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    const seen = new IntersectionObserver(
      (entries) => entries.forEach((entry) => entry.isIntersecting && setActive(entry.target.id)),
      { rootMargin: '-45% 0px -54% 0px' },
    )
    document.querySelectorAll('main > section[id]').forEach((section) => seen.observe(section))
    return () => {
      window.removeEventListener('scroll', onScroll)
      seen.disconnect()
    }
  }, [])

  useEffect(() => {
    const place = () => {
      const link = list.current?.querySelector<HTMLElement>('[aria-current]')
      if (!bar.current) return
      bar.current.style.opacity = link ? '1' : '0'
      if (link) {
        bar.current.style.width = `${link.offsetWidth}px`
        bar.current.style.transform = `translateX(${link.offsetLeft}px)`
      }
    }
    place()
    void document.fonts.ready.then(place)
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [active])

  const close = () => menu.current?.close()

  return (
    <header className={`nav ${solid ? 'is-solid' : ''}`}>
      <a className="nav__brand" href="#home">
        <img src={site.logo.nav} alt="" width={52} height={52} />
        <span>{site.brandName}</span>
      </a>
      <nav aria-label="Main">
        <ul className="nav__links" ref={list}>
          {site.nav.map((item) => (
            <li key={item.target}>
              <a href={`#${item.target}`} aria-current={active === item.target ? 'true' : undefined}>
                {item.label}
              </a>
            </li>
          ))}
          <span className="underline" ref={bar} aria-hidden />
        </ul>
      </nav>
      <a className="button button--ghost nav__cta" href={`#${site.cta.target}`}>
        {site.cta.label}
      </a>
      <IconButton label="Open menu" className="nav__menu-button" onClick={() => menu.current?.showModal()}>
        <Menu aria-hidden />
      </IconButton>
      <dialog className="menu" ref={menu} aria-label="Menu">
        <IconButton label="Close menu" className="menu__close" onClick={close}>
          <X aria-hidden />
        </IconButton>
        <nav aria-label="Mobile">
          <ul>
            {site.nav.map((item) => (
              <li key={item.target}>
                <a href={`#${item.target}`} onClick={close}>
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <a className="button button--primary" href={`#${site.cta.target}`} onClick={close}>
          {site.cta.label}
        </a>
      </dialog>
    </header>
  )
}
