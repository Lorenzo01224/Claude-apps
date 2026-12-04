from collections.abc import Callable

from PySide6.QtCore import Qt
from PySide6.QtWidgets import (
    QAbstractItemView, QCheckBox, QHBoxLayout, QHeaderView, QLabel, QPushButton,
    QTableWidget, QTableWidgetItem, QVBoxLayout, QWidget,
)

from pfm.domain.models import ACCOUNT_TYPES, Account
from pfm.domain.money import format_euro
from pfm.services.accounts import AccountService
from pfm.ui.dialogs.account_dialog import AccountDialog
from pfm.ui.helpers import confirm, try_action

COLUMNS = ["Nome", "Banca", "Tipo", "Saldo attuale", "Saldo iniziale", "Dal", "Stato"]


class AccountsPage(QWidget):
    def __init__(
        self, service: AccountService, balance: Callable[[int], int], parent=None
    ) -> None:
        super().__init__(parent)
        self.service = service
        self.balance = balance
        self.accounts: list[Account] = []

        self.table = QTableWidget(0, len(COLUMNS))
        self.table.setHorizontalHeaderLabels(COLUMNS)
        self.table.setEditTriggers(QAbstractItemView.EditTrigger.NoEditTriggers)
        self.table.setSelectionBehavior(QAbstractItemView.SelectionBehavior.SelectRows)
        self.table.setSelectionMode(QAbstractItemView.SelectionMode.SingleSelection)
        self.table.verticalHeader().setVisible(False)
        self.table.horizontalHeader().setSectionResizeMode(QHeaderView.ResizeMode.Stretch)
        self.table.itemSelectionChanged.connect(self._update_buttons)
        self.table.doubleClicked.connect(self.edit)

        self.new_button = QPushButton("Nuovo conto")
        self.edit_button = QPushButton("Modifica")
        self.archive_button = QPushButton("Archivia")
        self.delete_button = QPushButton("Elimina")
        self.new_button.clicked.connect(self.new)
        self.edit_button.clicked.connect(self.edit)
        self.archive_button.clicked.connect(self.toggle_archived)
        self.delete_button.clicked.connect(self.delete)
        self.show_archived = QCheckBox("Mostra archiviati")
        self.show_archived.toggled.connect(self.refresh)

        toolbar = QHBoxLayout()
        for button in (self.new_button, self.edit_button, self.archive_button, self.delete_button):
            toolbar.addWidget(button)
        toolbar.addStretch()
        toolbar.addWidget(self.show_archived)

        self.empty_hint = QLabel("Non hai ancora conti: premi «Nuovo conto» per iniziare.")

        layout = QVBoxLayout(self)
        layout.addLayout(toolbar)
        layout.addWidget(self.empty_hint)
        layout.addWidget(self.table)
        self.refresh()

    def refresh(self) -> None:
        self.accounts = self.service.get_all(self.show_archived.isChecked())
        self.table.clearSelection()
        self.table.setRowCount(len(self.accounts))
        for row, account in enumerate(self.accounts):
            values = [
                account.name,
                account.institution,
                ACCOUNT_TYPES[account.account_type],
                format_euro(self.balance(account.id)),
                format_euro(account.opening_balance_cents),
                account.opening_date.strftime("%d/%m/%Y"),
                "Archiviato" if account.archived else "Attivo",
            ]
            for column, value in enumerate(values):
                item = QTableWidgetItem(value)
                if column in (3, 4):
                    item.setTextAlignment(
                        Qt.AlignmentFlag.AlignRight | Qt.AlignmentFlag.AlignVCenter
                    )
                self.table.setItem(row, column, item)
        self.empty_hint.setVisible(not self.accounts)
        self._update_buttons()

    def selected(self) -> Account | None:
        rows = self.table.selectionModel().selectedRows()
        return self.accounts[rows[0].row()] if rows else None

    def new(self) -> None:
        if AccountDialog(self.service, parent=self).exec():
            self.refresh()

    def edit(self) -> None:
        account = self.selected()
        if account and AccountDialog(self.service, account, parent=self).exec():
            self.refresh()

    def toggle_archived(self) -> None:
        account = self.selected()
        if account:
            try_action(self, lambda: self.service.set_archived(account.id, not account.archived))
            self.refresh()

    def delete(self) -> None:
        account = self.selected()
        if account and confirm(self, f"Eliminare definitivamente il conto «{account.name}»?"):
            try_action(self, lambda: self.service.delete(account.id))
            self.refresh()

    def _update_buttons(self) -> None:
        account = self.selected()
        for button in (self.edit_button, self.archive_button, self.delete_button):
            button.setEnabled(account is not None)
        self.archive_button.setText("Ripristina" if account and account.archived else "Archivia")
