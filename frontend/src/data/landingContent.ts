export type MealTabId = 'breakfast' | 'lunch' | 'evening' | 'dinner' | 'desserts'

export interface MealFoodItem {
  category: string
  name: string
  image: string
  alt: string
  hint: string
}

export const MEAL_TABS: Array<{ id: MealTabId; label: string; items: MealFoodItem[] }> = [
  {
    id: 'breakfast',
    label: 'Breakfast',
    items: [
      { category: 'dosa', name: 'Masala Dosa', image: '/food/masala-dosa.webp', alt: 'Masala dosa with chutneys and sambar', hint: 'Crisp & savoury' },
      { category: 'idli', name: 'Idli Sambar', image: '/food/idli-sambar.webp', alt: 'Steamed idli served with sambar', hint: 'Soft morning staple' },
      { category: 'vada', name: 'Medu Vada', image: '/food/medu-vada.webp', alt: 'Golden fried medu vada', hint: 'Crunchy outside' },
      { category: 'paratha', name: 'Aloo Paratha', image: '/food/aloo-paratha.webp', alt: 'Stuffed aloo paratha flatbread', hint: 'Warm & flaky' },
      { category: 'upma', name: 'Rava Upma', image: '/food/rava-upma.webp', alt: 'South Indian rava upma', hint: 'Light & aromatic' },
      { category: 'chole-bhature', name: 'Chole Bhature', image: '/food/chole-bhature.webp', alt: 'Puffy bhature with spiced chole', hint: 'Weekend brunch' },
    ],
  },
  {
    id: 'lunch',
    label: 'Lunch',
    items: [
      { category: 'biryani', name: 'Veg Dum Biryani', image: '/food/veg-dum-biryani.webp', alt: 'Vegetable dum biryani', hint: 'Fragrant saffron rice' },
      { category: 'thali', name: 'Indian Thali', image: '/food/veg-thali-coastal.webp', alt: 'Vegetarian Indian thali platter', hint: 'Complete meal' },
      { category: 'paneer-curry', name: 'Paneer Butter Masala', image: '/food/paneer-butter-masala.webp', alt: 'Paneer butter masala curry', hint: 'Rich & creamy' },
      { category: 'dal', name: 'Dal Makhani', image: '/food/dal-makhani.webp', alt: 'Slow-simmered dal makhani', hint: 'Velvety comfort' },
      { category: 'flavoured-rice', name: 'Lemon Rice', image: '/food/lemon-rice.webp', alt: 'Tangy South Indian lemon rice', hint: 'Zesty & quick' },
      { category: 'salad', name: 'Quinoa Salad', image: '/food/quinoa-salad.webp', alt: 'Fresh quinoa salad bowl', hint: 'Crisp & light' },
    ],
  },
  {
    id: 'evening',
    label: 'Evening snacks',
    items: [
      { category: 'pav-snacks', name: 'Pav Bhaji', image: '/food/pav-bhaji.webp', alt: 'Buttery pav bhaji street snack', hint: 'Mumbai favourite' },
      { category: 'pav-snacks', name: 'Vada Pav', image: '/food/vada-pav.webp', alt: 'Spiced potato vada pav', hint: 'Pocket comfort' },
      { category: 'chaat', name: 'Pani Puri', image: '/food/pani-puri.webp', alt: 'Crisp pani puri chaat', hint: 'Tangy burst' },
      { category: 'chaat', name: 'Bhel Puri', image: '/food/bhel-puri.webp', alt: 'Bhel puri puffed rice chaat', hint: 'Crunchy & zesty' },
      { category: 'noodles', name: 'Hakka Noodles', image: '/food/veg-hakka-noodles.webp', alt: 'Vegetable hakka noodles', hint: 'Wok-tossed' },
      { category: 'indo-chinese', name: 'Chilli Paneer', image: '/food/chilli-paneer.webp', alt: 'Indo-Chinese chilli paneer', hint: 'Bold & smoky' },
    ],
  },
  {
    id: 'dinner',
    label: 'Dinner',
    items: [
      { category: 'biryani', name: 'Paneer Biryani', image: '/food/paneer-biryani.webp', alt: 'Paneer biryani bowl', hint: 'Aromatic & hearty' },
      { category: 'paneer-curry', name: 'Kadai Paneer', image: '/food/kadai-paneer.webp', alt: 'Spiced kadai paneer curry', hint: 'Pepper & spice' },
      { category: 'chicken-curry', name: 'Butter Chicken', image: '/food/butter-chicken.webp', alt: 'Classic butter chicken curry', hint: 'Rich classic' },
      { category: 'fried-rice', name: 'Schezwan Rice', image: '/food/schezwan-fried-rice.webp', alt: 'Schezwan fried rice', hint: 'Fiery dinner' },
      { category: 'khichdi', name: 'Millet Khichdi', image: '/food/millet-khichdi.webp', alt: 'Warm comforting millet khichdi', hint: 'Gentle & warm' },
      { category: 'roll', name: 'Kathi Roll', image: '/food/chicken-kathi-roll.webp', alt: 'Spiced chicken kathi roll', hint: 'Handheld wrap' },
    ],
  },
  {
    id: 'desserts',
    label: 'Desserts',
    items: [
      { category: 'indian-sweets', name: 'Gulab Jamun', image: '/food/gulab-jamun.webp', alt: 'Warm gulab jamun in syrup', hint: 'Golden syrup' },
      { category: 'indian-sweets', name: 'Rasmalai', image: '/food/rasmalai.webp', alt: 'Saffron cardamom rasmalai', hint: 'Chilled royal sweet' },
      { category: 'dessert', name: 'Chocolate Brownie', image: '/food/chocolate-brownie.webp', alt: 'Fudgy chocolate brownie', hint: 'Deep cocoa' },
      { category: 'dessert', name: 'Fruit Custard', image: '/food/fruit-custard.webp', alt: 'Chilled fruit custard', hint: 'Classic & sweet' },
      { category: 'indian-sweets', name: 'Peanut Chikki', image: '/food/peanut-chikki.webp', alt: 'Crunchy jaggery peanut chikki', hint: 'Nutty crunch' },
    ],
  },
]

/** Pick the initial meal tab using Indian local time (Asia/Kolkata). */
export function getInitialMealTab(): MealTabId {
  try {
    const hourStr = new Intl.DateTimeFormat('en-IN', {
      hour: '2-digit',
      hour12: false,
      timeZone: 'Asia/Kolkata',
    }).format(new Date())
    const h = Number(hourStr)
    if (h >= 5 && h < 11) return 'breakfast'
    if (h >= 11 && h < 16) return 'lunch'
    if (h >= 16 && h < 19) return 'evening'
    if (h >= 19 && h < 22) return 'dinner'
    return 'desserts'
  } catch {
    return 'lunch'
  }
}

export const VOICE_EXAMPLES = {
  hinglish: {
    user: 'Bhai, ₹300 ke andar kuch spicy veg suggest karo.',
    genie: 'Zaroor! Biryani chahiye ya kuch paneer mein?',
    note: 'Natural Hinglish understood directly — voice never auto-records without your tap.',
  },
  english: {
    user: 'Find me something spicy and vegetarian under ₹300.',
    genie: 'Sure thing! In the mood for street-style snacks or a hearty rice bowl?',
    note: 'Tap the mic inside Genie whenever you want to speak instead of typing.',
  },
}

export const GROUP_DEMO_PICKS = [
  { name: 'Varshith', dish: 'Veg Dum Biryani', note: 'Veg · ₹245' },
  { name: 'Ananya', dish: 'Paneer Butter Masala', note: 'Veg · No peanut' },
  { name: 'Rohan', dish: 'Masala Dosa', note: 'Jain-compatible option' },
]

export const PERSONALISATION_CALLOUTS = [
  {
    id: 'diet',
    position: 'top-left' as const,
    title: 'Made for your diet',
    copy: 'Discover meals that match your dietary preferences.',
    sampleLabel: 'Diet filter preview',
    sampleDetail: 'Veg, Jain, Eggetarian & Non-Veg profiles filter every suggestion and restaurant menu before ranking.',
  },
  {
    id: 'budget',
    position: 'top-right' as const,
    title: 'Within your budget',
    copy: 'Compare complete prices before ordering.',
    sampleLabel: 'Sample total breakdown',
    sampleDetail: 'Vada Pav (Special): ₹114 + ₹35 delivery = ₹149 est. total. Free delivery unlocks automatically at ₹499.',
  },
  {
    id: 'location',
    position: 'bottom-left' as const,
    title: 'Around you',
    copy: 'Explore nearby restaurants and estimated delivery times.',
    sampleLabel: 'Estimated ETA formula',
    sampleDetail: 'Prep time + urban travel estimate (e.g., 7.4 km approx. from Bengaluru centre → ~40 min ETA).',
  },
  {
    id: 'allergen',
    position: 'bottom-right' as const,
    title: 'Your restrictions matter',
    copy: 'Filter dishes using available allergen information.',
    sampleLabel: 'Sample excluded dish',
    sampleDetail: 'Lemon Rice (Regular · D0010) lists peanut as an allergen and is excluded automatically for peanut-allergic profiles.',
  },
]

export const GITHUB_REPO_URL = 'https://github.com/VarshithReddy2006/twiggy-genie'
