from dataclasses import replace
from datetime import date

import pytest

from pfm.domain.errors import ValidationError
from pfm.domain.models import Account


def new_account(name="Conto prova", **changes):
    return replace(Account(name, "checking", date(2026, 1, 1), 10050), **changes)


def test_create_and_read_back(accounts):
    account_id = accounts.save(new_account("  Conto   prova ", institution="Banca X"))
    [saved] = accounts.get_all()
    assert saved == new_account(id=account_id, institution="Banca X")


def test_edit(accounts):
    account_id = accounts.save(new_account())
    accounts.save(new_account("Nuovo nome", id=account_id, opening_balance_cents=-1))
    [saved] = accounts.get_all()
    assert (saved.name, saved.opening_balance_cents) == ("Nuovo nome", -1)


@pytest.mark.parametrize(
    "bad",
    [new_account("   "), new_account(account_type="boh"), new_account(currency="USD")],
)
def test_invalid_accounts_are_refused(accounts, bad):
    with pytest.raises(ValidationError):
        accounts.save(bad)
    assert accounts.get_all(include_archived=True) == []


def test_same_name_with_different_case_is_refused_even_if_archived(accounts):
    account_id = accounts.save(new_account("Città"))
    accounts.set_archived(account_id, True)
    with pytest.raises(ValidationError):
        accounts.save(new_account("CITTÀ"))


def test_archive_and_restore(accounts):
    account_id = accounts.save(new_account())
    accounts.set_archived(account_id, True)
    assert accounts.get_all() == []
    assert accounts.get_all(include_archived=True)[0].archived
    accounts.set_archived(account_id, False)
    assert len(accounts.get_all()) == 1


def test_unused_account_can_be_deleted(accounts):
    accounts.delete(accounts.save(new_account()))
    assert accounts.get_all(include_archived=True) == []


def test_used_account_cannot_be_deleted_even_if_movement_was_removed(accounts, connection):
    account_id = accounts.save(new_account())
    connection.execute(
        "INSERT INTO transactions (account_id, booking_date, amount_cents, kind, deleted_at) "
        "VALUES (?, '2026-01-02', -100, 'expense', '2026-01-03')",
        (account_id,),
    )
    with pytest.raises(ValidationError):
        accounts.delete(account_id)
    assert len(accounts.get_all()) == 1
