import { notFound } from 'next/navigation'
import TripDetailView from '@/components/TripDetailView'
import { getTripById, getTripPositions } from '@/lib/database'
import { getDemoTripById, getDemoTripPositions } from '@/lib/demo-data'
import { isDemoModeServer } from '@/lib/demo-mode'
import { parsePositiveInt32 } from '@/lib/server-cache'
import { simplifyTrajectory } from '@/lib/trajectory'

export const dynamic = 'force-dynamic'

export default async function TripDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const tripId = parsePositiveInt32(id)
  if (tripId == null) notFound()

  const demo = await isDemoModeServer()
  const trip = demo ? getDemoTripById(tripId) : await getTripById(tripId)
  if (!trip) notFound()

  const rawPositions = demo
    ? getDemoTripPositions(tripId)
    : await getTripPositions(tripId, Boolean(trip.end_date))
  const positions = simplifyTrajectory(rawPositions, 600, (p) => ({
    lat: Number(p.latitude),
    lng: Number(p.longitude),
  }))

  return <TripDetailView tripId={tripId} trip={trip} positions={positions} />
}
