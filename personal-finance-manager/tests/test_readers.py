from datetime import date

import pytest

from pfm.domain.errors import ValidationError
from pfm.importing.reader import read_file
from samples import fineco_file, trade_republic_file

OK = "Contabilizzato"


@pytest.mark.parametrize(
    ("operation", "bank_category", "amount", "expected"),
    [
        ("Stipendio", "Stipendio", 1500.0, ("income", "Stipendio", False)),
        ("Pagamento Visa Debit", "Trasporti", -9.9, ("expense", "Trasporti", False)),
        ("Pagamento Bancomat", "Categoria ignota", -9.9, ("expense", None, True)),
        ("Compravendita Titoli", None, -500.0, ("investment", None, False)),
        ("Imposta bollo dossier titoli", None, -2.0, ("expense", "Imposte e commissioni", False)),
        ("Sconto Canone Mensile", "Rimborsi", 3.95, ("expense", "Imposte e commissioni", False)),
        ("Bonifico SEPA Italia", "Altre spese", -100.0, ("expense", "Altro", True)),
        ("Bonifico Istantaneo", "Rimborsi", 10.0, ("income", "Rimborsi e bonus", True)),
        ("Versamento Contanti presso ATM", "Altre Entrate", 50.0, ("transfer", None, True)),
    ],
)
def test_fineco_classification(tmp_path, operation, bank_category, amount, expected):
    path = fineco_file(tmp_path / "f.xlsx", [("2026-03-01", amount, operation, bank_category, OK)])
    [row] = read_file(path).rows
    assert (row.kind, row.category_name, row.needs_review) == expected


def test_fineco_amounts_balance_and_pending_rows(tmp_path):
    path = fineco_file(
        tmp_path / "f.xlsx",
        [
            ("2026-03-02", -0.29, "Pagamento Visa Debit", "Trasporti", OK),
            ("2026-03-03", -5.0, "Pagamento Visa Debit", "Trasporti", "Autorizzato"),
        ],
        final_balance="1.234,56",
    )
    parsed = read_file(path)
    assert (parsed.bank, parsed.final_balance_cents, parsed.skipped) == ("Fineco", 123456, 1)
    [row] = parsed.rows
    assert (row.booking_date, row.amount_cents) == (date(2026, 3, 2), -29)


@pytest.mark.parametrize(
    ("fields", "expected"),
    [
        ({"category": "TRADING", "type": "BUY", "amount": "-100.00", "fee": "-1.00"},
         (-10100, "investment", None, False)),
        ({"category": "CASH", "type": "FINAL_MATURITY", "amount": "100.00", "tax": "-0.50"},
         (9950, "investment", None, False)),
        ({"category": "CASH", "type": "DIVIDEND", "amount": "10.00", "tax": "-2.60"},
         (740, "investment_income", "Dividendi", False)),
        ({"category": "CASH", "type": "INTEREST_PAYMENT", "asset_class": "BOND", "amount": "5.00"},
         (500, "investment_income", "Cedole", False)),
        ({"category": "CASH", "type": "TRANSFER_INSTANT_OUTBOUND", "amount": "-20.000000"},
         (-2000, "expense", None, True)),
        ({"category": "CASH", "type": "TAX_OPTIMIZATION", "amount": "0.00", "tax": "-1.20"},
         (-120, "adjustment", None, False)),
        ({"category": "CASH", "type": "NUOVO_TIPO", "amount": "1.00"},
         (100, "income", "Altre entrate", True)),
    ],
)
def test_trade_republic_classification(tmp_path, fields, expected):
    path = trade_republic_file(tmp_path / "t.csv", [{"date": "2026-03-01", **fields}])
    [row] = read_file(path).rows
    assert (row.amount_cents, row.kind, row.category_name, row.needs_review) == expected


def test_trade_republic_rows_without_money_are_skipped(tmp_path):
    path = trade_republic_file(
        tmp_path / "t.csv",
        [{"date": "2026-03-01", "category": "CORPORATE_ACTION", "type": "FINAL_MATURITY",
          "currency": ""}],
    )
    parsed = read_file(path)
    assert (parsed.rows, parsed.skipped, parsed.final_balance_cents) == ([], 1, None)


@pytest.mark.parametrize("name", ["a.csv", "a.xlsx", "a.txt"])
def test_unknown_or_broken_files_are_refused(tmp_path, name):
    (tmp_path / name).write_text("a;b\n1;2\n", encoding="utf-8")
    with pytest.raises(ValidationError):
        read_file(tmp_path / name)
