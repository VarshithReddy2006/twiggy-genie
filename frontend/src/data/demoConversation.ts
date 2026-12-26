/**
 * Curated, grounded example conversation for Scene 03 (Meet Genie).
 * Every dish, restaurant, price, delivery fee, and ETA comes directly from the official
 * Twiggy catalogue (Bengaluru city-centre coordinates, free delivery >= ₹499 else ₹35).
 * Clearly labelled as an illustrative example; never mutates production carts or calls an LLM.
 */

export interface DemoDishOption {
  dishId: string
  name: string
  restaurantName: string
  price: number
  deliveryFee: number
  total: number
  etaMinutes: number
  distanceKm: number
  spiceLevel: number
  rating: number
  image: string
  tag: string
  isFastest?: boolean
}

export const DEMO_OPTIONS: Record<'filling' | 'light' | 'surprise', DemoDishOption[]> = {
  filling: [
    {
      dishId: 'D1523',
      name: 'Vada Pav (Special)',
      restaurantName: 'Royal Darbar 61',
      price: 114,
      deliveryFee: 35,
      total: 149,
      etaMinutes: 40,
      distanceKm: 7.41,
      spiceLevel: 4,
      rating: 3.7,
      image: '/food/vada-pav.webp',
      tag: 'Fastest · Spicy',
      isFastest: true,
    },
    {
      dishId: 'D0925',
      name: 'Pav Bhaji (Combo)',
      restaurantName: 'Urban Co 37',
      price: 170,
      deliveryFee: 35,
      total: 205,
      etaMinutes: 50,
      distanceKm: 8.67,
      spiceLevel: 4,
      rating: 3.7,
      image: '/food/pav-bhaji.webp',
      tag: 'Hearty Combo',
    },
    {
      dishId: 'D0459',
      name: 'Schezwan Fried Rice (Special)',
      restaurantName: 'Royal Co 19',
      price: 228,
      deliveryFee: 35,
      total: 263,
      etaMinutes: 49,
      distanceKm: 7.83,
      spiceLevel: 4,
      rating: 4.4,
      image: '/food/schezwan-fried-rice.webp',
      tag: 'Top Rated 4.4★',
    },
  ],
  light: [
    {
      dishId: 'D1523',
      name: 'Vada Pav (Special)',
      restaurantName: 'Royal Darbar 61',
      price: 114,
      deliveryFee: 35,
      total: 149,
      etaMinutes: 40,
      distanceKm: 7.41,
      spiceLevel: 4,
      rating: 3.7,
      image: '/food/vada-pav.webp',
      tag: 'Light Bite',
      isFastest: true,
    },
    {
      dishId: 'D0925',
      name: 'Pav Bhaji (Combo)',
      restaurantName: 'Urban Co 37',
      price: 170,
      deliveryFee: 35,
      total: 205,
      etaMinutes: 50,
      distanceKm: 8.67,
      spiceLevel: 4,
      rating: 3.7,
      image: '/food/pav-bhaji.webp',
      tag: 'Street Favourite',
    },
  ],
  surprise: [
    {
      dishId: 'D0459',
      name: 'Schezwan Fried Rice (Special)',
      restaurantName: 'Royal Co 19',
      price: 228,
      deliveryFee: 35,
      total: 263,
      etaMinutes: 49,
      distanceKm: 7.83,
      spiceLevel: 4,
      rating: 4.4,
      image: '/food/schezwan-fried-rice.webp',
      tag: 'Chef Pick · 4.4★',
      isFastest: true,
    },
    {
      dishId: 'D1523',
      name: 'Vada Pav (Special)',
      restaurantName: 'Royal Darbar 61',
      price: 114,
      deliveryFee: 35,
      total: 149,
      etaMinutes: 40,
      distanceKm: 7.41,
      spiceLevel: 4,
      rating: 3.7,
      image: '/food/vada-pav.webp',
      tag: 'Under ₹150 total',
    },
  ],
}

export const DEMO_HIGHLIGHTS = [
  { id: 0, label: 'Tell me what you’re craving.' },
  { id: 1, label: 'Set your budget.' },
  { id: 2, label: 'Share your preferences.' },
  { id: 3, label: 'Discover your next meal.' },
]
