import { useEffect, useRef, type CSSProperties } from 'react'

interface ArkMenuSceneProps {
  fallbackImage: string
  paused?: boolean
}

/** A UI-free Blender render. The fallback remains available if video decoding fails. */
export default function ArkMenuScene({ fallbackImage, paused }: ArkMenuSceneProps) {
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    const syncMotionPreference = () => {
      const video = videoRef.current
      if (!video) return

      if (paused || document.hidden) {
        video.pause()
      } else if (motionQuery.matches) {
        video.pause()
        if (video.readyState >= 1) video.currentTime = 0
      } else {
        void video.play().catch(() => {
          // The still poster/fallback remains readable if playback is unavailable.
        })
      }
    }

    syncMotionPreference()
    motionQuery.addEventListener('change', syncMotionPreference)
    document.addEventListener('visibilitychange', syncMotionPreference)
    return () => {
      motionQuery.removeEventListener('change', syncMotionPreference)
      document.removeEventListener('visibilitychange', syncMotionPreference)
    }
  }, [paused])

  return (
    <div
      className="ark-scene"
      style={{ '--ark-scene-fallback': `url("${fallbackImage}")` } as CSSProperties}
      aria-hidden="true"
    >
      <video
        ref={videoRef}
        className="ark-scene-video"
        loop
        muted
        playsInline
        preload="auto"
        poster={fallbackImage}
      >
        <source src="/assets/ark-orbital-loop.mp4" type="video/mp4" />
      </video>
    </div>
  )
}
