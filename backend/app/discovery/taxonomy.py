"""Deterministic food taxonomy for the Twiggy dataset.

Classification uses only the dish name and existing structured fields (veg_type, spice_level).
Generated tags are presentation hints for ranking and images. They are NEVER used for diet or
allergen safety: the commerce data and `services/guardrails.py` remain authoritative.

To update: edit the tables below, bump TAXONOMY_VERSION, run `python scripts/build_food_metadata.py`.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

TAXONOMY_VERSION = "2026.12.23-2"

MEAL_SLOTS: tuple[str, ...] = ("early_morning", "breakfast", "brunch", "lunch", "evening", "dinner", "late_night")

# Size/variant suffixes in the dataset that do not change what the dish looks like.
_SIZE_SUFFIX = re.compile(r"\s*\((?:Regular|Large|Special|Combo|Small|Half|Full)\)\s*$", re.IGNORECASE)


@dataclass(frozen=True)
class FoodCategory:
    key: str
    label: str
    meal_slots: tuple[str, ...]
    taste_tags: tuple[str, ...] = ()
    meal_size: str = "medium"  # light | medium | hearty (portion style, not nutrition)
    weather_tags: tuple[str, ...] = ()  # weather buckets from services/weather.py: rainy | cool | hot ("mild" is neutral and never tagged)
    pairing_categories: tuple[str, ...] = ()
    icon: str = "utensils"  # placeholder icon key used by the frontend


# Food categories (diversity unit for recommendations). Pairings only reference categories that exist.
CATEGORIES: dict[str, FoodCategory] = {c.key: c for c in [
    FoodCategory("dosa", "Dosa", ("breakfast", "brunch", "evening", "dinner"), ("crispy", "savory"), "medium", ("rainy", "cool"), ("vada", "idli"), "pancake"),
    FoodCategory("idli", "Idli", ("early_morning", "breakfast", "brunch"), ("soft", "savory"), "light", ("rainy", "cool"), ("vada",), "soup"),
    FoodCategory("vada", "Vada", ("breakfast", "brunch", "evening"), ("crispy", "savory"), "light", ("rainy", "cool"), ("dosa", "idli"), "donut"),
    FoodCategory("upma", "Upma", ("early_morning", "breakfast", "brunch"), ("savory",), "light", ("cool",), ("vada",), "soup"),
    FoodCategory("paratha", "Paratha", ("breakfast", "brunch", "lunch", "dinner"), ("savory",), "medium", ("cool", "rainy"), ("dal",), "pancake"),
    FoodCategory("chole-bhature", "Chole Bhature", ("brunch", "lunch"), ("savory",), "hearty", ("cool",), (), "pancake"),
    FoodCategory("flavoured-rice", "Rice", ("lunch", "dinner"), ("savory",), "medium", (), ("dal", "paneer-curry"), "bowl"),
    FoodCategory("paneer-curry", "Paneer Curry", ("lunch", "dinner"), ("rich",), "medium", ("cool",), ("paratha", "flavoured-rice"), "bowl"),
    FoodCategory("dal", "Dal", ("lunch", "dinner"), ("rich",), "medium", ("cool", "rainy"), ("flavoured-rice", "paratha"), "bowl"),
    FoodCategory("chicken-curry", "Chicken Curry", ("lunch", "dinner"), ("rich",), "hearty", ("cool",), ("flavoured-rice",), "drumstick"),
    FoodCategory("mutton-curry", "Mutton Curry", ("lunch", "dinner"), ("rich",), "hearty", ("cool",), ("flavoured-rice",), "drumstick"),
    FoodCategory("biryani", "Biryani", ("lunch", "dinner", "late_night"), ("aromatic",), "hearty", ("rainy", "cool"), ("indian-sweets",), "bowl"),
    FoodCategory("fried-rice", "Fried Rice", ("lunch", "evening", "dinner", "late_night"), ("savory",), "medium", (), ("indo-chinese",), "bowl"),
    FoodCategory("noodles", "Noodles", ("lunch", "evening", "dinner", "late_night"), ("savory",), "medium", ("rainy", "cool"), ("indo-chinese",), "noodles"),
    FoodCategory("indo-chinese", "Indo-Chinese", ("lunch", "evening", "dinner", "late_night"), ("savory",), "medium", ("rainy",), ("fried-rice", "noodles"), "bowl"),
    FoodCategory("chaat", "Chaat", ("evening",), ("tangy",), "light", ("hot",), (), "salad"),
    FoodCategory("pav-snacks", "Pav Snacks", ("evening", "late_night"), ("savory",), "medium", ("rainy", "cool"), ("chaat",), "sandwich"),
    FoodCategory("roll", "Rolls", ("evening", "dinner", "late_night"), ("savory",), "medium", (), (), "sandwich"),
    FoodCategory("fish", "Fish", ("lunch", "dinner"), ("crispy",), "medium", (), ("flavoured-rice",), "fish"),
    FoodCategory("seafood-curry", "Seafood Curry", ("lunch", "dinner"), ("rich",), "hearty", (), ("flavoured-rice",), "fish"),
    FoodCategory("thali", "Thali", ("lunch", "dinner"), ("assorted",), "hearty", (), (), "thali"),
    FoodCategory("salad", "Salad", ("lunch", "dinner"), ("fresh",), "light", ("hot",), (), "salad"),
    FoodCategory("grill-bowl", "Grill Bowl", ("lunch", "dinner"), ("smoky",), "medium", (), (), "bowl"),
    FoodCategory("khichdi", "Khichdi", ("lunch", "dinner"), ("comforting",), "medium", ("rainy", "cool"), (), "soup"),
    FoodCategory("indian-sweets", "Indian Sweets", ("evening", "dinner", "late_night"), ("sweet",), "light", (), (), "dessert"),
    FoodCategory("dessert", "Desserts", ("evening", "dinner", "late_night"), ("sweet",), "light", ("hot",), (), "dessert"),
    FoodCategory("other", "Food", MEAL_SLOTS, (), "medium", (), (), "utensils"),
]}

# Ordered rules: first match wins. (regex on normalized name, food_category)
_RULES: list[tuple[re.Pattern[str], str]] = [(re.compile(p), c) for p, c in [
    (r"\bdosa\b", "dosa"),
    (r"\bidli\b", "idli"),
    (r"\bvada pav\b", "pav-snacks"),
    (r"\bvada\b", "vada"),
    (r"\bupma\b", "upma"),
    (r"\bparatha\b", "paratha"),
    (r"\bchole bhature\b", "chole-bhature"),
    (r"\bbiryani\b", "biryani"),
    (r"\bfried rice\b", "fried-rice"),
    (r"\b(?:lemon|jeera) rice\b", "flavoured-rice"),
    (r"\bnoodles\b", "noodles"),
    (r"\b(?:manchurian|chilli paneer|kung pao)\b", "indo-chinese"),
    (r"\bsalad\b", "salad"),
    (r"\bpaneer\b", "paneer-curry"),
    (r"\bdal\b", "dal"),
    (r"\b(?:butter chicken|chettinad chicken)\b", "chicken-curry"),
    (r"\brogan josh\b|\bmutton\b", "mutton-curry"),
    (r"\b(?:bhel puri|pani puri|chaat)\b", "chaat"),
    (r"\b(?:pav bhaji|dabeli)\b", "pav-snacks"),
    (r"\broll\b", "roll"),
    (r"\bfish\b", "fish"),
    (r"\b(?:prawn|crab|shrimp)\b", "seafood-curry"),
    (r"\bthali\b", "thali"),
    (r"\bgrilled\b.*\bbowl\b", "grill-bowl"),
    (r"\bkhichdi\b", "khichdi"),
    (r"\b(?:gulab jamun|rasmalai|chikki|kheer|halwa)\b", "indian-sweets"),
    (r"\b(?:custard|brownie|cake|ice cream)\b", "dessert"),
]]

# Image variants that may share a photograph with a visually equivalent dish (hierarchy level 2).
# Only pairs with the same veg_type are allowed; the resolver enforces this again at runtime.
IMAGE_VARIANT_OF: dict[str, str] = {
    "mysore-masala-dosa": "masala-dosa",
    "kadai-paneer": "paneer-butter-masala",
}

# Human-readable image search hints and alt text (food-specific, no brand or restaurant terms).
IMAGE_QUERY_HINTS: dict[str, str] = {
    "masala-dosa": "masala dosa with sambar and chutney",
    "mysore-masala-dosa": "mysore masala dosa",
    "idli-sambar": "idli sambar south indian breakfast",
    "medu-vada": "medu vada with chutney",
    "rava-upma": "rava upma south indian",
    "lemon-rice": "lemon rice south indian",
    "jeera-rice": "jeera rice indian",
    "aloo-paratha": "aloo paratha with curd",
    "chole-bhature": "chole bhature",
    "kadai-paneer": "kadai paneer curry",
    "paneer-butter-masala": "paneer butter masala curry",
    "dal-makhani": "dal makhani",
    "butter-chicken": "butter chicken curry",
    "chettinad-chicken": "chettinad chicken curry",
    "rogan-josh": "rogan josh mutton curry",
    "veg-dum-biryani": "vegetable biryani",
    "paneer-biryani": "paneer biryani",
    "hyderabadi-chicken-biryani": "hyderabadi chicken biryani",
    "mutton-biryani": "mutton biryani",
    "egg-biryani": "egg biryani",
    "egg-fried-rice": "egg fried rice",
    "schezwan-fried-rice": "schezwan fried rice vegetable",
    "veg-hakka-noodles": "vegetable hakka noodles",
    "veg-manchurian": "veg manchurian",
    "chilli-paneer": "chilli paneer",
    "kung-pao-chicken": "kung pao chicken",
    "bhel-puri": "bhel puri chaat",
    "pani-puri": "pani puri golgappa",
    "sprouts-chaat": "sprouts salad chaat",
    "pav-bhaji": "pav bhaji",
    "vada-pav": "vada pav",
    "dabeli": "dabeli indian street food",
    "chicken-kathi-roll": "chicken kathi roll",
    "fish-fry": "indian fish fry",
    "prawn-curry": "prawn curry",
    "crab-masala": "crab masala curry",
    "veg-thali-coastal": "vegetarian indian thali",
    "quinoa-salad": "quinoa salad",
    "paneer-tikka-salad": "paneer tikka salad",
    "grilled-chicken-bowl": "grilled chicken rice bowl",
    "millet-khichdi": "khichdi",
    "gulab-jamun": "gulab jamun",
    "rasmalai": "rasmalai",
    "peanut-chikki": "peanut chikki",
    "fruit-custard": "fruit custard dessert",
    "chocolate-brownie": "chocolate brownie",
}

# Words whose presence in a veg / egg dish's photo description disqualifies the photo.
NONVEG_WORDS = ("chicken", "mutton", "lamb", "beef", "pork", "fish", "prawn", "shrimp", "crab", "meat", "seafood", "bacon", "ham", "salmon", "tuna")
EGG_WORDS = ("egg", "omelette", "omelet")


def base_name(name: str) -> str:
    return _SIZE_SUFFIX.sub("", name).strip()


def normalize_name(name: str) -> str:
    n = base_name(name).lower()
    n = re.sub(r"[()]", " ", n)
    return re.sub(r"\s+", " ", n).strip()


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def classify_category(name: str) -> str:
    n = normalize_name(name)
    for pattern, cat in _RULES:
        if pattern.search(n):
            return cat
    return "other"


def build_dish_metadata(dish: dict[str, Any], restaurant_cuisine: str) -> dict[str, Any]:
    """Metadata for one dataset dish (dict with id, name, veg_type, spice_level, ...)."""
    cat_key = classify_category(dish["name"])
    cat = CATEGORIES[cat_key]
    image_category = slugify(base_name(dish["name"])) if cat_key != "other" else "generic"
    taste = list(cat.taste_tags)
    spice = int(dish.get("spice_level", 0) or 0)
    if spice >= 4:
        taste.append("spicy")
    elif spice <= 1:
        taste.append("mild")
    return {
        "dish_id": dish["id"],
        "normalized_name": normalize_name(dish["name"]),
        "display_name": base_name(dish["name"]),
        "food_category": cat_key,
        "food_category_label": cat.label,
        "image_category": image_category,
        "image_variant_of": IMAGE_VARIANT_OF.get(image_category),
        "veg_type": dish["veg_type"],  # copied for image-safety checks only; safety uses the DB row
        "meal_slots": list(cat.meal_slots),
        "cuisine_tags": [slugify(restaurant_cuisine)] if restaurant_cuisine else [],
        "taste_tags": sorted(set(taste)),
        "meal_size": cat.meal_size,
        "weather_tags": list(cat.weather_tags),
        "pairing_categories": list(cat.pairing_categories),
        "icon": cat.icon,
        "metadata_version": TAXONOMY_VERSION,
    }
