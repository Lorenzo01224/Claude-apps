from datetime import date

from PySide6.QtCore import QDate
from PySide6.QtWidgets import (
    QComboBox, QDateEdit, QDialog, QDialogButtonBox, QFormLayout, QLineEdit,
)

from pfm.domain.models import ACCOUNT_TYPES, Account
from pfm.domain.money import format_euro, parse_euro
from pfm.services.accounts import AccountService
from pfm.ui.helpers import try_action


class AccountDialog(QDialog):
    """Crea un conto, o modifica quello passato in `account`."""

    def __init__(self, service: AccountService, account: Account | None = None, parent=None):
        super().__init__(parent)
        self.service = service
        self.account = account
        self.setWindowTitle("Modifica conto" if account else "Nuovo conto")
        self.setMinimumWidth(380)

        self.name = QLineEdit(account.name if account else "")
        self.institution = QLineEdit(account.institution if account else "")
        self.account_type = QComboBox()
        for key, label in ACCOUNT_TYPES.items():
            self.account_type.addItem(label, key)
        if account:
            self.account_type.setCurrentIndex(self.account_type.findData(account.account_type))
        opening = account.opening_balance_cents if account else 0
        self.balance = QLineEdit(format_euro(opening, symbol=False))
        start = account.opening_date if account else date.today()
        self.opening_date = QDateEdit(QDate(start.year, start.month, start.day))
        self.opening_date.setDisplayFormat("dd/MM/yyyy")
        self.opening_date.setCalendarPopup(True)

        buttons = QDialogButtonBox(
            QDialogButtonBox.StandardButton.Save | QDialogButtonBox.StandardButton.Cancel
        )
        buttons.accepted.connect(self.accept)
        buttons.rejected.connect(self.reject)

        form = QFormLayout(self)
        form.addRow("Nome", self.name)
        form.addRow("Banca o istituto", self.institution)
        form.addRow("Tipo", self.account_type)
        form.addRow("Saldo iniziale (€)", self.balance)
        form.addRow("All'inizio del giorno", self.opening_date)
        form.addRow(buttons)

    def accept(self) -> None:
        # La finestra si chiude solo se il salvataggio riesce.
        if try_action(self, self._save):
            super().accept()

    def _save(self) -> None:
        self.service.save(
            Account(
                id=self.account.id if self.account else None,
                name=self.name.text(),
                institution=self.institution.text(),
                account_type=self.account_type.currentData(),
                opening_balance_cents=parse_euro(self.balance.text()),
                opening_date=self.opening_date.date().toPython(),
            )
        )
