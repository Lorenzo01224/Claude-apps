from dataclasses import replace

from pfm.domain.errors import ValidationError
from pfm.domain.models import ACCOUNT_TYPES, Account
from pfm.repositories.accounts import AccountRepository
from pfm.services.names import clean_name, ensure_free


class AccountService:
    def __init__(self, repository: AccountRepository) -> None:
        self.repository = repository

    def get_all(self, include_archived: bool = False) -> list[Account]:
        return [a for a in self.repository.all() if include_archived or not a.archived]

    def get(self, account_id: int) -> Account:
        return self._existing(account_id)

    def save(self, account: Account) -> int:
        """Crea il conto (se non ha id) oppure lo modifica."""
        account = replace(
            account,
            name=clean_name(account.name),
            institution=" ".join(account.institution.split()),
        )
        if account.account_type not in ACCOUNT_TYPES:
            raise ValidationError("Tipo di conto non valido.")
        if account.currency != "EUR":
            raise ValidationError("Per ora sono gestiti solo conti in euro.")
        ensure_free(account.name, (a.name for a in self.repository.all() if a.id != account.id))

        if account.id is None:
            return self.repository.add(account)
        self._existing(account.id)
        self.repository.update(account)
        return account.id

    def set_archived(self, account_id: int, archived: bool) -> None:
        self._existing(account_id)
        self.repository.set_archived(account_id, archived)

    def delete(self, account_id: int) -> None:
        account = self._existing(account_id)
        if self.repository.is_used(account_id):
            raise ValidationError(
                f"«{account.name}» ha già movimenti o importazioni: puoi solo archiviarlo."
            )
        self.repository.delete(account_id)

    def _existing(self, account_id: int) -> Account:
        account = self.repository.get(account_id)
        if account is None:
            raise ValidationError("Il conto non esiste più.")
        return account
