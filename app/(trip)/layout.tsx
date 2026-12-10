import type { Metadata } from 'next'
import '../../app/globals.css'
import AppFrame from '@/components/AppFrame'

export const metadata: Metadata = {
  title: 'Tesla 行程详情',
  description: 'Tesla 行程详细信息',
}

export default function TripLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="min-h-screen bg-background">
      <AppFrame>{children}</AppFrame>
    </div>
  )
}