from collections.abc import Iterable

from pfm.db.transaction import atomic
from pfm.domain.errors import ValidationError
from pfm.domain.models import KINDS, Movement
from pfm.repositories.categories import CategoryRepository
from pfm.repositories.transactions import TransactionRepository


class TransactionService:
    def __init__(self, repository: TransactionRepository, categories: CategoryRepository):
        self.repository = repository
        self.categories = categories

    def search(
        self,
        account_id: int | None = None,
        kind: str | None = None,
        text: str = "",
        only_review: bool = False,
    ) -> list[Movement]:
        needle = text.strip().casefold()
        return [
            m
            for m in self.repository.movements(account_id)
            if (kind is None or m.kind == kind)
            and (not only_review or m.needs_review)
            and (not needle or needle in f"{m.description} {m.category_name}".casefold())
        ]

    def balance(self, account_id: int) -> int:
        return self.repository.balance(account_id)

    def set_kind(self, ids: Iterable[int], kind: str) -> None:
        if kind not in KINDS:
            raise ValidationError("Tipo di movimento non valido.")
        with atomic(self.repository.connection):
            for transaction_id in ids:
                self.repository.set_kind(transaction_id, kind)

    def set_category(self, ids: Iterable[int], category_id: int) -> None:
        """Assegna la categoria: il tipo del movimento diventa quello della categoria."""
        category = self.categories.get(category_id)
        if category is None or category.archived:
            raise ValidationError("Categoria non disponibile.")
        with atomic(self.repository.connection):
            for transaction_id in ids:
                self.repository.set_category(transaction_id, category.id, category.kind)

    def mark_reviewed(self, ids: Iterable[int]) -> None:
        with atomic(self.repository.connection):
            for transaction_id in ids:
                self.repository.mark_reviewed(transaction_id)
