import { notFound } from 'next/navigation'
import TripDetailView from '@/components/TripDetailView'
import { getTripById, getTripPositions } from '@/lib/database'
import { parsePositiveInt32 } from '@/lib/server-cache'

export const dynamic = 'force-dynamic'

export default async function TripDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const tripId = parsePositiveInt32(id)
  if (tripId == null) notFound()

  const trip = await getTripById(tripId)
  if (!trip) notFound()

  const positions = await getTripPositions(tripId, Boolean(trip.end_date))

  return <TripDetailView tripId={tripId} trip={trip} positions={positions} />
}
