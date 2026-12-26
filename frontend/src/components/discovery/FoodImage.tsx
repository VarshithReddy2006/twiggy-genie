import React, { useEffect, useState } from 'react'
import { CakeSlice, CookingPot, Donut, Drumstick, Fish, Salad, Sandwich, Soup, Utensils, Wheat } from 'lucide-react'
import type { FoodImageInfo } from '../../types'

// Hosts allowed to serve remote food photos (must match backend DISCOVERY_IMAGE_HOSTS).
const ALLOWED_HOSTS = ((import.meta.env.VITE_IMAGE_HOSTS as string | undefined) || 'images.pexels.com,upload.wikimedia.org')
  .split(',')
  .map((h) => h.trim().toLowerCase())
  .filter(Boolean)

const LOCAL_FOOD_RE = /^\/food\/(?:(?:cards|thumbs)\/)?[a-z0-9][a-z0-9_-]*\.(?:webp|jpg|jpeg|png)$/

export function isLocalFoodUrl(url: string | null | undefined): url is string {
  return typeof url === 'string' && LOCAL_FOOD_RE.test(url)
}

export function isAllowedImageUrl(url: string | null | undefined): url is string {
  if (!url) return false
  if (isLocalFoodUrl(url)) return true
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && ALLOWED_HOSTS.includes(u.hostname.toLowerCase())
  } catch {
    return false
  }
}

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  pancake: Wheat,
  soup: Soup,
  donut: Donut,
  bowl: CookingPot,
  noodles: CookingPot,
  salad: Salad,
  sandwich: Sandwich,
  thali: Utensils,
  dessert: CakeSlice,
  drumstick: Drumstick,
  fish: Fish,
  utensils: Utensils,
}

// Warm, neutral tints so a row of placeholders doesn't look identical. Purely decorative.
const TINTS = [
  'from-orange-50 via-amber-50 to-orange-100',
  'from-amber-50 via-yellow-50 to-amber-100',
  'from-rose-50 via-orange-50 to-rose-100',
  'from-lime-50 via-amber-50 to-lime-100',
  'from-stone-50 via-orange-50 to-stone-100',
]

function tintIndex(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return h % TINTS.length
}

interface Props {
  image: FoodImageInfo
  name: string
  diet: 'veg' | 'egg' | 'nonveg'
  sizes?: string
  className?: string
}

/** Fixed 4:3 frame (no layout shift), lazy loaded, skeleton until load, placeholder on any failure. */
export default function FoodImage({ image, name, diet, sizes = '(max-width: 640px) 70vw, 220px', className = '' }: Props) {
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setLoaded(false)
    setFailed(false)
  }, [image.image_url])
  const usable = !failed && isAllowedImageUrl(image.image_url)
  const srcSet = usable
    ? image.srcset.filter((s) => isAllowedImageUrl(s.url)).map((s) => `${s.url} ${s.width}w`).join(', ')
    : ''

  // A non-veg icon is never shown for a veg or egg dish, even if metadata asked for it.
  let iconKey = image.icon || 'utensils'
  if (diet !== 'nonveg' && (iconKey === 'drumstick' || iconKey === 'fish')) iconKey = 'utensils'
  const Icon = ICONS[iconKey] || Utensils

  return (
    <div
      className={`relative w-full aspect-[4/3] overflow-hidden rounded-2xl bg-orange-50 ${className}`}
      style={usable && image.avg_color && !loaded ? { backgroundColor: image.avg_color } : undefined}
      data-testid="food-image"
      data-image-type={usable ? image.image_type : 'placeholder'}
    >
      {usable ? (
        <>
          {!loaded && <div className="absolute inset-0 animate-pulse bg-orange-100/70" aria-hidden="true" />}
          <img
            src={image.image_url ?? undefined}
            srcSet={srcSet || undefined}
            sizes={srcSet ? sizes : undefined}
            alt={image.image_alt || name}
            loading="lazy"
            decoding="async"
            width={760}
            height={570}
            referrerPolicy={isLocalFoodUrl(image.image_url) ? undefined : 'no-referrer'}
            onLoad={() => setLoaded(true)}
            onError={() => setFailed(true)}
            className={`absolute inset-0 h-full w-full object-cover transition duration-200 group-hover:scale-[1.02] ${
              loaded ? 'opacity-100' : 'opacity-0'
            }`}
          />
          {image.illustrative && (
            <span className="absolute bottom-2 left-2 rounded-full bg-black/45 px-2 py-0.5 text-[9px] font-semibold text-white backdrop-blur-sm">
              Representative photo
            </span>
          )}
        </>
      ) : (
        <div
          className={`absolute inset-0 flex items-center justify-center bg-gradient-to-br ${TINTS[tintIndex(name)]}`}
          role="img"
          aria-label={`${name} (no photo available)`}
        >
          <Icon className="h-12 w-12 text-orange-300 transition duration-300 group-hover:scale-110" />
        </div>
      )}
    </div>
  )
}
