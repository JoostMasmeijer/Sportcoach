import { useEffect, useState } from 'react'

/** Keeps the screen on while mounted. Works in installed web apps from iOS 18.4. */
export function useWakeLock(): boolean {
  const [on, setOn] = useState(false)
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    let stopped = false
    const take = async () => {
      if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return
      try {
        lock = await navigator.wakeLock.request('screen')
        if (stopped) { lock.release(); return }
        setOn(true)
        lock.addEventListener('release', () => setOn(false))
      } catch { setOn(false) }
    }
    const onVis = () => { if (document.visibilityState === 'visible') take() }
    take()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', onVis)
      lock?.release().catch(() => {})
    }
  }, [])
  return on
}
