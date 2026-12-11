import type { Metadata } from 'next'
import AppFrame from '@/components/AppFrame'
import { loadLocaleMessages } from '@/lib/i18n/messages'
import { getServerPreferencesSnapshot } from '@/lib/preferences-server'

export async function generateMetadata(): Promise<Metadata> {
  const snapshot = await getServerPreferencesSnapshot()
  const messages = await loadLocaleMessages(snapshot.locale)
  return {
    title: messages['tripDetail.metaTitle'] || 'Trip Details · MateDrive',
  }
}

export default function TripLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <AppFrame>{children}</AppFrame>
}
