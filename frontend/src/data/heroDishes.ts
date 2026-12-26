export interface HeroDish {
  id: string
  indexLabel: string
  name: string
  shortName: string
  category: string
  accentBg: string
  accentRing: string
  image: string
  fallbackImage: string
  alt: string
  tagline: string
  dietNote: string
}

/**
 * Five featured catalogue-backed dishes for the cinematic hero carousel.
 * Dedicated studio plates live in /landing/hero/*.webp with seamless Module 01 fallback paths.
 */
export const HERO_DISHES: HeroDish[] = [
  {
    id: 'hyderabadi-biryani',
    indexLabel: '01',
    name: 'Hyderabadi Biryani',
    shortName: 'Biryani',
    category: 'biryani',
    accentBg: '#FFCA45',
    accentRing: '#F65D0A',
    image: '/food/veg-dum-biryani.webp',
    fallbackImage: '/food/paneer-biryani.webp',
    alt: 'Top-down bowl of fragrant saffron dum biryani with caramelized onions and mint',
    tagline: 'Saffron, spice & slow-dum warmth',
    dietNote: 'Explore veg, egg & non-veg options',
  },
  {
    id: 'masala-dosa',
    indexLabel: '02',
    name: 'Masala Dosa',
    shortName: 'Dosa',
    category: 'dosa',
    accentBg: '#FFD97D',
    accentRing: '#123D32',
    image: '/food/masala-dosa.webp',
    fallbackImage: '/food/mysore-masala-dosa.webp',
    alt: 'Golden crispy South Indian masala dosa with sambar and chutneys',
    tagline: 'Crisp golden edges, comforting spice',
    dietNote: 'South Indian classic · veg friendly',
  },
  {
    id: 'paneer-butter-masala',
    indexLabel: '03',
    name: 'Paneer Butter Masala',
    shortName: 'Paneer',
    category: 'paneer-curry',
    accentBg: '#FFB47B',
    accentRing: '#C84608',
    image: '/food/paneer-butter-masala.webp',
    fallbackImage: '/food/kadai-paneer.webp',
    alt: 'Rich velvety paneer butter masala curry garnished with cream and coriander',
    tagline: 'Velvety tomato richness in a warm bowl',
    dietNote: 'Vegetarian crowd favourite',
  },
  {
    id: 'chole-bhature',
    indexLabel: '04',
    name: 'Chole Bhature',
    shortName: 'Chole',
    category: 'chole-bhature',
    accentBg: '#FCD581',
    accentRing: '#F65D0A',
    image: '/food/chole-bhature.webp',
    fallbackImage: '/food/aloo-paratha.webp',
    alt: 'Fluffy golden bhature served with spiced dark chole chickpeas and pickled onions',
    tagline: 'Puffy, bold, unapologetically hearty',
    dietNote: 'North Indian indulgence · veg',
  },
  {
    id: 'indian-thali',
    indexLabel: '05',
    name: 'Indian Thali',
    shortName: 'Thali',
    category: 'thali',
    accentBg: '#D4EAD9',
    accentRing: '#123D32',
    image: '/food/veg-thali-coastal.webp',
    fallbackImage: '/food/dal-makhani.webp',
    alt: 'Traditional vegetarian Indian thali platter with curries, dal, rice, roti and sweets',
    tagline: 'Every comfort flavour on one plate',
    dietNote: 'Balanced platter · veg options',
  },
]
