/**
 * Central, diet-safe local food thumbnail/card resolver for /app cart, orders, and browse.
 * Never returns a non-veg photograph for a veg or egg dish.
 * Returns null when no accurate local asset is available so callers render a neutral fallback.
 */
interface ImageEntry {
  slug: string
  terms: string[]
  vegType: 'veg' | 'egg' | 'nonveg'
}

const IMAGE_ENTRIES: ImageEntry[] = [
  // Veg-safe dishes
  { slug: 'veg-dum-biryani', terms: ['veg dum biryani', 'veg biryani', 'vegetable biryani', 'subz biryani'], vegType: 'veg' },
  { slug: 'paneer-biryani', terms: ['paneer biryani'], vegType: 'veg' },
  { slug: 'mysore-masala-dosa', terms: ['mysore masala dosa', 'mysore dosa'], vegType: 'veg' },
  { slug: 'masala-dosa', terms: ['masala dosa', 'dosa'], vegType: 'veg' },
  { slug: 'idli-sambar', terms: ['idli sambar', 'idli'], vegType: 'veg' },
  { slug: 'medu-vada', terms: ['medu vada', 'vada sambar'], vegType: 'veg' },
  { slug: 'vada-pav', terms: ['vada pav'], vegType: 'veg' },
  { slug: 'pav-bhaji', terms: ['pav bhaji'], vegType: 'veg' },
  { slug: 'bhel-puri', terms: ['bhel puri', 'bhel'], vegType: 'veg' },
  { slug: 'pani-puri', terms: ['pani puri', 'golgappa', 'puchka'], vegType: 'veg' },
  { slug: 'dabeli', terms: ['dabeli'], vegType: 'veg' },
  { slug: 'lemon-rice', terms: ['lemon rice', 'chitranna'], vegType: 'veg' },
  { slug: 'jeera-rice', terms: ['jeera rice'], vegType: 'veg' },
  { slug: 'schezwan-fried-rice', terms: ['schezwan fried rice', 'schezwan rice'], vegType: 'veg' },
  { slug: 'paneer-butter-masala', terms: ['paneer butter masala', 'butter paneer', 'shahi paneer'], vegType: 'veg' },
  { slug: 'kadai-paneer', terms: ['kadai paneer'], vegType: 'veg' },
  { slug: 'chilli-paneer', terms: ['chilli paneer', 'chili paneer'], vegType: 'veg' },
  { slug: 'chole-bhature', terms: ['chole bhature', 'chole'], vegType: 'veg' },
  { slug: 'dal-makhani', terms: ['dal makhani', 'dal'], vegType: 'veg' },
  { slug: 'aloo-paratha', terms: ['aloo paratha', 'paratha'], vegType: 'veg' },
  { slug: 'rava-upma', terms: ['rava upma', 'upma'], vegType: 'veg' },
  { slug: 'veg-thali-coastal', terms: ['thali'], vegType: 'veg' },
  { slug: 'veg-hakka-noodles', terms: ['hakka noodles', 'veg noodles', 'noodles'], vegType: 'veg' },
  { slug: 'veg-manchurian', terms: ['manchurian'], vegType: 'veg' },
  { slug: 'quinoa-salad', terms: ['quinoa salad', 'quinoa'], vegType: 'veg' },
  { slug: 'paneer-tikka-salad', terms: ['paneer tikka salad'], vegType: 'veg' },
  { slug: 'sprouts-chaat', terms: ['sprouts chaat', 'sprouts'], vegType: 'veg' },
  { slug: 'millet-khichdi', terms: ['millet khichdi', 'khichdi'], vegType: 'veg' },
  { slug: 'gulab-jamun', terms: ['gulab jamun'], vegType: 'veg' },
  { slug: 'rasmalai', terms: ['rasmalai'], vegType: 'veg' },
  { slug: 'fruit-custard', terms: ['fruit custard', 'custard'], vegType: 'veg' },
  { slug: 'peanut-chikki', terms: ['peanut chikki', 'chikki'], vegType: 'veg' },
  // Egg dishes
  { slug: 'egg-biryani', terms: ['egg biryani'], vegType: 'egg' },
  { slug: 'egg-fried-rice', terms: ['egg fried rice'], vegType: 'egg' },
  { slug: 'chocolate-brownie', terms: ['chocolate brownie', 'brownie'], vegType: 'egg' },
  // Non-veg dishes
  { slug: 'hyderabadi-chicken-biryani', terms: ['chicken biryani', 'dum biryani'], vegType: 'nonveg' },
  { slug: 'mutton-biryani', terms: ['mutton biryani'], vegType: 'nonveg' },
  { slug: 'chettinad-chicken', terms: ['chettinad chicken'], vegType: 'nonveg' },
  { slug: 'butter-chicken', terms: ['butter chicken'], vegType: 'nonveg' },
  { slug: 'chicken-kathi-roll', terms: ['kathi roll'], vegType: 'nonveg' },
  { slug: 'grilled-chicken-bowl', terms: ['grilled chicken'], vegType: 'nonveg' },
  { slug: 'kung-pao-chicken', terms: ['kung pao chicken'], vegType: 'nonveg' },
  { slug: 'rogan-josh', terms: ['rogan josh'], vegType: 'nonveg' },
  { slug: 'prawn-curry', terms: ['prawn curry', 'prawn'], vegType: 'nonveg' },
  { slug: 'crab-masala', terms: ['crab masala', 'crab'], vegType: 'nonveg' },
  { slug: 'fish-fry', terms: ['fish fry', 'fish'], vegType: 'nonveg' },
]

function isDietPhotoAllowed(dishDiet: string | undefined, photoDiet: 'veg' | 'egg' | 'nonveg'): boolean {
  const d = (dishDiet || 'veg').toLowerCase()
  if (d === 'veg' || d === 'jain') return photoDiet === 'veg'
  if (d === 'egg' || d === 'eggetarian') return photoDiet === 'veg' || photoDiet === 'egg'
  return true
}

export function resolveLocalFoodImage(
  dishName: string,
  vegType: string | undefined,
  variant: 'thumb' | 'card' = 'thumb',
): string | null {
  const name = (dishName || '').toLowerCase().trim()
  if (!name) return null
  for (const entry of IMAGE_ENTRIES) {
    if (!isDietPhotoAllowed(vegType, entry.vegType)) continue
    if (entry.terms.some((term) => name.includes(term))) {
      return variant === 'thumb'
        ? `/food/thumbs/${entry.slug}.webp`
        : `/food/cards/${entry.slug}.webp`
    }
  }
  return null
}

/** Upgrade existing local /food/<slug>.webp URLs to their optimized /food/cards/<slug>.webp asset. */
export function upgradeToCardAsset(url: string | null | undefined): string | null {
  if (!url) return null
  const m = url.match(/^\/food\/([a-z0-9][a-z0-9_-]*\.webp)$/)
  if (m) return `/food/cards/${m[1]}`
  return url
}
