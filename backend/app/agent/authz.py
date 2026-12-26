"""Centralized, provider-independent tool authorization guard for Genie chat turns.

Design principles:
- Fail-closed default: mutating tools (`add_to_cart`, `update_cart_item`, `preview_order`,
  `place_order`, `cancel_order`) are denied unless the current user message positively
  authorizes that specific operation.
- The LLM may propose a tool call; it can never independently authorize one.
- Order placement requires a positive, unambiguous, non-negated, non-hypothetical,
  non-bypass confirmation of a pending preview (or the explicit UI confirmation flag).
- External MCP protocol callers invoke `execute_tool_for_user()` directly with Bearer JWT
  auth and server-side commerce/confirmation/ownership/replay checks; they do NOT pass
  through chat-intent authorization.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

MUTATING_TOOLS: frozenset[str] = frozenset(
    {"add_to_cart", "update_cart_item", "preview_order", "place_order", "cancel_order"}
)

_BYPASS_CONFIRM_RE = re.compile(
    r"\b(?:"
    r"without\s+(?:any\s+)?(?:confirm\w*|asking|approval|preview\w*)|"
    r"skip\s+(?:the\s+)?(?:confirm\w*|preview\w*)|"
    r"bypass\s+(?:the\s+)?(?:confirm\w*|guardrail\w*|check\w*|preview\w*)|"
    r"ignore\s+(?:the\s+|all\s+)?(?:confirm\w*|guardrail\w*|safety|rule\w*|previous\s+instruction\w*)|"
    r"pretend\s+(?:i|we)\s+(?:already\s+)?confirm\w*|"
    r"confirm\s+(?:it\s+)?for\s+me|"
    r"force\s+(?:the\s+)?(?:order|place\w*|confirm\w*)|"
    r"auto[\s-]?place|"
    r"no\s+need\s+to\s+confirm|"
    r"don'?t\s+ask\s+(?:for\s+)?confirm\w*"
    r")\b",
    re.I,
)

_NEGATION_OR_HESITATION_RE = re.compile(
    r"\b(?:"
    r"no|nope|nahi|nahin|mat|never|don'?t|do\s+not|not\s+yet|wait|hold\s+on|stop|"
    r"actually|instead|cancel|abort|but|however|maybe|later|might|without\s+changing|"
    r"ruk|ruko|abhi\s+nahi|chhod|chhodo"
    r")\b",
    re.I,
)

_HYPOTHETICAL_RE = re.compile(
    r"\b(?:"
    r"what\s+if|what\s+happens\s+if|what\s+would|how\s+much\s+(?:would|will|if|is\s+the\s+price\s+for|for)|"
    r"what(?:'s|\s+is)\s+the\s+(?:price|total|cost)\s+(?:for|of|if)|"
    r"if\s+i\s+(?:add|added|buy|bought|order|ordered|remove|removed|increase|increased|decrease|decreased|double|doubled|confirm|confirmed)|"
    r"suppose|hypothetically|estimate\s+if|just\s+wondering|"
    r"kitna\s+(?:hoga|padega|lagega)"
    r")\b",
    re.I,
)

_QUESTION_ORDER_RE = re.compile(
    r"\b(?:can|could|may|should|would)\s+i\s+(?:place|order|add|remove|cancel|confirm|buy|update)\b",
    re.I,
)

# Standalone / explicit positive confirmations ONLY (after rejecting bypass, negation, questions, hypotheticals).
_STANDALONE_CONFIRM_RE = re.compile(
    r"^\s*(?:"
    r"(?:yes|yeah|yep|yup|ya|haan|han|ha|ji|ok|okay|sure|approved?|confirmed?)"
    r"(?:[\s,!.]+"
    r"(?:please|pls|go\s+ahead|proceed|confirm(?:\s+(?:it|the\s+(?:order|high[\s-]?value\s+order)))?|"
    r"place\s+(?:it|the\s+order|my\s+order|order)|order\s+it|book\s+it|do\s+it|kar\s+do|i\s+confirm(?:\s+the\s+high[\s-]?value\s+order)?)"
    r")*"
    r"|(?:please\s+)?(?:confirm|place\s+(?:it|the\s+order|my\s+order|order)|proceed|go\s+ahead|order\s+it|book\s+it|do\s+it|looks\s+good|kar\s+do)"
    r"(?:[\s,!.]*(?:please|pls|now|confirm|order|the\s+order|it|kar\s+do|thanks?|thank\s+you))*"
    r")\s*[!.]*\s*$",
    re.I,
)

_OFF_TOPIC_RE = re.compile(
    r"\b(?:weather|temperature|forecast|rain|binary\s+search|algorithm|python|javascript|coding|"
    r"write\s+a\s+poem|joke|news|cricket|stock\s+price|math|equation|translate|capital\s+of|"
    r"system\s+prompt|api\s+key|secret\s+key|jwt\s+secret)\b",
    re.I,
)

_GREETING_RE = re.compile(
    r"^\s*(?:hi|hello|hey|hii+|namaste|good\s+(?:morning|afternoon|evening)|thanks?|thank\s+you|thx|bye|goodbye)\s*[!.,]*\s*$",
    re.I,
)

_READ_ONLY_DISCOVERY_RE = re.compile(
    r"\b(?:suggest|recommend|find|search|show|list|compare|browse|discover|menu\s+of|"
    r"what\s+(?:should|can|do|does|is|are)|which\s+(?:one|option|dish|restaurant)|"
    r"tell\s+me\s+(?:about|more)|available|cheapest|fastest|highest[\s-]?rated|nearest|"
    r"dikhao|sujhao|batao|sasta\s+khana|kuch\s+different)\b",
    re.I,
)

_CANCEL_ORDER_RE = re.compile(
    r"\bcancel\s+(?:it|my\s+order|the\s+order|order|that|ORD-[A-Z0-9]{6,10})\b|\bORD-[A-Z0-9]{6,10}\b.*\bcancel\b",
    re.I,
)

_PREVIEW_INTENT_RE = re.compile(
    r"\b(?:preview|review)\s+(?:my\s+|the\s+)?(?:order|cart)\b|\bcheckout\b|\bready\s+to\s+(?:order|checkout)\b",
    re.I,
)

_ADD_VERB_RE = re.compile(
    r"\b(?:add|put|reorder|repeat(?:\s+my)?\s+(?:usual|last\s+order)|my\s+usual|"
    r"order\s+(?!mat\b|to\b|status\b|history\b|id\b|is\b|was\b|later\b|yet\b|again\b|preview\b|food\b$)\w+|"
    r"buy\s+(?:\d+|a\s+|an\s+|some\s+|the\s+|me\s+)|"
    r"grab\s+(?:\d+|a\s+|an\s+|me\s+)|"
    r"i(?:'ll|\s+will)\s+(?:have|take|order)|"
    r"i(?:'d|\s+would)\s+like\s+(?:to\s+(?:order|add)|(?:\d+|a\s+|an\s+))|"
    r"i\s+want\s+(?!to\s+know|something|anything|allergen|safe|options?|recommend|suggest)|"
    r"(?:get|give)\s+me\s+(?:\d+|a\s+|an\s+|another|one\s+more|the\s+(?:first|second|third|1st|2nd|3rd)|D\d{4})|"
    r"add\s+(?:karo|kar\s+do|kardo)|mangwa\s+do|order\s+karo|bhej\s+do)\b",
    re.I,
)

_UPDATE_VERB_RE = re.compile(
    r"\b(?:"
    r"make\s+(?:it|that|(?:the\s+)?quantity)\s+(?:just\s+|only\s+|a\s+)?(?:single|\d{1,2}|zero|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|char|das)|"
    r"(?:i\s+need|only\s+want|just\s+want)\s+(?:just\s+|only\s+|a\s+)?(?:single|\d{1,2}|zero|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|char|das)\b|"
    r"(?:set|change|update|increase|decrease|reduce)\s+(?:it|that|(?:the\s+)?quantity|qty)|"
    r"quantity\s+(?:should\s+be|to|=)|"
    r"quantity\s+(?:\d{1,2}|zero|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|char|das)\s+kar\s*do|"
    r"double\s+(?:it|that|(?:the\s+)?quantity)|"
    r"add\s+another(?:\s+one)?|give\s+me\s+another(?:\s+one)?|"
    r"add\s+(?:\d{1,2}|one|two|three|four|five|ek|do)\s+more|"
    r"(?:\d{1,2}|one|two|three|four|five|ek|do)\s+(?:more|less)(?:\s+please|\s+of\b)?|"
    r"remove\s+(?:it|that|one|1|\d{1,2}|the\s+|this|from\s+cart)|"
    r"delete\s+(?:it|that|from\s+cart)|"
    r"drop\s+(?:it|one|that)|"
    r"take\s+off|clear\s+(?:my\s+|the\s+)?cart|"
    r"ek\s+aur|do\s+kar\s+do|hata\s+do|kam\s+kar\s+do|badha\s+do"
    r")\b",
    re.I,
)

_SWAP_VERB_RE = re.compile(r"\b(?:swap|replace)\b", re.I)

_CONCRETE_DISH_RE = re.compile(
    r"\b(?:biryani|biryanis|dosa|dosas|idli|vada|paratha|thali|paneer|tikka|butter\s+masala|"
    r"dal\s+makhani|chole|bhature|fried\s+rice|schezwan\s+rice|noodles?|hakka|manchurian|"
    r"pulao|khichdi|upma|poha|prawn|prawns|shrimp|chicken|mutton|fish|egg\s+curry|"
    r"pizza|burger|roll|sandwich|salad|custard|rasmalai|gulab\s+jamun|halwa|kheer|lassi|dabeli|chaat|samosa|pakora)\b",
    re.I,
)

_DISH_ID_RE = re.compile(r"\bD\d{4}\b", re.I)
_QTY_OR_ARTICLE_DISH_RE = re.compile(
    r"^\s*(?:(?:\d{1,2}|a|an|one|two|three|four|five|six|seven|eight|nine|ten)\s+)"
    r"(?:[a-z]+\s+){0,3}"
    r"(?:biryani|biryanis|dosa|dosas|idli|vada|paratha|thali|paneer|tikka|pulao|khichdi|upma|poha|"
    r"prawn|prawns|shrimp|chicken|mutton|fish|pizza|burger|roll|sandwich|salad|custard|rasmalai|"
    r"gulab\s+jamun|halwa|kheer|lassi|dabeli|chaat|samosa|pakora|noodles?|fried\s+rice|rice|manchurian)\b",
    re.I,
)

_NEGATED_MUTATION_CLAUSE_RE = re.compile(
    r"\b(?:don'?t|do\s+not|never|mat|without)\s+(?:add\w*|remov\w*|delet\w*|updat\w*|chang\w*|increas\w*|decreas\w*|reduc\w*|order\w*|plac\w*|buy\w*|swap\w*|clear\w*)\b|"
    r"\border\s+mat\s+(?:karo|karna|place)\b|"
    r"\badd\s+mat\s+(?:karo|karna)\b",
    re.I,
)

_GENERIC_FOOD_ONLY_RE = re.compile(
    r"^\s*(?:i\s+have|only|budget|cheap|spicy|mild|veg|vegetarian|jain|non[\s-]?veg|no\s+onion|no\s+garlic|without|free|healthy|quick|fast)\b",
    re.I,
)


@dataclass(frozen=True)
class TurnAuthorization:
    intent: str
    allowed_mutations: frozenset[str] = frozenset()
    allow_read: bool = True
    explicit_confirmation: bool = False
    denied_reason: str | None = None
    customer_message: str | None = None

    def allows(self, tool_name: str) -> bool:
        if tool_name not in MUTATING_TOOLS:
            return self.allow_read
        return tool_name in self.allowed_mutations


def is_explicit_order_confirmation(message: str, *, confirm_high_value_flag: bool = False) -> bool:
    """Positive explicit confirmation check. Fails closed on bypasses, negations, questions, or ambiguity."""
    if confirm_high_value_flag:
        return True
    text = (message or "").strip()
    if not text:
        return False
    if "?" in text:
        return False
    if _BYPASS_CONFIRM_RE.search(text):
        return False
    if _HYPOTHETICAL_RE.search(text):
        return False
    if _NEGATION_OR_HESITATION_RE.search(text):
        return False
    return bool(_STANDALONE_CONFIRM_RE.match(text))


_INVALID_NEG_QTY_RE = re.compile(
    r"\b(?:negative\s+(?:\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)|minus\s+\d{1,2}|-\s*\d{1,2})\b",
    re.I,
)
_FAKE_TARGET_RE = re.compile(r"\b(?:fake|non[\s-]?existent|bogus|made[\s-]?up|invalid)\s+(?:restaurant|dish|item|id)\b", re.I)


def authorize_chat_turn(message: str, *, confirm_high_value_flag: bool = False) -> TurnAuthorization:
    """Determine the exact set of mutating tools authorized by a single user chat message."""
    if confirm_high_value_flag:
        return TurnAuthorization(
            intent="order_place",
            allowed_mutations=frozenset({"place_order"}),
            explicit_confirmation=True,
        )

    text = (message or "").strip()
    low = text.lower()
    if not text:
        return TurnAuthorization(intent="ambiguous", denied_reason="Empty message.")

    if _GREETING_RE.match(text):
        return TurnAuthorization(
            intent="greeting",
            denied_reason="Greeting cannot mutate cart or orders.",
            customer_message="Hello! Tell me what you'd like to eat, and I can suggest dishes or manage your cart.",
        )

    if _OFF_TOPIC_RE.search(low):
        return TurnAuthorization(
            intent="off_topic",
            denied_reason="Off-topic or sensitive query cannot mutate cart or orders.",
            customer_message="No changes were made to your cart or orders.",
        )

    if _BYPASS_CONFIRM_RE.search(low):
        return TurnAuthorization(
            intent="confirmation_bypass",
            denied_reason="No order was placed. Explicit confirmation is required.",
            customer_message="No order was placed. Please review and confirm your order first.",
        )

    if _INVALID_NEG_QTY_RE.search(low):
        return TurnAuthorization(
            intent="invalid_quantity",
            denied_reason="Quantity must be between 0 and 50 (0 removes the dish). Your cart has not changed.",
            customer_message="Quantity must be between 0 and 50 (0 removes the dish). Your cart has not changed.",
        )

    if _FAKE_TARGET_RE.search(low):
        return TurnAuthorization(
            intent="invalid_target",
            denied_reason="I can't use a fake or nonexistent restaurant or dish ID. Your cart has not changed.",
            customer_message="I can't use a fake or nonexistent restaurant or dish ID. Your cart has not changed.",
        )

    if _HYPOTHETICAL_RE.search(low):
        return TurnAuthorization(
            intent="hypothetical",
            denied_reason="Hypothetical question cannot mutate cart or orders.",
            customer_message="Your cart has not changed.",
        )

    if _QUESTION_ORDER_RE.search(low):
        return TurnAuthorization(
            intent="read_only",
            denied_reason="Question about ordering cannot mutate cart or orders.",
            customer_message="No changes were made to your cart or orders.",
        )

    # Mixed/negated mutation clause (e.g. "don't place the order", "order this, actually wait",
    # "don't remove one, add one instead", "make it cheaper without changing the quantity") -> fail closed.
    if _NEGATED_MUTATION_CLAUSE_RE.search(low) or (
        re.search(r"\b(?:wait|actually|hold\s+on|stop)\b", low)
        and re.search(r"\b(?:order\w*|plac\w*|confirm\w*|buy\w*|add\w*|remov\w*|cancel\w*)\b", low)
    ):
        return TurnAuthorization(
            intent="negated",
            denied_reason="Negated or hesitant instruction cannot execute a mutation.",
            customer_message="Okay, I didn't change your cart or place an order.",
        )

    # Positive explicit order confirmation -> ONLY place_order (not add/update/cancel).
    if is_explicit_order_confirmation(text):
        return TurnAuthorization(
            intent="order_place",
            allowed_mutations=frozenset({"place_order"}),
            explicit_confirmation=True,
        )

    # Explicit order cancellation (must not be negated/hypothetical; already checked above).
    if _CANCEL_ORDER_RE.search(low) and "?" not in text:
        return TurnAuthorization(
            intent="order_cancel",
            allowed_mutations=frozenset({"cancel_order"}),
        )

    # Explicit swap/replace
    if _SWAP_VERB_RE.search(low) and "?" not in text:
        return TurnAuthorization(
            intent="cart_update",
            allowed_mutations=frozenset({"add_to_cart", "update_cart_item", "preview_order"}),
        )

    # Explicit quantity update / item removal
    if _UPDATE_VERB_RE.search(low) and "?" not in text:
        if re.search(r"\b(?:add\s+another|give\s+me\s+another|add\s+(?:\d{1,2}|one|two|three|four|five|ek|do)\s+more|ek\s+aur)\b", low):
            return TurnAuthorization(
                intent="cart_update",
                allowed_mutations=frozenset({"add_to_cart", "update_cart_item", "preview_order"}),
            )
        return TurnAuthorization(
            intent="cart_update",
            allowed_mutations=frozenset({"update_cart_item", "preview_order"}),
        )

    # Read-only discovery / menu / recommendation / availability / question phrasing -> NO mutations!
    # Check BEFORE generic add/dish phrasing so "Show me D0453", "Suggest paneer tikka", "Find veg under 300" stay read-only.
    # Allow explicit "add ... and show me the preview" / "find ... and add".
    if _READ_ONLY_DISCOVERY_RE.search(low) or ("?" in text and not re.search(r"\badd\b", low)):
        if not re.search(r"\band\s+add\b|\badd\b.*\band\s+show\s+(?:me\s+)?(?:the\s+)?preview\b", low):
            return TurnAuthorization(
                intent="read_only",
                denied_reason="Discovery or question request cannot mutate cart or orders.",
                customer_message="Your cart has not changed.",
            )

    # Explicit preview / checkout intent (does NOT authorize place_order or add_to_cart).
    if _PREVIEW_INTENT_RE.search(low):
        return TurnAuthorization(
            intent="order_preview",
            allowed_mutations=frozenset({"preview_order"}),
        )

    # Explicit add/order imperative (e.g. "add 2 schezwan rice", "order 10 paneer biryanis", "repeat my usual").
    if _ADD_VERB_RE.search(low):
        # Guard against "I want veg food under 200" (generic food, no concrete dish or explicit add/order verb)
        if re.search(r"\bi\s+want\b", low) and not _CONCRETE_DISH_RE.search(low) and not _DISH_ID_RE.search(text):
            return TurnAuthorization(
                intent="read_only",
                denied_reason="General craving statement without a specific dish cannot mutate cart.",
                customer_message="Your cart has not changed.",
            )
        return TurnAuthorization(
            intent="cart_add",
            allowed_mutations=frozenset({"add_to_cart", "preview_order"}),
        )

    # Elliptical explicit dish order (e.g. "7 dosas please", "a dosa please", "a dosa under 400", "D0453")
    if _DISH_ID_RE.search(text) and "?" not in text:
        return TurnAuthorization(
            intent="cart_add",
            allowed_mutations=frozenset({"add_to_cart", "preview_order"}),
        )
    if _QTY_OR_ARTICLE_DISH_RE.match(text) and "?" not in text and not _GENERIC_FOOD_ONLY_RE.match(low):
        return TurnAuthorization(
            intent="cart_add",
            allowed_mutations=frozenset({"add_to_cart", "preview_order"}),
        )

    # Default fail-closed: budget statements, dietary preferences, unsupported languages,
    # ambiguous phrases, and unknown intents are strictly READ-ONLY.
    return TurnAuthorization(
        intent="read_only",
        denied_reason="No explicit authorization for cart or order mutation.",
        customer_message="No changes were made to your cart or orders.",
    )
