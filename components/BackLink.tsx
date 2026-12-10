import Link from 'next/link'

export default function BackLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      aria-label="返回"
      className="-ml-2 inline-flex h-11 w-11 items-center justify-center text-neutral-500"
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M15 5 8 12l7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </Link>
  )
}
