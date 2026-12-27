"""Category taxonomy, keyword seeds, and deterministic assignment rules."""

from __future__ import annotations

import re
from dataclasses import dataclass

from app.analysis.models import AnalysisTxn, CategoryAssignment, UserRule

CATEGORY_LABELS: dict[str, str] = {
    "food_dining": "Food & Dining",
    "groceries": "Groceries",
    "transport_fuel": "Transport & Fuel",
    "bills_utilities": "Bills & Utilities",
    "rent_housing": "Rent & Housing",
    "shopping": "Shopping",
    "health": "Health",
    "entertainment_subscriptions": "Entertainment & Subscriptions",
    "education": "Education",
    "travel": "Travel",
    "transfers_people": "Transfers to People",
    "cash_atm": "Cash & ATM",
    "bank_fees": "Bank Fees & Charges",
    "investments_savings": "Investments & Savings",
    "income_salary": "Income & Salary",
    "refunds": "Refunds",
    "other": "Other",
}

CATEGORY_ORDER: tuple[str, ...] = tuple(CATEGORY_LABELS)

SEED_KEYWORDS: dict[str, tuple[str, ...]] = {
    "food_dining": (
        "swiggy", "zomato", "restaurant", "cafe", "coffee", "dinner", "lunch",
        "breakfast", "bakery", "dominos", "kfc", "mcdonald", "pizza", "eatery",
        "dhaba", "sweets", "juice", "tea stall", "food court",
    ),
    "groceries": (
        "bigbasket", "bigbazaar", "grocer", "blinkit", "zepto", "dmart", "grocery",
        "groceries", "kirana",
        "supermarket", "instamart", "jiomart", "spencer", "more retail", "vegetables",
        "milk", "dairy", "provision",
    ),
    "transport_fuel": (
        "uber", "ola", "rapido", "metro", "fuel", "petrol", "diesel", "hp petrol",
        "indianoil", "bharat petroleum", "bpcl", "iocl", "shell", "fastag", "toll",
        "parking", "cab", "auto rickshaw",
    ),
    "bills_utilities": (
        "electricity", "bescom", "mseb", "tneb", "tata power", "adani electricity",
        "gas", "lpg", "broadband", "airtel", "jio", "vodafone", "vi recharge", "bsnl",
        "dth", "water bill", "municipal", "postpaid", "recharge",
    ),
    "rent_housing": (
        "rent", "landlord", "housing society", "society maintenance", "maintenance",
        "no broker",
    ),
    "shopping": (
        "amazon", "flipkart", "myntra", "ajio", "meesho", "nykaa", "lifestyle",
        "shoppers stop", "reliance trends", "decathlon", "croma", "reliance digital",
        "vijay sales", "amazon pay", "tatacliq", "snapdeal",
    ),
    "health": (
        "apollo", "pharmacy", "pharma", "medical", "medicare", "hospital", "clinic",
        "doctor", "diagnostic", "netmeds", "pharmeasy", "1mg", "dental", "lab",
    ),
    "entertainment_subscriptions": (
        "netflix", "spotify", "hotstar", "prime video", "disney", "sony liv", "zee5",
        "bookmyshow", "pvr", "inox", "gaming", "youtube premium", "google one",
        "subscription",
    ),
    "education": (
        "school", "college", "university", "tuition", "course", "udemy", "coursera",
        "byju", "unacademy", "exam fee", "library", "coaching",
    ),
    "travel": (
        "irctc", "make my trip", "makemytrip", "goibibo", "yatra", "cleartrip", "hotel",
        "oyo", "airbnb", "flight", "airline", "indigo", "vistara", "airport", "holiday",
        "homestay",
    ),
    "cash_atm": ("atm", "cash withdrawal", "nwd", "cdm", "cash deposit"),
    "bank_fees": (),
    "investments_savings": (
        "zerodha", "groww", "upstox", "angel one", "paytm money", "indmoney", "5paisa",
        "icici direct", "hdfc securities", "mutual fund", "mutualfund", "sip", "nps",
        "ppf", "elss", "recurring deposit", "fixed deposit", "gold bond",
    ),
    "income_salary": (
        "salary", "payroll", "stipend", "wage", "arrear", "bonus", "interest credit",
        "dividend",
    ),
    "refunds": ("refund", "reversal", "cashback", "moneyback"),
    "transfers_people": (),
    "other": (),
}

BUSINESS_INDICATORS = frozenset(
    {
        "limited", "ltd", "pvt", "private", "llp", "inc", "technologies", "tech",
        "services", "solutions", "enterprises", "traders", "trading", "store", "mart",
        "shop", "hotel", "restaurant", "pharma", "labs", "hospital", "clinic",
        "payments", "pay", "telecom", "broadband", "institute", "academy", "school",
        "college", "society", "bank", "merchant",
    }
)

VPA_RE = re.compile(r"\S*@\S*")
WORD_RE = re.compile(r"[a-z0-9]+")


@dataclass(frozen=True)
class KeywordSeed:
    category_id: str
    keyword: str
    rule_id: str
    keyword_order: int
    category_order: int


def _build_registry() -> tuple[KeywordSeed, ...]:
    seeds: list[KeywordSeed] = []
    number = 0
    for category_order, category_id in enumerate(CATEGORY_ORDER):
        for keyword_order, keyword in enumerate(SEED_KEYWORDS[category_id]):
            number += 1
            seeds.append(
                KeywordSeed(
                    category_id=category_id,
                    keyword=keyword,
                    rule_id=f"C-{number:04d}",
                    keyword_order=keyword_order,
                    category_order=category_order,
                )
            )
    return tuple(seeds)


KEYWORD_REGISTRY = _build_registry()


def _normalize(text: str) -> str:
    return " ".join(WORD_RE.findall(text.lower()))


def _tokens(text: str) -> list[str]:
    return WORD_RE.findall(text.lower())


def _keyword_match(keyword: str, text: str) -> bool:
    needle = _tokens(keyword)
    haystack = _tokens(text)
    if not needle or not haystack:
        return False
    if len(needle) == 1:
        token = needle[0]
        if token in haystack:
            return True
        return len(token) >= 4 and any(token in candidate for candidate in haystack)
    size = len(needle)
    if any(haystack[i : i + size] == needle for i in range(len(haystack) - size + 1)):
        return True
    collapsed = "".join(needle)
    return len(collapsed) >= 4 and any(collapsed in candidate for candidate in haystack)


def cleaned_narration(txn: AnalysisTxn) -> str:
    text = VPA_RE.sub(" ", txn.narration_raw)
    if txn.ref_id:
        text = re.sub(re.escape(txn.ref_id), " ", text, flags=re.IGNORECASE)
    return _normalize(text)


def _field_text(txn: AnalysisTxn, field: str) -> str:
    if field == "counterparty":
        return _normalize(txn.counterparty or "")
    if field == "remarks":
        return _normalize(txn.remarks or "")
    if field == "narration":
        return cleaned_narration(txn)
    if field == "vpa":
        return _normalize(txn.vpa or "")
    return ""


def _best_seed(text: str, seeds: tuple[KeywordSeed, ...] | list[KeywordSeed]) -> KeywordSeed | None:
    matches = [seed for seed in seeds if _keyword_match(seed.keyword, text)]
    if not matches:
        return None
    return max(
        matches,
        key=lambda seed: (
            len(_normalize(seed.keyword)),
            -seed.category_order,
            -seed.keyword_order,
        ),
    )


def _system_system_keyword(txn: AnalysisTxn) -> CategoryAssignment | None:
    for field in ("counterparty", "remarks", "narration"):
        text = _field_text(txn, field)
        seed = _best_seed(text, KEYWORD_REGISTRY)
        if seed is not None:
            return CategoryAssignment(
                seed.category_id,
                "rule",
                f"{seed.rule_id} ({seed.category_id}: {seed.keyword})",
            )
    return None


def _user_rule(txn: AnalysisTxn, rules: tuple[UserRule, ...]) -> CategoryAssignment | None:
    ordered = sorted(
        rules,
        key=lambda rule: (rule.priority, -len(_normalize(rule.pattern)), rule.created_at, rule.id),
    )
    for field in ("counterparty", "narration", "vpa"):
        text = _field_text(txn, field)
        for rule in ordered:
            if rule.field != field:
                continue
            if rule.category_id not in CATEGORY_LABELS:
                continue
            if _keyword_match(rule.pattern, text):
                return CategoryAssignment(rule.category_id, "user", f"U-{rule.id}")
    return None


def _refund_assignment(txn: AnalysisTxn) -> CategoryAssignment | None:
    for field in ("counterparty", "remarks", "narration"):
        text = _field_text(txn, field)
        for keyword in ("refund", "reversal", "cashback", "moneyback"):
            if _keyword_match(keyword, text):
                return CategoryAssignment("refunds", "rule", "REFUND-TOKEN")
    return None


def _income_assignment(txn: AnalysisTxn) -> CategoryAssignment | None:
    if txn.direction != "credit":
        return None
    seeds = [seed for seed in KEYWORD_REGISTRY if seed.category_id == "income_salary"]
    for field in ("counterparty", "remarks", "narration"):
        text = _field_text(txn, field)
        seed = _best_seed(text, seeds)
        if seed is not None:
            return CategoryAssignment(
                "income_salary",
                "rule",
                f"{seed.rule_id} (income_salary: {seed.keyword})",
            )
    return None


def _is_business_counterparty(txn: AnalysisTxn) -> bool:
    tokens = set(_tokens(txn.counterparty or ""))
    if tokens & BUSINESS_INDICATORS:
        return True
    return any(
        len(token) >= 4 and indicator.startswith(token)
        for token in tokens
        for indicator in BUSINESS_INDICATORS
    )


def assign_categories(
    transactions: list[AnalysisTxn],
    fee_flags: dict[str, str],
    user_rules: tuple[UserRule, ...] = (),
) -> dict[str, CategoryAssignment]:
    assignments: dict[str, CategoryAssignment] = {}
    for txn in sorted(transactions, key=lambda item: (item.side, item.txn_date, item.id)):
        if txn.category_source == "user" and txn.category_id in CATEGORY_LABELS:
            assignments[txn.id] = CategoryAssignment(
                txn.category_id,
                "user",
                txn.category_rule or f"U-{txn.id}",
            )
            continue

        if txn.id in fee_flags or txn.is_fee or txn.channel == "CHARGE":
            assignments[txn.id] = CategoryAssignment("bank_fees", "rule", "FEE-PRECEDENCE")
            continue

        if txn.txn_type == "refund":
            assignments[txn.id] = CategoryAssignment("refunds", "rule", "REFUND-TYPE")
            continue

        refund_assignment = _refund_assignment(txn)
        if refund_assignment is not None:
            assignments[txn.id] = refund_assignment
            continue

        income_assignment = _income_assignment(txn)
        if income_assignment is not None:
            assignments[txn.id] = income_assignment
            continue

        if txn.channel in {"ATM", "CASH"}:
            assignments[txn.id] = CategoryAssignment("cash_atm", "channel", "CHANNEL-CASH")
            continue

        user_assignment = _user_rule(txn, user_rules)
        if user_assignment is not None:
            assignments[txn.id] = user_assignment
            continue

        system_assignment = _system_system_keyword(txn)
        if system_assignment is not None:
            assignments[txn.id] = system_assignment
            continue

        if (
            txn.channel == "UPI"
            and txn.direction == "debit"
            and txn.txn_type in {"payment", "self_transfer"}
            and not _is_business_counterparty(txn)
        ):
            assignments[txn.id] = CategoryAssignment(
                "transfers_people", "default", "UPI-P2P-DEFAULT"
            )
            continue

        assignments[txn.id] = CategoryAssignment("other", "default", "FALLBACK-OTHER")

    return assignments
