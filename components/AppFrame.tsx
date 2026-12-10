'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const LINKS = [
  { href: '/', label: '首页' },
  { href: '/charges', label: '充电' },
  { href: '/footprint', label: '足迹' },
]

function active(pathname: string, href: string) {
  if (href === '/') return pathname === '/' || pathname.startsWith('/trip')
  return pathname.startsWith(href)
}

export default function AppFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto min-h-screen w-full max-w-3xl px-5 pb-24">
        {children}
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-black/5 bg-background/95 px-8 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-3xl justify-between text-sm">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={active(pathname, link.href) ? 'font-medium text-[#3b6ff5]' : 'text-neutral-400'}
            >
              {link.label}
            </Link>
          ))}
        </div>
      </nav>
    </div>
  )
}
