import AppFrame from '@/components/AppFrame'
import { SelectedCarProvider } from '@/components/SelectedCarProvider'

export default function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <SelectedCarProvider>
      <AppFrame>{children}</AppFrame>
    </SelectedCarProvider>
  )
}
