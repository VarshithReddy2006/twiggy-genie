# Module 02 — Ranking Algorithm

**Implementation:** [`backend/app/discovery/restaurants.py`](../../../backend/app/discovery/restaurants.py)

## Pipeline Order (Strict)
1. **Hard eligibility filtering** (never relaxed):
   - City match (`Restaurant.city.ilike(target_city)`)
   - Open status (`r.is_open is True`)
   - Authoritative safety check via `guardrails.check_dish_safety(user, dish)` (diet + allergens)
   - Explicit constraints: `cuisine`, `veg_only`, `jain_only`, `min_rating`, `max_dish_price`, `max_total_price` (delivery-inclusive & cart-aware for same restaurant), `max_eta_minutes`, `spice_level_min`, `spice_level_max`, `excluded_restaurant_ids`, `excluded_dish_ids`
2. **Grouping**: One consistent representative offer per restaurant (`dish_id`, `dish_name`, `restaurant_id`, `item_price`, `delivery_fee`, `estimated_total`, `eta_minutes`, `diet`, `image`), plus up to 3 verified safe `matching_alternatives`.
3. **Multi-factor normalization** (all components in `[0.0, 1.0]`):

| Component | Default Weight | Normalization | Unavailable Behaviour |
|---|---|---|---|
| `relevance` | `0.25` | `1.0` exact, `0.85–0.88` variant, `0.76–0.85` category, `0.72–0.92` restaurant-first | Always present |
| `eta` | `0.20` | `(max_eta - eta) / (max_eta - min_eta)`; `1.0` if equal | Dropped & redistributed if no coords |
| `rating` | `0.20` | `0.5 * rel_minmax + 0.5 * clamp((rating - 3.0) / 2.0)`; `abs` if equal | Always present |
| `price` | `0.15` | `(max_total - total) / (max_total - min_total)` on `estimated_total`; `1.0` if equal | Always present |
| `distance` | `0.10` | `minmax_inv(distance_km) * (0.7 if approx else 0.85)` (damped to avoid double-counting ETA) | Dropped & redistributed if no coords |
| `preference` | `0.10` | `1.0` if restaurant/dish ordered before, else `0.0` | Dropped & redistributed if user has no order history |

Final score:
```
score = sum(w[k] * comp[k] for k in comp) / sum(w[k] for k in comp)
```

Override weights at runtime via `DISCOVERY_RESTAURANT_WEIGHTS` JSON env var.

## Sorting Modes & Tie-Breaking
- `recommended`: `(-round(score, 6), eta, estimated_total, -rating, restaurant_id, dish_id)`
- `cheapest`: `(estimated_total, -score, eta, -rating, restaurant_id, dish_id)` (always delivery-inclusive total)
- `fastest`: `(eta, -score, estimated_total, -rating, restaurant_id, dish_id)`
- `highest_rated`: `(-rating, -score, eta, estimated_total, restaurant_id, dish_id)`
- `nearest`: `(distance_km, -score, eta, estimated_total, -rating, restaurant_id, dish_id)` (displays approximate-distance notice when using city-centre default)

## Dynamic Badges (max 2 per card)
- `Best overall`: Rank #1 under `recommended`
- `Previously ordered`: Verified from non-cancelled `Order` rows
- `Fastest delivery`: Lowest `eta_minutes` (when `n >= 2` and spread > 0)
- `Best price`: Lowest `estimated_total` (when `n >= 2` and spread > 0)
- `Highest rated`: Highest `restaurant_rating` (when `n >= 2` and spread > 0)
- `Nearest`: Lowest `distance_km` (**only** when `not distance_is_approximate`, `n >= 2`, and spread > 0)
