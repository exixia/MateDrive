'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { fetchSharedVehicles } from '@/lib/client-cache'
import { readVehiclesSnapshot, writeVehiclesSnapshot } from '@/lib/home-snapshot'

export interface SelectedCar {
  id: number
  name: string | null
  model: string | null
  marketing_name: string | null
  exterior_color: string | null
  trim_badging: string | null
  wheel_type: string | null
  display_priority?: number | null
  vin_last4?: string | null
  model_override?: string | null
}

const STORAGE_KEY = 'selectedCarId'

function safeReadSelectedCarId(): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return NaN
    const parsed = Number(raw)
    return Number.isInteger(parsed) && parsed > 0 ? parsed : NaN
  } catch {
    return NaN
  }
}

function safeWriteSelectedCarId(id: number): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(id))
  } catch {
    // 忽略无痕模式或禁用存储时的异常
  }
}

export interface SelectedCarContextValue {
  cars: SelectedCar[]
  carId: number | null
  car: SelectedCar | null
  loading: boolean
  selectCar: (id: number) => void
  refreshCars: () => Promise<void>
}

export const SelectedCarContext = createContext<SelectedCarContextValue | null>(null)

export function SelectedCarProvider({ children }: { children: React.ReactNode }) {
  const [cars, setCars] = useState<SelectedCar[]>([])
  const [carId, setCarId] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)

  const applyVehicles = useCallback((data: SelectedCar[]) => {
    setCars(data)
    setCarId((prev) => {
      if (prev != null && data.some((item) => item.id === prev)) {
        return prev
      }
      const saved = safeReadSelectedCarId()
      const match = data.find((item) => item.id === saved)
      const next = match?.id ?? data[0]?.id ?? null
      if (next != null) {
        safeWriteSelectedCarId(next)
      }
      return next
    })
  }, [])

  const syncVehicles = useCallback(async () => {
    try {
      const data = await fetchSharedVehicles<SelectedCar>({ force: true })
      if (!Array.isArray(data)) return
      writeVehiclesSnapshot(data)
      applyVehicles(data)
    } catch {
      // 保持已有状态，交由页面级错误态处理
    } finally {
      setLoading(false)
    }
  }, [applyVehicles])

  useEffect(() => {
    let cancelled = false
    const snapshot = readVehiclesSnapshot<SelectedCar>()
    if (snapshot && snapshot.length > 0) {
      Promise.resolve().then(() => {
        if (cancelled) return
        applyVehicles(snapshot)
        setLoading(false)
      })
    }

    fetchSharedVehicles<SelectedCar>()
      .then((data) => {
        if (cancelled || !Array.isArray(data)) return
        writeVehiclesSnapshot(data)
        applyVehicles(data)
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void fetchSharedVehicles<SelectedCar>()
          .then((data) => {
            if (cancelled || !Array.isArray(data)) return
            writeVehiclesSnapshot(data)
            applyVehicles(data)
          })
          .catch(() => undefined)
      }
    }

    const onVehicleChanged = (event: Event) => {
      const id = (event as CustomEvent<number>).detail
      if (typeof id === 'number' && Number.isInteger(id) && id > 0) {
        setCarId(id)
      }
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return
      const next = safeReadSelectedCarId()
      if (Number.isInteger(next) && next > 0) {
        setCarId(next)
      }
    }
    const onCacheCleared = () => {
      void syncVehicles()
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('vehicleChanged', onVehicleChanged)
    window.addEventListener('storage', onStorage)
    window.addEventListener('matedrive-cache-cleared', onCacheCleared)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('vehicleChanged', onVehicleChanged)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('matedrive-cache-cleared', onCacheCleared)
    }
  }, [applyVehicles, syncVehicles])

  const selectCar = useCallback(
    (id: number) => {
      if (!Number.isInteger(id) || id <= 0) return
      if (cars.length > 0 && !cars.some((item) => item.id === id)) return
      setCarId(id)
      safeWriteSelectedCarId(id)
      window.dispatchEvent(new CustomEvent('vehicleChanged', { detail: id }))
    },
    [cars]
  )

  const car = useMemo(
    () => cars.find((item) => item.id === carId) ?? null,
    [cars, carId]
  )

  const value = useMemo<SelectedCarContextValue>(
    () => ({
      cars,
      carId,
      car,
      loading,
      selectCar,
      refreshCars: syncVehicles,
    }),
    [cars, carId, car, loading, selectCar, syncVehicles]
  )

  return <SelectedCarContext.Provider value={value}>{children}</SelectedCarContext.Provider>
}

export function useSelectedCarContext(): SelectedCarContextValue | null {
  return useContext(SelectedCarContext)
}
