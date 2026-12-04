from datetime import date

import pytest

from pfm.domain.errors import ValidationError
from pfm.domain.models import Account


def by_name(categories, name):
    return next(c for c in categories.get_all(include_archived=True) if c.name == name)


def test_default_categories(categories):
    kinds = [c.kind for c in categories.get_all()]
    assert (kinds.count("expense"), kinds.count("income"), kinds.count("investment_income")) == (11, 4, 3)


def test_create_subcategory(categories):
    house = by_name(categories, "Casa")
    child = categories.get(categories.create("Affitto", "expense", house.id))
    assert child.parent_id == house.id


def test_two_levels_only_and_same_group(categories):
    house = by_name(categories, "Casa")
    child_id = categories.create("Affitto", "expense", house.id)
    with pytest.raises(ValidationError):
        categories.create("Terzo livello", "expense", child_id)
    with pytest.raises(ValidationError):
        categories.create("Gruppo sbagliato", "income", house.id)


def test_names_are_unique_only_among_siblings(categories):
    with pytest.raises(ValidationError):
        categories.create("casa", "expense")
    with pytest.raises(ValidationError):
        categories.rename(by_name(categories, "Utenze").id, "CASA")
    categories.create("Altro", "expense", by_name(categories, "Casa").id)
    categories.create("Casa", "income")
    categories.rename(by_name(categories, "Utenze").id, "utenze")  # solo maiuscole


def test_archive_takes_children_and_restore_needs_parent_first(categories):
    house = by_name(categories, "Casa")
    child_id = categories.create("Affitto", "expense", house.id)
    categories.archive(house.id)
    assert categories.get(child_id).archived
    with pytest.raises(ValidationError):
        categories.restore(child_id)
    categories.restore(house.id)
    categories.restore(child_id)
    assert not categories.get(child_id).archived


def test_delete_only_when_unused(categories, accounts, connection):
    house = by_name(categories, "Casa")
    child_id = categories.create("Affitto", "expense", house.id)
    with pytest.raises(ValidationError):
        categories.delete(house.id)

    account_id = accounts.save(Account("Prova", "cash", date(2026, 1, 1)))
    connection.execute(
        "INSERT INTO transactions (account_id, booking_date, amount_cents, kind, category_id) "
        "VALUES (?, '2026-01-02', -100, 'expense', ?)",
        (account_id, child_id),
    )
    with pytest.raises(ValidationError):
        categories.delete(child_id)

    categories.delete(by_name(categories, "Salute").id)
    assert "Salute" not in [c.name for c in categories.get_all()]
