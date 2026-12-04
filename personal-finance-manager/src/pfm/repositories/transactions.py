import json
import sqlite3
from datetime import date

from pfm.domain.models import Movement
from pfm.importing.rows import ParsedRow


class TransactionRepository:
    def __init__(self, connection: sqlite3.Connection) -> None:
        self.connection = connection

    def add_imported(self, account_id: int, batch_id: int, category_id: int | None,
                     row: ParsedRow) -> None:
        self.connection.execute(
            "INSERT INTO transactions (account_id, booking_date, value_date, amount_cents, "
            "kind, category_id, description, counterparty, original_amount, original_currency, "
            "source, import_batch_id, external_id, fingerprint, raw_data_json, needs_review) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'import', ?, ?, ?, ?, ?)",
            (
                account_id,
                row.booking_date.isoformat(),
                row.value_date.isoformat() if row.value_date else None,
                row.amount_cents,
                row.kind,
                category_id,
                row.description,
                row.counterparty,
                row.original_amount,
                row.original_currency,
                batch_id,
                row.external_id,
                row.fingerprint,
                json.dumps(row.raw, ensure_ascii=False, default=str),
                int(row.needs_review),
            ),
        )

    def external_ids(self, account_id: int) -> set[str]:
        rows = self.connection.execute(
            "SELECT external_id FROM transactions "
            "WHERE account_id = ? AND external_id IS NOT NULL",
            (account_id,),
        )
        return {row[0] for row in rows}

    def fingerprint_counts(self, account_id: int) -> dict[str, int]:
        rows = self.connection.execute(
            "SELECT fingerprint, COUNT(*) FROM transactions "
            "WHERE account_id = ? AND fingerprint IS NOT NULL GROUP BY fingerprint",
            (account_id,),
        )
        return dict(rows.fetchall())

    def has_any(self, account_id: int) -> bool:
        row = self.connection.execute(
            "SELECT EXISTS (SELECT 1 FROM transactions WHERE account_id = ?)", (account_id,)
        ).fetchone()
        return bool(row[0])

    def balance(self, account_id: int) -> int:
        """Saldo iniziale più i movimenti dalla data del saldo iniziale in poi."""
        return self.connection.execute(
            "SELECT a.opening_balance_cents + IFNULL(SUM(t.amount_cents), 0) "
            "FROM accounts a LEFT JOIN transactions t ON t.account_id = a.id "
            "AND t.booking_date >= a.opening_date AND t.deleted_at IS NULL "
            "WHERE a.id = ?",
            (account_id,),
        ).fetchone()[0]

    def movements(self, account_id: int | None = None) -> list[Movement]:
        rows = self.connection.execute(
            "SELECT t.id, a.name AS account_name, t.booking_date, t.amount_cents, t.kind, "
            "CASE WHEN p.name IS NULL THEN IFNULL(c.name, '') "
            "     ELSE p.name || ' > ' || c.name END AS category_name, "
            "t.description, t.needs_review "
            "FROM transactions t JOIN accounts a ON a.id = t.account_id "
            "LEFT JOIN categories c ON c.id = t.category_id "
            "LEFT JOIN categories p ON p.id = c.parent_id "
            "WHERE t.deleted_at IS NULL AND (? IS NULL OR t.account_id = ?) "
            "ORDER BY t.booking_date DESC, t.id DESC",
            (account_id, account_id),
        )
        return [
            Movement(
                id=row["id"],
                account_name=row["account_name"],
                booking_date=date.fromisoformat(row["booking_date"]),
                amount_cents=row["amount_cents"],
                kind=row["kind"],
                category_name=row["category_name"],
                description=row["description"],
                needs_review=bool(row["needs_review"]),
            )
            for row in rows
        ]

    def set_kind(self, transaction_id: int, kind: str) -> None:
        # La categoria resta solo se appartiene allo stesso tipo.
        self.connection.execute(
            "UPDATE transactions SET kind = ?, needs_review = 0, "
            "category_id = (SELECT id FROM categories "
            "               WHERE id = transactions.category_id AND kind = ?), "
            "updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (kind, kind, transaction_id),
        )

    def set_category(self, transaction_id: int, category_id: int, kind: str) -> None:
        self.connection.execute(
            "UPDATE transactions SET category_id = ?, kind = ?, needs_review = 0, "
            "updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (category_id, kind, transaction_id),
        )

    def mark_reviewed(self, transaction_id: int) -> None:
        self.connection.execute(
            "UPDATE transactions SET needs_review = 0, updated_at = CURRENT_TIMESTAMP "
            "WHERE id = ?",
            (transaction_id,),
        )

    # Importazioni

    def add_batch(self, account_id: int, file_name: str, file_sha256: str) -> int:
        return self.connection.execute(
            "INSERT INTO import_batches (account_id, file_name, file_sha256) VALUES (?, ?, ?)",
            (account_id, file_name, file_sha256),
        ).lastrowid

    def batches(self) -> list[sqlite3.Row]:
        return self.connection.execute(
            "SELECT b.id, b.file_name, b.imported_at, a.name AS account_name, "
            "COUNT(t.id) AS movements FROM import_batches b "
            "JOIN accounts a ON a.id = b.account_id "
            "LEFT JOIN transactions t ON t.import_batch_id = b.id "
            "GROUP BY b.id ORDER BY b.id DESC"
        ).fetchall()

    def delete_batch(self, batch_id: int) -> None:
        self.connection.execute("DELETE FROM transactions WHERE import_batch_id = ?", (batch_id,))
        self.connection.execute("DELETE FROM import_batches WHERE id = ?", (batch_id,))
