"""Lista movimenti Fineco in formato Excel."""

from datetime import date, datetime

from pfm.domain.errors import ValidationError
from pfm.domain.money import parse_euro
from pfm.importing.rows import ParsedFile, ParsedRow, to_cents

REQUIRED = ("Data_Operazione", "Data_Valuta", "Entrate", "Uscite",
            "Descrizione", "Descrizione_Completa", "Stato")

# Categoria della banca (colonna Moneymap) -> categoria iniziale del programma.
MONEYMAP = {
    "abbigliamento e accessori": "Acquisti",
    "e-commerce": "Acquisti",
    "giochi cultura e spettacoli": "Svago e viaggi",
    "hotel ristoranti e viaggi": "Ristoranti e bar",
    "internet telefono e tecnologia": "Utenze",
    "salute e bellezza": "Salute",
    "tasse e tributi": "Imposte e commissioni",
    "trasporti": "Trasporti",
    "altre spese": "Altro",
}
MONEYMAP_KEYWORDS = {"aliment": "Spesa alimentare", "supermercat": "Spesa alimentare",
                     "casa": "Casa", "abbonament": "Abbonamenti"}


def find_header(rows: list[tuple]) -> int | None:
    """Le intestazioni sono precedute da righe di presentazione: si cercano per nome."""
    for index, row in enumerate(rows[:50]):
        if set(REQUIRED) <= {str(cell).strip() for cell in row if cell is not None}:
            return index
    return None


def parse(rows: list[tuple]) -> ParsedFile:
    header_index = find_header(rows)
    if header_index is None:
        raise ValidationError("Non trovo le intestazioni della lista movimenti Fineco.")
    names = [str(cell).strip() if cell is not None else "" for cell in rows[header_index]]

    parsed, skipped = [], 0
    for number, values in enumerate(rows[header_index + 1:], start=header_index + 2):
        record = dict(zip(names, values))
        if all(value in (None, "") for value in values):
            continue
        status = str(record.get("Stato") or "").strip()
        booking = _date(record.get("Data_Operazione"))
        if status != "Contabilizzato" or booking is None:
            skipped += 1
            continue
        amount = record.get("Entrate")
        if amount in (None, ""):
            amount = record.get("Uscite")
        if amount in (None, ""):
            raise ValidationError(f"Riga {number}: manca l'importo.")
        cents = to_cents(amount)
        operation = str(record.get("Descrizione") or "").strip()
        full = str(record.get("Descrizione_Completa") or "").strip()
        kind, category, review = classify(operation, str(record.get("Moneymap") or ""), cents)
        parsed.append(
            ParsedRow(
                booking_date=booking,
                value_date=_date(record.get("Data_Valuta")),
                amount_cents=cents,
                kind=kind,
                category_name=category,
                needs_review=review,
                description=f"{operation} - {full}" if full else operation,
                raw={key: _plain(value) for key, value in record.items() if key},
            )
        )
    return ParsedFile(
        bank="Fineco",
        account_type="checking",
        rows=parsed,
        skipped=skipped,
        final_balance_cents=_final_balance(rows[:header_index]),
    )


def classify(operation: str, moneymap: str, cents: int) -> tuple[str, str | None, bool]:
    """Restituisce (tipo, categoria, da controllare)."""
    text = operation.casefold()
    bank_category = moneymap.strip().casefold()
    spending = MONEYMAP.get(bank_category) or next(
        (name for word, name in MONEYMAP_KEYWORDS.items() if word in bank_category), None
    )

    if "compravendita titoli" in text or "rimborso titoli" in text:
        return "investment", None, False
    if "stipendio" in text:
        return "income", "Stipendio", False
    if "dividend" in text:
        return "investment_income", "Dividendi", False
    if "cedol" in text:
        return "investment_income", "Cedole", False
    if text.startswith(("imposta", "riten", "canone", "sconto canone", "recupero spese")):
        return "expense", "Imposte e commissioni", False
    if text.startswith(("pagamento", "sepa direct debit")):
        return "expense", spending, spending is None
    if text.startswith(("prelievo", "versamento contanti")):
        return "transfer", None, True
    if text.startswith("accr.su carta"):  # storno di un acquisto
        return "expense", spending, True
    if "interess" in text:
        if cents > 0:
            return "investment_income", "Interessi", False
        return "expense", "Imposte e commissioni", False
    # Bonifici e operazioni sconosciute: decide il segno, ma vanno controllati.
    if cents > 0:
        category = "Rimborsi e bonus" if bank_category == "rimborsi" else "Altre entrate"
        return "income", category, True
    return "expense", spending, True


def _date(value) -> date | None:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    try:
        return datetime.strptime(str(value).strip(), "%d/%m/%Y").date()
    except ValueError:
        return None


def _plain(value):
    return value.isoformat() if isinstance(value, (date, datetime)) else value


def _final_balance(preamble: list[tuple]) -> int | None:
    for row in preamble:
        for cell in row:
            label, _, value = str(cell or "").partition(":")
            if label.strip().casefold() == "saldo finale":
                try:
                    return parse_euro(value)
                except ValidationError:
                    return None  # lo scriverà l'utente
    return None
