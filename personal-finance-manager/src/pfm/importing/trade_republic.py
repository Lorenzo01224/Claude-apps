"""Esportazione operazioni di Trade Republic in formato CSV."""

from datetime import date
from decimal import Decimal, InvalidOperation

from pfm.domain.errors import ValidationError
from pfm.importing.rows import ParsedFile, ParsedRow, to_cents

REQUIRED = {"date", "category", "type", "amount", "fee", "tax", "currency", "transaction_id"}


def parse(records: list[dict]) -> ParsedFile:
    parsed, skipped = [], 0
    for number, record in enumerate(records, start=2):
        value = {key: (text or "").strip() for key, text in record.items() if key}
        # Effetto sul saldo: importo + commissione + tassa (le ultime due col loro segno).
        cents = to_cents(
            sum(_decimal(value.get(column)) for column in ("amount", "fee", "tax"))
        )
        if cents == 0:
            skipped += 1
            continue
        if value["currency"] != "EUR":
            raise ValidationError(f"Riga {number}: valuta non gestita «{value['currency']}».")
        try:
            booking = date.fromisoformat(value["date"])
        except ValueError:
            raise ValidationError(f"Riga {number}: data non leggibile.") from None
        kind, category, review = classify(
            value["category"], value["type"], value.get("asset_class", ""), cents
        )
        text = value.get("description") or value["type"]
        name = value.get("name", "")
        if name and name.casefold() not in text.casefold():
            text = f"{text} - {name}"
        parsed.append(
            ParsedRow(
                booking_date=booking,
                amount_cents=cents,
                kind=kind,
                category_name=category,
                needs_review=review,
                description=text,
                counterparty=value.get("counterparty_name") or None,
                external_id=value["transaction_id"] or None,
                original_amount=value.get("original_amount") or None,
                original_currency=value.get("original_currency") or None,
                raw=value,
            )
        )
    return ParsedFile(bank="Trade Republic", account_type="broker", rows=parsed, skipped=skipped)


def classify(category: str, kind: str, asset_class: str, cents: int) -> tuple[str, str | None, bool]:
    if category == "TRADING" or category == "CORPORATE_ACTION" or "MATURITY" in kind:
        return "investment", None, False
    if kind in ("DIVIDEND", "DISTRIBUTION"):
        return "investment_income", "Dividendi", False
    if kind == "INTEREST_PAYMENT":
        return "investment_income", "Cedole" if asset_class == "BOND" else "Interessi", False
    if kind in ("REFERRAL", "BONUS"):
        return "income", "Rimborsi e bonus", False
    if kind == "TAX_OPTIMIZATION":
        return "adjustment", None, False
    if kind.startswith("CARD"):
        return "expense", None, True
    if "FEE" in kind:
        return "expense", "Imposte e commissioni", False
    # Bonifici e tipi sconosciuti: decide il segno, ma vanno controllati.
    if cents > 0:
        return "income", "Altre entrate", True
    return "expense", None, True


def _decimal(text: str | None) -> Decimal:
    try:
        return Decimal(text or "0")
    except InvalidOperation:
        raise ValidationError(f"Numero non leggibile nel file: «{text}».") from None
