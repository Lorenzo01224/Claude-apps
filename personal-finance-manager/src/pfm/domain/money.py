"""Importi: nel programma sono sempre numeri interi di centesimi.

Si usano solo numeri interi, mai `float`: 0.1 + 0.2 con i float non fa 0.3.
"""

import re

from pfm.domain.errors import ValidationError

# Formato italiano: segno facoltativo, migliaia con il punto (facoltative),
# decimali con la virgola (al massimo due).
_AMOUNT = re.compile(r"([+-]?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?")
_MAX_CENTS = 10**15


def parse_euro(text: str) -> int:
    """'1.234,56' -> 123456. I formati ambigui (es. '12.50') sono rifiutati."""
    cleaned = text.replace("€", "").strip()
    match = _AMOUNT.fullmatch(cleaned)
    if not match:
        raise ValidationError(
            f"Importo non valido: «{text}». Scrivilo come 1.234,56 (virgola per i decimali)."
        )
    sign, euros, decimals = match.groups()
    cents = int(euros.replace(".", "")) * 100 + int((decimals or "").ljust(2, "0"))
    if cents > _MAX_CENTS:
        raise ValidationError("Importo troppo grande.")
    return -cents if sign == "-" else cents


def format_euro(cents: int, symbol: bool = True) -> str:
    """123456 -> '1.234,56 €'."""
    euros, rest = divmod(abs(cents), 100)
    grouped = f"{euros:,}".replace(",", ".")
    sign = "-" if cents < 0 else ""
    return f"{sign}{grouped},{rest:02}" + (" €" if symbol else "")
