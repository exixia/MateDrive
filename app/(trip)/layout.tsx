import type { Metadata } from 'next'
import AppFrame from '@/components/AppFrame'

export const metadata: Metadata = {
  title: '行程详情 · MateDrive',
  description: 'MateDrive 行程详细信息',
}

export default function TripLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <AppFrame>{children}</AppFrame>
}
