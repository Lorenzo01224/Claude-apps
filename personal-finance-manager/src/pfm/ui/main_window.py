"""Finestra principale: menu a sinistra, pagina scelta a destra."""

from pathlib import Path

from PySide6.QtWidgets import QHBoxLayout, QListWidget, QMainWindow, QStackedWidget, QWidget

from pfm import __version__
from pfm.services.accounts import AccountService
from pfm.services.categories import CategoryService
from pfm.services.importing import ImportService
from pfm.services.transactions import TransactionService
from pfm.ui.pages.accounts_page import AccountsPage
from pfm.ui.pages.categories_page import CategoriesPage
from pfm.ui.pages.import_page import ImportPage
from pfm.ui.pages.transactions_page import TransactionsPage


class MainWindow(QMainWindow):
    def __init__(
        self,
        accounts: AccountService,
        categories: CategoryService,
        transactions: TransactionService,
        importing: ImportService,
        database: Path,
        schema_version: int,
    ) -> None:
        super().__init__()
        self.setWindowTitle(f"Personal Finance Manager {__version__}")
        self.resize(1150, 750)

        self.accounts_page = AccountsPage(accounts, transactions.balance)
        self.transactions_page = TransactionsPage(transactions, accounts, categories)
        self.import_page = ImportPage(importing, accounts)
        self.categories_page = CategoriesPage(categories)

        self.menu = QListWidget()
        self.menu.setFixedWidth(160)
        self.pages = QStackedWidget()
        for title, page in (
            ("Conti", self.accounts_page),
            ("Movimenti", self.transactions_page),
            ("Importa", self.import_page),
            ("Categorie", self.categories_page),
        ):
            self.menu.addItem(title)
            self.pages.addWidget(page)
        self.menu.currentRowChanged.connect(self.show_page)
        self.menu.setCurrentRow(0)

        central = QWidget()
        layout = QHBoxLayout(central)
        layout.addWidget(self.menu)
        layout.addWidget(self.pages)
        self.setCentralWidget(central)

        self.statusBar().showMessage(f"Dati: {database}  |  schema {schema_version}")

    def show_page(self, index: int) -> None:
        self.pages.setCurrentIndex(index)
        self.pages.currentWidget().refresh()  # i dati possono essere cambiati altrove
