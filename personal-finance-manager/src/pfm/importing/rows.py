"""Il formato comune in cui ogni banca viene tradotta."""

import hashlib
from dataclasses import dataclass, field
from datetime import date
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

from pfm.domain.errors import ValidationError


@dataclass(frozen=True)
class ParsedRow:
    booking_date: date
    amount_cents: int
    kind: str
    description: str
    category_name: str | None = None
    needs_review: bool = False
    value_date: date | None = None
    counterparty: str | None = None
    external_id: str | None = None  # identificativo dato dalla banca, se esiste
    original_amount: str | None = None
    original_currency: str | None = None
    raw: dict = field(default_factory=dict, compare=False)

    @property
    def fingerprint(self) -> str:
        """Impronta del movimento, per riconoscere i doppioni senza identificativo."""
        text = "|".join(
            [
                self.booking_date.isoformat(),
                self.value_date.isoformat() if self.value_date else "",
                str(self.amount_cents),
                " ".join(self.description.split()).casefold(),
            ]
        )
        return hashlib.sha256(text.encode("utf-8")).hexdigest()


@dataclass(frozen=True)
class ParsedFile:
    bank: str
    account_type: str
    rows: list[ParsedRow]
    skipped: int = 0  # righe senza effetto sul denaro o non ancora contabilizzate
    final_balance_cents: int | None = None  # solo se il file lo riporta


def to_cents(value) -> int:
    """Converte un numero letto dal file in centesimi, senza usare calcoli con float."""
    try:
        amount = Decimal(str(value).strip() or "0")
        return int((amount * 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))
    except InvalidOperation:
        raise ValidationError(f"Numero non leggibile nel file: «{value}».") from None
