import { useEffect, useState } from 'react'
import { getAssetBlob } from '../data/repository'
import type { ID } from '../types/domain'

export function useAssetUrl(assetId: ID | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    let objectUrl: string | null = null
    if (!assetId) {
      setUrl(null)
      return
    }
    getAssetBlob(assetId)
      .then((blob) => {
        if (!active || !blob) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      })
      .catch(() => setUrl(null))
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [assetId])

  return url
}
