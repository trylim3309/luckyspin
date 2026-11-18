"""Topic lexicon for behavior-style group discovery.

Telegram's search API matches group names/usernames only — there is no
search by member behavior or topic. To make typing one topic ("football")
surface everything *related* to it, each keyword expands into a small
dictionary of terms covering English + Khmer + common spellings and slang,
and every term is searched under the parent topic.

Behavior filtering itself happens downstream: import members from source
groups, then filter leads (last_active, score, tags) — that is the
behavior layer.
"""

# parent topic -> related search terms (max 8 are actually used)
TOPIC_TERMS: dict[str, list[str]] = {
    "football": [
        "football", "soccer", "futbol", "footbol",
        "បាល់គោល", "កីឡា",
    ],
    "sport": [
        "sport", "sports", "sporting", "កីឡា", "sport live",
    ],
    "gaming": [
        "gaming", "game", "games", "ហ្គេម", "esports", "online game",
    ],
    "casino": [
        "casino", "casinoonline", "casinogame", "កាស៊ីណូ", "casinotv",
    ],
    "khmer casino": [
        "khmer casino", "កាស៊ីណូខ្មែរ", "casino khmer", " cambodia casino",
    ],
    "slot": [
        "slot", "slots", "slotgame", "ស្លុត", "slot777",
    ],
    "betting": [
        "betting", "bet", "bookmaker", "odds", "ចាក់",
    ],
    "lottery": [
        "lottery", "lotto", "loto", "ឡូតូ", "ឆ្នោត", "xoso",
    ],
}

MAX_TERMS_PER_TOPIC = 6

# Country guess signals. Telegram exposes no geo data for groups, so
# pre-join filtering relies on language/script in the name. Khmer script
# (U+1780-U+17FF) or explicit Cambodia markers => "kh".
KH_NAME_MARKERS = ["khmer", "cambodia", "kampuchea", "ខ្មែរ", "កម្ពុជា"]


def guess_country(name: str, username: str | None = None) -> str | None:
    """Best-effort country tag from a group's name/username.

    Returns "kh" for Cambodia-related names, else None (unknown — does NOT
    mean foreign; English-named Khmer groups stay untagged until members
    are imported and their phone country codes reveal the real mix).
    """
    text = f"{name} {username or ''}".lower()
    if any(ch >= "ក" and ch <= "៿" for ch in text):
        return "kh"
    for marker in KH_NAME_MARKERS:
        if marker in text:
            return "kh"
    return None


def expand_topics(keywords: list[str]) -> list[tuple[str, str]]:
    """Expand user keywords into (parent_topic, search_term) pairs.

    Unknown keywords are searched as-is (single term, parent = itself).
    Duplicates across topics are removed (first topic wins).
    """
    pairs: list[tuple[str, str]] = []
    seen: set[str] = set()
    for kw in keywords[:8]:
        kw = kw.strip()
        if not kw:
            continue
        terms = TOPIC_TERMS.get(kw.lower(), [kw])
        for term in terms[:MAX_TERMS_PER_TOPIC]:
            term = term.strip()
            if not term or term.lower() in seen:
                continue
            seen.add(term.lower())
            pairs.append((kw, term))
    return pairs
