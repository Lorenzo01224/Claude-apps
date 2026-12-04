"""Gli oggetti del programma.

Una `dataclass` è una classe fatta per contenere dati: elenchi i campi e
Python scrive per te il resto.
"""

from dataclasses import dataclass
from datetime import date

ACCOUNT_TYPES = {
    "checking": "Conto corrente",
    "savings": "Conto deposito",
    "cash": "Contanti",
    "card": "Carta",
    "broker": "Conto titoli / broker",
    "other": "Altro",
}

CATEGORY_KINDS = {
    "expense": "Uscite",
    "income": "Entrate",
    "investment_income": "Rendimenti",
}


@dataclass(frozen=True)
class Account:
    name: str
    account_type: str
    opening_date: date
    opening_balance_cents: int = 0
    institution: str = ""
    currency: str = "EUR"
    archived: bool = False
    id: int | None = None  # None finché non è salvato nel database


@dataclass(frozen=True)
class Category:
    name: str
    kind: str
    parent_id: int | None = None
    archived: bool = False
    id: int | None = None


KINDS = {
    "income": "Entrata",
    "expense": "Uscita",
    "investment": "Investimento",
    "investment_income": "Rendimento",
    "transfer": "Trasferimento",
    "adjustment": "Rettifica",
}


@dataclass(frozen=True)
class Movement:
    """Un movimento salvato, con i nomi di conto e categoria pronti da mostrare."""

    id: int
    account_name: str
    booking_date: date
    amount_cents: int
    kind: str
    category_name: str
    description: str
    needs_review: bool
