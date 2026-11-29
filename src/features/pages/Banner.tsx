import type { CSSProperties } from 'react'
import type { BannerConfig } from '../../types/domain'
import { GALLERY } from '../../lib/gallery'
import { useAssetUrl } from '../../hooks/useAssetUrl'

interface BannerProps {
  config: BannerConfig
  className?: string
}

export function Banner({ config, className = '' }: BannerProps) {
  const assetUrl = useAssetUrl(config.assetId)
  const galleryImage = GALLERY.find((image) => image.id === config.galleryId)
  const imageUrl = config.kind === 'image' ? assetUrl ?? galleryImage?.src ?? null : null
  const focal = `${config.positionX}% ${config.positionY}%`
  const imageStyle: CSSProperties = {
    transform: `scale(${config.zoom})`,
    transformOrigin: focal,
  }
  const imageTagStyle: CSSProperties = {
    objectPosition: focal,
    filter: `contrast(${config.contrast}%)`,
  }
  const overlayStyle: CSSProperties = {
    background: config.overlay === 'dark'
      ? `rgba(6, 9, 14, ${config.overlayIntensity / 100})`
      : `rgba(255, 255, 255, ${config.overlayIntensity / 100})`,
  }

  return (
    <div className={`banner banner--${config.ratio} ${className}`} style={{ backgroundColor: config.color }}>
      {imageUrl && (
        <div className="banner__image" style={imageStyle}>
          <img src={imageUrl} alt="" style={imageTagStyle} />
        </div>
      )}
      {config.overlay !== 'none' && config.overlayIntensity > 0 && <div className="banner__overlay" style={overlayStyle} />}
    </div>
  )
}
