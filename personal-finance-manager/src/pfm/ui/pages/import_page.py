"""Importazione di un file: scelta, anteprima, conferma, annullamento."""

from datetime import date
from pathlib import Path

from PySide6.QtCore import QDate
from PySide6.QtWidgets import (
    QAbstractItemView, QComboBox, QDateEdit, QFileDialog, QFormLayout, QHBoxLayout,
    QHeaderView, QLabel, QLineEdit, QMessageBox, QPushButton, QTableWidget,
    QTableWidgetItem, QVBoxLayout, QWidget,
)

from pfm.domain.errors import ValidationError
from pfm.domain.models import KINDS
from pfm.domain.money import format_euro, parse_euro
from pfm.importing.reader import read_file
from pfm.importing.rows import ParsedFile
from pfm.services.accounts import AccountService
from pfm.services.importing import ImportPlan, ImportService
from pfm.ui.helpers import confirm, try_action


def _table(columns: list[str], stretch: int) -> QTableWidget:
    table = QTableWidget(0, len(columns))
    table.setHorizontalHeaderLabels(columns)
    table.setEditTriggers(QAbstractItemView.EditTrigger.NoEditTriggers)
    table.setSelectionBehavior(QAbstractItemView.SelectionBehavior.SelectRows)
    table.verticalHeader().setVisible(False)
    table.horizontalHeader().setSectionResizeMode(stretch, QHeaderView.ResizeMode.Stretch)
    return table


def _fill(table: QTableWidget, rows: list[list[str]]) -> None:
    table.setRowCount(len(rows))
    for r, values in enumerate(rows):
        for c, value in enumerate(values):
            table.setItem(r, c, QTableWidgetItem(value))


class ImportPage(QWidget):
    def __init__(self, service: ImportService, accounts: AccountService, parent=None) -> None:
        super().__init__(parent)
        self.service = service
        self.accounts = accounts
        self.parsed: ParsedFile | None = None
        self.path: Path | None = None
        self.plan: ImportPlan | None = None

        self.choose_button = QPushButton("Scegli il file della banca...")
        self.choose_button.clicked.connect(self.choose_file)
        self.file_label = QLabel("Fineco (.xlsx) o Trade Republic (.csv), così come li scarichi.")

        self.account = QComboBox()
        self.name = QLineEdit()
        year_start = QDate(date.today().year, 1, 1)
        self.from_date = QDateEdit(year_start)
        self.from_date.setDisplayFormat("dd/MM/yyyy")
        self.from_date.setCalendarPopup(True)
        self.balance = QLineEdit()
        self.balance.setPlaceholderText("Il saldo che vedi oggi nell'app della banca")
        self.account.currentIndexChanged.connect(self._account_changed)
        self.from_date.dateChanged.connect(self.update_preview)
        self.balance.textChanged.connect(self.update_preview)

        self.form_widget = QWidget()
        form = QFormLayout(self.form_widget)
        form.setContentsMargins(0, 0, 0, 0)
        form.addRow("Conto", self.account)
        form.addRow("Nome del nuovo conto", self.name)
        form.addRow("Importa i movimenti dal", self.from_date)
        form.addRow("Saldo attuale (€)", self.balance)

        self.summary = QLabel()
        self.summary.setWordWrap(True)
        self.preview = _table(["Data", "Descrizione", "Importo", "Tipo", "Categoria", "Controllo"], 1)
        self.import_button = QPushButton("Importa")
        self.import_button.clicked.connect(self.run_import)

        self.history = _table(["Quando (UTC)", "File", "Conto", "Movimenti"], 1)
        self.history.setMaximumHeight(140)
        self.history.setSelectionMode(QAbstractItemView.SelectionMode.SingleSelection)
        self.history.itemSelectionChanged.connect(self._update_undo)
        self.undo_button = QPushButton("Annulla l'importazione selezionata")
        self.undo_button.clicked.connect(self.undo)
        self.batch_ids: list[int] = []

        top = QHBoxLayout()
        top.addWidget(self.choose_button)
        top.addWidget(self.file_label)
        top.addStretch()
        layout = QVBoxLayout(self)
        layout.addLayout(top)
        layout.addWidget(self.form_widget)
        layout.addWidget(self.summary)
        layout.addWidget(self.preview)
        layout.addWidget(self.import_button)
        layout.addWidget(QLabel("Importazioni fatte"))
        layout.addWidget(self.history)
        layout.addWidget(self.undo_button)
        self._show_form(False)
        self.refresh()

    def choose_file(self) -> None:
        chosen, _ = QFileDialog.getOpenFileName(
            self, "Scegli il file della banca", "", "Estratti (*.xlsx *.csv)"
        )
        if chosen:
            self.load(Path(chosen))

    def load(self, path: Path) -> None:
        if not try_action(self, lambda: setattr(self, "parsed", read_file(path))):
            return
        self.path = path
        self.file_label.setText(f"{path.name}: riconosciuto come {self.parsed.bank}")
        self.name.setText(self.parsed.bank)
        final = self.parsed.final_balance_cents
        self.balance.setText("" if final is None else format_euro(final, symbol=False))
        self._show_form(True)
        self._fill_accounts(prefer_name=self.parsed.bank)

    def refresh(self) -> None:
        batches = self.service.history()
        self.batch_ids = [b["id"] for b in batches]
        self.history.clearSelection()
        _fill(
            self.history,
            [[b["imported_at"], b["file_name"], b["account_name"], str(b["movements"])]
             for b in batches],
        )
        self._update_undo()
        if self.parsed:
            self._fill_accounts(keep=self.account.currentData())

    def _fill_accounts(self, prefer_name: str = "", keep: int | None = None) -> None:
        self.account.blockSignals(True)
        self.account.clear()
        self.account.addItem("Nuovo conto", None)
        for account in self.accounts.get_all():
            self.account.addItem(account.name, account.id)
            if account.name.casefold() == prefer_name.casefold():
                keep = account.id
        self.account.setCurrentIndex(max(0, self.account.findData(keep)))
        self.account.blockSignals(False)
        self._account_changed()

    def _account_changed(self) -> None:
        account_id = self.account.currentData()
        self.name.setEnabled(account_id is None)
        if account_id is not None and self.service.transactions.has_any(account_id):
            start = self.accounts.get(account_id).opening_date
            self.from_date.setDate(QDate(start.year, start.month, start.day))
        self.update_preview()

    def update_preview(self) -> None:
        if not self.parsed:
            return
        self.plan = self.service.plan(
            self.parsed, self.account.currentData(), self.from_date.date().toPython()
        )
        plan = self.plan
        review = sum(row.needs_review for row in plan.rows)
        lines = [
            f"Da importare: {len(plan.rows)} ({review} da controllare). "
            f"Esclusi: {plan.older} precedenti alla data, {plan.duplicates} già presenti, "
            f"{plan.skipped} senza effetto sul denaro o non contabilizzati.",
            self._balance_text(plan),
        ]
        self.summary.setText("\n".join(lines))
        _fill(
            self.preview,
            [
                [
                    row.booking_date.strftime("%d/%m/%Y"),
                    row.description,
                    format_euro(row.amount_cents),
                    KINDS[row.kind],
                    row.category_name or "",
                    "Da controllare" if row.needs_review else "",
                ]
                for row in sorted(plan.rows, key=lambda r: r.booking_date, reverse=True)
            ],
        )
        self.import_button.setEnabled(bool(plan.rows))

    def _current_balance(self) -> int | None:
        return parse_euro(self.balance.text()) if self.balance.text().strip() else None

    def _balance_text(self, plan: ImportPlan) -> str:
        try:
            current = self._current_balance()
        except ValidationError as error:
            return str(error)
        start = plan.from_date.strftime("%d/%m/%Y")
        if plan.sets_opening:
            if current is None:
                return "Scrivi il saldo attuale: serve a calcolare il saldo di partenza."
            opening = self.service.opening_balance(plan, current)
            return f"Saldo di partenza calcolato al {start}: {format_euro(opening)}."
        after = self.service.balance_after(plan)
        text = f"Il conto ha già movimenti. Saldo dopo l'importazione: {format_euro(after)}."
        if current is not None and current != after:
            text += f" Differenza rispetto al saldo scritto: {format_euro(current - after)}."
        return text

    def run_import(self) -> None:
        def action() -> None:
            self.service.execute(
                self.plan, self.parsed, self.path, self._current_balance(), self.name.text()
            )

        count = len(self.plan.rows)
        if try_action(self, action):
            QMessageBox.information(
                self, "Importazione completata",
                f"{count} movimenti importati. Controllali nella pagina Movimenti.",
            )
            self.parsed = self.path = self.plan = None
            self._show_form(False)
            self.file_label.setText("Puoi scegliere un altro file.")
            self.refresh()

    def undo(self) -> None:
        rows = self.history.selectionModel().selectedRows()
        if rows and confirm(
            self,
            "Eliminare tutti i movimenti di questa importazione, comprese le correzioni "
            "fatte dopo? Il conto resta.",
        ):
            try_action(self, lambda: self.service.undo(self.batch_ids[rows[0].row()]))
            self.refresh()

    def _show_form(self, visible: bool) -> None:
        for widget in (self.form_widget, self.summary, self.preview, self.import_button):
            widget.setVisible(visible)

    def _update_undo(self) -> None:
        self.undo_button.setEnabled(bool(self.history.selectionModel().selectedRows()))
