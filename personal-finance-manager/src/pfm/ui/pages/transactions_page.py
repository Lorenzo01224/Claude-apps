"""Elenco dei movimenti, con filtri e correzione di tipo e categoria."""

from PySide6.QtCore import QAbstractTableModel, QModelIndex, Qt
from PySide6.QtWidgets import (
    QAbstractItemView, QCheckBox, QComboBox, QHBoxLayout, QHeaderView, QLabel, QLineEdit,
    QPushButton, QTableView, QVBoxLayout, QWidget,
)

from pfm.domain.models import CATEGORY_KINDS, KINDS, Movement
from pfm.domain.money import format_euro
from pfm.services.accounts import AccountService
from pfm.services.categories import CategoryService
from pfm.services.transactions import TransactionService
from pfm.ui.helpers import try_action

COLUMNS = ["Data", "Conto", "Descrizione", "Importo", "Tipo", "Categoria", "Controllo"]


class MovementsModel(QAbstractTableModel):
    """Qt chiede solo le righe visibili: la tabella resta veloce anche con tanti dati."""

    def __init__(self) -> None:
        super().__init__()
        self.movements: list[Movement] = []

    def set_movements(self, movements: list[Movement]) -> None:
        self.beginResetModel()
        self.movements = movements
        self.endResetModel()

    def rowCount(self, parent=QModelIndex()) -> int:
        return 0 if parent.isValid() else len(self.movements)

    def columnCount(self, parent=QModelIndex()) -> int:
        return 0 if parent.isValid() else len(COLUMNS)

    def headerData(self, section, orientation, role=Qt.ItemDataRole.DisplayRole):
        if role == Qt.ItemDataRole.DisplayRole and orientation == Qt.Orientation.Horizontal:
            return COLUMNS[section]
        return None

    def data(self, index, role=Qt.ItemDataRole.DisplayRole):
        movement = self.movements[index.row()]
        column = index.column()
        if role == Qt.ItemDataRole.TextAlignmentRole and column == 3:
            return int(Qt.AlignmentFlag.AlignRight | Qt.AlignmentFlag.AlignVCenter)
        if role == Qt.ItemDataRole.ToolTipRole and column == 2:
            return movement.description
        if role != Qt.ItemDataRole.DisplayRole:
            return None
        return (
            movement.booking_date.strftime("%d/%m/%Y"),
            movement.account_name,
            movement.description,
            ("+" if movement.amount_cents > 0 else "") + format_euro(movement.amount_cents),
            KINDS[movement.kind],
            movement.category_name,
            "Da controllare" if movement.needs_review else "",
        )[column]


class TransactionsPage(QWidget):
    def __init__(
        self,
        service: TransactionService,
        accounts: AccountService,
        categories: CategoryService,
        parent=None,
    ) -> None:
        super().__init__(parent)
        self.service = service
        self.accounts = accounts
        self.categories = categories

        self.account_filter = QComboBox()
        self.kind_filter = QComboBox()
        self.kind_filter.addItem("Tutti i tipi", None)
        for key, label in KINDS.items():
            self.kind_filter.addItem(label, key)
        self.search = QLineEdit()
        self.search.setPlaceholderText("Cerca nella descrizione o nella categoria")
        self.only_review = QCheckBox("Solo da controllare")
        self.account_filter.currentIndexChanged.connect(self.reload)
        self.kind_filter.currentIndexChanged.connect(self.reload)
        self.search.textChanged.connect(self.reload)
        self.only_review.toggled.connect(self.reload)

        self.model = MovementsModel()
        self.table = QTableView()
        self.table.setModel(self.model)
        self.table.setSelectionBehavior(QAbstractItemView.SelectionBehavior.SelectRows)
        self.table.verticalHeader().setVisible(False)
        header = self.table.horizontalHeader()
        header.setSectionResizeMode(2, QHeaderView.ResizeMode.Stretch)
        for column, width in ((0, 90), (1, 110), (3, 110), (4, 110), (5, 150), (6, 110)):
            self.table.setColumnWidth(column, width)
        self.table.selectionModel().selectionChanged.connect(self._update_buttons)

        self.kind_choice = QComboBox()
        for key, label in KINDS.items():
            self.kind_choice.addItem(label, key)
        self.kind_button = QPushButton("Imposta tipo")
        self.category_choice = QComboBox()
        self.category_button = QPushButton("Imposta categoria")
        self.reviewed_button = QPushButton("Va bene così")
        self.kind_button.clicked.connect(self.apply_kind)
        self.category_button.clicked.connect(self.apply_category)
        self.reviewed_button.clicked.connect(self.apply_reviewed)

        filters = QHBoxLayout()
        for widget in (self.account_filter, self.kind_filter, self.search, self.only_review):
            filters.addWidget(widget)
        actions = QHBoxLayout()
        actions.addWidget(QLabel("Righe selezionate:"))
        for widget in (self.kind_choice, self.kind_button, self.category_choice,
                       self.category_button, self.reviewed_button):
            actions.addWidget(widget)
        actions.addStretch()
        self.summary = QLabel()

        layout = QVBoxLayout(self)
        layout.addLayout(filters)
        layout.addWidget(self.table)
        layout.addLayout(actions)
        layout.addWidget(self.summary)
        self.refresh()

    def refresh(self) -> None:
        """Ricarica elenchi di conti e categorie, poi i movimenti."""
        selected = self.account_filter.currentData()
        self.account_filter.blockSignals(True)
        self.account_filter.clear()
        self.account_filter.addItem("Tutti i conti", None)
        for account in self.accounts.get_all(include_archived=True):
            self.account_filter.addItem(account.name, account.id)
        self.account_filter.setCurrentIndex(max(0, self.account_filter.findData(selected)))
        self.account_filter.blockSignals(False)

        self.category_choice.clear()
        categories = self.categories.get_all()
        names = {c.id: c.name for c in categories}
        for category in sorted(categories, key=lambda c: (list(CATEGORY_KINDS).index(c.kind), c.id)):
            parent = f"{names[category.parent_id]} > " if category.parent_id in names else ""
            self.category_choice.addItem(
                f"{CATEGORY_KINDS[category.kind]}: {parent}{category.name}", category.id
            )
        self.reload()

    def reload(self) -> None:
        self.model.set_movements(
            self.service.search(
                self.account_filter.currentData(),
                self.kind_filter.currentData(),
                self.search.text(),
                self.only_review.isChecked(),
            )
        )
        review = sum(m.needs_review for m in self.model.movements)
        self.summary.setText(
            f"{len(self.model.movements)} movimenti, {review} da controllare. "
            "Per selezionarne più di uno tieni premuto Ctrl o Maiusc."
        )
        self._update_buttons()

    def selected_ids(self) -> list[int]:
        return [self.model.movements[i.row()].id for i in self.table.selectionModel().selectedRows()]

    def apply_kind(self) -> None:
        try_action(self, lambda: self.service.set_kind(self.selected_ids(), self.kind_choice.currentData()))
        self.reload()

    def apply_category(self) -> None:
        try_action(
            self,
            lambda: self.service.set_category(self.selected_ids(), self.category_choice.currentData()),
        )
        self.reload()

    def apply_reviewed(self) -> None:
        try_action(self, lambda: self.service.mark_reviewed(self.selected_ids()))
        self.reload()

    def _update_buttons(self) -> None:
        enabled = bool(self.table.selectionModel().selectedRows())
        for button in (self.kind_button, self.category_button, self.reviewed_button):
            button.setEnabled(enabled)
