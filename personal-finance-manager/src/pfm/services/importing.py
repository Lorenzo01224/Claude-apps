"""Importazione: prima si prepara un piano (anteprima), poi lo si esegue."""

import hashlib
from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass, replace
from datetime import date
from pathlib import Path

from pfm.db.transaction import atomic
from pfm.domain.errors import ValidationError
from pfm.domain.models import Account
from pfm.importing.rows import ParsedFile, ParsedRow
from pfm.repositories.categories import CategoryRepository
from pfm.repositories.transactions import TransactionRepository
from pfm.services.accounts import AccountService


@dataclass(frozen=True)
class ImportPlan:
    rows: list[ParsedRow]  # i movimenti che verranno scritti
    from_date: date
    older: int  # esclusi perché precedenti alla data scelta
    duplicates: int  # esclusi perché già presenti
    skipped: int  # senza effetto sul denaro o non contabilizzati
    account_id: int | None  # None = nuovo conto
    sets_opening: bool  # il saldo iniziale verrà calcolato da questa importazione

    @property
    def total_cents(self) -> int:
        return sum(row.amount_cents for row in self.rows)


class ImportService:
    def __init__(
        self,
        accounts: AccountService,
        transactions: TransactionRepository,
        categories: CategoryRepository,
        backup: Callable[[], object],
    ) -> None:
        self.accounts = accounts
        self.transactions = transactions
        self.categories = categories
        self.backup = backup

    def plan(self, parsed: ParsedFile, account_id: int | None, from_date: date) -> ImportPlan:
        recent = [row for row in parsed.rows if row.booking_date >= from_date]
        known_ids: set[str] = set()
        known = Counter()
        sets_opening = account_id is None
        if account_id is not None:
            known_ids = self.transactions.external_ids(account_id)
            known.update(self.transactions.fingerprint_counts(account_id))
            sets_opening = not self.transactions.has_any(account_id)

        new_rows = []
        for row in recent:
            if row.external_id:
                if row.external_id in known_ids:
                    continue
                known_ids.add(row.external_id)
            elif known[row.fingerprint] > 0:
                # Due righe identiche nel file sono legittime: si scartano solo
                # tante righe quante ne sono già nel database.
                known[row.fingerprint] -= 1
                continue
            new_rows.append(row)

        return ImportPlan(
            rows=new_rows,
            from_date=from_date,
            older=len(parsed.rows) - len(recent),
            duplicates=len(recent) - len(new_rows),
            skipped=parsed.skipped,
            account_id=account_id,
            sets_opening=sets_opening,
        )

    def opening_balance(self, plan: ImportPlan, current_balance_cents: int) -> int:
        """Saldo di partenza = saldo di oggi meno tutto ciò che è successo dopo."""
        return current_balance_cents - plan.total_cents

    def balance_after(self, plan: ImportPlan) -> int:
        """Per un conto che ha già movimenti: quale saldo risulterà."""
        account = self.accounts.get(plan.account_id)
        added = sum(r.amount_cents for r in plan.rows if r.booking_date >= account.opening_date)
        return self.transactions.balance(account.id) + added

    def execute(
        self,
        plan: ImportPlan,
        parsed: ParsedFile,
        source: Path,
        current_balance_cents: int | None,
        new_account_name: str = "",
    ) -> int:
        """Scrive il piano nel database e restituisce l'id del conto."""
        if not plan.rows:
            raise ValidationError("Non c'è nulla di nuovo da importare.")
        if plan.sets_opening and current_balance_cents is None:
            raise ValidationError("Scrivi il saldo attuale del conto.")
        digest = hashlib.sha256(source.read_bytes()).hexdigest()
        categories = self._category_ids()
        self.backup()

        with atomic(self.transactions.connection):
            account_id = plan.account_id
            if plan.sets_opening:
                opening = self.opening_balance(plan, current_balance_cents)
                if account_id is None:
                    account = Account(
                        new_account_name, parsed.account_type, plan.from_date, opening,
                        institution=parsed.bank,
                    )
                else:
                    account = replace(
                        self.accounts.get(account_id),
                        opening_date=plan.from_date,
                        opening_balance_cents=opening,
                    )
                account_id = self.accounts.save(account)
            batch_id = self.transactions.add_batch(account_id, source.name, digest)
            for row in plan.rows:
                category_id = categories.get((row.category_name, row.kind))
                self.transactions.add_imported(account_id, batch_id, category_id, row)
        return account_id

    def history(self):
        return self.transactions.batches()

    def undo(self, batch_id: int) -> None:
        """Elimina i movimenti di un'importazione (il conto resta)."""
        self.backup()
        with atomic(self.transactions.connection):
            self.transactions.delete_batch(batch_id)

    def _category_ids(self) -> dict[tuple[str, str], int]:
        return {
            (c.name, c.kind): c.id
            for c in self.categories.all()
            if not c.archived and c.parent_id is None
        }
