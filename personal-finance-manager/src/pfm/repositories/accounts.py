import sqlite3
from datetime import date

from pfm.domain.models import Account


def _to_account(row: sqlite3.Row) -> Account:
    return Account(
        id=row["id"],
        name=row["name"],
        institution=row["institution"] or "",
        account_type=row["account_type"],
        currency=row["currency"],
        opening_balance_cents=row["opening_balance_cents"],
        opening_date=date.fromisoformat(row["opening_date"]),
        archived=bool(row["archived"]),
    )


class AccountRepository:
    def __init__(self, connection: sqlite3.Connection) -> None:
        self.connection = connection

    def all(self) -> list[Account]:
        rows = self.connection.execute("SELECT * FROM accounts ORDER BY archived, id")
        return [_to_account(row) for row in rows]

    def get(self, account_id: int) -> Account | None:
        row = self.connection.execute(
            "SELECT * FROM accounts WHERE id = ?", (account_id,)
        ).fetchone()
        return _to_account(row) if row else None

    def add(self, account: Account) -> int:
        # I «?» passano i valori separati dalla query: niente SQL injection.
        cursor = self.connection.execute(
            "INSERT INTO accounts (name, institution, account_type, currency, "
            "opening_balance_cents, opening_date) VALUES (?, ?, ?, ?, ?, ?)",
            self._values(account),
        )
        return cursor.lastrowid

    def update(self, account: Account) -> None:
        self.connection.execute(
            "UPDATE accounts SET name = ?, institution = ?, account_type = ?, "
            "currency = ?, opening_balance_cents = ?, opening_date = ? WHERE id = ?",
            (*self._values(account), account.id),
        )

    def set_archived(self, account_id: int, archived: bool) -> None:
        self.connection.execute(
            "UPDATE accounts SET archived = ? WHERE id = ?", (int(archived), account_id)
        )

    def is_used(self, account_id: int) -> bool:
        """Vero se esistono movimenti (anche eliminati) o importazioni."""
        row = self.connection.execute(
            "SELECT EXISTS (SELECT 1 FROM transactions WHERE account_id = ?) "
            "OR EXISTS (SELECT 1 FROM import_batches WHERE account_id = ?)",
            (account_id, account_id),
        ).fetchone()
        return bool(row[0])

    def delete(self, account_id: int) -> None:
        self.connection.execute("DELETE FROM accounts WHERE id = ?", (account_id,))

    @staticmethod
    def _values(account: Account) -> tuple:
        return (
            account.name,
            account.institution or None,
            account.account_type,
            account.currency,
            account.opening_balance_cents,
            account.opening_date.isoformat(),
        )
