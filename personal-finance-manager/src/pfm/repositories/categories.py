import sqlite3

from pfm.domain.models import Category


def _to_category(row: sqlite3.Row) -> Category:
    return Category(
        id=row["id"],
        name=row["name"],
        kind=row["kind"],
        parent_id=row["parent_id"],
        archived=bool(row["archived"]),
    )


class CategoryRepository:
    def __init__(self, connection: sqlite3.Connection) -> None:
        self.connection = connection

    def all(self) -> list[Category]:
        rows = self.connection.execute("SELECT * FROM categories ORDER BY id")
        return [_to_category(row) for row in rows]

    def get(self, category_id: int) -> Category | None:
        row = self.connection.execute(
            "SELECT * FROM categories WHERE id = ?", (category_id,)
        ).fetchone()
        return _to_category(row) if row else None

    def add(self, category: Category) -> int:
        cursor = self.connection.execute(
            "INSERT INTO categories (name, kind, parent_id) VALUES (?, ?, ?)",
            (category.name, category.kind, category.parent_id),
        )
        return cursor.lastrowid

    def rename(self, category_id: int, name: str) -> None:
        self.connection.execute(
            "UPDATE categories SET name = ? WHERE id = ?", (name, category_id)
        )

    def archive_with_children(self, category_id: int) -> None:
        self.connection.execute(
            "UPDATE categories SET archived = 1 WHERE id = ? OR parent_id = ?",
            (category_id, category_id),
        )

    def restore(self, category_id: int) -> None:
        self.connection.execute(
            "UPDATE categories SET archived = 0 WHERE id = ?", (category_id,)
        )

    def is_used(self, category_id: int) -> bool:
        """Vero se ha movimenti (anche eliminati) o sottocategorie."""
        row = self.connection.execute(
            "SELECT EXISTS (SELECT 1 FROM transactions WHERE category_id = ?) "
            "OR EXISTS (SELECT 1 FROM categories WHERE parent_id = ?)",
            (category_id, category_id),
        ).fetchone()
        return bool(row[0])

    def delete(self, category_id: int) -> None:
        self.connection.execute("DELETE FROM categories WHERE id = ?", (category_id,))
