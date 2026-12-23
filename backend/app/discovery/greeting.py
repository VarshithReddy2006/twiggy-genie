"""Template-based greeting (no LLM). Mentions only facts present in the context."""
from __future__ import annotations

from backend.app.discovery.context import DiscoveryContext

_SUBTITLES_EN = {
    "early_morning": ["Up early? Here are a few light options to start the day.", "Something light to start your morning?"],
    "breakfast": ["How about starting your day with something delicious?", "Here are a few breakfast picks for you."],
    "brunch": ["Brunch time. A few ideas that fit your profile:", "Hungry before lunch? Here are some options."],
    "lunch": ["Ready for lunch?", "Here are a few lunch options that match your preferences."],
    "evening": ["Looking for a quick snack?", "A few evening bites that fit your profile:"],
    "dinner": ["Here are a few options that match your preferences.", "A few picks from kitchens open right now."],
    "late_night": ["Late-night craving? These kitchens are still taking orders.", "Here are a few late-night options."],
}
_SUBTITLES_HI = {
    "early_morning": ["Jaldi uth gaye? Din ki shuruaat ke liye kuch light options:", "Subah ke liye kuch halka?"],
    "breakfast": ["Nashte mein kya khaoge? Yeh options dekho:", "Din ki shuruaat kuch tasty se karein?"],
    "brunch": ["Brunch time! Aapke profile ke hisaab se kuch options:", "Lunch se pehle thodi bhookh? Yeh dekho:"],
    "lunch": ["Lunch ke liye ready?", "Aapki pasand ke hisaab se lunch options:"],
    "evening": ["Shaam ki bhookh? Kuch quick snacks:", "Kuch chatpata ho jaaye?"],
    "dinner": ["Dinner mein kya chalega? Yeh options dekho:", "Aaj raat ke khaane ke liye kuch ideas:"],
    "late_night": ["Raat ki craving? Yeh kitchens abhi bhi open hain.", "Late-night ke liye kuch options:"],
}


def _salutation(ctx: DiscoveryContext, hinglish: bool) -> str:
    h = ctx.local_time.hour
    if 5 <= h < 12:
        s = "Good morning"
    elif 12 <= h < 17:
        s = "Good afternoon"
    elif 17 <= h < 23:
        s = "Good evening"
    else:
        s = "Hey there" if not ctx.first_name else "Hi"
    if hinglish:
        s = {"Good morning": "Good morning", "Good afternoon": "Namaste", "Good evening": "Good evening"}.get(s, s)
    return s


def build_greeting(ctx: DiscoveryContext, language: str = "en") -> dict[str, str]:
    hinglish = language == "hinglish"
    sal = _salutation(ctx, hinglish)
    greeting = f"{sal}, {ctx.first_name}!" if ctx.first_name else f"{sal}!"
    if ctx.meal_slot == "dinner" and ctx.first_name and not hinglish:
        greeting = f"Looking for dinner, {ctx.first_name}?"
    pool = (_SUBTITLES_HI if hinglish else _SUBTITLES_EN)[ctx.meal_slot]
    # Rotate daily per user so the line is stable within a session but not identical every day.
    subtitle = pool[(ctx.local_time.timetuple().tm_yday + ctx.user_id) % len(pool)]
    w = ctx.weather
    if w and w.get("bucket") == "rainy":
        subtitle = (
            f"Baarish ho rahi hai {ctx.city} mein. Kuch garma-garam ho jaaye?"
            if hinglish
            else f"It's raining in {ctx.city}. How about something warm?"
        )
    elif w and w.get("bucket") == "hot" and ctx.meal_slot in ("lunch", "evening"):
        subtitle = (
            f"{ctx.city} mein garmi hai ({w['temp_c']}°C). Kuch light ho jaaye?"
            if hinglish
            else f"It's {w['temp_c']}°C in {ctx.city}. Something light, perhaps?"
        )
    return {"greeting": greeting, "subtitle": subtitle}
