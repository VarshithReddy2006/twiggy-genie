export interface HeroIngredientConfig {
  id: string
  src: string
  layer: 'far' | 'near'
  /** CSS position relative to the food stage container */
  style: {
    top?: string
    bottom?: string
    left?: string
    right?: string
    width: string
  }
  rotate: number
  /** Pointer parallax displacement in px (5–15px range) */
  depth: number
  /** Initial directional offset for intro & dish transitions */
  enterFrom: {
    x: number
    y: number
    rotate: number
    scale: number
  }
  floatClass?: 'tg-float-a' | 'tg-float-b'
  /** Optional mobile visibility (keep mobile crisp & uncluttered) */
  mobileVisible?: boolean
}

export interface HeroDish {
  id: string
  name: string
  shortName: string
  category: string
  tagline: string
  dietNote: string
  /** Accent glow behind the bowl in the dark studio */
  accentGlow: string
  accentSecondary: string
  accentHex: string
  image: string
  fallbackImage: string
  alt: string
  /** Subtle scale adjustment so bowls & plates share strong heroic presence */
  stageScale: number
  /** Subtle vertical framing tweak (%) */
  stageYOffset: string
  /** Contact shadow vertical anchor & width tailored to vessel shape */
  shadowBottom: string
  shadowWidth: string
  /** Dish-specific authentic floating ingredients arranged in editorial depth arcs */
  ingredients: HeroIngredientConfig[]
}

export const HERO_DISHES: HeroDish[] = [
  {
    id: 'hyderabadi-biryani',
    name: 'Hyderabadi Dum Biryani',
    shortName: 'Biryani',
    category: 'biryani',
    tagline: 'Saffron, spice & slow-dum warmth',
    dietNote: 'Veg, egg & non-veg options',
    accentGlow: 'rgba(246, 196, 83, 0.25)',
    accentSecondary: 'rgba(246, 93, 10, 0.16)',
    accentHex: '#F6C453',
    image: '/landing/hero/dishes/biryani.webp',
    fallbackImage: '/food/veg-dum-biryani.webp',
    alt: 'Three-quarter overhead view of aromatic Hyderabadi dum biryani in a dark ceramic copper-rimmed bowl with saffron basmati rice, caramelised onions, fresh mint, coriander, cardamom and star anise',
    stageScale: 1.12,
    stageYOffset: '-2%',
    shadowBottom: '12%',
    shadowWidth: '72%',
    ingredients: [
      {
        id: 'biryani-mint',
        src: '/landing/hero/ingredients/mint.webp',
        layer: 'near',
        style: { top: '12%', left: '11%', width: 'clamp(52px, 6.2vw, 86px)' },
        rotate: -22,
        depth: 13,
        enterFrom: { x: -34, y: -30, rotate: -44, scale: 0.72 },
        floatClass: 'tg-float-a',
        mobileVisible: true,
      },
      {
        id: 'biryani-fried-onion',
        src: '/landing/hero/ingredients/fried-onion.webp',
        layer: 'near',
        style: { top: '14%', right: '8%', width: 'clamp(60px, 7.4vw, 102px)' },
        rotate: 10,
        depth: 12,
        enterFrom: { x: 38, y: -26, rotate: 28, scale: 0.68 },
        floatClass: 'tg-float-b',
        mobileVisible: true,
      },
      {
        id: 'biryani-star-anise',
        src: '/landing/hero/ingredients/star-anise.webp',
        layer: 'near',
        style: { bottom: '20%', left: '11%', width: 'clamp(44px, 5vw, 68px)' },
        rotate: 18,
        depth: 10,
        enterFrom: { x: -30, y: 28, rotate: -26, scale: 0.65 },
        floatClass: 'tg-float-b',
        mobileVisible: true,
      },
      {
        id: 'biryani-saffron',
        src: '/landing/hero/ingredients/saffron.webp',
        layer: 'near',
        style: { bottom: '24%', right: '8%', width: 'clamp(52px, 6.2vw, 84px)' },
        rotate: -12,
        depth: 14,
        enterFrom: { x: 38, y: 20, rotate: 18, scale: 0.72 },
        floatClass: 'tg-float-a',
        mobileVisible: false,
      },
      {
        id: 'biryani-coriander',
        src: '/landing/hero/ingredients/coriander.webp',
        layer: 'far',
        style: { top: '34%', left: '2%', width: 'clamp(48px, 5.4vw, 72px)' },
        rotate: -32,
        depth: 6,
        enterFrom: { x: -42, y: -6, rotate: -48, scale: 0.76 },
        mobileVisible: false,
      },
      {
        id: 'biryani-cardamom',
        src: '/landing/hero/ingredients/cardamom.webp',
        layer: 'far',
        style: { top: '42%', right: '3%', width: 'clamp(34px, 3.8vw, 48px)' },
        rotate: 28,
        depth: 5,
        enterFrom: { x: 34, y: -8, rotate: 58, scale: 0.7 },
        mobileVisible: false,
      },
    ],
  },
  {
    id: 'masala-dosa',
    name: 'Masala Dosa',
    shortName: 'Dosa',
    category: 'dosa',
    tagline: 'Crisp roasted gold with fresh chutneys',
    dietNote: 'South Indian classic · veg',
    accentGlow: 'rgba(246, 175, 65, 0.25)',
    accentSecondary: 'rgba(221, 239, 228, 0.12)',
    accentHex: '#F6C453',
    image: '/landing/hero/dishes/dosa.webp',
    fallbackImage: '/food/masala-dosa.webp',
    alt: 'Three-quarter overhead view of a crisp golden-brown masala dosa revealing spiced potato filling alongside dark ceramic bowls of coconut chutney, tomato chutney and amber sambar',
    stageScale: 1.12,
    stageYOffset: '-1%',
    shadowBottom: '13%',
    shadowWidth: '76%',
    ingredients: [
      {
        id: 'dosa-curry-leaves',
        src: '/landing/hero/ingredients/curry-leaves.webp',
        layer: 'near',
        style: { top: '11%', left: '9%', width: 'clamp(50px, 5.8vw, 80px)' },
        rotate: -38,
        depth: 13,
        enterFrom: { x: -34, y: -32, rotate: -58, scale: 0.72 },
        floatClass: 'tg-float-a',
        mobileVisible: true,
      },
      {
        id: 'dosa-lemon',
        src: '/landing/hero/ingredients/lemon-wedge.webp',
        layer: 'near',
        style: { bottom: '20%', left: '10%', width: 'clamp(48px, 5.4vw, 72px)' },
        rotate: -16,
        depth: 11,
        enterFrom: { x: -32, y: 24, rotate: -34, scale: 0.7 },
        floatClass: 'tg-float-b',
        mobileVisible: true,
      },
      {
        id: 'dosa-green-chilli',
        src: '/landing/hero/ingredients/green-chilli.webp',
        layer: 'near',
        style: { bottom: '22%', right: '8%', width: 'clamp(48px, 5.4vw, 74px)' },
        rotate: 26,
        depth: 12,
        enterFrom: { x: 34, y: 28, rotate: 52, scale: 0.7 },
        floatClass: 'tg-float-a',
        mobileVisible: true,
      },
      {
        id: 'dosa-coriander',
        src: '/landing/hero/ingredients/coriander.webp',
        layer: 'far',
        style: { top: '16%', right: '7%', width: 'clamp(46px, 5.4vw, 74px)' },
        rotate: 22,
        depth: 6,
        enterFrom: { x: 38, y: -20, rotate: 42, scale: 0.74 },
        mobileVisible: false,
      },
    ],
  },
  {
    id: 'paneer-butter-masala',
    name: 'Paneer Butter Masala',
    shortName: 'Paneer',
    category: 'paneer-curry',
    tagline: 'Velvety tomato gravy & warm spice',
    dietNote: 'Rich vegetarian favourite',
    accentGlow: 'rgba(246, 93, 10, 0.25)',
    accentSecondary: 'rgba(246, 196, 83, 0.16)',
    accentHex: '#F65D0A',
    image: '/landing/hero/dishes/paneer.webp',
    fallbackImage: '/food/paneer-butter-masala.webp',
    alt: 'Three-quarter overhead view of paneer butter masala in a handcrafted copper-and-ceramic handi bowl with cream swirl, melting butter pat and coriander garnish',
    stageScale: 1.07,
    stageYOffset: '-2%',
    shadowBottom: '12%',
    shadowWidth: '68%',
    ingredients: [
      {
        id: 'paneer-coriander',
        src: '/landing/hero/ingredients/coriander.webp',
        layer: 'near',
        style: { top: '12%', right: '11%', width: 'clamp(52px, 6.2vw, 84px)' },
        rotate: 18,
        depth: 13,
        enterFrom: { x: 34, y: -28, rotate: 42, scale: 0.72 },
        floatClass: 'tg-float-a',
        mobileVisible: true,
      },
      {
        id: 'paneer-saffron',
        src: '/landing/hero/ingredients/saffron.webp',
        layer: 'near',
        style: { top: '15%', left: '9%', width: 'clamp(52px, 6vw, 80px)' },
        rotate: 16,
        depth: 14,
        enterFrom: { x: -34, y: -22, rotate: -18, scale: 0.72 },
        floatClass: 'tg-float-b',
        mobileVisible: true,
      },
      {
        id: 'paneer-spices',
        src: '/landing/hero/ingredients/spices.webp',
        layer: 'near',
        style: { bottom: '20%', left: '10%', width: 'clamp(50px, 5.8vw, 78px)' },
        rotate: -14,
        depth: 10,
        enterFrom: { x: -32, y: 28, rotate: -32, scale: 0.68 },
        floatClass: 'tg-float-a',
        mobileVisible: true,
      },
      {
        id: 'paneer-chilli',
        src: '/landing/hero/ingredients/green-chilli.webp',
        layer: 'far',
        style: { bottom: '24%', right: '7%', width: 'clamp(46px, 5vw, 68px)' },
        rotate: -26,
        depth: 6,
        enterFrom: { x: 36, y: 20, rotate: -50, scale: 0.74 },
        mobileVisible: false,
      },
    ],
  },
  {
    id: 'chole-bhature',
    name: 'Chole Bhature',
    shortName: 'Chole',
    category: 'chole-bhature',
    tagline: 'Golden puffed bhature & bold chickpeas',
    dietNote: 'Punjabi classic · veg',
    accentGlow: 'rgba(246, 196, 83, 0.23)',
    accentSecondary: 'rgba(246, 93, 10, 0.14)',
    accentHex: '#F6C453',
    image: '/landing/hero/dishes/chole.webp',
    fallbackImage: '/food/chole-bhature.webp',
    alt: 'Three-quarter overhead view of Punjabi chole bhature with two puffed golden bhature, dark spiced chickpea curry, pickled red onion rings and a fresh lemon wedge',
    stageScale: 1.12,
    stageYOffset: '-1%',
    shadowBottom: '13%',
    shadowWidth: '75%',
    ingredients: [
      {
        id: 'chole-onion-ring',
        src: '/landing/hero/ingredients/onion-ring.webp',
        layer: 'near',
        style: { top: '12%', right: '9%', width: 'clamp(50px, 6vw, 80px)' },
        rotate: 12,
        depth: 12,
        enterFrom: { x: 36, y: -24, rotate: 38, scale: 0.72 },
        floatClass: 'tg-float-a',
        mobileVisible: true,
      },
      {
        id: 'chole-lemon',
        src: '/landing/hero/ingredients/lemon-wedge.webp',
        layer: 'near',
        style: { bottom: '20%', right: '9%', width: 'clamp(48px, 5.4vw, 72px)' },
        rotate: 16,
        depth: 11,
        enterFrom: { x: 32, y: 26, rotate: 42, scale: 0.68 },
        floatClass: 'tg-float-b',
        mobileVisible: true,
      },
      {
        id: 'chole-chilli',
        src: '/landing/hero/ingredients/green-chilli.webp',
        layer: 'near',
        style: { top: '15%', left: '9%', width: 'clamp(46px, 5.2vw, 72px)' },
        rotate: -24,
        depth: 13,
        enterFrom: { x: -34, y: -28, rotate: -48, scale: 0.7 },
        floatClass: 'tg-float-b',
        mobileVisible: true,
      },
      {
        id: 'chole-coriander',
        src: '/landing/hero/ingredients/coriander.webp',
        layer: 'far',
        style: { bottom: '22%', left: '6%', width: 'clamp(46px, 5.2vw, 70px)' },
        rotate: -18,
        depth: 6,
        enterFrom: { x: -38, y: 18, rotate: -36, scale: 0.74 },
        mobileVisible: false,
      },
    ],
  },
  {
    id: 'indian-thali',
    name: 'Indian Thali',
    shortName: 'Thali',
    category: 'thali',
    tagline: 'Every comfort flavour on one platter',
    dietNote: 'Balanced vegetarian platter',
    accentGlow: 'rgba(221, 239, 228, 0.22)',
    accentSecondary: 'rgba(246, 196, 83, 0.16)',
    accentHex: '#DDEFE4',
    image: '/landing/hero/dishes/thali.webp',
    fallbackImage: '/food/veg-thali-coastal.webp',
    alt: 'Three-quarter overhead view of an Indian vegetarian thali platter with dal makhani, paneer curry, seasonal sabzi, saffron basmati rice, folded roti, raita, green chutney and papad',
    stageScale: 1.12,
    stageYOffset: '-1%',
    shadowBottom: '13%',
    shadowWidth: '76%',
    ingredients: [
      {
        id: 'thali-curry-leaves',
        src: '/landing/hero/ingredients/curry-leaves.webp',
        layer: 'near',
        style: { top: '10%', right: '8%', width: 'clamp(48px, 5.6vw, 76px)' },
        rotate: 28,
        depth: 12,
        enterFrom: { x: 34, y: -30, rotate: 52, scale: 0.72 },
        floatClass: 'tg-float-a',
        mobileVisible: true,
      },
      {
        id: 'thali-mint',
        src: '/landing/hero/ingredients/mint.webp',
        layer: 'near',
        style: { top: '12%', left: '9%', width: 'clamp(48px, 5.6vw, 76px)' },
        rotate: -22,
        depth: 13,
        enterFrom: { x: -34, y: -26, rotate: -40, scale: 0.7 },
        floatClass: 'tg-float-b',
        mobileVisible: true,
      },
      {
        id: 'thali-onion-ring',
        src: '/landing/hero/ingredients/onion-ring.webp',
        layer: 'near',
        style: { bottom: '19%', left: '8%', width: 'clamp(48px, 5.6vw, 74px)' },
        rotate: -16,
        depth: 10,
        enterFrom: { x: -34, y: 24, rotate: -34, scale: 0.7 },
        floatClass: 'tg-float-a',
        mobileVisible: true,
      },
      {
        id: 'thali-star-anise',
        src: '/landing/hero/ingredients/star-anise.webp',
        layer: 'far',
        style: { bottom: '22%', right: '6%', width: 'clamp(40px, 4.6vw, 60px)' },
        rotate: 18,
        depth: 6,
        enterFrom: { x: 34, y: 22, rotate: 42, scale: 0.68 },
        mobileVisible: false,
      },
    ],
  },
]

export const HERO_PROMPT_SUGGESTIONS = [
  { label: 'Something spicy', prompt: 'Find me something spicy for dinner under ₹350' },
  { label: 'Vegetarian under ₹300', prompt: 'Find me spicy vegetarian food under ₹300' },
  { label: 'Fastest delivery', prompt: 'Show me the fastest delivery options nearby' },
]
