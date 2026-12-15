import { notFound } from 'next/navigation'
import ChargeDetailView from '@/components/ChargeDetailView'
import { getDemoChargeById, getDemoChargeSamples } from '@/lib/demo-data'
import { getDemoLocaleServer, isDemoModeServer } from '@/lib/demo-mode'
import { parsePositiveInt32 } from '@/lib/server-cache'
import { getChargeById, getChargeSamples } from '@/lib/vehicle-data'

export const dynamic = 'force-dynamic'

export default async function ChargeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const chargeId = parsePositiveInt32(id)
  if (chargeId == null) notFound()

  const demo = await isDemoModeServer()
  const demoLocale = demo ? await getDemoLocaleServer() : 'zh'
  const charge = demo ? getDemoChargeById(chargeId, demoLocale) : await getChargeById(chargeId)
  if (!charge) notFound()
  const samples = demo
    ? getDemoChargeSamples(chargeId)
    : await getChargeSamples(chargeId, Boolean(charge.endDate))

  return <ChargeDetailView charge={charge} samples={samples} />
}
