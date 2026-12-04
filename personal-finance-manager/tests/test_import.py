from datetime import date

import pytest

from pfm.domain.errors import ValidationError
from pfm.importing.reader import read_file
from samples import fineco_file

START = date(2026, 1, 1)
OK = "Contabilizzato"
ROWS = [
    ("2025-12-30", -999.0, "Pagamento Visa Debit", "Trasporti", OK),  # troppo vecchia
    ("2026-01-10", 1500.0, "Stipendio", "Stipendio", OK),
    ("2026-01-11", -1.5, "Pagamento Bancomat", "Trasporti", OK),
    ("2026-01-11", -1.5, "Pagamento Bancomat", "Trasporti", OK),  # identica: è legittima
]


@pytest.fixture
def source(tmp_path):
    return fineco_file(tmp_path / "f.xlsx", ROWS)


def run(importing, source, account_id=None, balance=100000, name="Fineco"):
    parsed = read_file(source)
    plan = importing.plan(parsed, account_id, START)
    return plan, importing.execute(plan, parsed, source, balance, name)


def test_creates_account_with_computed_opening_balance(importing, accounts, transactions,
                                                       source, backups):
    plan, account_id = run(importing, source)
    assert (len(plan.rows), plan.older, plan.duplicates) == (3, 1, 0)
    account = accounts.get(account_id)
    assert (account.name, account.institution, account.opening_date) == ("Fineco", "Fineco", START)
    assert account.opening_balance_cents == 100000 - (150000 - 300)
    assert transactions.balance(account_id) == 100000
    assert backups == [True]
    categories = [m.category_name for m in transactions.search()]
    assert categories == ["Trasporti", "Trasporti", "Stipendio"]


def test_importing_twice_adds_nothing(importing, source):
    _, account_id = run(importing, source)
    plan = importing.plan(read_file(source), account_id, START)
    assert (plan.rows, plan.duplicates, plan.sets_opening) == ([], 3, False)
    with pytest.raises(ValidationError):
        importing.execute(plan, read_file(source), source, None)


def test_newer_file_adds_only_the_new_rows(importing, transactions, source, tmp_path):
    _, account_id = run(importing, source)
    newer = fineco_file(
        tmp_path / "g.xlsx",
        [*ROWS, ("2026-01-11", -1.5, "Pagamento Bancomat", "Trasporti", OK),
         ("2026-02-01", -10.0, "Pagamento Visa Debit", "Trasporti", OK)],
    )
    parsed = read_file(newer)
    plan = importing.plan(parsed, account_id, START)
    assert (len(plan.rows), plan.duplicates) == (2, 3)
    assert importing.balance_after(plan) == 100000 - 1150
    importing.execute(plan, parsed, newer, None)
    assert transactions.balance(account_id) == 100000 - 1150


def test_empty_existing_account_receives_opening_balance(importing, accounts, transactions,
                                                         source):
    from pfm.domain.models import Account

    existing = accounts.save(Account("Mio", "checking", date(2026, 6, 1), 5))
    _, account_id = run(importing, source, account_id=existing)
    assert account_id == existing and len(accounts.get_all()) == 1
    assert accounts.get(existing).opening_date == START
    assert transactions.balance(existing) == 100000


def test_missing_balance_or_duplicate_name_writes_nothing(importing, accounts, transactions,
                                                          source):
    from pfm.domain.models import Account

    with pytest.raises(ValidationError):
        run(importing, source, balance=None)
    accounts.save(Account("Fineco", "checking", START))
    with pytest.raises(ValidationError):
        run(importing, source)
    assert len(accounts.get_all()) == 1
    assert transactions.search() == [] and importing.history() == []


def test_failure_in_the_middle_writes_nothing(importing, accounts, transactions, source,
                                              monkeypatch):
    calls = []
    original = importing.transactions.add_imported

    def fail_on_second(*args):
        calls.append(True)
        if len(calls) == 2:
            raise RuntimeError("guasto simulato")
        original(*args)

    monkeypatch.setattr(importing.transactions, "add_imported", fail_on_second)
    with pytest.raises(RuntimeError):
        run(importing, source)
    assert accounts.get_all() == [] and transactions.search() == []


def test_undo_then_import_again(importing, accounts, transactions, source):
    _, account_id = run(importing, source)
    [batch] = importing.history()
    importing.undo(batch["id"])
    assert transactions.search() == [] and importing.history() == []
    run(importing, source, account_id=account_id)
    assert len(transactions.search()) == 3
    assert transactions.balance(account_id) == 100000


def test_correcting_kind_and_category(importing, transactions, categories, source):
    run(importing, source)
    ids = [m.id for m in transactions.search(text="bancomat")]
    transactions.set_kind(ids, "transfer")
    assert {(m.kind, m.category_name) for m in transactions.search(kind="transfer")} == {
        ("transfer", "")
    }
    salary = next(c for c in categories.get_all() if c.name == "Stipendio")
    transactions.set_category(ids, salary.id)
    assert len(transactions.search(kind="income")) == 3
    assert transactions.search(only_review=True) == []
    with pytest.raises(ValidationError):
        categories.delete(salary.id)
